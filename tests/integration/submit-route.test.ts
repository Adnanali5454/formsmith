import { afterAll, beforeAll, expect } from "vitest"
import { describif, itif, hasIntegrationDb } from "./setup"

const on = hasIntegrationDb()
const d = describif(on)
const it = itif(on)

let forms: typeof import("@/lib/forms")
let POST: typeof import("@/app/api/forms/[slug]/submit/route").POST
let sql: typeof import("@/lib/db").sql
let closeDb: typeof import("@/lib/db").closeDb
let n = 0

beforeAll(async () => {
  if (!on) return
  forms = await import("@/lib/forms")
  ;({ POST } = await import("@/app/api/forms/[slug]/submit/route"))
  ;({ sql, closeDb } = await import("@/lib/db"))
  await sql`TRUNCATE forms, form_submissions, rate_limits RESTART IDENTITY CASCADE`.catch(async () => {
    await sql`TRUNCATE forms, form_submissions RESTART IDENTITY CASCADE`
  })
})
afterAll(async () => { if (on) await closeDb() })

async function published(settings: Record<string, unknown> = {}) {
  const f = await forms.createForm({
    title: `Route ${++n}`,
    fields: [{ id: "q", type: "short_text", label: "Q", required: true, properties: {} } as any],
    settings: settings as any,
  })
  await forms.publishForm(f.id)
  return f
}

function call(slug: string, body: unknown, ip = `10.0.0.${n}`) {
  const req = new Request(`http://test/api/forms/${slug}/submit`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  })
  return POST(req, { params: Promise.resolve({ slug }) })
}

d("POST /api/forms/[slug]/submit", () => {
  it("accepts a valid response and returns the thank-you screen", async () => {
    const f = await published()
    const res = await call(f.slug, { answers: { q: "hi" }, respondentEmail: "A@Example.com" })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    const [row] = await sql`SELECT respondent_email FROM form_submissions WHERE id = ${body.submissionId}`
    expect(row.respondent_email).toBe("a@example.com")
  })

  it("returns 400 with the validation message for a bad payload", async () => {
    const f = await published()
    const res = await call(f.slug, { answers: {} })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/Q is required/)
  })

  it("blocks a second response from the same email unless multiple are allowed", async () => {
    const once = await published()
    expect((await call(once.slug, { answers: { q: "1" }, respondentEmail: "x@example.com" })).status).toBe(200)
    expect((await call(once.slug, { answers: { q: "2" }, respondentEmail: "x@example.com" })).status).toBe(409)
    const many = await published({ allowMultiple: true })
    expect((await call(many.slug, { answers: { q: "1" }, respondentEmail: "x@example.com" })).status).toBe(200)
    expect((await call(many.slug, { answers: { q: "2" }, respondentEmail: "x@example.com" })).status).toBe(200)
  })

  it("respects the schedule and the response cap", async () => {
    const early = await published({ scheduledOpen: new Date(Date.now() + 3_600_000).toISOString() })
    expect((await call(early.slug, { answers: { q: "x" } })).status).toBe(403)
    const late = await published({ closeAfterDate: new Date(Date.now() - 3_600_000).toISOString() })
    expect((await call(late.slug, { answers: { q: "x" } })).status).toBe(410)
    const capped = await published({ closeAfterCount: 1, allowMultiple: true })
    expect((await call(capped.slug, { answers: { q: "x" } })).status).toBe(200)
    expect((await call(capped.slug, { answers: { q: "y" } })).status).toBe(410)
  })

  it("silently accepts honeypot hits without storing them, and 404s drafts", async () => {
    const f = await published()
    const res = await call(f.slug, { _gotcha: "bot", answers: { q: "spam" } })
    expect(res.status).toBe(200)
    const [{ c }] = await sql`SELECT COUNT(*)::int AS c FROM form_submissions WHERE form_id = ${f.id}`
    expect(c).toBe(0)
    const draft = await forms.createForm({ title: "Draft only", fields: [] })
    expect((await call(draft.slug, { answers: {} })).status).toBe(404)
    expect((await call("../etc", { answers: {} })).status).toBe(400)
  })
})
