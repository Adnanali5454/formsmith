import { NextResponse } from "next/server"
import { recordFormStart, getPublishedForm } from "@/lib/forms"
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
    const rl = await rateLimit(`form-start:${slug}:${ip}`, 60, 60000)
    if (!rl.success) return NextResponse.json({ error: "Too many requests" }, { status: 429 })

    // Only record start for existing published forms
    const form = await getPublishedForm(slug)
    if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 })

    await recordFormStart(slug)
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error("[form start]", err)
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 })
  }
}
