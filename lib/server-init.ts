/**
 * Server initialization
 * This ensures background workers start when the server starts
 */

let workerInitialized = false

/**
 * Initialize background worker
 * Called when server starts
 */
export function initializeBackgroundWorker() {
  // Only initialize once
  if (workerInitialized) {
    return
  }

  // Only run on server side
  if (typeof window === 'undefined') {
    const intervalMinutes = parseInt(process.env.AUTO_PROCESS_INTERVAL_MINUTES || '15', 10)
    
    if (intervalMinutes > 0) {
      console.log('[Server Init] Starting background email processor...')
      
      // Import and start background worker
      import('./background-worker').then(({ startBackgroundWorker }) => {
        startBackgroundWorker()
        workerInitialized = true
      }).catch((error) => {
        console.error('[Server Init] Failed to start background worker:', error)
      })
    } else {
      console.log('[Server Init] Auto-processing is disabled (AUTO_PROCESS_INTERVAL_MINUTES = 0)')
      workerInitialized = true
    }
  }
}

// Auto-initialize when this module is imported (server-side only)
if (typeof window === 'undefined') {
  // Use setTimeout to ensure server is fully ready
  setTimeout(() => {
    initializeBackgroundWorker()
  }, 2000) // Wait 2 seconds after server start
}

