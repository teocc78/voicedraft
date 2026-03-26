# VoiceDraft — Claude Code Instructions

## Project Overview
VoiceDraft is a Next.js 14 app that connects to Gmail, learns a manager's
writing style and response habits, and auto-drafts replies to qualifying
emails using the Gemini API (free tier).

## Tech Stack
- Next.js 14 App Router + TypeScript
- Tailwind CSS + react-hot-toast
- NextAuth.js (Google OAuth)
- Vercel Postgres for database
- Vercel Cron Jobs (every 15 minutes)
- Google Gemini API (gemini-2.5-flash, free tier)
- googleapis npm package for Gmail

## Project Structure
/app                → Next.js pages and API routes
/app/api/profile    → Voice profiling endpoints
/app/api/cron       → Inbox polling cron job
/app/api/auth       → NextAuth config
/lib/gmail.ts       → All Gmail API helpers (single source of truth)
/lib/gemini.ts      → Gemini client + quota tracker
/lib/db.ts          → Postgres query helpers
/lib/encrypt.ts     → Token encryption/decryption
/types/index.ts     → Shared TypeScript types

## Critical Rules — Read Before Editing Anything

### Gmail Inbox Hygiene (NEVER violate these)
- fetchMetadataOnly() → headers only, never marks as read, safe for any email
- fetchFullBody()     → only when should_reply=true AND confidence high/medium
- safeApplyLabel()    → NEVER pass 'UNREAD' to removeLabelIds, ever
- All Gmail writes go through lib/gmail.ts only — never call Gmail API
  directly from route handlers

### Gemini Rate Limits
- Always check quota before calling: if daily_gemini_calls >= 220, skip
- Always wait 6 seconds between consecutive Gemini calls
- Always strip ```json fences before JSON.parse()
- All Gemini calls go through lib/gemini.ts only — never instantiate
  the client directly in route handlers

### Environment Modes
- DRY_RUN=true   → zero Gmail interaction, mock data, pure logic test
- TEST_MODE=true → real Gmail reads + classification, no writes at all
- neither        → full production, drafts created, labels applied

### Database
- Never run raw SQL in route handlers — use lib/db.ts helper functions
- Always handle token refresh before Gmail API calls
- Quota tracker resets at midnight PT — account for timezone in queries

## Commands
- npm run dev           → local development
- npm run db:migrate    → run database migrations
- npm run db:seed       → seed test data (does not touch real Gmail)
- npm run test:hygiene  → run checkInboxHygiene() against real Gmail
- npm run test:live     → TEST_MODE=true, triggers one cron run, prints
                          summary table of what would have been drafted
- npm run dry-run       → start dev server with DRY_RUN=true pre-set

## When Adding New Features
1. Gmail reads → always use fetchMetadataOnly() first, only call
   fetchFullBody() if committing to reply
2. Gemini calls → always go through quota checker in lib/gemini.ts
3. New DB columns → add migration file, update types/index.ts
4. New API routes → add CRON_SECRET check if it is a cron endpoint
