'use client'

import { useSession, signOut } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'

interface ProfileStatus {
  has_profile: boolean
  voice_profile: any
  response_pattern: any
  created_at: string
  emails_analyzed: number
  responded_to_count: number
  ignored_count: number
  quota_used: number
  auto_draft_enabled: boolean
}

export default function Dashboard() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [profileStatus, setProfileStatus] = useState<ProfileStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [toggling, setToggling] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/setup')
    }
  }, [status, router])

  useEffect(() => {
    if (session?.user?.email) {
      fetchStatus()
    }
  }, [session])

  async function fetchStatus() {
    try {
      const res = await fetch('/api/profile/status')
      const data = await res.json()
      setProfileStatus(data)
    } catch (error) {
      console.error('Failed to fetch status:', error)
      toast.error('Failed to load profile status')
    } finally {
      setLoading(false)
    }
  }

  async function handleBuildProfile() {
    setLoading(true)
    try {
      const res = await fetch('/api/profile/build', { method: 'POST' })
      if (!res.ok) {
        throw new Error(await res.text())
      }
      const data = await res.json()
      toast.success(
        `Profile built! ${data.stats.emails_analyzed} emails analyzed`
      )
      await fetchStatus()
    } catch (error) {
      console.error('Failed to build profile:', error)
      toast.error('Failed to build profile')
    } finally {
      setLoading(false)
    }
  }

  async function handleToggleAutoDraft() {
    setToggling(true)
    try {
      const res = await fetch('/api/profile/toggle-auto-draft', {
        method: 'POST',
        body: JSON.stringify({
          enabled: !profileStatus?.auto_draft_enabled,
        }),
      })
      if (!res.ok) throw new Error('Failed to toggle')
      await fetchStatus()
      toast.success('Auto-draft updated')
    } catch (error) {
      console.error('Failed to toggle:', error)
      toast.error('Failed to update auto-draft')
    } finally {
      setToggling(false)
    }
  }

  if (status === 'loading' || loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500"></div>
      </div>
    )
  }

  if (status === 'unauthenticated') {
    return null
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-gray-900">VoiceDraft</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-600">
              {session?.user?.email}
            </span>
            <button
              onClick={() => signOut()}
              className="text-sm text-indigo-600 hover:text-indigo-700 font-medium"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Voice Profile Card */}
        <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">
            Voice Profile
          </h2>
          {!profileStatus?.has_profile ? (
            <div>
              <p className="text-gray-600 mb-4">
                No voice profile yet. Build one to get started.
              </p>
              <button
                onClick={handleBuildProfile}
                disabled={loading}
                className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading ? 'Building...' : 'Build Profile'}
              </button>
            </div>
          ) : (
            <div>
              <p className="text-sm text-gray-600 mb-4">
                Built:{' '}
                {new Date(profileStatus.created_at).toLocaleDateString()}
              </p>
              {profileStatus.voice_profile?.tone_words && (
                <div className="mb-4">
                  <p className="text-sm font-medium text-gray-900 mb-2">
                    Tone:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {profileStatus.voice_profile.tone_words
                      .slice(0, 5)
                      .map((word: string, i: number) => (
                        <span
                          key={i}
                          className="bg-indigo-100 text-indigo-700 px-3 py-1 rounded-full text-sm"
                        >
                          {word}
                        </span>
                      ))}
                  </div>
                </div>
              )}
              <button
                onClick={handleBuildProfile}
                disabled={loading}
                className="text-indigo-600 hover:text-indigo-700 text-sm font-medium"
              >
                Rebuild Profile
              </button>
            </div>
          )}
        </div>

        {/* Response Pattern Card */}
        {profileStatus?.has_profile && profileStatus?.response_pattern && (
          <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              Response Patterns
            </h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <p className="text-sm font-medium text-gray-900 mb-2">
                  Responds to:
                </p>
                <div className="flex flex-wrap gap-2">
                  {(profileStatus.response_pattern?.respond_signals || [])
                    .slice(0, 5)
                    .map((signal: string, i: number) => (
                      <span
                        key={i}
                        className="bg-indigo-100 text-indigo-700 px-3 py-1 rounded-full text-sm"
                      >
                        {signal}
                      </span>
                    ))}
                </div>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900 mb-2">
                  Ignores:
                </p>
                <div className="flex flex-wrap gap-2">
                  {(profileStatus.response_pattern?.ignore_signals || [])
                    .slice(0, 5)
                    .map((signal: string, i: number) => (
                      <span
                        key={i}
                        className="bg-gray-100 text-gray-700 px-3 py-1 rounded-full text-sm"
                      >
                        {signal}
                      </span>
                    ))}
                </div>
              </div>
            </div>
            <p className="text-sm text-gray-600 mt-4">
              Estimated reply rate:{' '}
              {Math.round(
                (profileStatus.response_pattern?.reply_rate_estimate || 0) *
                  100
              )}
              %
            </p>
          </div>
        )}

        {/* Auto-Draft Toggle */}
        <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                Auto-Drafting
              </h2>
              <p className="text-sm text-gray-600">
                Checks inbox every 15 minutes
              </p>
            </div>
            <button
              onClick={handleToggleAutoDraft}
              disabled={!profileStatus?.has_profile || toggling}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                profileStatus?.auto_draft_enabled
                  ? 'bg-indigo-600'
                  : 'bg-gray-300'
              } ${
                !profileStatus?.has_profile || toggling
                  ? 'opacity-50 cursor-not-allowed'
                  : 'cursor-pointer'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  profileStatus?.auto_draft_enabled
                    ? 'translate-x-6'
                    : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Gemini Usage */}
        <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">
            Daily Gemini Usage
          </h2>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div
              className={`h-2 rounded-full transition-all ${
                (profileStatus?.quota_used || 0) > 200
                  ? 'bg-red-500'
                  : (profileStatus?.quota_used || 0) > 150
                    ? 'bg-yellow-500'
                    : 'bg-green-500'
              }`}
              style={{
                width: `${Math.min((profileStatus?.quota_used || 0) / 2.2, 100)}%`,
              }}
            />
          </div>
          <p className="text-sm text-gray-600 mt-2">
            {profileStatus?.quota_used || 0} / 220 calls used
          </p>
        </div>
      </div>
    </div>
  )
}
