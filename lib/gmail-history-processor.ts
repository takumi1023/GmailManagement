/**
 * Gmail History Processor
 * Processes new emails from Gmail History API
 * Used by webhook to process emails from Pub/Sub notifications
 * 
 * Includes deduplication to prevent concurrent processing from webhooks and cron jobs
 */

import { prisma } from './db'
import { getGmailClient } from './gmail'
import { parseEmailContent } from './gmail'
import { categorizeEmail, summarizeEmail } from './openai'
import { archiveEmail } from './gmail'

// Share the same processing cache as email-processor for cross-process deduplication
// This ensures webhooks and cron jobs don't process the same email simultaneously
import { processingCache } from './email-processor'

interface CategoryInfo {
  id: string
  name: string
  description: string
}

/**
 * Process new emails from a historyId
 * Uses Gmail History API to find new messages and process them
 */
export async function processEmailsFromHistory(
  userId: string,
  accessToken: string,
  refreshToken: string | null,
  historyId: string,
  categories: CategoryInfo[]
): Promise<{ processed: number; errors: number }> {
  let processedCount = 0
  let errorCount = 0
  let currentToken = accessToken

  try {
    // Get user data
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { categories: true },
    })

    if (!user) {
      console.error(`[History Processor] User ${userId} not found`)
      return { processed: 0, errors: 1 }
    }

    // Get Gmail client
    let gmail = getGmailClient(currentToken)

    try {
      // Get previous history ID from user's last processed email (if available)
      // For now, we'll use the provided historyId
      
      // Fetch history changes since historyId
      const historyResponse = await gmail.users.history.list({
        userId: 'me',
        startHistoryId: historyId,
        historyTypes: ['messageAdded'],
        labelId: 'INBOX',
      })

      if (!historyResponse.data.history || historyResponse.data.history.length === 0) {
        console.log(`[History Processor] No new messages in history for user ${userId}`)
        return { processed: 0, errors: 0 }
      }

      // Extract new messages from history
      const newMessages: string[] = []
      historyResponse.data.history.forEach((historyEntry: any) => {
        if (historyEntry.messagesAdded) {
          historyEntry.messagesAdded.forEach((messageAdded: any) => {
            if (messageAdded.message?.id) {
              newMessages.push(messageAdded.message.id)
            }
          })
        }
      })

      console.log(`[History Processor] Found ${newMessages.length} new message(s) for user ${userId}`)

      if (newMessages.length === 0) {
        return { processed: 0, errors: 0 }
      }

      // Fetch and process each new message
      for (const messageId of newMessages) {
        try {
          // Fetch full message details
          const messageResponse = await gmail.users.messages.get({
            userId: 'me',
            id: messageId,
            format: 'full',
          })

          const message = messageResponse.data
          const parsedEmail = parseEmailContent(message)
          const gmailId = parsedEmail.gmailId

          // DEDUPLICATION: Check if email is already being processed or exists in database
          // Step 1: Check in-memory cache (for concurrent processing prevention)
          const cacheEntry = processingCache.get(gmailId)
          if (cacheEntry) {
            console.log(`[History Processor] Email ${gmailId} is already being processed by another thread, skipping`)
            continue
          }

          // Step 2: Check database for existing email
          const existingEmail = await prisma.email.findUnique({
            where: { gmailId },
          })

          if (existingEmail) {
            console.log(`[History Processor] Email ${gmailId} already processed, skipping`)
            continue
          }

          // Step 3: Mark as being processed
          processingCache.set(gmailId, Date.now())

          // Categorize and summarize using AI
          let categoryResult = null
          let summary = null

          try {
            const results = await Promise.allSettled([
              categories.length > 0
                ? categorizeEmail(parsedEmail, categories)
                : Promise.resolve(null),
              summarizeEmail(parsedEmail),
            ])

            categoryResult = results[0].status === 'fulfilled' ? results[0].value : null
            summary = results[1].status === 'fulfilled' ? results[1].value : null

            if (categoryResult) {
              const categoryName = categories.find(c => c.id === categoryResult!.categoryId)?.name || 'Unknown'
              console.log(`[History Processor] Email "${parsedEmail.subject}" → Category: ${categoryName}`)
            }
          } catch (aiError) {
            console.error(`[History Processor] AI processing error for "${parsedEmail.subject}":`, aiError)
            // Continue without category/summary
          }

          // Store email in database
          try {
            await prisma.email.create({
              data: {
                gmailId,
                subject: parsedEmail.subject,
                sender: parsedEmail.sender,
                snippet: parsedEmail.snippet,
                bodyText: parsedEmail.bodyText || null,
                summary: summary || null,
                categoryId: categoryResult?.categoryId || null,
                userId: user.id,
                receivedAt: parsedEmail.receivedAt,
                status: 'processed',
              },
            })

            // Remove from processing cache after successful save
            processingCache.delete(gmailId)
          } catch (dbError: any) {
            // Remove from cache on error so it can be retried later
            processingCache.delete(gmailId)

            if (dbError.code === 'P2002') {
              // Unique constraint violation - email already exists (race condition)
              console.log(`[History Processor] Email "${parsedEmail.subject}" already exists in database (race condition), skipping`)
              continue
            } else {
              console.error(`[History Processor] Database error for "${parsedEmail.subject}":`, dbError)
              throw dbError
            }
          }

          // Archive the email (as per requirements)
          try {
            await archiveEmail(currentToken, messageId, user.id, refreshToken)
            console.log(`[History Processor] Archived email: "${parsedEmail.subject}"`)
          } catch (archiveError) {
            console.error(`[History Processor] Failed to archive email ${messageId}:`, archiveError)
            // Continue even if archiving fails
          }

          processedCount++
          console.log(`[History Processor] ✓ Processed email: "${parsedEmail.subject}"`)
        } catch (messageError) {
          console.error(`[History Processor] Error processing message ${messageId}:`, messageError)
          errorCount++
          // Remove from cache on error so it can be retried later
          try {
            const messageResponse = await gmail.users.messages.get({
              userId: 'me',
              id: messageId,
              format: 'full',
            })
            const parsedEmail = parseEmailContent(messageResponse.data)
            processingCache.delete(parsedEmail.gmailId)
          } catch {
            // Ignore errors when cleaning up cache
          }
          // Continue with other messages
        }
      }

      console.log(`[History Processor] Completed: Processed ${processedCount} out of ${newMessages.length} message(s)`)
      return { processed: processedCount, errors: errorCount }
    } catch (error: any) {
      // Handle token refresh
      if ((error?.code === 401 || error?.status === 401) && refreshToken) {
        console.log('[History Processor] Access token expired, attempting refresh...')
        
        const { refreshAccessToken } = await import('./oauth-refresh')
        const refreshed = await refreshAccessToken(userId, accessToken, refreshToken)
        
        if (refreshed) {
          // Retry with new token
          console.log('[History Processor] Retrying with refreshed token...')
          return processEmailsFromHistory(
            userId,
            refreshed.accessToken,
            refreshed.refreshToken,
            historyId,
            categories
          )
        }
      }

      throw error
    }
  } catch (error) {
    console.error(`[History Processor] Error processing emails for user ${userId}:`, error)
    return { processed: processedCount, errors: errorCount + 1 }
  }
}

