import { GoogleGenerativeAI } from '@google/generative-ai'
import { getTodayGeminiCalls, incrementGeminiCalls } from './db'
import {
  ClassificationResult,
  DraftGenerationResult,
  VoiceProfile,
} from '@/types'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '')
const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' })

let lastGeminiCallTime = 0

// Wait 6 seconds between consecutive Gemini calls
async function wait6Seconds(): Promise<void> {
  const elapsed = Date.now() - lastGeminiCallTime
  const waitTime = Math.max(0, 6000 - elapsed)
  if (waitTime > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitTime))
  }
  lastGeminiCallTime = Date.now()
}

// Check quota before calling Gemini
export async function checkAndIncrementQuota(
  callCount: number = 1
): Promise<boolean> {
  const dailyCalls = await getTodayGeminiCalls()

  if (dailyCalls >= 220) {
    console.log('⚠️ Gemini quota exhausted for today (220/220 calls)')
    return false
  }

  if (dailyCalls + callCount > 220) {
    console.log(
      `⚠️ Skipping call: would exceed daily quota (${dailyCalls}/${220})`
    )
    return false
  }

  await incrementGeminiCalls(callCount)
  return true
}

// Analyze batch of sent emails for writing style
export async function analyzeWritingStyle(
  emailTexts: string[]
): Promise<any> {
  try {
    await wait6Seconds()

    const prompt = `Analyze these ${emailTexts.length} email replies and extract writing patterns. Reply ONLY with JSON, no markdown:
{
  "tone_words": ["string", "..."],
  "formality": "formal|semi-formal|casual",
  "greeting_patterns": ["string", "..."],
  "sign_off_patterns": ["string", "..."],
  "avg_sentence_style": "string",
  "empathy_phrases": ["string", "..."],
  "common_phrases": ["string", "..."],
  "structure_notes": "string"
}

Emails:
${emailTexts.map((text, i) => `Email ${i + 1}:\n${text}`).join('\n\n---\n\n')}`

    const response = await model.generateContent(prompt)
    const text = response.response.text()

    // Strip markdown fences
    let jsonStr = text
      .replace(/^```json\n?/, '')
      .replace(/\n?```$/, '')
      .trim()

    const result = JSON.parse(jsonStr)
    return result
  } catch (error) {
    console.error('❌ Writing style analysis failed:', error)
    throw error
  }
}

// Synthesize multiple batches into one voice profile
export async function synthesizeVoiceProfile(
  batchResults: any[]
): Promise<any> {
  try {
    await wait6Seconds()

    const prompt = `Synthesize these ${batchResults.length} writing analysis results into a single comprehensive voice profile.
Focus on the most consistent patterns across all batches.
Reply ONLY with JSON, no markdown:
{
  "tone_words": ["string", "..."],
  "formality": "formal|semi-formal|casual",
  "greeting_patterns": ["string", "..."],
  "sign_off_patterns": ["string", "..."],
  "avg_sentence_style": "string",
  "empathy_phrases": ["string", "..."],
  "common_phrases": ["string", "..."],
  "structure_notes": "string"
}

Batch results:
${JSON.stringify(batchResults, null, 2)}`

    const response = await model.generateContent(prompt)
    const text = response.response.text()

    let jsonStr = text
      .replace(/^```json\n?/, '')
      .replace(/\n?```$/, '')
      .trim()

    const result = JSON.parse(jsonStr)
    return result
  } catch (error) {
    console.error('❌ Voice profile synthesis failed:', error)
    throw error
  }
}

// Analyze response patterns
export async function analyzeResponsePatterns(
  respondedEmails: any[],
  ignoredEmails: any[]
): Promise<any> {
  try {
    await wait6Seconds()

    const prompt = `Analyze these two groups of emails a manager received.
Group A = emails they chose to reply to.
Group B = emails they chose to ignore.
Identify the patterns that distinguish them.
Reply ONLY with JSON, no markdown:
{
  "respond_signals": ["string", "..."],
  "ignore_signals": ["string", "..."],
  "respond_sender_patterns": ["string", "..."],
  "ignore_sender_patterns": ["string", "..."],
  "respond_subject_keywords": ["string", "..."],
  "ignore_subject_keywords": ["string", "..."],
  "time_sensitivity_matters": boolean,
  "reply_rate_estimate": number
}

Responded to (${respondedEmails.length} emails):
${respondedEmails.map((e, i) => `${i + 1}. From: ${e.from}, Subject: ${e.subject}`).join('\n')}

Ignored (${ignoredEmails.length} emails):
${ignoredEmails.map((e, i) => `${i + 1}. From: ${e.from}, Subject: ${e.subject}`).join('\n')}`

    const response = await model.generateContent(prompt)
    const text = response.response.text()

    let jsonStr = text
      .replace(/^```json\n?/, '')
      .replace(/\n?```$/, '')
      .trim()

    const result = JSON.parse(jsonStr)
    return result
  } catch (error) {
    console.error('❌ Response pattern analysis failed:', error)
    throw error
  }
}

// Classify if manager should reply to email
export async function classifyEmail(
  responsePattern: any,
  from: string,
  subject: string,
  preview: string
): Promise<ClassificationResult> {
  try {
    await wait6Seconds()

    const prompt = `Given this manager's learned response patterns:
${JSON.stringify(responsePattern, null, 2)}

Analyze this incoming email and decide if the manager would reply.
Reply ONLY with JSON, no markdown:
{
  "should_reply": boolean,
  "confidence": "high|medium|low",
  "matched_respond_signals": ["string", "..."],
  "matched_ignore_signals": ["string", "..."],
  "email_type": "complaint|inquiry|feedback|order|other|automated|newsletter|notification",
  "reasoning": "string"
}

Email:
From: ${from}
Subject: ${subject}
Preview: ${preview}`

    const response = await model.generateContent(prompt)
    const text = response.response.text()

    let jsonStr = text
      .replace(/^```json\n?/, '')
      .replace(/\n?```$/, '')
      .trim()

    const result = JSON.parse(jsonStr) as ClassificationResult
    return result
  } catch (error) {
    console.error('❌ Email classification failed:', error)
    throw error
  }
}

// Generate draft reply
export async function generateDraft(
  voiceProfile: any,
  emailType: string,
  from: string,
  subject: string,
  body: string
): Promise<DraftGenerationResult> {
  try {
    await wait6Seconds()

    const systemPrompt = `You are a professional email assistant. Mirror this exact voice profile when writing: ${JSON.stringify(voiceProfile)}.
Write naturally as this person. Never mention AI.`

    const userPrompt = `Write a reply to this email.
Email type: ${emailType}.
Keep it appropriately concise.
---
From: ${from}
Subject: ${subject}
Body: ${body}
---
Reply only with the email body, no subject line.`

    const response = await model.generateContent({
      contents: [
        {
          role: 'user',
          parts: [{ text: systemPrompt + '\n\n' + userPrompt }],
        },
      ],
    })

    const draftBody = response.response.text()

    return { draft_body: draftBody }
  } catch (error) {
    console.error('❌ Draft generation failed:', error)
    throw error
  }
}
