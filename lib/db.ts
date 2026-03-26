import { Pool } from 'pg'
import {
  User,
  VoiceProfile,
  ProcessedEmail,
  QuotaTracker,
  HygieneLog,
} from '@/types'
import { encrypt, decrypt } from './encrypt'

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
})

// Helper to convert Row to User with decrypted tokens
function decryptUser(row: any): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    gmail_access_token: decrypt(row.gmail_access_token),
    gmail_refresh_token: decrypt(row.gmail_refresh_token),
    token_expiry: row.token_expiry,
    auto_draft_enabled: row.auto_draft_enabled,
    created_at: row.created_at,
  }
}

// USER FUNCTIONS
export async function getUserByEmail(email: string): Promise<User | null> {
  const result = await pool.query('SELECT * FROM users WHERE email = $1', [
    email,
  ])
  return result.rows.length > 0 ? decryptUser(result.rows[0]) : null
}

export async function getUserById(userId: string): Promise<User | null> {
  const result = await pool.query('SELECT * FROM users WHERE id = $1', [
    userId,
  ])
  return result.rows.length > 0 ? decryptUser(result.rows[0]) : null
}

export async function createUser(
  email: string,
  name: string,
  accessToken: string,
  refreshToken: string,
  tokenExpiry: Date
): Promise<User> {
  const result = await pool.query(
    `INSERT INTO users (email, name, gmail_access_token, gmail_refresh_token, token_expiry)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [
      email,
      name,
      encrypt(accessToken),
      encrypt(refreshToken),
      tokenExpiry,
    ]
  )
  return decryptUser(result.rows[0])
}

export async function updateUserTokens(
  userId: string,
  accessToken: string,
  refreshToken: string,
  tokenExpiry: Date
): Promise<void> {
  await pool.query(
    `UPDATE users
     SET gmail_access_token = $1, gmail_refresh_token = $2, token_expiry = $3
     WHERE id = $4`,
    [encrypt(accessToken), encrypt(refreshToken), tokenExpiry, userId]
  )
}

export async function updateUserAutoDraft(
  userId: string,
  enabled: boolean
): Promise<void> {
  await pool.query('UPDATE users SET auto_draft_enabled = $1 WHERE id = $2', [
    enabled,
    userId,
  ])
}

export async function getAutoDraftEnabledUsers(): Promise<User[]> {
  const result = await pool.query(
    'SELECT * FROM users WHERE auto_draft_enabled = true'
  )
  return result.rows.map(decryptUser)
}

// VOICE PROFILE FUNCTIONS
export async function getVoiceProfileByUserId(
  userId: string
): Promise<VoiceProfile | null> {
  const result = await pool.query(
    'SELECT * FROM voice_profiles WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
    [userId]
  )
  return result.rows.length > 0
    ? (result.rows[0] as VoiceProfile)
    : null
}

export async function createVoiceProfile(
  userId: string,
  profileJson: object,
  responsePatternJson: object,
  emailsAnalyzed: number,
  respondedToCount: number,
  ignoredCount: number
): Promise<VoiceProfile> {
  const result = await pool.query(
    `INSERT INTO voice_profiles
     (user_id, profile_json, response_pattern_json, emails_analyzed, responded_to_count, ignored_count)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [userId, profileJson, responsePatternJson, emailsAnalyzed, respondedToCount, ignoredCount]
  )
  return result.rows[0] as VoiceProfile
}

// PROCESSED EMAILS FUNCTIONS
export async function createProcessedEmail(
  email: ProcessedEmail
): Promise<void> {
  await pool.query(
    `INSERT INTO processed_emails
     (user_id, gmail_message_id, gmail_thread_id, sender_email, subject,
      should_reply, email_type, confidence, draft_created, body_read,
      skipped_reason, matched_respond_signals, matched_ignore_signals,
      should_reply_reasoning, test_mode)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [
      email.user_id,
      email.gmail_message_id,
      email.gmail_thread_id,
      email.sender_email,
      email.subject,
      email.should_reply,
      email.email_type,
      email.confidence,
      email.draft_created,
      email.body_read,
      email.skipped_reason,
      email.matched_respond_signals,
      email.matched_ignore_signals,
      email.should_reply_reasoning,
      email.test_mode,
    ]
  )
}

export async function getRecentProcessedEmails(
  userId: string,
  limit: number = 20
): Promise<ProcessedEmail[]> {
  const result = await pool.query(
    `SELECT * FROM processed_emails
     WHERE user_id = $1
     ORDER BY processed_at DESC
     LIMIT $2`,
    [userId, limit]
  )
  return result.rows as ProcessedEmail[]
}

export async function getProcessedEmailByMessageId(
  userId: string,
  messageId: string
): Promise<ProcessedEmail | null> {
  const result = await pool.query(
    `SELECT * FROM processed_emails
     WHERE user_id = $1 AND gmail_message_id = $2`,
    [userId, messageId]
  )
  return result.rows.length > 0
    ? (result.rows[0] as ProcessedEmail)
    : null
}

// QUOTA TRACKER FUNCTIONS
export async function getOrCreateQuotaTracker(): Promise<QuotaTracker> {
  const today = new Date().toISOString().split('T')[0]
  let result = await pool.query(
    'SELECT * FROM quota_tracker WHERE date = $1',
    [today]
  )

  if (result.rows.length === 0) {
    result = await pool.query(
      `INSERT INTO quota_tracker (date, gemini_calls) VALUES ($1, 0) RETURNING *`,
      [today]
    )
  }

  return result.rows[0] as QuotaTracker
}

export async function incrementGeminiCalls(count: number = 1): Promise<void> {
  await pool.query(
    `UPDATE quota_tracker SET gemini_calls = gemini_calls + $1 WHERE date = CURRENT_DATE`,
    [count]
  )
}

export async function getTodayGeminiCalls(): Promise<number> {
  const result = await pool.query(
    `SELECT gemini_calls FROM quota_tracker WHERE date = CURRENT_DATE`
  )
  return result.rows.length > 0 ? result.rows[0].gemini_calls : 0
}

// HYGIENE LOG FUNCTIONS
export async function createHygieneLog(
  emailsChecked: number,
  violations: number,
  details: object
): Promise<void> {
  await pool.query(
    `INSERT INTO hygiene_logs (emails_checked, violations, details)
     VALUES ($1, $2, $3)`,
    [emailsChecked, violations, details]
  )
}

// UTILITY
export async function query(
  text: string,
  params?: unknown[]
): Promise<any> {
  return pool.query(text, params)
}

export async function closePool(): Promise<void> {
  await pool.end()
}
