import { NextResponse } from "next/server"
import { processEmailsForAllUsers } from "@/lib/email-processor"

/**
 * POST /api/emails/auto-process
 * 
 * Manually trigger email processing for all users
 * This endpoint can be called by:
 * - External cron services (e.g., cron-job.org, EasyCron)
 * - Internal background worker
 * - Manual API calls
 * 
 * Note: No authentication required (can be protected with API key if needed)
 */
export async function POST(req: Request) {
  try {
    // Optional: Add API key protection in production
    // const apiKey = req.headers.get('x-api-key')
    // if (apiKey !== process.env.AUTO_PROCESS_API_KEY) {
    //   return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    // }

    console.log('[Auto-Process API] Processing emails for all users...')
    const result = await processEmailsForAllUsers()

    return NextResponse.json({
      success: true,
      totalProcessed: result.totalProcessed,
      users: result.users,
      message: `Processed ${result.totalProcessed} emails for ${result.users} user(s)`,
    })
  } catch (error) {
    console.error('[Auto-Process API] Error:', error)
    return NextResponse.json(
      { error: 'Failed to process emails', success: false },
      { status: 500 }
    )
  }
}

// GET endpoint to check status
export async function GET() {
  try {
    // Try to initialize worker if not running
    const { getWorkerStatus, startBackgroundWorker } = await import('@/lib/background-worker')
    const status = getWorkerStatus()
    
    // If worker is not running and auto-processing is enabled, start it
    if (!status.isRunning && status.intervalMinutes > 0) {
      startBackgroundWorker()
    }

    return NextResponse.json({
      autoProcessing: status.isRunning || status.intervalMinutes > 0,
      intervalMinutes: status.intervalMinutes,
      message: status.isRunning
        ? `Auto-processing is enabled (checks every ${status.intervalMinutes} minutes)`
        : status.intervalMinutes > 0
        ? `Auto-processing is starting (checks every ${status.intervalMinutes} minutes)`
        : 'Auto-processing is disabled',
    })
  } catch (error) {
    return NextResponse.json({
      autoProcessing: false,
      intervalMinutes: 0,
      message: 'Error checking auto-processing status',
      error: String(error),
    })
  }
}

