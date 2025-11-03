/**
 * Email processor functions
 * Can be used by API routes or background workers
 * 
 * Includes deduplication to prevent concurrent processing from webhooks and cron jobs
 */

import { prisma } from './db'
import {
  fetchNewEmails,
  parseEmailContent,
} from './gmail'
import { categorizeEmail, summarizeEmail } from './openai'

// In-memory cache to track emails being processed across concurrent requests
// Key: gmailId, Value: timestamp of when processing started
// Exported so it can be shared with other processors (e.g., webhook processor)
export const processingCache = new Map<string, number>()

// Clean up stale entries older than 5 minutes (in case of crashes)
const CACHE_CLEANUP_INTERVAL = 5 * 60 * 1000 // 5 minutes
setInterval(() => {
  const now = Date.now()
  for (const [gmailId, timestamp] of processingCache.entries()) {
    if (now - timestamp > CACHE_CLEANUP_INTERVAL) {
      processingCache.delete(gmailId)
    }
  }
}, CACHE_CLEANUP_INTERVAL)

/**
 * Process emails for a specific user
 * This function can be called from API routes or background workers
 */
export async function processEmailsForUser(userId: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        categories: true,
      },
    })

    if (!user) {
      console.log(`User ${userId} not found`)
      return { processed: 0, error: 'User not found' }
    }

    if (!user.accessToken) {
      console.log(`User ${userId} has no Gmail access token`)
      return { processed: 0, error: 'Gmail not connected' }
    }

    // Get updated user data (in case token was refreshed)
    const updatedUser = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        categories: true,
      },
    })
    
    if (!updatedUser) {
      return { processed: 0, error: 'User not found' }
    }

    // Target: Process exactly this many unprocessed emails (user-specific batch size)
    const targetProcessCount = updatedUser.maxEmailsToProcess || 50
    console.log(`[Auto-process] User ${updatedUser.email}: Target to process ${targetProcessCount} unprocessed emails (batch size: ${targetProcessCount})`)
    
    // Fetch emails in batches until we've processed the target number
    let processedCount = 0
    let pageToken: string | undefined = undefined
    const batchSize = Math.max(targetProcessCount, 50) // Fetch at least as many as target, or 50 minimum
    const maxBatches = 5 // Safety limit: don't fetch more than 5 batches
    let batchesFetched = 0
    const processedGmailIds = new Set<string>() // Track processed emails in this session to avoid duplicates

    while (processedCount < targetProcessCount && batchesFetched < maxBatches) {
      batchesFetched++
      
      // Fetch a batch of emails
      const batchResult = await fetchNewEmails(
        updatedUser.accessToken!,
        batchSize,
        updatedUser.id,
        updatedUser.refreshToken,
        pageToken
      )
      
      const batchMessages = batchResult.messages
      pageToken = batchResult.nextPageToken
      
      if (batchMessages.length === 0) {
        console.log(`[Auto-process] No more emails to fetch (batch ${batchesFetched})`)
        break
      }
      
      console.log(`[Auto-process] Batch ${batchesFetched}: Fetched ${batchMessages.length} emails from Gmail (${processedCount}/${targetProcessCount} processed so far)`)

      // Process each email in the batch
      for (const message of batchMessages) {
        // Stop if we've reached the target
        if (processedCount >= targetProcessCount) {
          console.log(`[Auto-process] Reached target of ${targetProcessCount} processed emails`)
          break
        }
        
        try {
          const parsedEmail = parseEmailContent(message)
          const gmailId = parsedEmail.gmailId

          // Skip if we already processed this email in this session (duplicate check)
          if (processedGmailIds.has(gmailId)) {
            continue
          }

          // DEDUPLICATION: Check if email is already being processed or exists in database
          // Step 1: Check in-memory cache (for concurrent processing prevention)
          const cacheEntry = processingCache.get(gmailId)
          if (cacheEntry) {
            console.log(`[Auto-process] Email ${gmailId} is already being processed by another thread, skipping`)
            continue
          }

          // Step 2: Check database for existing email
          const existingEmail = await prisma.email.findUnique({
            where: { gmailId },
          })

          if (existingEmail) {
            console.log(`[Auto-process] Email ${gmailId} already in database, skipping`)
            continue
          }
          
          // Step 3: Mark as being processed (in-memory + session tracking)
          processingCache.set(gmailId, Date.now())
          processedGmailIds.add(gmailId)

          // Categorize and summarize using AI
          const categories = updatedUser.categories
          console.log(`[Auto-process] Processing email: "${parsedEmail.subject}" (has ${categories.length} categories)`)
          
          let categoryResult = null
          let summary = null
          
          try {
            // Try categorization and summarization with timeout
            console.log(`[AI Processing] Starting AI processing for "${parsedEmail.subject}"...`)
            
            // Create promises with individual timeouts
            const categoryPromise = categories.length > 0
              ? categorizeEmail(parsedEmail, categories)
                  .catch(err => {
                    console.error(`[AI Categorization] Error for "${parsedEmail.subject}":`, err)
                    return null
                  })
              : Promise.resolve(null)
            
            const summaryPromise = summarizeEmail(parsedEmail)
              .catch(err => {
                console.error(`[AI Summarization] Error for "${parsedEmail.subject}":`, err)
                return null
              })
            
            // Wrap with timeout (45 seconds each to total ~90s max, but usually much faster)
            const withTimeout = <T>(promise: Promise<T>, timeoutMs: number, name: string): Promise<T | null> => {
              return Promise.race([
                promise,
                new Promise<T | null>((resolve) => {
                  setTimeout(() => {
                    console.warn(`[AI Processing] ${name} timeout after ${timeoutMs}ms for "${parsedEmail.subject}"`)
                    resolve(null)
                  }, timeoutMs)
                }),
              ])
            }
            
            // Process both in parallel with timeouts
            const [catResult, sumResult] = await Promise.all([
              withTimeout(categoryPromise, 45000, 'Categorization'),
              withTimeout(summaryPromise, 45000, 'Summarization'),
            ])
            
            categoryResult = catResult
            summary = sumResult
            
            console.log(`[AI Processing] Completed for "${parsedEmail.subject}" (category: ${categoryResult ? 'yes' : 'no'}, summary: ${summary ? 'yes' : 'no'})`)
          } catch (error) {
            console.error(`[AI Processing] Unexpected error for "${parsedEmail.subject}":`, error)
            // Continue without AI results - still save email
            categoryResult = null
            summary = null
          }

          // Log categorization result for debugging
          if (categoryResult) {
            const categoryName = categories.find(c => c.id === categoryResult.categoryId)?.name || 'Unknown'
            console.log(`[AI Categorization] ✓ Email "${parsedEmail.subject}" → Category: ${categoryName}`)
          } else if (categories.length > 0) {
            console.log(`[AI Categorization] ✗ Email "${parsedEmail.subject}" → No category match (uncategorized)`)
          } else {
            console.log(`[AI Categorization] ⚠ Email "${parsedEmail.subject}" → No categories defined yet`)
          }

          // IMPORTANT: Store email in database even if AI processing failed/timed out
          // This ensures emails are always imported, even without AI categorization
          try {
            const emailData = {
              gmailId,
              subject: parsedEmail.subject,
              sender: parsedEmail.sender,
              snippet: parsedEmail.snippet,
              bodyText: parsedEmail.bodyText || null,
              summary: summary || null,
              categoryId: categoryResult?.categoryId || null, // AI-assigned category (or null)
              userId: updatedUser.id,
              receivedAt: parsedEmail.receivedAt,
              status: 'processed' as const,
            }

            await prisma.email.create({ data: emailData })

            processedCount++
            const categoryInfo = categoryResult 
              ? ` → Categorized as: ${categories.find(c => c.id === categoryResult.categoryId)?.name || 'Unknown'}`
              : categories.length > 0 ? ' → Uncategorized' : ''
            console.log(`[Auto-process] ✓ IMPORTED email: "${parsedEmail.subject}"${categoryInfo} (${processedCount}/${targetProcessCount})`)
            
            // Remove from processing cache after successful save
            processingCache.delete(gmailId)
          } catch (dbError: any) {
            // Remove from cache on error so it can be retried later
            processingCache.delete(gmailId)
            
            if (dbError.code === 'P2002') {
              // Unique constraint violation - email already exists (race condition)
              console.log(`[Auto-process] Email "${parsedEmail.subject}" already exists in database (race condition), skipping`)
            } else {
              console.error(`[Auto-process] Database error for "${parsedEmail.subject}":`, dbError)
              throw dbError
            }
          }
      } catch (error) {
        console.error('[Auto-process] Error processing individual email:', error)
        // Remove from processing cache on error so it can be retried later
        const parsedEmail = parseEmailContent(message)
        processingCache.delete(parsedEmail.gmailId)
        // Continue processing other emails
      }
      }
      
      // If we've reached the target or there's no next page, stop fetching
      if (processedCount >= targetProcessCount || !pageToken) {
        if (processedCount >= targetProcessCount) {
          console.log(`[Auto-process] Reached target of ${targetProcessCount} processed emails`)
        } else if (!pageToken) {
          console.log(`[Auto-process] No more pages to fetch`)
        }
        break
      }
    }

    console.log(`[Auto-process] Completed: Processed ${processedCount} out of ${targetProcessCount} target email(s)`)
    
    return {
      processed: processedCount,
      message: processedCount > 0
        ? `Successfully processed ${processedCount} unprocessed email(s) (target: ${targetProcessCount})`
        : `No new unprocessed emails found (checked ${batchesFetched} batch${batchesFetched !== 1 ? 'es' : ''})`,
    }
  } catch (error) {
    console.error(`[Auto-process] Error processing emails for user ${userId}:`, error)
    return {
      processed: 0,
      error: 'Failed to process emails',
    }
  }
}

/**
 * Process emails for all users with Gmail access AND auto-processing enabled
 */
export async function processEmailsForAllUsers() {
  try {
    // Get all users with access tokens AND autoProcessing enabled
    const users = await prisma.user.findMany({
      where: {
        accessToken: {
          not: null,
        },
        autoProcessing: true, // Only process users who have auto-processing enabled
      },
      select: {
        id: true,
        email: true,
      },
    })

    if (users.length === 0) {
      console.log('[Auto-process] No users with Gmail access and auto-processing enabled')
      return { totalProcessed: 0, users: 0 }
    }

    console.log(`[Auto-process] Processing emails for ${users.length} user(s) with auto-processing enabled`)

    let totalProcessed = 0

    // Process emails for each user
    for (const user of users) {
      try {
        const result = await processEmailsForUser(user.id)
        if (result.processed) {
          totalProcessed += result.processed
          console.log(`[Auto-process] User ${user.email}: Processed ${result.processed} emails`)
        }
      } catch (error) {
        console.error(`[Auto-process] Error processing for user ${user.email}:`, error)
      }
    }

    return {
      totalProcessed,
      users: users.length,
    }
  } catch (error) {
    console.error('[Auto-process] Error processing emails for all users:', error)
    return { totalProcessed: 0, users: 0, error: 'Failed to process' }
  }
}

