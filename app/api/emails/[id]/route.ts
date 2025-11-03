import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params

    const email = await prisma.email.findFirst({
      where: { id, user: { email: session.user.email } },
      select: {
        id: true,
        subject: true,
        sender: true,
        snippet: true,
        bodyText: true,
        summary: true,
        receivedAt: true,
        category: { select: { name: true } },
      },
    })

    if (!email) {
      return NextResponse.json({ error: "Not found" }, { status: 404 })
    }

    return NextResponse.json(email)
  } catch (error) {
    console.error("Error fetching email: ", error)
    return NextResponse.json({ error: "Failed to fetch email" }, { status: 500 })
  }
}











