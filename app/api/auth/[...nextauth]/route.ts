import NextAuth from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'
import { getUserByEmail, createUser, updateUserTokens } from '@/lib/db'

const handler = NextAuth({
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      authorization: {
        params: {
          scope: 'openid profile email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/gmail.labels',
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    }),
  ],
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  callbacks: {
    async signIn({ user, account }) {
      if (!account || account.provider !== 'google') return false

      const existingUser = await getUserByEmail(user.email || '')

      if (!existingUser) {
        // Create new user
        const expiryDate = account.expires_at
          ? new Date(account.expires_at * 1000)
          : new Date(Date.now() + 3600 * 1000)

        await createUser(
          user.email || '',
          user.name || '',
          account.access_token || '',
          account.refresh_token || '',
          expiryDate
        )
      } else {
        // Update tokens
        const expiryDate = account.expires_at
          ? new Date(account.expires_at * 1000)
          : new Date(Date.now() + 3600 * 1000)

        await updateUserTokens(
          existingUser.id,
          account.access_token || '',
          account.refresh_token || existingUser.gmail_refresh_token,
          expiryDate
        )
      }

      return true
    },

    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token
        token.refreshToken = account.refresh_token
        token.expiresAt = account.expires_at
      }
      return token
    },

    async session({ session, token }) {
      const user = await getUserByEmail(session.user?.email || '')

      if (user) {
        session.accessToken = token.accessToken as string
        session.refreshToken = token.refreshToken as string
        session.expiresAt = token.expiresAt as number
        session.userId = user.id
      }

      return session
    },
  },
})

export { handler as GET, handler as POST }
