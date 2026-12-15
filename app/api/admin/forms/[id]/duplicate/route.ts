import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { duplicateForm } from "@/lib/forms"
import { logActivity } from "@/lib/activity"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id } = await params
    const form = await duplicateForm(id)
    if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 })
    await logActivity("form_duplicated", `Duplicated form: ${form.title}`)
    return NextResponse.json({ form })
  } catch (err: any) {
    console.error("[admin duplicate]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
