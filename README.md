# VoiceDraft — Gmail Auto-Draft Assistant

VoiceDraft is a Next.js 14 app that connects to Gmail, learns a manager's writing style and response habits, and automatically creates draft replies to qualifying emails using the Gemini API (free tier).

## Features

- **Two-Pass Voice Profiling**: Analyzes your writing style and learns which emails you typically reply to
- **Automatic Draft Generation**: Creates drafts every 15 minutes that match your exact tone and style
- **Inbox Hygiene**: Emails you don't reply to stay completely untouched and unread
- **Rate Limit Safe**: Respects Gemini free tier (250 calls/day) and Gmail API limits
- **Three Testing Modes**: DRY_RUN for logic testing, TEST_MODE for safe live testing, production mode
- **NextAuth OAuth**: Secure Google authentication with automatic token management
- **Vercel Ready**: Includes cron job configuration for Vercel deployment

## How It Works

### Pass A: Writing Style Analysis
- Fetches last 100 sent replies
- Batches into groups of 10
- Extracts tone, formality, greeting patterns, sign-offs, empathy phrases
- One final synthesis call creates your voice profile

### Pass B: Response Pattern Learning
- Fetches inbox emails (headers only)
- Compares responded vs. ignored emails
- Identifies patterns in sender domain, subject keywords, email type
- Learns your reply rate estimate

### Inbox Polling (Every 15 Minutes)
1. Check quota (≤220 Gemini calls/day)
2. Fetch unread inbox emails
3. For each email:
   - Classify: Should you reply? (Gemini)
   - If no/low-confidence: Label as processed, email stays unread
   - If yes: Fetch body, generate draft (Gemini), create in Gmail thread
4. Verify inbox hygiene

## Tech Stack

- **Frontend**: Next.js 14 App Router + TypeScript + Tailwind CSS
- **Auth**: NextAuth.js with Google OAuth
- **Database**: Vercel Postgres
- **AI**: Google Gemini 2.5 Flash (free tier)
- **Gmail**: googleapis npm package
- **Deployment**: Vercel

## Quick Start

### Prerequisites
- Node.js 18+
- Google account
- (Optional) Vercel account for deployment

### 1. Google Cloud Setup
```
1. Go to Google Cloud Console
2. Create project, enable Gmail API
3. Create OAuth 2.0 Client ID (Web)
4. Set origins: http://localhost:3000
5. Set redirect: http://localhost:3000/api/auth/callback/google
6. Copy Client ID and Secret
```

### 2. Gemini API Key
```
Go to: https://aistudio.google.com/app/apikey
Create and copy your API key
```

### 3. Database
```
Use Vercel Postgres or Neon (free)
Get DATABASE_URL connection string
```

### 4. Local Installation
```bash
npm install
cp .env.example .env.local

# Fill in .env.local with credentials from steps 1-3
GOOGLE_CLIENT_ID=<from step 1>
GOOGLE_CLIENT_SECRET=<from step 1>
GEMINI_API_KEY=<from step 2>
DATABASE_URL=<from step 3>
NEXTAUTH_SECRET=<openssl rand -base64 32>
NEXTAUTH_URL=http://localhost:3000
CRON_SECRET=<openssl rand -base64 32>
ENCRYPTION_KEY=<32 character string>

npm run db:migrate
npm run dev
```

Visit http://localhost:3000, sign in with Google, build your profile, enable auto-draft.

### 5. Deploy to Vercel
```
1. Push repo to GitHub
2. Connect to Vercel
3. Add all env vars
4. Deploy (cron runs automatically)
```

## Commands

```bash
npm run dev           # Development server
npm run dry-run       # Dev with DRY_RUN=true (no Gmail interaction)
npm run test:live     # Manual cron run in TEST_MODE with summary
npm run test:hygiene  # Verify inbox wasn't modified
npm run db:migrate    # Run database migrations
npm run db:seed       # Seed test data
npm run build         # Production build
npm run start         # Run production server
```

## Environment Variables

```
# Google OAuth (from Google Cloud Console)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Gemini API (from Google AI Studio)
GEMINI_API_KEY=

# Database (Vercel Postgres or Neon)
DATABASE_URL=

# NextAuth
NEXTAUTH_SECRET=<openssl rand -base64 32>
NEXTAUTH_URL=http://localhost:3000  # or production domain

# Security
CRON_SECRET=<openssl rand -base64 32>
ENCRYPTION_KEY=<exactly 32 characters for AES-256>

# Testing (optional)
DRY_RUN=false          # No Gmail interaction, mock data
TEST_MODE=false        # Real Gmail reads, no writes
```

## Testing Modes

| Mode | Gmail Reads | Gmail Writes | Use Case |
|------|------------|-------------|----------|
| DRY_RUN | ❌ | ❌ | Development, logic testing |
| TEST_MODE | ✅ | ❌ | Safe live testing, verify behavior |
| Production | ✅ | ✅ | Full auto-drafting |

Run with:
```bash
npm run dry-run        # DRY_RUN mode
npm run test:live      # TEST_MODE with summary table
npm run dev            # Production mode (default)
```

## Inbox Hygiene

VoiceDraft guarantees emails you don't reply to stay untouched:

- Emails you don't reply to: **Stay unread, no labels applied**
- Emails you reply to: **Gets VoiceDraft-Processed label, stays unread**
- Drafts are created in Gmail for your review—never auto-sent
- Hygiene check runs after each cron to verify integrity

## Rate Limits

**Gemini (Google's free tier)**
- 250 requests/day (we limit to 220 to be safe)
- 10 requests/minute (we enforce 6-second delay)
- Profile build: ~12 calls
- Per email: 2 calls (classify + draft) or 1 (classify only)

**Gmail**
- Per-minute limits automatically handled by googleapis package
- Metadata-only fetches don't count against quota
- We fetch headers only for classification safety

## Database Schema

```sql
users
  - email, name
  - gmail_access_token (encrypted)
  - gmail_refresh_token (encrypted)
  - token_expiry
  - auto_draft_enabled

voice_profiles
  - user_id
  - profile_json (tone, formality, patterns)
  - response_pattern_json (respond/ignore signals)
  - emails_analyzed, responded_to_count, ignored_count

processed_emails
  - user_id, gmail_message_id, gmail_thread_id
  - sender_email, subject
  - should_reply, confidence, email_type
  - draft_created, body_read
  - matched_respond/ignore_signals, reasoning

quota_tracker
  - date, gemini_calls

hygiene_logs
  - checked_at, emails_checked, violations, details
```

## Architecture

```
┌─────────────────────────────────────┐
│   User Browser / Mobile             │
│  (Dashboard, Setup, Settings)       │
└──────────────┬──────────────────────┘
               │
               ↓
┌─────────────────────────────────────┐
│   Next.js 14 (App Router)           │
│                                     │
│  /api/auth/[...nextauth]            │
│  /api/profile/build (Pass A+B)      │
│  /api/profile/status                │
│  /api/profile/toggle-auto-draft     │
│  /api/cron/check-inbox (every 15m)  │
└──────┬──────────────┬────────┬──────┘
       │              │        │
       ↓              ↓        ↓
   ┌────────┐   ┌──────────┐  ┌──────────┐
   │ Gemini │   │  Gmail   │  │ Postgres │
   │  API   │   │   API    │  │          │
   │  (AI)  │   │ (emails) │  │ (tokens, │
   └────────┘   └──────────┘  │  logs)   │
                               └──────────┘
```

## Key Files

```
app/
  api/
    auth/[...nextauth]/route.ts      OAuth + token management
    profile/build/route.ts            Voice profiling (Pass A+B)
    profile/status/route.ts           Status polling
    profile/toggle-auto-draft/route.ts Auto-draft toggle
    cron/check-inbox/route.ts         Main cron job (15-min)
  page.tsx                            Dashboard
  setup/page.tsx                      Onboarding
  layout.tsx
  globals.css

lib/
  encrypt.ts                          AES-256 encryption
  db.ts                               Postgres queries
  gmail.ts                            Gmail API wrapper
  gemini.ts                           Gemini client + quota

types/
  index.ts                            TypeScript interfaces

migrations/
  001_init.sql                        Database schema

CLAUDE.md                             Architecture rules
package.json
vercel.json                           Cron config
```

## Security Notes

- Gmail tokens encrypted at rest with AES-256
- Tokens automatically refreshed before use
- No plaintext credentials in code
- CRON_SECRET validates requests
- Emails stay unread unless explicitly processed
- All Gmail reads go through lib/gmail.ts only
- All Gemini calls go through lib/gemini.ts only

## Troubleshooting

| Problem | Solution |
|---------|----------|
| "No sent replies found" | Need email history; the profile needs samples to learn from |
| Gmail API limit error | Wait a minute; Gmail has per-minute limits |
| Gemini quota exhausted | Reached 220 calls/day; resets at midnight PT |
| Emails marked as read | Shouldn't happen by design; run `npm run test:hygiene` |
| Token errors | Sign out and sign back in to refresh tokens |
| "Unauthorized" on cron | Check CRON_SECRET env var |

## Development Notes

### Strict File Organization
- All Gmail API calls → `lib/gmail.ts`
- All Gemini calls → `lib/gemini.ts`
- All database queries → `lib/db.ts`
- All token encryption → `lib/encrypt.ts`
- Never call APIs directly from route handlers

### Error Handling
- Wrap all Gemini JSON.parse() in try/catch
- Strip ```json fences before parsing
- Gracefully handle quota exceeded (don't error, just skip)
- Log everything with emoji prefixes:
  - 🚀 Production
  - 🧪 Test Mode
  - 🏜️ Dry Run
  - 🔍 Classification
  - ✍️ Draft generation
  - ⏭️ Skipped
  - ⚠️ Quota
  - 🧹 Hygiene
  - ✅ Success

### Adding New Features
1. Gmail reads → use fetchMetadataOnly() first, only fetchFullBody() when drafting
2. Gemini calls → go through checkAndIncrementQuota() and wait6Seconds()
3. New DB columns → add migration, update types/index.ts
4. New cron routes → add CRON_SECRET check

## Future Ideas

- Draft editing interface before sending
- Response delay (don't reply instantly)
- Email type-specific templates
- Sender whitelist/blacklist
- Multi-language support
- Custom Gemini models
- Bulk actions
- Email scheduling
- Smart folders

## License

MIT

---

Built with ❤️ using Next.js, Gemini 2.5 Flash, and Gmail API.
