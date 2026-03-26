'use client'

import { useSession, signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'

export default function Setup() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (status === 'authenticated') {
      router.push('/')
    }
  }, [status, router])

  async function handleSignIn() {
    await signIn('google', { redirect: false })
  }

  async function handleBuildProfile() {
    setLoading(true)
    try {
      const res = await fetch('/api/profile/build', { method: 'POST' })
      if (!res.ok) throw new Error('Failed to build profile')
      toast.success('Profile built successfully!')
      setStep(3)
    } catch (error) {
      console.error('Failed to build profile:', error)
      toast.error('Failed to build profile')
    } finally {
      setLoading(false)
    }
  }

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500"></div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            Welcome to VoiceDraft
          </h1>
          <p className="text-gray-600">
            Let's set up your Gmail auto-drafting assistant
          </p>
        </div>

        {/* Progress indicator */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            {[1, 2, 3].map((s) => (
              <div key={s} className="flex items-center">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    s <= step
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-200 text-gray-600'
                  }`}
                >
                  {s}
                </div>
                {s < 3 && (
                  <div
                    className={`w-16 h-1 mx-2 ${
                      s < step ? 'bg-indigo-600' : 'bg-gray-200'
                    }`}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Step 1: Connect Gmail */}
        {step >= 1 && (
          <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              Step 1: Connect Gmail
            </h2>
            {status === 'authenticated' ? (
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-green-500"></div>
                <p className="text-gray-700">
                  Connected as {session?.user?.email}
                </p>
                <button
                  onClick={() => setStep(2)}
                  className="ml-auto bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700"
                >
                  Next
                </button>
              </div>
            ) : (
              <div>
                <p className="text-gray-600 mb-4">
                  Connect your Gmail account to get started. We'll analyze your
                  writing style and learn which emails you typically reply to.
                </p>
                <button
                  onClick={handleSignIn}
                  className="bg-indigo-600 text-white px-6 py-2 rounded-lg hover:bg-indigo-700"
                >
                  Sign in with Google
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Build Voice Profile */}
        {step >= 2 && (
          <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              Step 2: Build Your Voice Profile
            </h2>
            <p className="text-gray-600 mb-4">
              We'll analyze your recent emails to learn:
            </p>
            <ul className="list-disc pl-6 text-gray-600 mb-6">
              <li>Your writing style (tone, formality, greeting patterns)</li>
              <li>
                Your response patterns (what types of emails you typically
                reply to)
              </li>
            </ul>
            {step === 2 && (
              <button
                onClick={handleBuildProfile}
                disabled={loading || status !== 'authenticated'}
                className="bg-indigo-600 text-white px-6 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading ? 'Building Profile...' : 'Build Profile'}
              </button>
            )}
            {step > 2 && (
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-green-500"></div>
                <p className="text-gray-700">Profile built</p>
                <button
                  onClick={() => setStep(3)}
                  className="ml-auto bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step 3: Enable Auto-Drafting */}
        {step >= 3 && (
          <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              Step 3: Enable Auto-Drafting
            </h2>
            <p className="text-gray-600 mb-6">
              Once enabled, VoiceDraft will check your inbox every 15 minutes
              and automatically create draft replies for qualifying emails.
            </p>
            <button
              onClick={() => router.push('/')}
              className="bg-indigo-600 text-white px-6 py-2 rounded-lg hover:bg-indigo-700"
            >
              Go to Dashboard
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
