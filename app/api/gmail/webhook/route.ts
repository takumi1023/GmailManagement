import { NextRequest, NextResponse } from "next/server"

// Ensure no caching and Node.js runtime for Pub/Sub webhook
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
import { prisma } from "@/lib/db"
import { getGmailClient } from "@/lib/gmail"
import { processEmailsFromHistory } from "@/lib/gmail-history-processor"

/**
 * POST /api/gmail/webhook
 * 
 * Receives push notifications from Google Cloud Pub/Sub
 * Processes new emails when Gmail sends notifications
 */
export async function POST(req: NextRequest) {
  try {
    // Google Pub/Sub may send verification token in different headers
    // Check both x-verification-token and Authorization header
    const verificationToken = req.headers.get('x-verification-token') || 
                             req.headers.get('authorization')?.replace('Bearer ', '')
    const expectedToken = process.env.GMAIL_WEBHOOK_VERIFICATION_TOKEN

    if (expectedToken && verificationToken !== expectedToken) {
      console.warn('[Gmail Webhook] Invalid verification token')
      console.warn('[Gmail Webhook] Received token:', verificationToken ? 'present' : 'missing')
      console.warn('[Gmail Webhook] Expected token:', expectedToken ? 'configured' : 'not configured')
      // Note: We'll still process if no token is expected, to allow flexibility
      if (verificationToken) {
        return NextResponse.json(
          { error: "Invalid verification token" },
          { status: 401 }
        )
      }
    }

    // Parse Pub/Sub message
    const body = await req.json()
    console.log('[Gmail Webhook] Received raw notification body:', JSON.stringify(body, null, 2).substring(0, 500))

    // Handle Pub/Sub message format
    // Google Cloud Pub/Sub sends messages in this format:
    // { message: { data: "base64-encoded-json", messageId: "...", attributes: {...} } }
    let data: any = null

    if (body.message?.data) {
      try {
        // Decode base64-encoded message data
        const decodedData = Buffer.from(body.message.data, 'base64').toString('utf-8')
        console.log('[Gmail Webhook] Decoded message data:', decodedData)
        data = JSON.parse(decodedData)
      } catch (parseError) {
        console.error('[Gmail Webhook] Error parsing Pub/Sub message data:', parseError)
        // Try to parse as plain string if JSON parsing fails
        try {
          const decodedData = Buffer.from(body.message.data, 'base64').toString('utf-8')
          console.log('[Gmail Webhook] Decoded as plain string:', decodedData)
          // If it's not valid JSON, try to extract historyId from the string
          const historyIdMatch = decodedData.match(/"historyId"\s*:\s*"([^"]+)"/)
          const emailMatch = decodedData.match(/"emailAddress"\s*:\s*"([^"]+)"/)
          if (historyIdMatch && emailMatch) {
            data = {
              historyId: historyIdMatch[1],
              emailAddress: emailMatch[1]
            }
          } else {
            throw parseError
          }
        } catch {
          // Fallback: check message attributes (Pub/Sub sometimes puts data in attributes)
          if (body.message?.attributes) {
            data = body.message.attributes
          } else {
            // Last resort: use raw body
            data = body
          }
        }
      }
    } else if (body.data) {
      // Alternative format: direct data field
      try {
        const decodedData = Buffer.from(body.data, 'base64').toString('utf-8')
        console.log('[Gmail Webhook] Decoded direct data:', decodedData)
        data = JSON.parse(decodedData)
      } catch (parseError) {
        console.error('[Gmail Webhook] Error parsing direct data field:', parseError)
        data = body
      }
    } else {
      // Direct notification format (fallback)
      console.log('[Gmail Webhook] Using direct body as data')
      data = body
    }

    console.log('[Gmail Webhook] Parsed notification data:', JSON.stringify(data, null, 2))

    // Extract historyId from notification
    // Gmail notifications contain: { emailAddress: "...", historyId: "..." }
    const historyId = data?.historyId || data?.HistoryId || data?.history_id
    const emailAddress = data?.emailAddress || data?.EmailAddress || data?.email_address

    if (!historyId) {
      console.error('[Gmail Webhook] No historyId found in notification')
      console.error('[Gmail Webhook] Available keys in data:', Object.keys(data || {}))
      console.error('[Gmail Webhook] Full data object:', JSON.stringify(data, null, 2))
      // Return 200 to prevent Pub/Sub from retrying invalid messages
      return NextResponse.json(
        { error: "Missing historyId in notification", received: data },
        { status: 200 }
      )
    }

    if (!emailAddress) {
      console.error('[Gmail Webhook] No emailAddress found in notification')
      console.error('[Gmail Webhook] Available keys in data:', Object.keys(data || {}))
      // Return 200 to prevent Pub/Sub from retrying invalid messages
      return NextResponse.json(
        { error: "Missing emailAddress in notification", received: data },
        { status: 200 }
      )
    }

    console.log(`[Gmail Webhook] Processing notification for ${emailAddress}, historyId: ${historyId}`)

    // Find user by email
    const user = await prisma.user.findUnique({
      where: { email: emailAddress },
      select: {
        id: true,
        email: true,
        accessToken: true,
        refreshToken: true,
        autoProcessing: true,
        categories: true,
      },
    })

    if (!user || !user.accessToken) {
      console.error(`[Gmail Webhook] User not found or no access token: ${emailAddress}`)
      return NextResponse.json(
        { error: "User not found or Gmail not connected" },
        { status: 404 }
      )
    }

    // Check if user has auto-processing enabled
    if (!user.autoProcessing) {
      console.log(`[Gmail Webhook] Auto-processing disabled for ${emailAddress} - skipping processing`)
      return NextResponse.json({
        success: true,
        processed: 0,
        message: "Auto-processing is disabled for this user",
      })
    }

    // Process new emails using history API
    const result = await processEmailsFromHistory(
      user.id,
      user.accessToken,
      user.refreshToken,
      historyId,
      user.categories
    )

    console.log(`[Gmail Webhook] Processed ${result.processed} new email(s) for ${emailAddress}`)

    // Return 200 OK to acknowledge receipt (required by Pub/Sub)
    return NextResponse.json({
      success: true,
      processed: result.processed,
      errors: result.errors,
      message: `Processed ${result.processed} new email(s)`,
    }, { status: 200 })
  } catch (error: any) {
    console.error('[Gmail Webhook] Error processing notification:', error)
    console.error('[Gmail Webhook] Error stack:', error.stack)
    console.error('[Gmail Webhook] Error details:', {
      name: error.name,
      message: error.message,
      code: error.code,
      status: error.status,
    })

    // Return 200 to prevent Pub/Sub from retrying invalid messages
    // Pub/Sub will retry on 4xx/5xx errors, but we don't want infinite retries for malformed messages
    return NextResponse.json({
      success: false,
      error: error.message || 'Unknown error',
      errorType: error.name || 'Error',
    }, { status: 200 })
  }
}

/**
 * GET /api/gmail/webhook
 * 
 * Pub/Sub subscription verification
 * Google Pub/Sub sends a GET request to verify the endpoint
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const challenge = searchParams.get('challenge')
  const token = searchParams.get('token')

  // Optional: Verify token
  const expectedToken = process.env.GMAIL_WEBHOOK_VERIFICATION_TOKEN
  if (expectedToken && token !== expectedToken) {
    return NextResponse.json(
      { error: "Invalid token" },
      { status: 401 }
    )
  }

  // Return challenge for Pub/Sub verification
  if (challenge) {
    console.log('[Gmail Webhook] Pub/Sub verification challenge received:', challenge.substring(0, 20) + '...')
    console.log('[Gmail Webhook] Verification token:', token ? 'provided' : 'not provided')
    return new NextResponse(challenge, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain',
      },
    })
  }

  // Health check endpoint - provides diagnostic information
  return NextResponse.json({
    message: 'Gmail webhook endpoint is ready',
    status: 'operational',
    endpoint: '/api/gmail/webhook',
    methods: ['GET', 'POST'],
    pubsubConfigured: !!process.env.GMAIL_PUBSUB_TOPIC,
    verificationTokenConfigured: !!process.env.GMAIL_WEBHOOK_VERIFICATION_TOKEN,
    timestamp: new Date().toISOString(),
    notes: [
      'GET requests: Used by Pub/Sub for subscription verification',
      'POST requests: Used by Pub/Sub to deliver Gmail notifications',
      'Make sure your Pub/Sub subscription push endpoint points to this URL',
    ],
  })
}

