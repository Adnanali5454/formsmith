import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getForm, updateForm, deleteForm } from "@/lib/forms"
import { logActivity } from "@/lib/activity"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// UUID format validation
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id } = await params
    if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 })
    const form = await getForm(id)
    if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ form })
  } catch (err: any) {
    console.error("[admin form get]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id } = await params
    if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 })
    const body = await req.json()
    const form = await updateForm(id, body)
    if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 })
    await logActivity("form_updated", `Updated form: ${form.title}`)
    return NextResponse.json({ form })
  } catch (err: any) {
    console.error("[admin form patch]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id } = await params
    if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 })
    const form = await getForm(id)
    const deleted = await deleteForm(id)
    if (!deleted) return NextResponse.json({ error: "Not found" }, { status: 404 })
    await logActivity("form_deleted", `Deleted form: ${form?.title || id}`)
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error("[admin form delete]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
