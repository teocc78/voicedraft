import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { getUserById, updateUserAutoDraft } from '@/lib/db'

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

    const body = await request.json()
    const { enabled } = body

    await updateUserAutoDraft(user.id, enabled)

    return NextResponse.json({
      success: true,
      auto_draft_enabled: enabled,
    })
  } catch (error) {
    console.error('❌ Failed to toggle auto-draft:', error)
    return NextResponse.json(
      { error: 'Failed to toggle auto-draft' },
      { status: 500 }
    )
  }
}
