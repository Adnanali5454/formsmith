import { NextResponse } from "next/server"
import { getPublishedForm, recordFormView, sanitizeFormForPublic } from "@/lib/forms"
import { rateLimit, getClientIp } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const ip = getClientIp(request)
    const { slug } = await params
    // Validate slug format
    if (!/^[a-z0-9][a-z0-9-]{0,100}$/.test(slug)) {
      return NextResponse.json({ error: "Invalid form" }, { status: 400 })
    }
    const rl = await rateLimit(`form-view:${slug}:${ip}`, 60, 60000)
    if (!rl.success) return NextResponse.json({ error: "Too many requests" }, { status: 429 })

    const form = await getPublishedForm(slug)
    if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 })

    // Record view (fire-and-forget)
    recordFormView(slug).catch(() => {})

    // If password protected, return limited data only
    if (form.settings.passwordProtection) {
      return NextResponse.json({
        requiresPassword: true,
        title: form.title,
        description: form.description,
        theme: form.theme,
        status: form.status,
      })
    }

    // Check scheduled open/close
    const now = new Date()
    if (form.settings.scheduledOpen && new Date(form.settings.scheduledOpen) > now) {
      return NextResponse.json({ error: "This form is not yet available" }, { status: 403 })
    }
    if (form.settings.scheduledClose && new Date(form.settings.scheduledClose) < now) {
      return NextResponse.json({ ...sanitizeFormForPublic(form), status: "closed" })
    }

    // Check submission limit
    if (form.settings.closeAfterCount && form.submissions_count >= form.settings.closeAfterCount) {
      return NextResponse.json({ ...sanitizeFormForPublic(form), status: "closed" })
    }

    return NextResponse.json(sanitizeFormForPublic(form))
  } catch (err: any) {
    console.error("[form get]", err)
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 })
  }
}
