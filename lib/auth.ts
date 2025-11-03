import { NextAuthOptions } from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import { prisma } from './db'

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as any,
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: 'openid email profile https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.modify',
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    }),
  ],
  events: {
    async createUser({ user }) {
      // New user created - will be handled in signIn callback
    },
    async linkAccount({ user, account }) {
      // Store the access token when account is linked
      if (account && account.access_token) {
        try {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              accessToken: account.access_token,
              refreshToken: account.refresh_token || undefined,
              googleId: account.providerAccountId,
            },
          })

          // Register Gmail Watch after account is linked (if Pub/Sub is configured)
          if (process.env.GMAIL_PUBSUB_TOPIC) {
            try {
              const { getGmailClient } = await import('./gmail')
              const gmail = getGmailClient(account.access_token)
              
              await gmail.users.watch({
                userId: 'me',
                requestBody: {
                  topicName: process.env.GMAIL_PUBSUB_TOPIC,
                  labelIds: ['INBOX'],
                },
              })
              console.log(`[Gmail Watch] Auto-registered watch for user ${user.id} after account link`)
            } catch (watchError) {
              console.error('[Gmail Watch] Failed to auto-register watch:', watchError)
              // Don't fail sign-in if watch registration fails
            }
          }
        } catch (error) {
          console.error('Error storing tokens:', error)
        }
      }
    },
    async signIn({ user, account }) {
      // Store tokens after successful sign in
      if (account && account.access_token && user?.id) {
        try {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              accessToken: account.access_token,
              refreshToken: account.refresh_token || undefined,
              googleId: account.providerAccountId,
            },
          })

          // Register Gmail Watch after sign in (if Pub/Sub is configured)
          if (process.env.GMAIL_PUBSUB_TOPIC) {
            try {
              const { getGmailClient } = await import('./gmail')
              const gmail = getGmailClient(account.access_token)
              
              await gmail.users.watch({
                userId: 'me',
                requestBody: {
                  topicName: process.env.GMAIL_PUBSUB_TOPIC,
                  labelIds: ['INBOX'],
                },
              })
              console.log(`[Gmail Watch] Auto-registered watch for user ${user.id} after sign in`)
            } catch (watchError) {
              console.error('[Gmail Watch] Failed to auto-register watch:', watchError)
              // Don't fail sign-in if watch registration fails
            }
          }
        } catch (error) {
          console.error('Error storing tokens on sign in:', error)
        }
      }
    },
  },
  callbacks: {
    async session({ session, user, token }) {
      if (session.user) {
        // Fetch the latest user data from database
        const dbUser = await prisma.user.findUnique({
          where: { id: user?.id || (token as any).sub },
          select: {
            id: true,
            email: true,
            name: true,
            image: true,
            googleId: true,
          },
        })

        if (dbUser) {
          session.user.id = dbUser.id
          session.user.googleId = dbUser.googleId || undefined
        }
      }
      return session
    },
    async signIn({ user, account, profile }) {
      // Allow sign in - PrismaAdapter will handle account linking
      return true
    },
  },
  pages: {
    signIn: '/login',
  },
  session: {
    strategy: 'database',
  },
}

