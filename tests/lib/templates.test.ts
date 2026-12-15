import { describe, it, expect } from "vitest"
import { FORM_TEMPLATES } from "@/lib/forms"

describe("built-in templates", () => {
  it("ships ten templates with unique ids", () => {
    expect(FORM_TEMPLATES).toHaveLength(10)
    expect(new Set(FORM_TEMPLATES.map((t) => t.id)).size).toBe(10)
  })

  it("every template has fields, a default thank-you screen and unique field ids", () => {
    for (const t of FORM_TEMPLATES) {
      expect(t.fields.length, t.id).toBeGreaterThan(0)
      expect(t.thank_you_screens.some((s) => s.isDefault), t.id).toBe(true)
      expect(new Set(t.fields.map((f) => f.id)).size, t.id).toBe(t.fields.length)
    }
  })

  it("scored questions have a correct answer that is one of their options", () => {
    for (const t of FORM_TEMPLATES) {
      for (const f of t.fields) {
        if (f.score?.correctAnswer == null) continue
        const values = (f.properties?.options || []).map((o: any) => o.value)
        expect(values, `${t.id}/${f.label}`).toContain(f.score.correctAnswer)
      }
    }
  })

  it("the quiz adds up to 100 points", () => {
    const quiz = FORM_TEMPLATES.find((t) => t.id === "knowledge-quiz")!
    const total = quiz.fields.reduce((sum, f) => sum + (f.score?.points || 0), 0)
    expect(total).toBe(100)
  })

  it("theme colours are plain hex values and CTA links are safe", () => {
    for (const t of FORM_TEMPLATES) {
      for (const key of ["primaryColor", "backgroundColor", "textColor", "buttonColor", "buttonTextColor"] as const) {
        const v = (t.theme as any)[key]
        if (v) expect(v, `${t.id}.${key}`).toMatch(/^#[0-9a-f]{6}$/i)
      }
      for (const s of t.thank_you_screens) {
        if (s.ctaUrl) expect(s.ctaUrl.startsWith("/") || s.ctaUrl.startsWith("https://"), s.ctaUrl).toBe(true)
      }
    }
  })
})
