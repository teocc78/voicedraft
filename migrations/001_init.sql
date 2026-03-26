-- Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  gmail_access_token TEXT NOT NULL,
  gmail_refresh_token TEXT NOT NULL,
  token_expiry TIMESTAMPTZ,
  auto_draft_enabled BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_users_email ON users(email);

-- Voice profiles table
CREATE TABLE IF NOT EXISTS voice_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_json JSONB NOT NULL,
  response_pattern_json JSONB,
  emails_analyzed INTEGER,
  responded_to_count INTEGER,
  ignored_count INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_voice_profiles_user_id ON voice_profiles(user_id);

-- Processed emails table
CREATE TABLE IF NOT EXISTS processed_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  gmail_message_id TEXT NOT NULL,
  gmail_thread_id TEXT,
  sender_email TEXT,
  subject TEXT,
  should_reply BOOLEAN,
  email_type TEXT,
  confidence TEXT,
  draft_created BOOLEAN DEFAULT false,
  body_read BOOLEAN DEFAULT false,
  skipped_reason TEXT,
  matched_respond_signals TEXT[],
  matched_ignore_signals TEXT[],
  should_reply_reasoning TEXT,
  test_mode BOOLEAN DEFAULT false,
  processed_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_processed_emails_user_id ON processed_emails(user_id);
CREATE INDEX idx_processed_emails_message_id ON processed_emails(gmail_message_id);

-- Quota tracker table
CREATE TABLE IF NOT EXISTS quota_tracker (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date DATE UNIQUE DEFAULT CURRENT_DATE,
  gemini_calls INTEGER DEFAULT 0,
  last_updated TIMESTAMPTZ DEFAULT now()
);

-- Hygiene logs table
CREATE TABLE IF NOT EXISTS hygiene_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checked_at TIMESTAMPTZ DEFAULT now(),
  emails_checked INTEGER,
  violations INTEGER,
  details JSONB
);

CREATE INDEX idx_hygiene_logs_checked_at ON hygiene_logs(checked_at);
