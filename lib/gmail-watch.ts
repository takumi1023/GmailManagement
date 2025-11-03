/**
 * Gmail Watch API for real-time email notifications
 * This allows instant processing when new emails arrive
 */

import { google } from 'googleapis'

/**
 * Set up Gmail Watch for real-time notifications
 * Note: Gmail Watch requires a Pub/Sub topic (for production) or polling (for local)
 */
async function getGmailClient(accessToken: string) {
  const oauth2Client = new google.auth.OAuth2()
  oauth2Client.setCredentials({ access_token: accessToken })
  return oauth2Client
}

/**
 * Set up Gmail Watch for real-time notifications
 * Note: Gmail Watch requires a Pub/Sub topic (for production) or polling (for local)
 */
export async function setupGmailWatch(
  accessToken: string,
  topicName?: string // Optional: Google Cloud Pub/Sub topic
) {
  const auth = await getGmailClient(accessToken)
  const gmail = google.gmail({ version: 'v1', auth })
  
  try {
    // For local development, we'll use polling instead
    // For production with Pub/Sub, uncomment this:
    /*
    const response = await gmail.users.watch({
      userId: 'me',
      requestBody: {
        topicName: topicName || process.env.GMAIL_PUBSUB_TOPIC,
        labelIds: ['INBOX'],
      },
    })
    
    return {
      success: true,
      expiration: response.data.expiration,
      historyId: response.data.historyId,
    }
    */
    
    // For local: return success but use polling
    return {
      success: true,
      method: 'polling', // Using fast polling for local
    }
  } catch (error) {
    console.error('Error setting up Gmail Watch:', error)
    return {
      success: false,
      error: String(error),
    }
  }
}

/**
 * Check for new emails (fast polling method)
 * Returns the count of new emails
 * Uses a simple approach: check recent messages and compare with database
 */
export async function checkForNewEmails(
  accessToken: string,
  lastCheckedHistoryId?: string,
  userId?: string,
  refreshToken?: string | null
): Promise<{ newEmails: number; historyId?: string }> {
  let currentToken = accessToken
  
  const makeGmailRequest = async (token: string) => {
    const auth = await getGmailClient(token)
    return google.gmail({ version: 'v1', auth })
  }
  
  let gmail = await makeGmailRequest(currentToken)
  
  try {
    // Get profile to get current history ID
    const profile = await gmail.users.getProfile({ userId: 'me' })
    const currentHistoryId = profile.data.historyId

    // Use history API to detect new messages if we have a previous history ID
    if (lastCheckedHistoryId && currentHistoryId && typeof currentHistoryId === 'string') {
      try {
        const history = await gmail.users.history.list({
          userId: 'me',
          startHistoryId: lastCheckedHistoryId,
          historyTypes: ['messageAdded'],
          labelId: 'INBOX',
        })
        
        if (history.data.history && history.data.history.length > 0) {
          const newMessages = history.data.history.flatMap((h: any) => h.messagesAdded || [])
          return {
            newEmails: newMessages.length,
            historyId: currentHistoryId,
          }
        }
        
        // No new messages in history
        return {
          newEmails: 0,
          historyId: currentHistoryId,
        }
      } catch (historyError: any) {
        // If history ID is too old, fall back to simple message check
        if (historyError?.status === 404 || historyError?.code === 404) {
          console.log('[Gmail Watch] History ID not found, checking recent messages')
        }
      }
    }
    
    // Fallback: check recent messages - we can't know exact count without checking database
    // So we return a positive value if there are messages, and the processor will filter duplicates
    const messages = await gmail.users.messages.list({
      userId: 'me',
      maxResults: 1, // Just check if there's at least one message
      q: 'in:inbox -is:archived',
    })
    
    // Return 1 if there are any messages (processor will check database for duplicates)
    // The actual count will be determined by the processor
    return {
      newEmails: messages.data.messages && messages.data.messages.length > 0 ? 1 : 0,
      historyId: typeof currentHistoryId === 'string' ? currentHistoryId : undefined,
    }
  } catch (error: any) {
    // Check if it's an authentication error (401) and refresh token is available
    if ((error?.code === 401 || error?.status === 401) && userId && refreshToken) {
      console.log('[Gmail Watch] Access token expired, attempting refresh...')
      
      // Try to refresh the token
      const { refreshAccessToken } = await import('./oauth-refresh')
      const refreshed = await refreshAccessToken(userId, accessToken, refreshToken)
      
      if (refreshed && refreshed.accessToken !== accessToken) {
        // Retry with new token
        console.log('[Gmail Watch] Retrying with refreshed token...')
        return checkForNewEmails(refreshed.accessToken, lastCheckedHistoryId, userId, refreshed.refreshToken)
      }
    }
    
    console.error('Error checking for new emails:', error)
    return { newEmails: 0 }
  }
}

