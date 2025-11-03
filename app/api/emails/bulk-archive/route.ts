import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { archiveEmail } from "@/lib/gmail"

// POST /api/emails/bulk-archive - Archive multiple emails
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

    // Archive each email in Gmail and update database
    const results = await Promise.allSettled(
      emails.map(async (email) => {
        await archiveEmail(user.accessToken!, email.gmailId)
        await prisma.email.update({
          where: { id: email.id },
          data: { status: "archived" },
        })
      })
    )

    const successful = results.filter((r) => r.status === "fulfilled").length

    return NextResponse.json({
      successful,
      total: emails.length,
      message: `Archived ${successful} out of ${emails.length} emails`,
    })
  } catch (error) {
    console.error("Error archiving emails:", error)
    return NextResponse.json(
      { error: "Failed to archive emails" },
      { status: 500 }
    )
  }
}







