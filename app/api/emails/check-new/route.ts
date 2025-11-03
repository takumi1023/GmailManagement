import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { checkForNewEmails } from "@/lib/gmail-watch"
import { processEmailsForUser } from "@/lib/email-processor"

/**
 * GET /api/emails/check-new
 * 
 * Real-time email checker - polls for new emails
 * Returns count of new emails and optionally processes them
 */
export async function GET(req: Request) {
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

    // Check for new emails with automatic token refresh
    const result = await checkForNewEmails(
      user.accessToken,
      undefined,
      user.id,
      user.refreshToken
    )

    // Auto-process if new emails found AND user has auto-processing enabled
    const { searchParams } = new URL(req.url)
    const autoProcess = searchParams.get('process') === 'true'

    // Check if user has auto-processing enabled
    const userSettings = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { autoProcessing: true },
    })

    const isAutoProcessingEnabled = userSettings?.autoProcessing ?? false

    if (autoProcess && result.newEmails > 0 && isAutoProcessingEnabled) {
      // Process new emails instantly - this will:
      // 1. Fetch new emails from Gmail
      // 2. Use AI to categorize them into the right categories
      // 3. Import them into the database
      console.log(`[Real-time Import] New email detected (${result.newEmails}), processing with AI categorization...`)
      
      try {
        // Set a longer timeout for processing (AI categorization can take time)
        const processResult = await Promise.race([
          processEmailsForUser(user.id),
          new Promise<{ processed: number; error?: string; message?: string }>((_, reject) =>
            setTimeout(() => reject(new Error('Processing timeout')), 120000) // 2 minute timeout
          ),
        ])
        
        console.log(`[Real-time Import] Processing complete: ${processResult.processed} email(s) imported`)
        
        return NextResponse.json({
          newEmails: result.newEmails,
          processed: processResult.processed || 0,
          message: processResult.processed > 0
            ? `Imported ${processResult.processed} new email(s) into app using AI categorization`
            : processResult.error || processResult.message || 'No new emails to import (may already exist)',
          historyId: result.historyId,
        })
      } catch (timeoutError) {
        console.error('[Real-time Import] Processing timed out or error:', timeoutError)
        // Return partial success - processing might still be happening
        return NextResponse.json({
          newEmails: result.newEmails,
          processed: 0,
          message: 'Processing started but may take time. Check dashboard shortly.',
          historyId: result.historyId,
        })
      }
    }

    return NextResponse.json({
      newEmails: result.newEmails,
      message: result.newEmails > 0 
        ? `${result.newEmails} new email(s) found`
        : "No new emails",
      historyId: result.historyId,
    })
  } catch (error) {
    console.error("Error checking for new emails:", error)
    return NextResponse.json(
      { error: "Failed to check for new emails", newEmails: 0 },
      { status: 500 }
    )
  }
}

