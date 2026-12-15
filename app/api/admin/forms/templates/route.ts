import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { FORM_TEMPLATES } from "@/lib/forms"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET() {
  const authError = await requireAdmin()
  if (authError) return authError
  const templates = FORM_TEMPLATES.map(t => ({
    id: t.id,
    title: t.title,
    description: t.description,
    category: t.category,
    icon: t.icon,
    fieldCount: t.fields.filter(f => !["heading", "statement", "divider"].includes(f.type)).length,
  }))
  return NextResponse.json({ templates })
}
