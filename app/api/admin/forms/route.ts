import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getForms, createForm, FORM_TEMPLATES } from "@/lib/forms"
import { logActivity } from "@/lib/activity"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: Request) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { searchParams } = new URL(request.url)
    const forms = await getForms({
      search: searchParams.get("search") || undefined,
      status: searchParams.get("status") || undefined,
    })
    return NextResponse.json({ forms })
  } catch (err: any) {
    console.error("[admin forms]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const body = await request.json()
    let formData = body

    // If creating from template
    if (body.templateId) {
      const template = FORM_TEMPLATES.find(t => t.id === body.templateId)
      if (!template) return NextResponse.json({ error: "Template not found" }, { status: 404 })
      formData = {
        title: body.title || template.title,
        description: body.description || template.description,
        fields: template.fields,
        settings: template.settings,
        theme: template.theme,
        welcome_screen: template.welcome_screen,
        thank_you_screens: template.thank_you_screens,
      }
    }

    if (!formData.title) return NextResponse.json({ error: "Title is required" }, { status: 400 })
    const form = await createForm(formData)
    await logActivity("form_created", `New form: ${form.title}`)
    return NextResponse.json({ form })
  } catch (err: any) {
    console.error("[admin forms]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
