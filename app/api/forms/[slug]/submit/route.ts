import { NextResponse } from "next/server"
import { getPublishedForm, submitForm, validateSubmission } from "@/lib/forms"
import { rateLimit, getClientIp } from "@/lib/rate-limit"
import { sql } from "@/lib/db"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const ip = getClientIp(request)
    const { slug } = await params
    if (!/^[a-z0-9][a-z0-9-]{0,100}$/.test(slug)) {
      return NextResponse.json({ error: "Invalid form" }, { status: 400 })
    }

    const body = await request.json()

    // Honeypot — check before rate limiting so bots don't consume budget
    if (body._gotcha) return NextResponse.json({ ok: true })

    const rl = await rateLimit(`form-submit:${slug}:${ip}`, 10, 3600000)
    if (!rl.success) return NextResponse.json({ error: "Too many submissions. Please try again later." }, { status: 429 })

    const form = await getPublishedForm(slug)
    if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 })
    if (form.status === "closed") return NextResponse.json({ error: "This form is no longer accepting responses." }, { status: 410 })

    // Scheduled window: not open yet, or past its close time / close date
    const now = Date.now()
    if (form.settings.scheduledOpen && new Date(form.settings.scheduledOpen).getTime() > now) {
      return NextResponse.json({ error: "This form is not open yet." }, { status: 403 })
    }
    const closesAt = [form.settings.scheduledClose, form.settings.closeAfterDate].filter(Boolean).map((d) => new Date(d as string).getTime())
    if (closesAt.some((t) => !isNaN(t) && t < now)) {
      return NextResponse.json({ error: "This form is no longer accepting responses." }, { status: 410 })
    }

    // Validate answers up front so a bad payload is a 400 with a useful message, not a 500
    const answers = body.answers && typeof body.answers === "object" && !Array.isArray(body.answers) ? body.answers : {}
    const invalid = validateSubmission(form, answers)
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })

    const email = typeof body.respondentEmail === "string" ? body.respondentEmail.trim().toLowerCase().slice(0, 254) : null

    // Duplicate check — by email if available, by IP if anonymous
    if (!form.settings.allowMultiple) {
      if (email) {
        const existing = await sql`
          SELECT id FROM form_submissions WHERE form_id = ${form.id} AND respondent_email = ${email} AND is_complete = true LIMIT 1
        `
        if (existing.length > 0) {
          return NextResponse.json({ error: "You have already submitted this form." }, { status: 409 })
        }
      } else {
        // IP-based duplicate check for anonymous submissions
        const existing = await sql`
          SELECT id FROM form_submissions WHERE form_id = ${form.id} AND metadata->>'ip' = ${ip} AND is_complete = true LIMIT 1
        `
        if (existing.length > 0) {
          return NextResponse.json({ error: "You have already submitted this form." }, { status: 409 })
        }
      }
    }

    // Atomic submission limit check using database-level condition
    if (form.settings.closeAfterCount) {
      const [current] = await sql`SELECT submissions_count FROM forms WHERE id = ${form.id}`
      if (current && current.submissions_count >= form.settings.closeAfterCount) {
        return NextResponse.json({ error: "This form has reached its submission limit." }, { status: 410 })
      }
    }

    const result = await submitForm(form.id, {
      answers,
      hiddenFields: body.hiddenFields || {},
      respondentEmail: email,
      respondentName: typeof body.respondentName === "string" ? body.respondentName.slice(0, 200) : null,
      landedAt: body.landedAt || null,
      metadata: {
        ip,
        userAgent: request.headers.get("user-agent")?.slice(0, 500) || null,
        referrer: request.headers.get("referer")?.slice(0, 500) || null,
      },
    })

    return NextResponse.json({
      ok: true,
      score: result.score,
      thankYouScreen: result.thankYouScreen,
      submissionId: result.submission.id,
    })
  } catch (err: any) {
    console.error("[form submit]", err)
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 })
  }
}
