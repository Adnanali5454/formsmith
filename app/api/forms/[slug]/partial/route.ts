import { NextResponse } from "next/server"
import { getPublishedForm, savePartialSubmission } from "@/lib/forms"
import { rateLimit, getClientIp } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const ip = getClientIp(request)
    const { slug } = await params
    if (!/^[a-z0-9][a-z0-9-]{0,100}$/.test(slug)) {
      return NextResponse.json({ error: "Invalid form" }, { status: 400 })
    }
    const rl = await rateLimit(`form-partial:${slug}:${ip}`, 30, 60000)
    if (!rl.success) return NextResponse.json({ error: "Too many requests" }, { status: 429 })

    const body = await request.json()

    const form = await getPublishedForm(slug)
    if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 })
    // Check form is still open
    if (form.status === "closed") return NextResponse.json({ error: "Form is closed" }, { status: 410 })
    if (form.settings.scheduledClose && new Date(form.settings.scheduledClose) < new Date()) {
      return NextResponse.json({ error: "Form is closed" }, { status: 410 })
    }

    // Limit payload size
    if (JSON.stringify(body.answers || {}).length > 500_000) {
      return NextResponse.json({ error: "Data too large" }, { status: 400 })
    }

    const submission = await savePartialSubmission(form.id, {
      answers: body.answers || {},
      hiddenFields: body.hiddenFields || {},
      respondentEmail: typeof body.respondentEmail === "string" ? body.respondentEmail.slice(0, 254) : null,
      respondentName: typeof body.respondentName === "string" ? body.respondentName.slice(0, 200) : null,
      landedAt: body.landedAt || null,
    })

    return NextResponse.json({ ok: true, submissionId: submission.id })
  } catch (err: any) {
    console.error("[form partial]", err)
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 })
  }
}
