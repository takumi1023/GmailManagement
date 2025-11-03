import { google } from 'googleapis'

/**
 * Initialize Gmail API client with user's access token
 */
export function getGmailClient(accessToken: string) {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.NEXTAUTH_URL
  )
  oauth2Client.setCredentials({ access_token: accessToken })
  
  return google.gmail({ version: 'v1', auth: oauth2Client })
}

/**
 * Fetch new emails from Gmail inbox with automatic token refresh
 * @returns Object with messages array and nextPageToken for pagination
 */
export async function fetchNewEmails(
  accessToken: string,
  maxResults: number = 50,
  userId?: string,
  refreshToken?: string | null,
  pageToken?: string
): Promise<{ messages: any[]; nextPageToken?: string }> {
  let currentToken = accessToken
  
  try {
    const gmail = getGmailClient(currentToken)
    
    // Get list of message IDs
    const response = await gmail.users.messages.list({
      userId: 'me',
      maxResults,
      pageToken: pageToken,
      q: 'in:inbox -is:archived', // Only fetch unarchived inbox emails
    })

    if (!response.data.messages || response.data.messages.length === 0) {
      return { messages: [], nextPageToken: response.data.nextPageToken || undefined }
    }

    // Fetch detailed information for each message
    const messages = await Promise.all(
      response.data.messages.map(async (message) => {
        const details = await gmail.users.messages.get({
          userId: 'me',
          id: message.id!,
          format: 'full',
        })
        
        return details.data
      })
    )

    return {
      messages,
      nextPageToken: response.data.nextPageToken || undefined,
    }
  } catch (error: any) {
    // Check if it's an authentication error (401)
    if ((error?.code === 401 || error?.status === 401) && userId && refreshToken) {
      console.log('[Gmail] Access token expired, attempting refresh...')
      
      // Try to refresh the token
      const { refreshAccessToken } = await import('./oauth-refresh')
      const refreshed = await refreshAccessToken(userId, accessToken, refreshToken)
      
      if (refreshed && refreshed.accessToken !== accessToken) {
        // Retry with new token
        console.log('[Gmail] Retrying with refreshed token...')
        return fetchNewEmails(refreshed.accessToken, maxResults, userId, refreshed.refreshToken, pageToken)
      }
    }
    
    console.error('Error fetching emails from Gmail:', error)
    throw error
  }
}

/**
 * Extract email details from Gmail message format
 */
export function parseEmailContent(message: any) {
  const headers = message.payload?.headers || []
  
  const getHeader = (name: string) => 
    headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || ''

  const subject = getHeader('subject')
  const from = getHeader('from')
  const date = getHeader('date')
  
  // Extract snippet (preview text)
  const snippet = message.snippet || ''
  
  // Extract full body text
  let bodyText = ''
  if (message.payload?.body?.data) {
    bodyText = Buffer.from(message.payload.body.data, 'base64').toString('utf-8')
  } else if (message.payload?.parts) {
    // Handle multipart messages
    const textPart = message.payload.parts.find((part: any) => 
      part.mimeType === 'text/plain' || part.mimeType === 'text/html'
    )
    if (textPart?.body?.data) {
      bodyText = Buffer.from(textPart.body.data, 'base64').toString('utf-8')
    }
  }

  return {
    gmailId: message.id,
    subject,
    sender: from,
    snippet: snippet.substring(0, 200), // Limit snippet length
    bodyText: bodyText.substring(0, 5000), // Limit body length for AI processing
    receivedAt: date ? new Date(date) : new Date(),
  }
}

/**
 * Archive an email in Gmail (remove INBOX label)
 * @param accessToken - Gmail access token
 * @param messageId - Gmail message ID to archive
 * @param userId - Optional user ID for token refresh
 * @param refreshToken - Optional refresh token for token refresh
 */
export async function archiveEmail(
  accessToken: string,
  messageId: string,
  userId?: string,
  refreshToken?: string | null
): Promise<boolean> {
  try {
    const gmail = getGmailClient(accessToken)
    
    await gmail.users.messages.modify({
      userId: 'me',
      id: messageId,
      requestBody: {
        removeLabelIds: ['INBOX'],
        addLabelIds: [],
      },
    })
    return true
  } catch (error: any) {
    // Handle token refresh if needed
    if ((error?.code === 401 || error?.status === 401) && userId && refreshToken) {
      console.log('[Gmail Archive] Access token expired, attempting refresh...')
      
      const { refreshAccessToken } = await import('./oauth-refresh')
      const refreshed = await refreshAccessToken(userId, accessToken, refreshToken)
      
      if (refreshed) {
        // Retry with new token
        const gmail = getGmailClient(refreshed.accessToken)
        await gmail.users.messages.modify({
          userId: 'me',
          id: messageId,
          requestBody: {
            removeLabelIds: ['INBOX'],
            addLabelIds: [],
          },
        })
        return true
      }
    }
    
    console.error('Error archiving email:', error)
    return false
  }
}

/**
 * Delete an email in Gmail
 */
export async function deleteEmail(accessToken: string, messageId: string) {
  const gmail = getGmailClient(accessToken)
  
  try {
    await gmail.users.messages.delete({
      userId: 'me',
      id: messageId,
    })
    return true
  } catch (error) {
    console.error('Error deleting email:', error)
    return false
  }
}

/**
 * Batch archive multiple emails
 */
export async function batchArchiveEmails(accessToken: string, messageIds: string[]) {
  const results = await Promise.allSettled(
    messageIds.map(id => archiveEmail(accessToken, id))
  )
  
  const successful = results.filter(r => r.status === 'fulfilled').length
  return { successful, total: messageIds.length }
}

/**
 * Batch delete multiple emails
 */
export async function batchDeleteEmails(accessToken: string, messageIds: string[]) {
  const results = await Promise.allSettled(
    messageIds.map(id => deleteEmail(accessToken, id))
  )
  
  const successful = results.filter(r => r.status === 'fulfilled').length
  return { successful, total: messageIds.length }
}

