import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { deleteEmail } from "@/lib/gmail"

// POST /api/emails/bulk-delete - Delete multiple emails
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    if (!user.accessToken) {
      return NextResponse.json(
        { error: "Gmail not connected" },
        { status: 400 }
      )
    }

    const { emailIds } = await req.json()

    if (!Array.isArray(emailIds) || emailIds.length === 0) {
      return NextResponse.json(
        { error: "Invalid email IDs" },
        { status: 400 }
      )
    }

    // Fetch emails from database
    const emails = await prisma.email.findMany({
      where: {
        id: { in: emailIds },
        userId: user.id,
      },
    })

    // Delete each email in Gmail and database
    const results = await Promise.allSettled(
      emails.map(async (email) => {
        await deleteEmail(user.accessToken!, email.gmailId)
        await prisma.email.delete({
          where: { id: email.id },
        })
      })
    )

    const successful = results.filter((r) => r.status === "fulfilled").length

    return NextResponse.json({
      successful,
      total: emails.length,
      message: `Deleted ${successful} out of ${emails.length} emails`,
    })
  } catch (error) {
    console.error("Error deleting emails:", error)
    return NextResponse.json(
      { error: "Failed to delete emails" },
      { status: 500 }
    )
  }
}







