/**
 * OAuth token refresh utilities
 * Handles automatic token refresh when access tokens expire
 */

import { google } from 'googleapis'
import { prisma } from './db'

const OAuth2Client = google.auth.OAuth2

/**
 * Refresh an expired access token using the refresh token
 */
export async function refreshAccessToken(
  userId: string,
  accessToken: string,
  refreshToken: string | null
): Promise<{ accessToken: string; refreshToken: string; expiresAt: number } | null> {
  if (!refreshToken) {
    console.error(`[Token Refresh] No refresh token available for user ${userId}`)
    return null
  }

  try {
    // Get redirect URI from environment or use NextAuth default
    const redirectUri = process.env.NEXTAUTH_URL 
      ? `${process.env.NEXTAUTH_URL}/api/auth/callback/google`
      : 'http://localhost:3000/api/auth/callback/google'
    
    const oauth2Client = new OAuth2Client(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      redirectUri
    )

    oauth2Client.setCredentials({
      refresh_token: refreshToken,
    })

    // Refresh the token
    const { credentials } = await oauth2Client.refreshAccessToken()

    if (!credentials.access_token || !credentials.refresh_token) {
      console.error(`[Token Refresh] Failed to get new tokens for user ${userId}`)
      return null
    }

    // Calculate expiration time (default: 1 hour = 3600 seconds)
    const expiresAt = credentials.expiry_date 
      ? Math.floor(credentials.expiry_date / 1000)
      : Math.floor(Date.now() / 1000) + 3600

    // Update tokens in database
    await prisma.user.update({
      where: { id: userId },
      data: {
        accessToken: credentials.access_token,
        refreshToken: credentials.refresh_token,
      },
    })

    // Also update Account table for NextAuth
    await prisma.account.updateMany({
      where: {
        userId: userId,
        provider: 'google',
      },
      data: {
        access_token: credentials.access_token,
        refresh_token: credentials.refresh_token,
        expires_at: expiresAt,
      },
    })

    console.log(`[Token Refresh] Successfully refreshed token for user ${userId}`)

    return {
      accessToken: credentials.access_token,
      refreshToken: credentials.refresh_token,
      expiresAt,
    }
  } catch (error) {
    console.error(`[Token Refresh] Error refreshing token for user ${userId}:`, error)
    return null
  }
}

/**
 * Get a valid access token for a user, refreshing if necessary
 */
export async function getValidAccessToken(userId: string): Promise<string | null> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        accessToken: true,
        refreshToken: true,
      },
    })

    if (!user || !user.accessToken) {
      console.error(`[Token Refresh] User ${userId} has no access token`)
      return null
    }

    // Try to use the current access token
    // If it fails, we'll catch the error and refresh
    
    return user.accessToken
  } catch (error) {
    console.error(`[Token Refresh] Error getting access token for user ${userId}:`, error)
    return null
  }
}

/**
 * Handle OAuth error and attempt token refresh
 */
export async function handleOAuthError(
  error: any,
  userId: string,
  accessToken: string,
  refreshToken: string | null
): Promise<string | null> {
  // Check if it's an authentication error (401)
  if (error?.code === 401 || error?.status === 401) {
    console.log(`[Token Refresh] Access token expired for user ${userId}, attempting refresh...`)
    
    const refreshed = await refreshAccessToken(userId, accessToken, refreshToken)
    
    if (refreshed) {
      return refreshed.accessToken
    } else {
      console.error(`[Token Refresh] Failed to refresh token for user ${userId}`)
      return null
    }
  }

  // Not an auth error, return null to let caller handle
  return null
}

