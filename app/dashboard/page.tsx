import { redirect } from "next/navigation"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"
import DashboardClient from "@/components/DashboardClient"
import Link from "next/link"

export default async function DashboardPage() {
  const session = await getServerSession(authOptions)

  if (!session?.user?.email) {
    redirect("/login")
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    include: {
      categories: {
        orderBy: { createdAt: "desc" },
        include: {
          _count: {
            select: { emails: true },
          },
        },
      },
      _count: {
        select: { emails: true },
      },
    },
  })

  if (!user) {
    redirect("/login")
  }

  // Fetch uncategorized emails count
  const uncategorizedCount = await prisma.email.count({
    where: {
      userId: user.id,
      categoryId: null,
    },
  })

  // Dashboard no longer renders uncategorized list directly (avoid heavy payload)
  const uncategorizedEmails: any[] = []

  // Fetch limited recent emails for performance
  const recentEmails = await prisma.email.findMany({
    where: {
      userId: user.id,
    },
    orderBy: { receivedAt: "desc" },
    take: 50,
    select: {
      id: true,
      subject: true,
      sender: true,
      snippet: true,
      receivedAt: true,
      category: {
        select: { name: true },
      },
    },
  })

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <h1 className="text-2xl font-bold text-gray-900">
              AI Email Manager
            </h1>
            <div className="flex items-center gap-4">
              <span className="text-sm text-gray-600">{user.email}</span>
              <Link
                href="/api/auth/signout"
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Sign Out
              </Link>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">Dashboard</h2>
          <p className="text-gray-600">
            Manage your email categories and process new emails with AI
          </p>
        </div>

        <DashboardClient
          user={{
            id: user.id,
            email: user.email,
            name: user.name,
          }}
          categories={user.categories}
          recentEmails={recentEmails}
          totalEmails={user._count.emails}
          uncategorizedCount={uncategorizedCount}
          uncategorizedEmails={uncategorizedEmails}
          hasGmailAccess={!!user.accessToken}
        />
      </main>
    </div>
  )
}






