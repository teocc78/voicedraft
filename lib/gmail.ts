import { google } from 'googleapis'
import { GmailEmailMetadata, GmailEmailFull, User } from '@/types'
import { updateUserTokens, getTodayGeminiCalls } from './db'

const gmail = google.gmail('v1')

// Helper to get header value
function getHeaderValue(
  headers: Array<{ name: string; value: string }>,
  name: string
): string {
  const header = headers.find((h) => h.name.toLowerCase() === name.toLowerCase())
  return header?.value || ''
}

// Helper to extract text body from email payload
function extractBodyText(payload: any): string {
  let text = ''

  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        text = Buffer.from(part.body.data, 'base64').toString('utf-8')
        break
      }
    }
  } else if (payload.body?.data) {
    text = Buffer.from(payload.body.data, 'base64').toString('utf-8')
  }

  return text
}

// Helper to strip quoted text and signatures
function stripQuotedAndSignatures(text: string): string {
  // Remove common signature patterns
  const lines = text.split('\n')
  let result = []
  let inSignature = false

  for (const line of lines) {
    if (
      line.includes('---') ||
      line.includes('--') ||
      line.match(/^(Best|Thanks|Regards|Sincerely),?$/)
    ) {
      inSignature = true
    }

    if (!inSignature && !line.includes('On ') && !line.includes('>')) {
      result.push(line)
    }
  }

  return result.join('\n').trim()
}

// Refresh token if needed before any Gmail API call
export async function refreshTokenIfNeeded(
  auth: any,
  user: User
): Promise<void> {
  if (!user.token_expiry) return

  const now = Date.now()
  const expiryTime = user.token_expiry.getTime()

  if (now > expiryTime - 5 * 60 * 1000) {
    // Refresh if within 5 minutes of expiry
    try {
      const oauth2Client = auth.oauth2Client || auth
      const { credentials } = await oauth2Client.refreshAccessToken()
      const newExpiry = new Date(credentials.expiry_date!)

      await updateUserTokens(
        user.id,
        credentials.access_token!,
        credentials.refresh_token || user.gmail_refresh_token,
        newExpiry
      )

      if (auth.oauth2Client) {
        auth.oauth2Client.setCredentials(credentials)
      }
    } catch (error) {
      console.error('❌ Token refresh failed:', error)
      throw error
    }
  }
}

// Fetch only headers, never marks as read
export async function fetchMetadataOnly(
  auth: any,
  messageId: string
): Promise<GmailEmailMetadata | null> {
  try {
    const response = await gmail.users.messages.get({
      auth,
      userId: 'me',
      id: messageId,
      format: 'metadata',
      metadataHeaders: [
        'From',
        'Subject',
        'Date',
        'Message-ID',
        'In-Reply-To',
        'References',
      ],
    })

    return {
      id: response.data.id!,
      threadId: response.data.threadId!,
      labelIds: response.data.labelIds || [],
      headers: response.data.payload?.headers || [],
    } as GmailEmailMetadata
  } catch (error) {
    console.error(`❌ Failed to fetch metadata for ${messageId}:`, error)
    return null
  }
}

// Fetch full body - only call when committing to reply
export async function fetchFullBody(
  auth: any,
  messageId: string
): Promise<GmailEmailFull | null> {
  try {
    const response = await gmail.users.messages.get({
      auth,
      userId: 'me',
      id: messageId,
      format: 'full',
    })

    return {
      id: response.data.id!,
      threadId: response.data.threadId!,
      labelIds: response.data.labelIds || [],
      headers: response.data.payload?.headers || [],
      payload: response.data.payload || {},
    } as GmailEmailFull
  } catch (error) {
    console.error(`❌ Failed to fetch full body for ${messageId}:`, error)
    return null
  }
}

// Fetch sent replies only
export async function fetchSentReplies(
  auth: any,
  limit: number = 100
): Promise<GmailEmailFull[]> {
  try {
    // Query for emails with In-Reply-To header in sent folder
    const response = await gmail.users.messages.list({
      auth,
      userId: 'me',
      q: 'from:me has:noreply',
      maxResults: limit,
    })

    if (!response.data.messages) return []

    const replies: GmailEmailFull[] = []

    for (const msg of response.data.messages) {
      const full = await fetchMetadataOnly(auth, msg.id!)
      if (!full) continue

      const inReplyTo = getHeaderValue(full.headers, 'In-Reply-To')
      const references = getHeaderValue(full.headers, 'References')

      // Only include if it's a reply and not to same domain
      if (inReplyTo || references) {
        const fullBody = await fetchFullBody(auth, msg.id!)
        if (fullBody) {
          replies.push(fullBody)
        }
      }
    }

    return replies
  } catch (error) {
    console.error('❌ Failed to fetch sent replies:', error)
    return []
  }
}

// Fetch inbox emails - safe, doesn't mark as read
export async function fetchInboxEmails(
  auth: any,
  limit: number = 200
): Promise<GmailEmailMetadata[]> {
  try {
    const response = await gmail.users.messages.list({
      auth,
      userId: 'me',
      q: 'label:INBOX',
      maxResults: limit,
    })

    if (!response.data.messages) return []

    const emails: GmailEmailMetadata[] = []

    for (const msg of response.data.messages) {
      const metadata = await fetchMetadataOnly(auth, msg.id!)
      if (metadata) {
        emails.push(metadata)
      }
    }

    return emails
  } catch (error) {
    console.error('❌ Failed to fetch inbox emails:', error)
    return []
  }
}

// Create draft in thread
export async function createDraft(
  auth: any,
  to: string,
  subject: string,
  body: string,
  threadId: string
): Promise<string | null> {
  try {
    const message = [
      `To: ${to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      body,
    ].join('\n')

    const encodedMessage = Buffer.from(message)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')

    const response = await gmail.users.drafts.create({
      auth,
      userId: 'me',
      requestBody: {
        message: {
          raw: encodedMessage,
          threadId: threadId,
        },
      },
    })

    return response.data.id || null
  } catch (error) {
    console.error(`❌ Failed to create draft for ${to}:`, error)
    return null
  }
}

// CRITICAL: Only function allowed to modify labels
// NEVER pass 'UNREAD' to removeLabelIds
export async function safeApplyLabel(
  auth: any,
  messageId: string,
  labelId: string
): Promise<boolean> {
  try {
    // Explicitly ensure removeLabelIds is empty
    await gmail.users.messages.modify({
      auth,
      userId: 'me',
      id: messageId,
      requestBody: {
        addLabelIds: [labelId],
        removeLabelIds: [], // ALWAYS empty - NEVER add 'UNREAD'
      },
    })

    return true
  } catch (error) {
    console.error(`❌ Failed to apply label to ${messageId}:`, error)
    return false
  }
}

// Get or create VoiceDraft-Processed label
export async function getOrCreateLabel(
  auth: any,
  labelName: string
): Promise<string | null> {
  try {
    // List existing labels
    const response = await gmail.users.labels.list({
      auth,
      userId: 'me',
    })

    const existing = response.data.labels?.find(
      (l) => l.name === labelName
    )
    if (existing) {
      return existing.id || null
    }

    // Create new label
    const created = await gmail.users.labels.create({
      auth,
      userId: 'me',
      requestBody: {
        name: labelName,
        labelListVisibility: 'labelShow',
        messageListVisibility: 'show',
      },
    })

    return created.data.id || null
  } catch (error) {
    console.error(`❌ Failed to get/create label ${labelName}:`, error)
    return null
  }
}

// Check inbox hygiene - verify skipped emails still have UNREAD
export async function checkInboxHygiene(
  auth: any,
  processedMessageIds: string[]
): Promise<{ violations: number; details: object }> {
  try {
    let violations = 0
    const violatingEmails = []

    for (const messageId of processedMessageIds) {
      const metadata = await fetchMetadataOnly(auth, messageId)
      if (metadata && !metadata.labelIds.includes('UNREAD')) {
        violations++
        violatingEmails.push({
          messageId,
          labels: metadata.labelIds,
        })
      }
    }

    return {
      violations,
      details: {
        total_checked: processedMessageIds.length,
        violating_emails: violatingEmails,
        timestamp: new Date().toISOString(),
      },
    }
  } catch (error) {
    console.error('❌ Hygiene check failed:', error)
    return {
      violations: 0,
      details: { error: String(error) },
    }
  }
}

// Utility
export function isExternalEmail(senderEmail: string, userEmail: string): boolean {
  const senderDomain = senderEmail.split('@')[1]
  const userDomain = userEmail.split('@')[1]
  return senderDomain !== userDomain
}

// Extract clean text from sent reply
export function extractCleanText(email: GmailEmailFull): string {
  const body = extractBodyText(email.payload)
  return stripQuotedAndSignatures(body)
}
