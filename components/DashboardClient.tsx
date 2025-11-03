"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

interface Category {
  id: string
  name: string
  description: string
  createdAt: Date
  _count?: {
    emails: number
  }
}

interface Email {
  id: string
  subject: string
  sender: string
  snippet: string
  summary?: string | null
  bodyText?: string | null
  receivedAt: Date
  category?: {
    name: string
  } | null
}

interface DashboardClientProps {
  user: {
    id: string
    email: string
    name: string | null
  }
  categories: Category[]
  recentEmails: Email[]
  totalEmails: number
  uncategorizedCount: number
  uncategorizedEmails: Array<{
    id: string
    subject: string
    sender: string
    snippet: string
    receivedAt: Date
  }>
  hasGmailAccess: boolean
}

export default function DashboardClient({
  user,
  categories,
  recentEmails,
  totalEmails,
  uncategorizedCount,
  uncategorizedEmails,
  hasGmailAccess,
}: DashboardClientProps) {
  const router = useRouter()
  const [showCreateCategory, setShowCreateCategory] = useState(false)
  const [processingEmails, setProcessingEmails] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [maxEmailsToProcess, setMaxEmailsToProcess] = useState(50)
  const [autoProcessing, setAutoProcessing] = useState(false)
  const [newEmailAlert, setNewEmailAlert] = useState<{ count: number; visible: boolean }>({ count: 0, visible: false })
  const [linkedAccounts, setLinkedAccounts] = useState<Array<{ id: string; provider: string; providerAccountId: string; email?: string }>>([])
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null)
  const [emailViewMode, setEmailViewMode] = useState<'plain' | 'html'>('plain')
  const [uncatPageSize, setUncatPageSize] = useState<number>(50)
  const [recentPageSize, setRecentPageSize] = useState<number>(50)
  const [uncatShown, setUncatShown] = useState<number>(50)
  const [recentShown, setRecentShown] = useState<number>(50)

  const handleCreateCategory = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const name = formData.get("name") as string
    const description = formData.get("description") as string

    try {
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      })

      if (response.ok) {
        router.refresh()
        setShowCreateCategory(false)
        ;(e.target as HTMLFormElement).reset()
      } else {
        alert("Failed to create category")
      }
    } catch (error) {
      console.error("Error creating category:", error)
      alert("Failed to create category")
    }
  }

  const handleProcessEmails = async () => {
    setProcessingEmails(true)
    try {
      const response = await fetch("/api/emails/process", {
        method: "POST",
      })

      if (response.ok) {
        const result = await response.json()
        if (result.processed > 0) {
          // Dismiss the new email alert since we've now processed them
          setNewEmailAlert({ count: 0, visible: false })
          alert(`Processed ${result.processed} new email(s)!`)
          // Force page reload to show updated data immediately
          window.location.reload()
        } else {
          alert(result.message || 'No new emails to process')
        }
      } else {
        const error = await response.json()
        alert(error.error || "Failed to process emails")
      }
    } catch (error) {
      console.error("Error processing emails:", error)
      alert("Failed to process emails")
    } finally {
      setProcessingEmails(false)
    }
  }

  const handleDeleteCategory = async (categoryId: string) => {
    if (!confirm('Delete this category? Emails will remain but be uncategorized.')) return
    try {
      const resp = await fetch(`/api/categories?id=${encodeURIComponent(categoryId)}`, { method: 'DELETE' })
      if (resp.ok) {
        router.refresh()
      } else {
        const err = await resp.json().catch(() => ({}))
        alert(err.error || 'Failed to delete category')
      }
    } catch (e) {
      console.error('Delete category error:', e)
      alert('Failed to delete category')
    }
  }

  // Load user settings on mount
  useEffect(() => {
    if (hasGmailAccess) {
      fetch('/api/settings')
        .then(res => res.json())
        .then(data => {
          if (data.maxEmailsToProcess !== undefined) {
            setMaxEmailsToProcess(data.maxEmailsToProcess)
          }
          if (data.autoProcessing !== undefined) {
            setAutoProcessing(data.autoProcessing)
          }
        })
        .catch(err => console.error('Error loading settings:', err))
    }
  }, [hasGmailAccess])

  // Load linked accounts on mount
  useEffect(() => {
    fetch('/api/auth/accounts')
      .then(res => res.ok ? res.json() : Promise.reject())
      .then(data => {
        if (Array.isArray(data.accounts)) {
          setLinkedAccounts(data.accounts)
        }
      })
      .catch(() => {})
  }, [])

  // Load and persist page sizes
  useEffect(() => {
    try {
      const u = parseInt(localStorage.getItem('uncategorizedPageSize') || '50', 10)
      const r = parseInt(localStorage.getItem('recentPageSize') || '50', 10)
      setUncatPageSize(isNaN(u) ? 50 : u)
      setRecentPageSize(isNaN(r) ? 50 : r)
      setUncatShown(isNaN(u) ? 50 : u)
      setRecentShown(isNaN(r) ? 50 : r)
    } catch {}
  }, [])

  useEffect(() => {
    try { localStorage.setItem('uncategorizedPageSize', String(uncatPageSize)) } catch {}
  }, [uncatPageSize])
  useEffect(() => {
    try { localStorage.setItem('recentPageSize', String(recentPageSize)) } catch {}
  }, [recentPageSize])

  const handleConnectAnotherGmail = () => {
    // Initiate Google OAuth with account chooser
    window.location.href = '/api/auth/signin/google?prompt=select_account%20consent&callbackUrl=/dashboard'
  }

  const stripHtml = (html: string) => {
    try {
      const tmp = document.createElement('div')
      tmp.innerHTML = html || ''
      return tmp.textContent || tmp.innerText || ''
    } catch {
      return html
    }
  }

  // Real-time email detection and automatic processing
  // Uses Pub/Sub push notifications if configured, otherwise falls back to polling every 30 seconds
  // Only processes automatically if autoProcessing is enabled
  useEffect(() => {
    if (!hasGmailAccess) return
    if (!autoProcessing) {
      console.log('[Frontend] Auto-processing is disabled - skipping automatic email processing')
      return
    }

    // Check if Pub/Sub is configured (if so, polling is not needed - webhook handles it)
    const checkPubSubStatus = async () => {
      try {
        const response = await fetch('/api/gmail/watch')
        const data = await response.json()
        if (data.topicConfigured) {
          console.log('[Frontend] Pub/Sub push notifications enabled - polling disabled')
          return true // Pub/Sub is active, don't poll
        }
      } catch (error) {
        console.log('[Frontend] Could not check Pub/Sub status, using polling fallback')
      }
      return false // Fall back to polling
    }

    let processingInProgress = false
    let usePolling = true

    const checkAndProcessNewEmails = async () => {
      // Don't start new check if previous one is still running
      if (processingInProgress) {
        console.log('[Frontend] Previous email processing still in progress, skipping check')
        return
      }

      // Double-check autoProcessing is still enabled
      if (!autoProcessing) {
        console.log('[Frontend] Auto-processing disabled during check - skipping')
        return
      }

      try {
        processingInProgress = true
        
        // Check for new emails and process them immediately
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 120000) // 2 minute timeout (AI processing can take time)
        
        const response = await fetch('/api/emails/check-new?process=true', {
          signal: controller.signal,
        })
        
        clearTimeout(timeoutId)
        processingInProgress = false
        
        if (response.ok) {
          const data = await response.json()
          console.log('[Frontend] Email check and processing result:', data)
          
          // Show alert if emails were processed
          if (data.processed > 0) {
            console.log(`[Frontend] ${data.processed} new email(s) processed automatically`)
            setNewEmailAlert({ 
              count: data.processed, 
              visible: true 
            })
            
            // Refresh page to show newly processed emails
            setTimeout(() => {
              window.location.reload()
            }, 1500)
            
            // Auto-hide alert after 10 seconds
            setTimeout(() => {
              setNewEmailAlert(prev => ({ ...prev, visible: false }))
            }, 10000)
          } else if (data.newEmails > 0 && data.processed === 0) {
            // New emails detected but not processed (might be duplicates)
            console.log(`[Frontend] ${data.newEmails} new email(s) detected but already processed or duplicates`)
          }
        } else {
          processingInProgress = false
          const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
          console.error('[Frontend] Email check/processing failed:', errorData)
        }
      } catch (error: any) {
        processingInProgress = false
        
        if (error.name === 'AbortError') {
          console.log('[Frontend] Email processing timed out, refreshing to check for updates...')
          // Refresh anyway to see if emails were processed
          setTimeout(() => {
            window.location.reload()
          }, 3000)
        } else {
          console.error('[Frontend] Error checking/processing emails:', error)
        }
      }
    }

    let intervalId: NodeJS.Timeout | null = null

    // Check Pub/Sub status on mount
    checkPubSubStatus().then((pubSubActive) => {
      usePolling = !pubSubActive
      
      if (usePolling) {
        console.log('[Frontend] Using polling mode (every 30 seconds) - Pub/Sub not configured')
        // Check immediately on mount
        checkAndProcessNewEmails()
        
        // Then check and process every 30 seconds (fallback polling)
        intervalId = setInterval(checkAndProcessNewEmails, 30000) // 30 seconds
      } else {
        console.log('[Frontend] Pub/Sub push notifications active - no polling needed')
        // Still check once on mount in case Pub/Sub missed something
        checkAndProcessNewEmails()
      }
    })

    // Cleanup
    return () => {
      if (intervalId) {
        clearInterval(intervalId)
      }
      processingInProgress = false
    }
  }, [hasGmailAccess, autoProcessing])

  // Handle settings update
  const handleUpdateSettings = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    try {
      const response = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          maxEmailsToProcess,
          autoProcessing,
        }),
      })

      if (response.ok) {
        const result = await response.json()
        alert('Settings updated successfully!')
        setShowSettings(false)
        router.refresh()
      } else {
        const errorData = await response.json()
        alert(errorData.error || 'Failed to update settings')
      }
    } catch (error) {
      console.error('Error updating settings:', error)
      alert('Failed to update settings')
    }
  }

  return (
    <div className="space-y-8">
      {/* New Email Alert */}
      {newEmailAlert.visible && newEmailAlert.count > 0 && (
        <div className="fixed top-4 right-4 bg-green-500 text-white px-6 py-4 rounded-lg shadow-lg z-50 flex items-center gap-3 animate-fade-in">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
              <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
              <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
            </svg>
            <span className="font-semibold">
              {newEmailAlert.count} new email{newEmailAlert.count !== 1 ? 's' : ''} processed automatically!
            </span>
          </div>
          <button
            onClick={() => setNewEmailAlert({ count: 0, visible: false })}
            className="ml-4 text-white hover:text-gray-200"
          >
            ✕
          </button>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-sm font-medium text-gray-500 mb-2">Total Emails</h3>
          <p className="text-3xl font-bold text-gray-900">{totalEmails}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-sm font-medium text-gray-500 mb-2">Categories</h3>
          <p className="text-3xl font-bold text-gray-900">{categories.length}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-sm font-medium text-gray-500 mb-2">Gmail Status</h3>
          <p className="text-lg font-semibold text-gray-900">
            {hasGmailAccess ? (
              <span className="text-green-600">✓ Connected</span>
            ) : (
              <span className="text-red-600">✗ Disconnected</span>
            )}
          </p>
        </div>
      </div>

      {/* Connected Accounts */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-1">Connected Gmail Accounts</h3>
            <p className="text-sm text-gray-600">Use the account chooser to connect another inbox</p>
          </div>
          <button
            onClick={handleConnectAnotherGmail}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium text-sm"
          >
            + Connect Gmail Account
          </button>
        </div>
        {linkedAccounts.length === 0 ? (
          <p className="text-sm text-gray-600">No linked accounts yet.</p>
        ) : (
          <ul className="space-y-2">
            {linkedAccounts.map(acc => (
              <li key={acc.id} className="flex items-center justify-between p-3 border border-gray-200 rounded-lg">
                <div>
                  <p className="text-sm font-medium text-gray-900">{acc.email || 'Google Account'}</p>
                  <p className="text-xs text-gray-500">{acc.provider} · {acc.providerAccountId}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Process Emails Button and Settings */}
      {hasGmailAccess && (
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-1">
                Process New Emails
              </h3>
              <p className="text-sm text-gray-600">
                Fetch and categorize new emails from your Gmail inbox
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowSettings(!showSettings)}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-medium text-sm"
              >
                ⚙️ Settings
              </button>
              <button
                onClick={handleProcessEmails}
                disabled={processingEmails}
                className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors font-medium"
              >
                {processingEmails ? "Processing..." : "Process Emails"}
              </button>
            </div>
          </div>

          {/* Settings Panel */}
          {showSettings && (
            <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
              <h4 className="font-semibold text-gray-900 mb-4">Email Processing Settings</h4>
              <form onSubmit={handleUpdateSettings}>
                {/* Auto Processing Toggle */}
                <div className="mb-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <label htmlFor="autoProcessing" className="block text-sm font-medium text-gray-700 mb-1">
                        Auto Processing
                      </label>
                      <p className="text-xs text-gray-500">
                        Automatically process emails in the background according to the cron schedule
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        id="autoProcessing"
                        checked={autoProcessing}
                        onChange={(e) => setAutoProcessing(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>
                </div>

                {/* Batch Size Input */}
                <div className="mb-4">
                  <label htmlFor="maxEmails" className="block text-sm font-medium text-gray-700 mb-2">
                    Batch Size (Optional)
                  </label>
                  <input
                    type="number"
                    id="maxEmails"
                    min="1"
                    max="200"
                    value={maxEmailsToProcess}
                    onChange={(e) => setMaxEmailsToProcess(parseInt(e.target.value) || 50)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Number of emails to process each time (1-200). Default: 50. Leave empty to use default.
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    type="submit"
                    className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium text-sm"
                  >
                    Save Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors font-medium text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Categories */}
      <div className="bg-white rounded-lg shadow">
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-900">Categories</h2>
            <button
              onClick={() => setShowCreateCategory(!showCreateCategory)}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium"
            >
              {showCreateCategory ? "Cancel" : "+ New Category"}
            </button>
          </div>
        </div>

        {showCreateCategory && (
          <div className="p-6 border-b border-gray-200">
            <form onSubmit={handleCreateCategory} className="space-y-4">
              <div>
                <label
                  htmlFor="name"
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  Category Name
                </label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  required
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  placeholder="e.g., Work, Personal, Newsletters"
                />
              </div>
              <div>
                <label
                  htmlFor="description"
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  Description
                </label>
                <textarea
                  id="description"
                  name="description"
                  required
                  rows={3}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  placeholder="Describe what emails should go in this category..."
                />
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium"
              >
                Create Category
              </button>
            </form>
          </div>
        )}

        <div className="p-6">
          {categories.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-gray-600">
                No categories yet. Create your first category to get started!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Synthetic Uncategorized Category */}
              <div className="p-4 border border-gray-200 rounded-lg hover:border-indigo-500 hover:shadow-md transition-all">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/category/uncategorized`} className="block">
                      <h3 className="font-semibold text-gray-900 mb-2 line-clamp-1">Uncategorized Email</h3>
                      <p className="text-sm text-gray-600 mb-3 line-clamp-2">Emails not yet assigned to a category</p>
                    </Link>
                  </div>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">{uncategorizedCount} emails</span>
                  <Link href={`/category/uncategorized`} className="text-indigo-600 font-medium">View →</Link>
                </div>
              </div>
              {categories.map((category) => (
                <div key={category.id} className="p-4 border border-gray-200 rounded-lg hover:border-indigo-500 hover:shadow-md transition-all">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/category/${category.id}`} className="block">
                        <h3 className="font-semibold text-gray-900 mb-2 line-clamp-1">{category.name}</h3>
                        <p className="text-sm text-gray-600 mb-3 line-clamp-2">{category.description}</p>
                      </Link>
                    </div>
                    <button
                      onClick={() => handleDeleteCategory(category.id)}
                      className="flex-shrink-0 px-2 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200"
                      aria-label={`Delete ${category.name}`}
                    >
                      Delete
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">{category._count?.emails || 0} emails</span>
                    <Link href={`/category/${category.id}`} className="text-indigo-600 font-medium">View →</Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Uncategorized list removed to avoid duplication; use the category card instead */}

      {/* Recent Emails */}
      {recentEmails.length > 0 && (
        <div className="bg-white rounded-lg shadow">
          <div className="p-6 border-b border-gray-200">
            <h2 className="text-xl font-bold text-gray-900">Recent Emails</h2>
            <div className="mt-2 flex items-center gap-2">
              <label className="text-xs text-gray-600">Show</label>
              <select
                className="border border-gray-300 text-sm rounded px-2 py-1"
                value={recentPageSize}
                onChange={(e) => { const v = parseInt(e.target.value, 10); setRecentPageSize(v); setRecentShown(v) }}
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>
          <div className="p-6">
            <div className="space-y-4">
              {recentEmails.slice(0, recentShown).map((email) => (
                <div
                  key={email.id}
                  className="p-4 border border-gray-200 rounded-lg hover:border-gray-300 transition-colors cursor-pointer"
                  onClick={async () => {
                    try {
                      const res = await fetch(`/api/emails/${email.id}`)
                      if (res.ok) {
                        const full = await res.json()
                        setSelectedEmail(full)
                        setEmailViewMode('plain')
                      } else {
                        setSelectedEmail(email)
                      }
                    } catch {
                      setSelectedEmail(email)
                    }
                  }}
                >
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="font-semibold text-gray-900 line-clamp-1">
                      {email.subject}
                    </h3>
                    {email.category && (
                      <span className="ml-2 px-2 py-1 bg-indigo-100 text-indigo-800 text-xs font-medium rounded">
                        {email.category.name}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-600 mb-2">{email.sender}</p>
                  <p className="text-sm text-gray-500 line-clamp-2">
                    {email.snippet}
                  </p>
                </div>
              ))}
            </div>
            {recentEmails.length > recentShown && (
              <div className="pt-4 text-center">
                <button onClick={() => setRecentShown(Math.min(recentEmails.length, recentShown + recentPageSize))} className="px-4 py-2 bg-gray-100 text-gray-800 rounded hover:bg-gray-200">Load more</button>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Email Modal */}
      {selectedEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white w-full max-w-2xl rounded-lg shadow-lg">
            <div className="flex items-center justify-between px-5 py-3 border-b">
              <h3 className="text-lg font-semibold text-gray-900 line-clamp-1">{selectedEmail.subject}</h3>
              <button onClick={() => setSelectedEmail(null)} className="text-gray-600 hover:text-gray-800">✕</button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-sm text-gray-700"><span className="font-medium">From:</span> {selectedEmail.sender}</p>
              <p className="text-xs text-gray-500">{new Date(selectedEmail.receivedAt).toLocaleString()}</p>
              {selectedEmail.category?.name && (
                <span className="inline-block px-2 py-1 bg-indigo-100 text-indigo-800 text-xs font-medium rounded">{selectedEmail.category.name}</span>
              )}
              {/* Content viewer with Plain/HTML toggle */}
              {selectedEmail.bodyText ? (
                <div>
                  {/* Toggle */}
                  <div className="mb-3 flex items-center gap-2 text-sm">
                    <button onClick={() => setEmailViewMode('plain')} className={`px-2 py-1 rounded ${emailViewMode === 'plain' ? 'bg-gray-200' : 'bg-transparent underline'}`}>Plain</button>
                    <button onClick={() => setEmailViewMode('html')} className={`px-2 py-1 rounded ${emailViewMode === 'html' ? 'bg-gray-200' : 'bg-transparent underline'}`}>HTML</button>
                  </div>
                  <div className="max-h-[60vh] overflow-auto border rounded">
                    {emailViewMode === 'html' ? (
                      <iframe
                        title="email-html"
                        sandbox="allow-same-origin"
                        className="w-full h-[60vh]"
                        srcDoc={selectedEmail.bodyText}
                      />
                    ) : (
                      <pre className="text-sm text-gray-800 whitespace-pre-wrap p-3">{stripHtml(selectedEmail.bodyText)}</pre>
                    )}
                  </div>
                </div>
              ) : (
                selectedEmail.snippet && (
                  <p className="text-sm text-gray-600 whitespace-pre-wrap">{selectedEmail.snippet}</p>
                )
              )}
            </div>
            <div className="px-5 py-3 border-t flex justify-end">
              <button onClick={() => setSelectedEmail(null)} className="px-4 py-2 bg-gray-100 text-gray-800 rounded hover:bg-gray-200">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}







