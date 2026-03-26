import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { google } from 'googleapis'
import {
  getUserById,
  getVoiceProfileByUserId,
  createVoiceProfile,
  checkAndIncrementQuota,
} from '@/lib/db'
import {
  fetchSentReplies,
  fetchInboxEmails,
  fetchMetadataOnly,
  refreshTokenIfNeeded,
  extractCleanText,
  getHeaderValue,
} from '@/lib/gmail'
import {
  analyzeWritingStyle,
  synthesizeVoiceProfile,
  analyzeResponsePatterns,
} from '@/lib/gemini'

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

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession()
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const user = await getUserById(session.userId as string)
    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      )
    }

    const auth = await authenticateGmail(user)
    await refreshTokenIfNeeded(auth, user)

    console.log('🚀 Starting voice profile build for', user.email)

    // ===== PASS A: WRITING STYLE ANALYSIS =====
    console.log('📝 Pass A: Analyzing writing style...')

    const sentReplies = await fetchSentReplies(auth, 100)
    console.log(`📧 Fetched ${sentReplies.length} sent replies`)

    if (sentReplies.length === 0) {
      return NextResponse.json(
        {
          error: 'No sent replies found. Profile requires at least a few sent emails to analyze.',
        },
        { status: 400 }
      )
    }

    // Extract clean text from each reply
    const emailTexts = sentReplies
      .map((email) => extractCleanText(email))
      .filter((text) => text.length > 50)

    // Batch into groups of 10
    const batchSize = 10
    const batches = []
    for (let i = 0; i < emailTexts.length; i += batchSize) {
      batches.push(emailTexts.slice(i, i + batchSize))
    }

    console.log(`📚 Processing ${batches.length} batches of emails...`)

    // Check quota for this pass: ~1 call per batch + 1 synthesis = batches.length + 1
    const passACallCount = batches.length + 1
    const canProceed = await checkAndIncrementQuota(passACallCount)
    if (!canProceed) {
      return NextResponse.json(
        { error: 'Gemini quota exhausted' },
        { status: 429 }
      )
    }

    const batchResults = []
    for (let i = 0; i < batches.length; i++) {
      try {
        console.log(
          `🔍 Analyzing batch ${i + 1}/${batches.length} (${batches[i].length} emails)...`
        )
        const result = await analyzeWritingStyle(batches[i])
        batchResults.push(result)
      } catch (error) {
        console.error(`❌ Batch ${i + 1} analysis failed:`, error)
        return NextResponse.json(
          { error: 'Writing style analysis failed' },
          { status: 500 }
        )
      }
    }

    // Synthesize into voice profile
    let voiceProfile
    try {
      console.log('🎯 Synthesizing voice profile...')
      voiceProfile = await synthesizeVoiceProfile(batchResults)
    } catch (error) {
      console.error('❌ Synthesis failed:', error)
      return NextResponse.json(
        { error: 'Voice profile synthesis failed' },
        { status: 500 }
      )
    }

    console.log('✅ Voice profile created')

    // ===== PASS B: RESPONSE PATTERN LEARNING =====
    console.log('📧 Pass B: Learning response patterns...')

    const inboxEmails = await fetchInboxEmails(auth, 200)
    console.log(`📬 Fetched ${inboxEmails.length} inbox emails`)

    const sentEmails = sentReplies
    console.log(`✉️  Fetched ${sentEmails.length} sent emails`)

    // Build responded_to and ignored lists
    const respondedToIds = new Set<string>()

    for (const sent of sentEmails) {
      const threadId = sent.threadId
      const inReplyTo = getHeaderValue(sent.headers, 'In-Reply-To')

      for (const inbox of inboxEmails) {
        if (
          inbox.threadId === threadId ||
          (inReplyTo && getHeaderValue(inbox.headers, 'Message-ID') === inReplyTo)
        ) {
          respondedToIds.add(inbox.id)
          break
        }
      }
    }

    const respondedToEmails = inboxEmails
      .filter((e) => respondedToIds.has(e.id))
      .map((e) => ({
        from: getHeaderValue(e.headers, 'From'),
        subject: getHeaderValue(e.headers, 'Subject'),
      }))

    const ignoredEmails = inboxEmails
      .filter((e) => !respondedToIds.has(e.id))
      .slice(0, respondedToEmails.length) // Balance the lists
      .map((e) => ({
        from: getHeaderValue(e.headers, 'From'),
        subject: getHeaderValue(e.headers, 'Subject'),
      }))

    console.log(
      `📊 Response pattern: ${respondedToEmails.length} replied, ${ignoredEmails.length} ignored`
    )

    // Check quota for Pass B: 1 call
    const canProceedB = await checkAndIncrementQuota(1)
    if (!canProceedB) {
      return NextResponse.json(
        { error: 'Gemini quota exhausted during Pass B' },
        { status: 429 }
      )
    }

    let responsePattern
    try {
      responsePattern = await analyzeResponsePatterns(
        respondedToEmails,
        ignoredEmails
      )
    } catch (error) {
      console.error('❌ Response pattern analysis failed:', error)
      return NextResponse.json(
        { error: 'Response pattern analysis failed' },
        { status: 500 }
      )
    }

    console.log('✅ Response pattern created')

    // Save to database
    await createVoiceProfile(
      user.id,
      voiceProfile,
      responsePattern,
      emailTexts.length,
      respondedToEmails.length,
      ignoredEmails.length
    )

    console.log('💾 Voice profile saved to database')

    return NextResponse.json({
      success: true,
      profile: voiceProfile,
      response_pattern: responsePattern,
      stats: {
        emails_analyzed: emailTexts.length,
        responded_to: respondedToEmails.length,
        ignored: ignoredEmails.length,
        gemini_calls_used: passACallCount + 1,
      },
    })
  } catch (error) {
    console.error('❌ Profile build failed:', error)
    return NextResponse.json(
      { error: 'Profile build failed' },
      { status: 500 }
    )
  }
}
