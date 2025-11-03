import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"

// GET /api/auth/accounts - List linked OAuth accounts for the current user
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const accounts = await prisma.account.findMany({
      where: { userId: session.user.id },
      select: {
        id: true,
        provider: true,
        providerAccountId: true,
        id_token: true,
      },
      orderBy: { provider: "asc" },
    })

    // Try to extract email from id_token if available
    const decoded = accounts.map((a) => {
      let email: string | undefined
      try {
        if (a.id_token) {
          const payloadBase64 = a.id_token.split(".")[1]
          if (payloadBase64) {
            const json = Buffer.from(payloadBase64, "base64").toString("utf-8")
            const obj = JSON.parse(json)
            if (obj && typeof obj.email === "string") {
              email = obj.email
            }
          }
        }
      } catch {}
      return {
        id: a.id,
        provider: a.provider,
        providerAccountId: a.providerAccountId,
        email,
      }
    })

    return NextResponse.json({ accounts: decoded })
  } catch (error) {
    console.error("Error listing linked accounts:", error)
    return NextResponse.json({ error: "Failed to list accounts" }, { status: 500 })
  }
}



















