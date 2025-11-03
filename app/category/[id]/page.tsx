import { redirect } from "next/navigation"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"
import Link from "next/link"
import CategoryDetailClient from "@/components/CategoryDetailClient"

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<{ page?: string; limit?: string }>
}) {
  const session = await getServerSession(authOptions)
  const { id } = await params

  if (!session?.user?.email) {
    redirect("/login")
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
  })

  if (!user) {
    redirect("/login")
  }

  // Special virtual category: 'uncategorized'
  if (id === 'uncategorized') {
    const { page = '1', limit = '50' } = (await (searchParams || Promise.resolve({}))) || {}
    const pageNum = Math.max(1, parseInt(page || '1', 10) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(limit || '50', 10) || 50))

    const [totalCount, emails] = await Promise.all([
      prisma.email.count({ where: { userId: user.id, categoryId: null } }),
      prisma.email.findMany({
        where: { userId: user.id, categoryId: null },
        orderBy: { receivedAt: 'desc' },
        skip: (pageNum - 1) * pageSize,
        take: pageSize,
      }),
    ])

    const virtualCategory = {
      id: 'uncategorized',
      name: 'Uncategorized Email',
      description: 'Emails that have not been assigned to any category yet',
      emails,
    } as any

    return (
      <div className="min-h-screen bg-gray-50">
        <nav className="bg-white border-b border-gray-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between h-16 items-center">
              <Link href="/dashboard" className="text-xl font-bold text-gray-900">
                ← Back to Dashboard
              </Link>
              <Link
                href="/api/auth/signout"
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Sign Out
              </Link>
            </div>
          </div>
        </nav>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">
              {virtualCategory.name}
            </h1>
            <p className="text-gray-600">{virtualCategory.description}</p>
          </div>

          {/* Pagination controls */}
          <div className="flex items-center justify-between mb-4">
            <div className="text-sm text-gray-600">
              Showing {(pageNum - 1) * pageSize + 1}-{Math.min(pageNum * pageSize, totalCount)} of {totalCount}
            </div>
            <div className="flex items-center gap-2">
              {pageNum > 1 && (
                <Link href={`/category/uncategorized?page=${pageNum - 1}&limit=${pageSize}`} className="px-3 py-1 text-sm bg-gray-100 rounded hover:bg-gray-200">Prev</Link>
              )}
              {pageNum * pageSize < totalCount && (
                <Link href={`/category/uncategorized?page=${pageNum + 1}&limit=${pageSize}`} className="px-3 py-1 text-sm bg-gray-100 rounded hover:bg-gray-200">Next</Link>
              )}
              <select
                defaultValue={String(pageSize)}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10) || 50
                  window.location.href = `/category/uncategorized?page=1&limit=${v}`
                }}
                className="ml-2 border border-gray-300 text-sm rounded px-2 py-1"
              >
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </div>
          </div>

          <CategoryDetailClient category={virtualCategory} emails={emails} userAccessToken={user.accessToken} />
        </main>
      </div>
    )
  }

  const category = await prisma.category.findUnique({
    where: { id, userId: user.id },
    include: {
      emails: {
        orderBy: { receivedAt: "desc" },
      },
    },
  })

  if (!category) {
    redirect("/dashboard")
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <Link href="/dashboard" className="text-xl font-bold text-gray-900">
              ← Back to Dashboard
            </Link>
            <Link
              href="/api/auth/signout"
              className="px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
            >
              Sign Out
            </Link>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            {category.name}
          </h1>
          <p className="text-gray-600">{category.description}</p>
        </div>

        <CategoryDetailClient
          category={category}
          emails={category.emails}
          userAccessToken={user.accessToken}
        />
      </main>
    </div>
  )
}







