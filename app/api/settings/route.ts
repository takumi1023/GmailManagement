import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/db"

// GET /api/settings - Get user settings
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: {
        id: true,
        maxEmailsToProcess: true,
        autoProcessing: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    return NextResponse.json({
      maxEmailsToProcess: user.maxEmailsToProcess || 50,
      autoProcessing: user.autoProcessing ?? false,
    })
  } catch (error) {
    console.error("Error getting settings:", error)
    return NextResponse.json(
      { error: "Failed to get settings" },
      { status: 500 }
    )
  }
}

// PUT /api/settings - Update user settings
export async function PUT(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { maxEmailsToProcess, autoProcessing } = await req.json()

    // Validate maxEmailsToProcess (batch size) if provided
    if (maxEmailsToProcess !== undefined) {
      if (typeof maxEmailsToProcess !== 'number' || maxEmailsToProcess < 1 || maxEmailsToProcess > 200) {
        return NextResponse.json(
          { error: "maxEmailsToProcess must be between 1 and 200" },
          { status: 400 }
        )
      }
    }

    // Validate autoProcessing if provided
    if (autoProcessing !== undefined && typeof autoProcessing !== 'boolean') {
      return NextResponse.json(
        { error: "autoProcessing must be a boolean" },
        { status: 400 }
      )
    }

    // Build update data object with only provided fields
    const updateData: {
      maxEmailsToProcess?: number
      autoProcessing?: boolean
    } = {}

    if (maxEmailsToProcess !== undefined) {
      updateData.maxEmailsToProcess = maxEmailsToProcess
    }

    if (autoProcessing !== undefined) {
      updateData.autoProcessing = autoProcessing
    }

    // Return error if no valid fields to update
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: "No valid fields to update" },
        { status: 400 }
      )
    }

    const user = await prisma.user.update({
      where: { email: session.user.email },
      data: updateData,
      select: {
        maxEmailsToProcess: true,
        autoProcessing: true,
      },
    })

    return NextResponse.json({
      success: true,
      maxEmailsToProcess: user.maxEmailsToProcess,
      autoProcessing: user.autoProcessing,
      message: "Settings updated successfully",
    })
  } catch (error) {
    console.error("Error updating settings:", error)
    return NextResponse.json(
      { error: "Failed to update settings" },
      { status: 500 }
    )
  }
}

