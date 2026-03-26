import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getUserById, getVoiceProfileByUserId, getTodayGeminiCalls } from '@/lib/db'

export async function GET(request: NextRequest) {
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

    const profile = await getVoiceProfileByUserId(user.id)
    const quotaUsed = await getTodayGeminiCalls()

    return NextResponse.json({
      has_profile: !!profile,
      voice_profile: profile?.profile_json || null,
      response_pattern: profile?.response_pattern_json || null,
      created_at: profile?.created_at || null,
      emails_analyzed: profile?.emails_analyzed || 0,
      responded_to_count: profile?.responded_to_count || 0,
      ignored_count: profile?.ignored_count || 0,
      quota_used: quotaUsed,
      auto_draft_enabled: user.auto_draft_enabled,
    })
  } catch (error) {
    console.error('❌ Status check failed:', error)
    return NextResponse.json(
      { error: 'Status check failed' },
      { status: 500 }
    )
  }
}
