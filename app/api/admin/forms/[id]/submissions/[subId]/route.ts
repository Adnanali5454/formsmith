import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getSubmission, deleteSubmission } from "@/lib/forms"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; subId: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id, subId } = await params
    const submission = await getSubmission(id, subId)
    if (!submission) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ submission })
  } catch (err: any) {
    console.error("[admin submission]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; subId: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id, subId } = await params
    const deleted = await deleteSubmission(id, subId)
    if (!deleted) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error("[admin submission]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
