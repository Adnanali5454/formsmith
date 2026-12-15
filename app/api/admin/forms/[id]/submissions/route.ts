import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getSubmissions, deleteAllSubmissions } from "@/lib/forms"
import { logActivity } from "@/lib/activity"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id } = await params
    if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 })
    const { searchParams } = new URL(request.url)
    const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "25") || 25), 250)
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0") || 0)
    const result = await getSubmissions(id, {
      search: searchParams.get("search") || undefined,
      isComplete: searchParams.get("filter") === "partial" ? false : searchParams.get("filter") === "complete" ? true : undefined,
      limit,
      offset,
    })
    return NextResponse.json(result)
  } catch (err: any) {
    console.error("[admin submissions get]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id } = await params
    if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 })
    const count = await deleteAllSubmissions(id)
    await logActivity("form_submissions_deleted", `Deleted all ${count} submissions for form ${id}`)
    return NextResponse.json({ deleted: count })
  } catch (err: any) {
    console.error("[admin submissions delete]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
