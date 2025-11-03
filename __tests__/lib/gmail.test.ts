import {
  getGmailClient,
  parseEmailContent,
  archiveEmail,
  deleteEmail,
} from '@/lib/gmail'

describe('Gmail Integration', () => {
  describe('parseEmailContent', () => {
    it('should parse email content correctly', () => {
      const mockMessage = {
        id: 'test-id',
        snippet: 'Test snippet',
        payload: {
          headers: [
            { name: 'Subject', value: 'Test Subject' },
            { name: 'From', value: 'test@example.com' },
            { name: 'Date', value: 'Mon, 1 Jan 2024 00:00:00 +0000' },
          ],
          body: {
            data: Buffer.from('Test body content').toString('base64'),
          },
        },
      }

      const result = parseEmailContent(mockMessage)

      expect(result.gmailId).toBe('test-id')
      expect(result.subject).toBe('Test Subject')
      expect(result.sender).toBe('test@example.com')
      expect(result.snippet).toBe('Test snippet')
      expect(result.bodyText).toContain('Test body content')
    })

    it('should handle multipart messages', () => {
      const mockMessage = {
        id: 'test-id',
        snippet: 'Test snippet',
        payload: {
          headers: [
            { name: 'Subject', value: 'Test Subject' },
            { name: 'From', value: 'test@example.com' },
            { name: 'Date', value: 'Mon, 1 Jan 2024 00:00:00 +0000' },
          ],
          parts: [
            {
              mimeType: 'text/plain',
              body: {
                data: Buffer.from('Plain text body').toString('base64'),
              },
            },
          ],
        },
      }

      const result = parseEmailContent(mockMessage)
      expect(result.bodyText).toContain('Plain text body')
    })

    it('should limit snippet length', () => {
      const longSnippet = 'a'.repeat(300)
      const mockMessage = {
        id: 'test-id',
        snippet: longSnippet,
        payload: {
          headers: [],
          body: {},
        },
      }

      const result = parseEmailContent(mockMessage)
      expect(result.snippet.length).toBeLessThanOrEqual(200)
    })
  })

  describe('getGmailClient', () => {
    it('should return Gmail client with access token', () => {
      const client = getGmailClient('test-token')
      expect(client).toBeDefined()
    })
  })
})







