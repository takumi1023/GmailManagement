import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { getGmailClient } from "@/lib/gmail"
import { findUnsubscribeLink } from "@/lib/openai"

// POST /api/emails/unsubscribe - Unsubscribe from an email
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

    const { emailId } = await req.json()

    if (!emailId) {
      return NextResponse.json({ error: "Email ID required" }, { status: 400 })
    }

    // Fetch email from database
    const email = await prisma.email.findUnique({
      where: { id: emailId, userId: user.id },
    })

    if (!email) {
      return NextResponse.json({ error: "Email not found" }, { status: 404 })
    }

    // Fetch full email content from Gmail
    const gmail = getGmailClient(user.accessToken)
    const message = await gmail.users.messages.get({
      userId: "me",
      id: email.gmailId,
      format: "full",
    })

    // Extract full email body
    let fullBodyText = ""
    if (message.data.payload?.body?.data) {
      fullBodyText = Buffer.from(
        message.data.payload.body.data,
        "base64"
      ).toString("utf-8")
    } else if (message.data.payload?.parts) {
      // Handle multipart messages
      const textPart = message.data.payload.parts.find(
        (part: any) => part.mimeType === "text/plain" || part.mimeType === "text/html"
      )
      if (textPart?.body?.data) {
        fullBodyText = Buffer.from(textPart.body.data, "base64").toString("utf-8")
      }
    }

    // Find unsubscribe link using AI
    const unsubscribeUrl = await findUnsubscribeLink(fullBodyText)

    if (!unsubscribeUrl) {
      return NextResponse.json({
        success: false,
        message: "No unsubscribe link found in email",
      })
    }

    // Attempt to follow the unsubscribe link
    try {
      const response = await fetch(unsubscribeUrl, {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; EmailUnsubscribeBot/1.0; +https://yourapp.com/unsubscribe)",
        },
      })

      if (response.ok) {
        // Mark email as unsubscribed in database
        await prisma.email.update({
          where: { id: email.id },
          data: { status: "unsubscribed" },
        })

        return NextResponse.json({
          success: true,
          message: "Successfully unsubscribed",
          url: unsubscribeUrl,
        })
      } else {
        return NextResponse.json({
          success: false,
          message: "Failed to unsubscribe (invalid link)",
        })
      }
    } catch (fetchError) {
      console.error("Error following unsubscribe link:", fetchError)
      return NextResponse.json({
        success: false,
        message: "Failed to process unsubscribe link",
      })
    }
  } catch (error) {
    console.error("Error unsubscribing:", error)
    return NextResponse.json(
      { error: "Failed to unsubscribe" },
      { status: 500 }
    )
  }
}







