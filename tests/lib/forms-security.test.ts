import { describe, it, expect } from "vitest"
import { createHash } from "crypto"
import { isSafeUrl, hashPassword, verifyPassword, sanitizeFormForPublic, validateSubmission, type Form } from "@/lib/forms"

function form(fields: any[], settings: any = {}): Form {
  return { id: "f1", title: "T", slug: "t", description: null, status: "published", settings, theme: {}, fields, welcome_screen: {}, thank_you_screens: [], logic_jumps: [], calculations: [], notification_emails: null } as unknown as Form
}
const field = (id: string, type: string, extra: any = {}) => ({ id, type, label: id.toUpperCase(), required: false, properties: {}, validations: null, ...extra })

describe("isSafeUrl", () => {
  it("accepts http(s) and relative paths", () => {
    expect(isSafeUrl("https://example.com/x")).toBe(true)
    expect(isSafeUrl("http://example.com")).toBe(true)
    expect(isSafeUrl("/thanks")).toBe(true)
  })
  it("rejects script, data and protocol-relative URLs", () => {
    expect(isSafeUrl("javascript:alert(1)")).toBe(false)
    expect(isSafeUrl("data:text/html,hi")).toBe(false)
    expect(isSafeUrl("//evil.example")).toBe(false)
    expect(isSafeUrl("")).toBe(false)
    expect(isSafeUrl("not a url")).toBe(false)
  })
})

describe("form passwords", () => {
  it("hashes with bcrypt and verifies", async () => {
    const h = await hashPassword("open sesame")
    expect(h.startsWith("$2")).toBe(true)
    expect(await verifyPassword("open sesame", h)).toBe(true)
    expect(await verifyPassword("wrong", h)).toBe(false)
  }, 20000)
  it("still verifies legacy SHA-256 hashes", async () => {
    const legacy = createHash("sha256").update("pw").digest("hex")
    expect(await verifyPassword("pw", legacy)).toBe(true)
    expect(await verifyPassword("nope", legacy)).toBe(false)
  })
})

describe("sanitizeFormForPublic", () => {
  it("strips stats, secrets and quiz answers", () => {
    const f = {
      ...form([field("q1", "single_select", { score: { correctAnswer: "A", points: 10 } }), field("q2", "short_text")], {
        passwordProtection: "$2hash", webhookUrl: "https://hooks.example.com", confirmationEmailBody: "x", enableScoring: true,
      }),
      notification_emails: ["owner@example.com"], views: 9, submissions_count: 3,
    }
    const pub = sanitizeFormForPublic(f)
    expect(pub.notification_emails).toBeUndefined()
    expect(pub.views).toBeUndefined()
    expect(pub.submissions_count).toBeUndefined()
    expect(pub.settings.passwordProtection).toBeUndefined()
    expect(pub.settings.webhookUrl).toBeUndefined()
    expect(pub.settings.confirmationEmailBody).toBeUndefined()
    expect(pub.settings.enableScoring).toBe(true)
    expect(pub.fields[0].score).toEqual({ points: 10 })
    expect(pub.fields[1].score).toBeUndefined()
    // the original object is not mutated
    expect(f.settings.passwordProtection).toBe("$2hash")
  })
})

describe("validateSubmission", () => {
  const f = form([
    field("name", "short_text", { required: true }),
    field("mail", "email"),
    field("age", "number", { validations: { min: 18, max: 99 } }),
    field("bio", "long_text", { validations: { maxLength: 5 } }),
    field("intro", "statement", { required: true }),
  ])
  it("passes a valid answer set (display-only fields are never required)", () => {
    expect(validateSubmission(f, { name: "Ada", mail: "ada@example.com", age: 30, bio: "hi" })).toBeNull()
  })
  it("enforces required fields, including empty arrays", () => {
    expect(validateSubmission(f, {})).toMatch(/NAME is required/)
    expect(validateSubmission(form([field("tags", "multi_select", { required: true })]), { tags: [] })).toMatch(/required/)
  })
  it("checks email, number, min/max and maxLength", () => {
    expect(validateSubmission(f, { name: "A", mail: "nope" })).toMatch(/Invalid email/)
    expect(validateSubmission(f, { name: "A", age: "abc" })).toMatch(/must be a number/)
    expect(validateSubmission(f, { name: "A", age: 10 })).toMatch(/below minimum/)
    expect(validateSubmission(f, { name: "A", age: 120 })).toMatch(/above maximum/)
    expect(validateSubmission(f, { name: "A", bio: "too long" })).toMatch(/maximum length/)
  })
  it("rejects oversized payloads and very long strings", () => {
    expect(validateSubmission(f, { name: "x".repeat(600_000) })).toMatch(/too large/)
    expect(validateSubmission(f, { name: "x".repeat(60_000) })).toMatch(/too long/)
  })
})

describe("isPasswordHash", () => {
  it("recognises bcrypt and legacy SHA-256 hashes but not plain passwords", async () => {
    const { isPasswordHash } = await import("@/lib/forms")
    expect(isPasswordHash(await hashPassword("x"))).toBe(true)
    expect(isPasswordHash(createHash("sha256").update("x").digest("hex"))).toBe(true)
    expect(isPasswordHash("hunter2")).toBe(false)
    expect(isPasswordHash("$2 is not a hash")).toBe(false)
  }, 20000)
})
