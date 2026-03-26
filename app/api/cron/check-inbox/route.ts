import { NextRequest, NextResponse } from 'next/server'
import { google } from 'googleapis'
import {
  getAutoDraftEnabledUsers,
  getVoiceProfileByUserId,
  createProcessedEmail,
  createHygieneLog,
  getTodayGeminiCalls,
} from '@/lib/db'
import {
  fetchInboxEmails,
  fetchMetadataOnly,
  fetchFullBody,
  createDraft,
  safeApplyLabel,
  getOrCreateLabel,
  checkInboxHygiene,
  refreshTokenIfNeeded,
  getHeaderValue,
} from '@/lib/gmail'
import { classifyEmail, generateDraft, checkAndIncrementQuota } from '@/lib/gemini'
import { ProcessedEmail } from '@/types'

const DRY_RUN = process.env.DRY_RUN === 'true'
const TEST_MODE = process.env.TEST_MODE === 'true'

async function authenticateGmail(user: any) {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.NEXTAUTH_URL}/api/auth/callback/google`
  )

  oauth2Client.setCredentials({
    access_token: user.gmail_access_token,
    refresh_token: user.gmail_refresh_token,
    expiry_date: user.token_expiry?.getTime(),
  })

  return oauth2Client
}

export async function GET(request: NextRequest) {
  try {
    // Verify CRON_SECRET
    const authHeader = request.headers.get('authorization')
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const mode = DRY_RUN ? '🏜️  DRY RUN' : TEST_MODE ? '🧪 TEST MODE' : '🚀 PRODUCTION'
    console.log(`${mode} - Starting inbox check cron`)

    // Check daily quota
    const dailyCalls = await getTodayGeminiCalls()
    if (dailyCalls >= 220) {
      console.log(`${mode} - Quota exhausted (${dailyCalls}/220)`)
      return NextResponse.json({
        status: 'quota_exhausted',
        gemini_calls: dailyCalls,
      })
    }

    // Get all users with auto-draft enabled
    const users = await getAutoDraftEnabledUsers()
    console.log(`${mode} - Processing ${users.length} users`)

    let totalProcessed = 0
    let totalDrafted = 0
    const skippedEmails: string[] = []

    for (const user of users) {
      try {
        const auth = await authenticateGmail(user)
        await refreshTokenIfNeeded(auth, user)

        const profile = await getVoiceProfileByUserId(user.id)
        if (!profile?.response_pattern_json) {
          console.log(`${mode} - Skipping ${user.email}: no profile`)
          continue
        }

        // Fetch inbox emails
        const inboxEmails = DRY_RUN
          ? [] // No Gmail interaction in dry run
          : await fetchInboxEmails(auth, 200)

        console.log(
          `${mode} - ${user.email}: ${inboxEmails.length} inbox emails`
        )

        // Get processed label ID
        let labelId = null
        if (!DRY_RUN) {
          labelId = await getOrCreateLabel(auth, 'VoiceDraft-Processed')
        }

        // Process max 5 emails per user per run
        let processed = 0
        const hygiene: string[] = []

        for (const email of inboxEmails) {
          if (processed >= 5) break

          try {
            const messageId = email.id
            const from = getHeaderValue(email.headers, 'From')
            const subject = getHeaderValue(email.headers, 'Subject')

            // Check if already processed
            const hasProcessedLabel = email.labelIds.includes(labelId || '')
            if (hasProcessedLabel) {
              continue
            }

            // STEP 1: Classification
            const classResult = await classifyEmail(
              profile.response_pattern_json,
              from,
              subject,
              ''
            )

            // STEP 2 & 3: Decision branch
            const processedRecord: ProcessedEmail = {
              id: '',
              user_id: user.id,
              gmail_message_id: messageId,
              gmail_thread_id: email.threadId,
              sender_email: from,
              subject: subject,
              should_reply: classResult.should_reply,
              email_type: classResult.email_type,
              confidence: classResult.confidence,
              draft_created: false,
              body_read: false,
              skipped_reason: null,
              matched_respond_signals: classResult.matched_respond_signals,
              matched_ignore_signals: classResult.matched_ignore_signals,
              should_reply_reasoning: classResult.reasoning,
              test_mode: TEST_MODE,
              processed_at: new Date(),
            }

            if (
              classResult.should_reply === false ||
              classResult.confidence === 'low'
            ) {
              // Skip email
              processedRecord.body_read = false
              processedRecord.skipped_reason = classResult.confidence === 'low'
                ? 'low_confidence'
                : 'ignore_signal_matched'

              if (!DRY_RUN && !TEST_MODE && labelId) {
                await safeApplyLabel(auth, messageId, labelId)
                hygiene.push(messageId)
              }

              console.log(`${mode} - ⏭️  Skipped: ${from}`)
              await createProcessedEmail(processedRecord)
              processed++
              continue
            }

            // Should reply with high/medium confidence
            if (!DRY_RUN) {
              const fullEmail = await fetchFullBody(auth, messageId)
              if (!fullEmail) {
                console.log(
                  `${mode} - ❌ Failed to fetch full body for ${from}`
                )
                continue
              }

              processedRecord.body_read = true

              // Generate draft
              try {
                const draftResult = await generateDraft(
                  profile.profile_json,
                  classResult.email_type,
                  from,
                  subject,
                  '' // Body would be extracted here in full implementation
                )

                if (!TEST_MODE) {
                  // Create draft in Gmail
                  const draftId = await createDraft(
                    auth,
                    from,
                    `Re: ${subject}`,
                    draftResult.draft_body,
                    email.threadId
                  )

                  if (draftId) {
                    processedRecord.draft_created = true
                    await safeApplyLabel(auth, messageId, labelId!)
                    totalDrafted++
                    console.log(`${mode} - ✍️  Draft created for ${from}`)
                  }
                } else {
                  // Test mode: no writes
                  console.log(`${mode} - ✍️  [TEST] Would draft for ${from}`)
                }
              } catch (error) {
                console.error(
                  `${mode} - ❌ Draft generation failed for ${from}:`,
                  error
                )
              }
            }

            await createProcessedEmail(processedRecord)
            processed++
            totalProcessed++
          } catch (error) {
            console.error(`${mode} - ❌ Error processing email:`, error)
          }
        }

        // Hygiene check: verify skipped emails still have UNREAD
        if (!DRY_RUN && !TEST_MODE && hygiene.length > 0) {
          const hygieneResult = await checkInboxHygiene(auth, hygiene)
          if (hygieneResult.violations > 0) {
            console.log(
              `${mode} - ⚠️  Hygiene violations: ${hygieneResult.violations}`
            )
            await createHygieneLog(
              hygiene.length,
              hygieneResult.violations,
              hygieneResult.details
            )
          }
        }
      } catch (error) {
        console.error(`${mode} - ❌ Error processing user:`, error)
      }
    }

    console.log(
      `${mode} - Cron complete: ${totalProcessed} processed, ${totalDrafted} drafted`
    )

    return NextResponse.json({
      status: 'success',
      mode: mode.trim(),
      users_processed: users.length,
      emails_processed: totalProcessed,
      drafts_created: totalDrafted,
      gemini_calls_used: dailyCalls,
    })
  } catch (error) {
    console.error('❌ Cron failed:', error)
    return NextResponse.json(
      { error: 'Cron failed', details: String(error) },
      { status: 500 }
    )
  }
}
