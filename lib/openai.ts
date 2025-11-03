// Using Ollama local LLM instead of OpenAI
// Make sure Ollama is running: ollama serve
// Default model: llama3 (can be changed via OLLAMA_MODEL env var)

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434'
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3'

interface CategoryInfo {
  id: string
  name: string
  description: string
}

interface EmailContent {
  subject: string
  sender: string
  snippet: string
  bodyText: string
}

/**
 * Call Ollama API
 */
async function callOllama(
  systemPrompt: string,
  userPrompt: string,
  options: {
    temperature?: number
    maxTokens?: number
    format?: 'json' | 'text'
  } = {}
): Promise<string | null> {
  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [
          {
            role: 'system',
            content: systemPrompt,
          },
          {
            role: 'user',
            content: userPrompt,
          },
        ],
        stream: false,
        options: {
          temperature: options.temperature ?? 0.3,
          num_predict: options.maxTokens,
        },
        format: options.format === 'json' ? 'json' : undefined,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('Ollama API error:', response.status, errorText)
      throw new Error(`Ollama API error: ${response.status}`)
    }

    const data = await response.json()
    return data.message?.content?.trim() || null
  } catch (error) {
    console.error('Error calling Ollama:', error)
    throw error
  }
}

/**
 * Categorize an email using Ollama
 */
export async function categorizeEmail(
  email: EmailContent,
  categories: CategoryInfo[]
): Promise<{ categoryId: string; reasoning: string } | null> {
  if (!categories.length) return null

  try {
    const categoryDescriptions = categories
      .map(cat => `${cat.name}: ${cat.description}`)
      .join('\n')

    const userPrompt = `You are an email categorization assistant. Given the following email and categories, choose the most suitable category.

Email:
Subject: ${email.subject}
From: ${email.sender}
Content: ${email.bodyText || email.snippet}

Categories:
${categoryDescriptions}

Respond with ONLY a JSON object in this exact format:
{
  "categoryName": "exact_category_name",
  "reasoning": "brief explanation of why this category was chosen (1-2 sentences)"
}`

    const systemPrompt =
      'You are an AI assistant that categorizes emails accurately. Always respond with valid JSON only. Your response must be a valid JSON object with "categoryName" and "reasoning" fields.'

    const content = await callOllama(systemPrompt, userPrompt, {
      temperature: 0.3,
      format: 'json',
    })

    if (!content) return null

    // Try to parse JSON - Ollama might add markdown code blocks
    let jsonContent = content.trim()
    if (jsonContent.startsWith('```')) {
      // Remove markdown code blocks if present
      jsonContent = jsonContent.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    }

    const result = JSON.parse(jsonContent)
    const category = categories.find(cat => cat.name === result.categoryName)

    if (!category) return null

    return {
      categoryId: category.id,
      reasoning: result.reasoning || 'Categorized based on content analysis.',
    }
  } catch (error) {
    console.error('Error categorizing email:', error)
    return null
  }
}

/**
 * Summarize an email using Ollama
 */
export async function summarizeEmail(email: EmailContent): Promise<string | null> {
  try {
    const userPrompt = `Summarize this email in ONE concise sentence focusing on its key topic and purpose.

Email:
Subject: ${email.subject}
From: ${email.sender}
Content: ${email.bodyText || email.snippet}

Summary:`

    const systemPrompt = 'You are an AI assistant that creates concise email summaries. Respond with only one sentence.'

    const summary = await callOllama(systemPrompt, userPrompt, {
      temperature: 0.3,
      maxTokens: 100,
    })

    return summary || null
  } catch (error) {
    console.error('Error summarizing email:', error)
    return null
  }
}

/**
 * Find unsubscribe link in email content using Ollama
 */
export async function findUnsubscribeLink(emailContent: string): Promise<string | null> {
  try {
    const userPrompt = `Extract the unsubscribe URL from the following email content. Look for common patterns like "unsubscribe", "opt-out", "manage preferences", etc.

Email Content:
${emailContent.substring(0, 5000)}${emailContent.length > 5000 ? '...' : ''}

If you find an unsubscribe link, respond with ONLY the URL (including http:// or https://). If no unsubscribe link is found, respond with "null".`

    const systemPrompt =
      'You are an AI assistant that extracts unsubscribe links from emails. Return only the URL or null. Do not include any explanation.'

    const result = await callOllama(systemPrompt, userPrompt, {
      temperature: 0.1,
    })

    if (!result) return null

    const trimmedResult = result.trim().toLowerCase()

    // Validate that it's actually a URL
    if (trimmedResult && trimmedResult.startsWith('http')) {
      return trimmedResult
    }

    return null
  } catch (error) {
    console.error('Error finding unsubscribe link:', error)
    return null
  }
}

/**
 * Process multiple emails with categorization and summarization
 */
export async function processEmailsBatch(
  emails: EmailContent[],
  categories: CategoryInfo[]
) {
  const results = await Promise.all(
    emails.map(async (email) => {
      const [category, summary] = await Promise.all([
        categories.length > 0 ? categorizeEmail(email, categories) : Promise.resolve(null),
        summarizeEmail(email),
      ])

      return {
        email,
        category,
        summary,
      }
    })
  )

  return results
}
