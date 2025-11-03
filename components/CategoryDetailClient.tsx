"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

interface Email {
  id: string
  gmailId: string
  subject: string
  sender: string
  snippet: string
  summary: string | null
  receivedAt: Date
  status: string
  bodyText?: string | null
}

interface CategoryDetailClientProps {
  category: {
    id: string
    name: string
    description: string
  }
  emails: Email[]
  userAccessToken: string | null
}

export default function CategoryDetailClient({
  category,
  emails,
  userAccessToken,
}: CategoryDetailClientProps) {
  const router = useRouter()
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set())
  const [showEmailDetail, setShowEmailDetail] = useState<string | null>(null)
  const [processing, setProcessing] = useState<string | null>(null)

  const toggleEmailSelection = (emailId: string) => {
    const newSelected = new Set(selectedEmails)
    if (newSelected.has(emailId)) {
      newSelected.delete(emailId)
    } else {
      newSelected.add(emailId)
    }
    setSelectedEmails(newSelected)
  }

  const toggleSelectAll = () => {
    if (selectedEmails.size === emails.length) {
      setSelectedEmails(new Set())
    } else {
      setSelectedEmails(new Set(emails.map((e) => e.id)))
    }
  }

  const handleBulkDelete = async () => {
    if (!confirm(`Are you sure you want to delete ${selectedEmails.size} emails?`)) {
      return
    }

    setProcessing("delete")
    try {
      const emailIds = Array.from(selectedEmails)
      const response = await fetch(`/api/emails/bulk-delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailIds }),
      })

      if (response.ok) {
        setSelectedEmails(new Set())
        router.refresh()
      } else {
        const error = await response.json()
        alert(error.error || "Failed to delete emails")
      }
    } catch (error) {
      console.error("Error deleting emails:", error)
      alert("Failed to delete emails")
    } finally {
      setProcessing(null)
    }
  }

  const handleBulkArchive = async () => {
    setProcessing("archive")
    try {
      const emailIds = Array.from(selectedEmails)
      const response = await fetch(`/api/emails/bulk-archive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailIds }),
      })

      if (response.ok) {
        setSelectedEmails(new Set())
        router.refresh()
      } else {
        const error = await response.json()
        alert(error.error || "Failed to archive emails")
      }
    } catch (error) {
      console.error("Error archiving emails:", error)
      alert("Failed to archive emails")
    } finally {
      setProcessing(null)
    }
  }

  const handleUnsubscribe = async (emailId: string) => {
    setProcessing(`unsubscribe-${emailId}`)
    try {
      const response = await fetch(`/api/emails/unsubscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailId }),
      })

      if (response.ok) {
        const result = await response.json()
        alert(
          result.success
            ? "Successfully unsubscribed!"
            : "Failed to find unsubscribe link"
        )
        router.refresh()
      } else {
        const error = await response.json()
        alert(error.error || "Failed to unsubscribe")
      }
    } catch (error) {
      console.error("Error unsubscribing:", error)
      alert("Failed to unsubscribe")
    } finally {
      setProcessing(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-medium text-gray-500">Total Emails</h3>
            <p className="text-3xl font-bold text-gray-900">{emails.length}</p>
          </div>
        </div>
      </div>

      {/* Bulk Actions */}
      {emails.length > 0 && (
        <div className="bg-white rounded-lg shadow p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <input
                type="checkbox"
                checked={selectedEmails.size === emails.length && emails.length > 0}
                onChange={toggleSelectAll}
                className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
              />
              <span className="text-sm text-gray-700">
                {selectedEmails.size} selected
              </span>
            </div>
            {selectedEmails.size > 0 && userAccessToken && (
              <div className="flex gap-2">
                <button
                  onClick={handleBulkArchive}
                  disabled={processing === "archive"}
                  className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors text-sm font-medium"
                >
                  {processing === "archive" ? "Archiving..." : "Archive"}
                </button>
                <button
                  onClick={handleBulkDelete}
                  disabled={processing === "delete"}
                  className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:bg-red-400 disabled:cursor-not-allowed transition-colors text-sm font-medium"
                >
                  {processing === "delete" ? "Deleting..." : "Delete"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Email List */}
      <div className="bg-white rounded-lg shadow">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-900">Emails</h2>
        </div>
        <div className="p-6">
          {emails.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-gray-600">No emails in this category yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {emails.map((email) => (
                <div
                  key={email.id}
                  className={`p-4 border rounded-lg transition-all ${
                    selectedEmails.has(email.id)
                      ? "border-indigo-500 bg-indigo-50"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedEmails.has(email.id)}
                      onChange={() => toggleEmailSelection(email.id)}
                      className="mt-1 w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-4 mb-2">
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-gray-900 line-clamp-1">
                            {email.subject}
                          </h3>
                          <p className="text-sm text-gray-600">{email.sender}</p>
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                          {userAccessToken && (
                            <button
                              onClick={() => handleUnsubscribe(email.id)}
                              disabled={processing === `unsubscribe-${email.id}`}
                              className="px-3 py-1 text-xs bg-blue-100 text-blue-800 rounded hover:bg-blue-200 disabled:opacity-50 transition-colors font-medium"
                            >
                              {processing === `unsubscribe-${email.id}`
                                ? "Processing..."
                                : "Unsubscribe"}
                            </button>
                          )}
                          <button
                            onClick={() =>
                              setShowEmailDetail(
                                showEmailDetail === email.id ? null : email.id
                              )
                            }
                            className="px-3 py-1 text-xs bg-gray-100 text-gray-800 rounded hover:bg-gray-200 transition-colors font-medium"
                          >
                            {showEmailDetail === email.id ? "Hide" : "View"}
                          </button>
                        </div>
                      </div>

                      {email.summary && (
                        <p className="text-sm text-indigo-600 font-medium mb-2">
                          {email.summary}
                        </p>
                      )}

                      <p className="text-sm text-gray-500 line-clamp-2 mb-2">
                        {email.snippet}
                      </p>

                      <p className="text-xs text-gray-400">
                        {new Date(email.receivedAt).toLocaleString()}
                      </p>

                      {showEmailDetail === email.id && email.bodyText && (
                        <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
                          <h4 className="text-sm font-semibold text-gray-900 mb-2">
                            Full Content
                          </h4>
                          <p className="text-sm text-gray-700 whitespace-pre-wrap">
                            {email.bodyText}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}







