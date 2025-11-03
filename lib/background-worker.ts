/**
 * Background worker for automatic email processing
 * This runs periodically to check for new emails and process them automatically
 */

import * as cron from 'node-cron'
import { processEmailsForAllUsers } from './email-processor'

let isWorkerRunning = false
let cronJob: ReturnType<typeof cron.schedule> | null = null

/**
 * Start the background worker
 * Checks for new emails every X minutes (configurable via env var)
 */
export function startBackgroundWorker() {
  // Default: Disabled (manual processing only)
  // Set AUTO_PROCESS_INTERVAL_MINUTES env var to enable automatic processing
  const intervalMinutes = parseInt(process.env.AUTO_PROCESS_INTERVAL_MINUTES || '0', 10)
  
  // Disable auto-processing if set to 0 or negative
  if (intervalMinutes <= 0) {
    console.log('[Background Worker] Auto-processing is disabled (AUTO_PROCESS_INTERVAL_MINUTES <= 0)')
    return
  }

  if (isWorkerRunning) {
    console.log('[Background Worker] Worker is already running')
    return
  }

  // Cron expression: Run every X minutes
  // Format: "*/X * * * *" means "every X minutes"
  const cronExpression = `*/${intervalMinutes} * * * *`

  console.log(`[Background Worker] Starting automatic email processing (every ${intervalMinutes} minutes)`)

  cronJob = cron.schedule(
    cronExpression,
    async () => {
      console.log('[Background Worker] Running scheduled email check...')
      try {
        const result = await processEmailsForAllUsers()
        if (result.totalProcessed > 0) {
          console.log(`[Background Worker] Processed ${result.totalProcessed} emails for ${result.users} user(s)`)
        } else {
          console.log('[Background Worker] No new emails to process')
        }
      } catch (error) {
        console.error('[Background Worker] Error in scheduled processing:', error)
      }
    },
    {
      timezone: 'UTC',
    }
  )

  isWorkerRunning = true
  console.log('[Background Worker] Background worker started successfully')
}

/**
 * Stop the background worker
 */
export function stopBackgroundWorker() {
  if (cronJob) {
    cronJob.stop()
    cronJob = null
    isWorkerRunning = false
    console.log('[Background Worker] Background worker stopped')
  }
}

/**
 * Get worker status
 */
export function getWorkerStatus() {
  return {
    isRunning: isWorkerRunning,
    intervalMinutes: parseInt(process.env.AUTO_PROCESS_INTERVAL_MINUTES || '15', 10),
  }
}

