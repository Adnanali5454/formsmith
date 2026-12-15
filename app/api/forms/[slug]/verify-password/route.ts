import { NextResponse } from "next/server"
import { getPublishedForm, verifyPassword, sanitizeFormForPublic } from "@/lib/forms"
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
    const rl = await rateLimit(`form-pw:${slug}:${ip}`, 10, 60000)
    if (!rl.success) return NextResponse.json({ error: "Too many attempts" }, { status: 429 })

    const body = await request.json()
    if (!body.password || typeof body.password !== "string" || body.password.length > 200) {
      return NextResponse.json({ error: "Invalid password" }, { status: 400 })
    }
    const form = await getPublishedForm(slug)
    if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 })

    // Constant-time comparison against hashed password
    if (!form.settings.passwordProtection || !await verifyPassword(body.password, form.settings.passwordProtection)) {
      return NextResponse.json({ error: "Incorrect password" }, { status: 401 })
    }

    // Return sanitized form (no password, no scores, no internal data)
    return NextResponse.json(sanitizeFormForPublic(form))
  } catch (err: any) {
    console.error("[form verify-password]", err)
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 })
  }
}
