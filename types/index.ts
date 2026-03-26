export interface User {
  id: string
  email: string
  name?: string
  gmail_access_token: string
  gmail_refresh_token: string
  token_expiry: Date
  auto_draft_enabled: boolean
  created_at: Date
}

export interface VoiceProfile {
  id: string
  user_id: string
  profile_json: {
    tone_words: string[]
    formality: 'formal' | 'semi-formal' | 'casual'
    greeting_patterns: string[]
    sign_off_patterns: string[]
    avg_sentence_style: string
    empathy_phrases: string[]
    common_phrases: string[]
    structure_notes: string
  }
  response_pattern_json?: {
    respond_signals: string[]
    ignore_signals: string[]
    respond_sender_patterns: string[]
    ignore_sender_patterns: string[]
    respond_subject_keywords: string[]
    ignore_subject_keywords: string[]
    time_sensitivity_matters: boolean
    reply_rate_estimate: number
  }
  emails_analyzed: number
  responded_to_count: number
  ignored_count: number
  created_at: Date
}

export interface ProcessedEmail {
  id: string
  user_id: string
  gmail_message_id: string
  gmail_thread_id?: string
  sender_email: string
  subject: string
  should_reply: boolean
  email_type:
    | 'complaint'
    | 'inquiry'
    | 'feedback'
    | 'order'
    | 'other'
    | 'automated'
    | 'newsletter'
    | 'notification'
  confidence: 'high' | 'medium' | 'low'
  draft_created: boolean
  body_read: boolean
  skipped_reason?: string
  matched_respond_signals: string[]
  matched_ignore_signals: string[]
  should_reply_reasoning: string
  test_mode: boolean
  processed_at: Date
}

export interface QuotaTracker {
  id: string
  date: Date
  gemini_calls: number
  last_updated: Date
}

export interface HygieneLog {
  id: string
  checked_at: Date
  emails_checked: number
  violations: number
  details: Record<string, unknown>
}

export interface GmailEmailMetadata {
  id: string
  threadId: string
  labelIds: string[]
  headers: {
    name: string
    value: string
  }[]
}

export interface GmailEmailFull extends GmailEmailMetadata {
  payload: {
    mimeType: string
    headers: { name: string; value: string }[]
    parts?: Array<{
      mimeType: string
      headers: { name: string; value: string }[]
      body: { data?: string }
    }>
    body: { data?: string }
  }
}

export interface ClassificationResult {
  should_reply: boolean
  confidence: 'high' | 'medium' | 'low'
  matched_respond_signals: string[]
  matched_ignore_signals: string[]
  email_type: string
  reasoning: string
}

export interface DraftGenerationResult {
  draft_body: string
}

export interface GoogleAuthSession {
  user?: {
    email?: string
    name?: string
  }
  accessToken?: string
  refreshToken?: string
  expiresAt?: number
}
