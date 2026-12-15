import { afterAll, beforeAll, expect, vi } from "vitest"
import ExcelJS from "exceljs"
import { describif, itif, hasIntegrationDb } from "./setup"

const on = hasIntegrationDb()
const d = describif(on)
const it = itif(on)

// Mail is captured instead of sent.
const sent: any[] = []
vi.mock("@/lib/mailer", () => ({
  isMailConfigured: () => true,
  sendMail: async (m: any) => { sent.push(m); return {} },
}))

let forms: typeof import("@/lib/forms")
let uploads: typeof import("@/lib/uploads")
let sql: typeof import("@/lib/db").sql
let closeDb: typeof import("@/lib/db").closeDb

beforeAll(async () => {
  if (!on) return
  forms = await import("@/lib/forms")
  uploads = await import("@/lib/uploads")
  ;({ sql, closeDb } = await import("@/lib/db"))
  await sql`TRUNCATE forms, form_submissions, form_uploads, form_activity RESTART IDENTITY CASCADE`
})
afterAll(async () => { if (on) await closeDb() })

function fromTemplate(id: string, extra: Record<string, unknown> = {}) {
  const t = forms.FORM_TEMPLATES.find((x) => x.id === id)!
  return forms.createForm({ title: t.title, description: t.description, fields: t.fields, settings: t.settings, theme: t.theme, welcome_screen: t.welcome_screen, thank_you_screens: t.thank_you_screens, ...extra })
}

d("form lifecycle", () => {
  it("creates a draft with a unique slug, hides it until published, then closes", async () => {
    const a = await fromTemplate("contact-form")
    const b = await fromTemplate("contact-form")
    expect(a.status).toBe("draft")
    expect(a.slug).toBe("contact-form")
    expect(b.slug).not.toBe(a.slug)
    expect(await forms.getPublishedForm(a.slug)).toBeNull()
    await forms.publishForm(a.id)
    expect((await forms.getPublishedForm(a.slug))?.id).toBe(a.id)
    const closed = await forms.closeForm(a.id)
    expect(closed?.status).toBe("closed")
  })

  it("hashes a form password and drops unsafe webhook URLs and bad notification emails", async () => {
    const f = await forms.createForm({
      title: "Locked",
      settings: { passwordProtection: "letmein", webhookUrl: "http://169.254.169.254/latest" } as any,
      notification_emails: ["ok@example.com", "not-an-email"],
    })
    expect(f.settings.passwordProtection).toMatch(/^\$2/)
    expect(await forms.verifyPassword("letmein", f.settings.passwordProtection as string)).toBe(true)
    expect(f.settings.webhookUrl).toBeNull()
    expect(f.notification_emails).toEqual(["ok@example.com"])

    // The builder autosaves the whole settings object, stored hash included: it must not be hashed again
    const resaved = await forms.updateForm(f.id, { settings: { ...f.settings, showProgressBar: false } })
    expect(resaved?.settings.passwordProtection).toBe(f.settings.passwordProtection)
    expect(await forms.verifyPassword("letmein", resaved!.settings.passwordProtection as string)).toBe(true)
    // A new plain-text password replaces it
    const changed = await forms.updateForm(f.id, { settings: { ...resaved!.settings, passwordProtection: "newpass" } })
    expect(await forms.verifyPassword("newpass", changed!.settings.passwordProtection as string)).toBe(true)
  }, 30000)

  it("duplicates a form as a new draft", async () => {
    const f = await fromTemplate("event-registration")
    const copy = await forms.duplicateForm(f.id)
    expect(copy?.id).not.toBe(f.id)
    expect(copy?.status).toBe("draft")
    expect(copy?.fields.length).toBe(f.fields.length)
  })
})

d("submissions", () => {
  it("scores a quiz and picks the conditional thank-you screen", async () => {
    const quiz = await fromTemplate("knowledge-quiz")
    await forms.publishForm(quiz.id)
    const scored = quiz.fields.filter((f) => f.score?.correctAnswer != null)
    const allRight = Object.fromEntries(scored.map((f) => [f.id, f.score!.correctAnswer]))
    const high = await forms.submitForm(quiz.id, { answers: allRight })
    expect(high.score).toBe(100)
    expect(high.thankYouScreen?.title).toBe("Excellent!")

    const twoRight = Object.fromEntries(scored.map((f, i) => [f.id, i < 2 ? f.score!.correctAnswer : "wrong"]))
    const low = await forms.submitForm(quiz.id, { answers: twoRight })
    expect(low.score).toBe(40)
    expect(low.thankYouScreen?.title).toBe("Good effort!")
  })

  it("rejects an invalid submission on the server", async () => {
    const f = await fromTemplate("contact-form", { title: "Strict" })
    await expect(forms.submitForm(f.id, { answers: {} })).rejects.toThrow(/required/)
  })

  it("counts submissions, emails the owner and confirms to the respondent", async () => {
    sent.length = 0
    const f = await forms.createForm({
      title: "Notify",
      fields: [{ id: "q", type: "short_text", label: "Q <b>", required: true, properties: {} } as any],
      settings: { confirmationEmail: true, confirmationEmailSubject: "Thanks", confirmationEmailBody: "Got it\nBye" } as any,
      notification_emails: ["owner@example.com"],
    })
    await forms.submitForm(f.id, { answers: { q: "<script>x</script>" }, respondentEmail: "resp@example.com", landedAt: new Date(Date.now() - 30_000).toISOString() })
    const after = await forms.getForm(f.id)
    expect(after?.submissions_count).toBe(1)
    expect(after?.avg_completion_seconds).toBeGreaterThanOrEqual(29)
    const owner = sent.find((m) => m.to === "owner@example.com")
    expect(owner.subject).toBe("New response: Notify")
    expect(owner.replyTo).toBe("resp@example.com")
    expect(owner.html).not.toContain("<script>")
    expect(owner.html).toContain("&lt;script&gt;")
    const confirm = sent.find((m) => m.to === "resp@example.com")
    expect(confirm.subject).toBe("Thanks")
    expect(confirm.html).toContain("Got it<br>Bye")
  })

  it("saves partial submissions separately", async () => {
    const f = await fromTemplate("newsletter-signup")
    await forms.savePartialSubmission(f.id, { answers: { a: 1 } })
    const after = await forms.getForm(f.id)
    expect(after?.partial_submissions).toBe(1)
    const { submissions, total } = await forms.getSubmissions(f.id, { isComplete: false })
    expect(total).toBe(1)
    expect(submissions[0].is_complete).toBe(false)
  })

  it("searches, deletes one and deletes all", async () => {
    const f = await forms.createForm({ title: "Many", fields: [] })
    await forms.submitForm(f.id, { answers: {}, respondentEmail: "one@example.com", respondentName: "One" })
    const s2 = await forms.submitForm(f.id, { answers: {}, respondentEmail: "two@example.com" })
    expect((await forms.getSubmissions(f.id, { search: "one@" })).total).toBe(2) // count ignores search
    expect((await forms.getSubmissions(f.id, { search: "one@" })).submissions).toHaveLength(1)
    expect(await forms.deleteSubmission(f.id, s2.submission.id)).toBe(true)
    expect(await forms.deleteAllSubmissions(f.id)).toBe(1)
  })
})

d("export", () => {
  it("exports CSV and XLSX with formula injection neutralised", async () => {
    const f = await forms.createForm({ title: "Export", fields: [{ id: "q", type: "short_text", label: "Answer", required: false, properties: {} } as any] })
    await forms.submitForm(f.id, { answers: { q: "=HYPERLINK(\"http://x\")" }, respondentEmail: "x@example.com" })
    const csv = await forms.exportSubmissionsCSV(f.id)
    const [header, row] = csv.split("\n")
    expect(header).toContain('"Answer"')
    expect(row).toContain(`"'=HYPERLINK(""http://x"")"`)

    const buf = await forms.exportSubmissionsXLSX(f.id)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf as any)
    const ws = wb.getWorksheet("Responses")!
    expect(ws.getRow(1).getCell(1).value).toBe("#")
    const last = ws.getRow(2).values as any[]
    expect(last).toContain(`'=HYPERLINK("http://x")`)
  })
})

d("uploads and stats", () => {
  it("stores and reads an upload, and deletes it with its form", async () => {
    const f = await forms.createForm({ title: "Files", fields: [] })
    const stored = await uploads.saveUpload({ formId: f.id, filename: "cv.pdf", contentType: "application/pdf", data: Buffer.from("%PDF-1.4 test") })
    expect(stored.url).toBe(`/api/forms/files/${stored.id}`)
    const back = await uploads.readUpload(stored.id)
    expect(back?.data.toString()).toBe("%PDF-1.4 test")
    await forms.deleteForm(f.id)
    expect(await uploads.readUpload(stored.id)).toBeNull()
  })

  it("tracks views and starts and reports stats", async () => {
    const f = await fromTemplate("customer-feedback", { title: "Stats" })
    await forms.publishForm(f.id)
    await forms.recordFormView(f.slug)
    await forms.recordFormView(f.slug)
    await forms.recordFormStart(f.slug)
    const nps = f.fields.find((x) => x.type === "nps")!
    const sat = f.fields.find((x) => x.type === "opinion_scale")!
    await forms.submitForm(f.id, { answers: { [nps.id]: 10, [sat.id]: 5 } })
    const stats = await forms.getFormStats(f.id)
    expect(stats.views).toBe(2)
    expect(stats.starts).toBe(1)
    expect(stats.completeResponses).toBe(1)
    expect(stats.npsScore).toBe(100)
    expect(stats.completionRate).toBe(100)
    const overview = await forms.getFormsOverviewStats()
    expect(Number(overview.total)).toBeGreaterThan(0)
  })
})
