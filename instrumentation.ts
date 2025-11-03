/**
 * Next.js Instrumentation Hook
 * This file runs when the server starts, allowing us to initialize background workers
 */

export async function register() {
  // Only run on server
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Import and start background worker
    const { startBackgroundWorker } = await import('./lib/background-worker')
    
    // Default: Auto-processing is DISABLED (only manual processing via button)
    // Set AUTO_PROCESS_INTERVAL_MINUTES in .env to enable automatic processing
    const intervalMinutes = parseInt(process.env.AUTO_PROCESS_INTERVAL_MINUTES || '0', 10)
    
    if (intervalMinutes > 0) {
      console.log('[Instrumentation] Starting background email processor...')
      startBackgroundWorker()
    } else {
      console.log('[Instrumentation] Auto-processing is disabled (manual processing only)')
    }
  }
}

