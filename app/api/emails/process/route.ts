import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { processEmailsForUser } from "@/lib/email-processor"

// POST /api/emails/process - Process new emails from Gmail
export async function POST() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { id: true },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    // Use the shared processor function
    const result = await processEmailsForUser(user.id)

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json({
      processed: result.processed,
      message: result.message || `Successfully processed ${result.processed} emails`,
    })
  } catch (error) {
    console.error("Error processing emails:", error)
    return NextResponse.json(
      { error: "Failed to process emails" },
      { status: 500 }
    )
  }
}
