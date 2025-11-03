import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { getGmailClient } from "@/lib/gmail"
import { google } from 'googleapis'

/**
 * POST /api/gmail/watch
 * 
 * Registers a Gmail Watch on the user's mailbox
 * Configures Gmail to publish notifications to a Google Cloud Pub/Sub topic
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: {
        id: true,
        accessToken: true,
        refreshToken: true,
      },
    })

    if (!user || !user.accessToken) {
      return NextResponse.json({ error: "Gmail not connected" }, { status: 400 })
    }

    // Get Pub/Sub topic from environment
    const topicName = process.env.GMAIL_PUBSUB_TOPIC
    if (!topicName) {
      return NextResponse.json(
        { error: "GMAIL_PUBSUB_TOPIC not configured" },
        { status: 500 }
      )
    }

    // Get Gmail client
    const gmail = getGmailClient(user.accessToken)

    try {
      // Register watch on mailbox
      // Note: Gmail Watch expires after 7 days, so this needs to be renewed periodically
      const watchResponse = await gmail.users.watch({
        userId: 'me',
        requestBody: {
          topicName: topicName,
          labelIds: ['INBOX'],
        },
      })

      const expirationTime = watchResponse.data.expiration 
        ? parseInt(watchResponse.data.expiration) 
        : null
      const expirationDate = expirationTime 
        ? new Date(expirationTime) 
        : null

      console.log(`[Gmail Watch] Successfully registered watch for user ${user.id}`)
      console.log(`[Gmail Watch] History ID: ${watchResponse.data.historyId}`)
      console.log(`[Gmail Watch] Expiration: ${expirationDate?.toISOString() || 'unknown'}`)
      
      if (expirationDate) {
        const daysUntilExpiration = Math.ceil((expirationDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        console.log(`[Gmail Watch] Watch expires in ${daysUntilExpiration} days`)
        
        if (daysUntilExpiration < 1) {
          console.warn(`[Gmail Watch] Watch expires soon! Consider setting up auto-renewal.`)
        }
      }

      return NextResponse.json({
        success: true,
        historyId: watchResponse.data.historyId,
        expiration: expirationDate?.toISOString() || watchResponse.data.expiration,
        expirationTimestamp: expirationTime,
        daysUntilExpiration: expirationDate 
          ? Math.ceil((expirationDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
          : null,
        message: 'Gmail watch registered successfully. Note: Watch expires after 7 days and needs renewal.',
      })
    } catch (error: any) {
      console.error('[Gmail Watch] Error registering watch:', error)
      
      // Handle token refresh if needed
      if ((error?.code === 401 || error?.status === 401) && user.refreshToken) {
        const { refreshAccessToken } = await import('@/lib/oauth-refresh')
        const refreshed = await refreshAccessToken(user.id, user.accessToken, user.refreshToken)
        
        if (refreshed) {
          // Retry with new token
          const gmail = getGmailClient(refreshed.accessToken)
          const watchResponse = await gmail.users.watch({
            userId: 'me',
            requestBody: {
              topicName: topicName,
              labelIds: ['INBOX'],
            },
          })

          return NextResponse.json({
            success: true,
            historyId: watchResponse.data.historyId,
            expiration: watchResponse.data.expiration,
            message: 'Gmail watch registered successfully (after token refresh)',
          })
        }
      }

      return NextResponse.json(
        { error: "Failed to register Gmail watch", details: error.message },
        { status: 500 }
      )
    }
  } catch (error) {
    console.error("Error in /api/gmail/watch:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

/**
 * GET /api/gmail/watch
 * 
 * Get current watch status and check if renewal is needed
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: {
        id: true,
        accessToken: true,
        refreshToken: true,
      },
    })

    let watchStatus = null
    let needsRenewal = false

    if (user && user.accessToken && process.env.GMAIL_PUBSUB_TOPIC) {
      try {
        // Check current watch status by attempting to get profile
        // Note: Gmail API doesn't have a direct "get watch status" endpoint
        // We can infer watch status by checking if we can make API calls
        const gmail = getGmailClient(user.accessToken)
        const profile = await gmail.users.getProfile({ userId: 'me' })
        
        // If we can get profile, token is valid and watch might be active
        // However, watch could still be expired (Gmail Watch expires after 7 days)
        watchStatus = {
          canAccessGmail: true,
          historyId: profile.data.historyId,
          emailAddress: profile.data.emailAddress,
        }
      } catch (error: any) {
        console.error('[Gmail Watch] Error checking watch status:', error)
        if (error?.code === 401 || error?.status === 401) {
          watchStatus = {
            canAccessGmail: false,
            error: 'Token expired',
            needsRefresh: true,
          }
          needsRenewal = true
        } else {
          watchStatus = {
            canAccessGmail: false,
            error: error.message || 'Unknown error',
          }
        }
      }
    }

    return NextResponse.json({
      topicConfigured: !!process.env.GMAIL_PUBSUB_TOPIC,
      topicName: process.env.GMAIL_PUBSUB_TOPIC || null,
      webhookUrl: `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/api/gmail/webhook`,
      watchStatus,
      needsRenewal,
      message: !process.env.GMAIL_PUBSUB_TOPIC
        ? 'GMAIL_PUBSUB_TOPIC not configured in environment variables'
        : needsRenewal
        ? 'Watch may have expired. Use POST to renew.'
        : 'Watch is configured. Use POST to register or renew.',
    })
  } catch (error) {
    console.error('[Gmail Watch] Error in GET handler:', error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

