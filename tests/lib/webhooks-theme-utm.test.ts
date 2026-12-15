import { describe, it, expect, vi, afterEach } from "vitest"
import crypto from "crypto"
import { webhookTargets, signWebhookBody, sendFormWebhook } from "@/lib/webhooks"
import { formThemeStyle } from "@/components/forms/form-theme"
import { escapeHtml } from "@/lib/utils"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("webhooks", () => {
  it("parses a comma-separated list and drops non-http targets", () => {
    vi.stubEnv("FORMS_WEBHOOK_URL", " https://a.example.com/h , ftp://x , http://b.example.com ,, ")
    expect(webhookTargets()).toEqual(["https://a.example.com/h", "http://b.example.com"])
  })

  it("signs the exact body with HMAC-SHA256", () => {
    const body = '{"a":1}'
    const expected = "sha256=" + crypto.createHmac("sha256", "s3cret").update(body).digest("hex")
    expect(signWebhookBody(body, "s3cret")).toBe(expected)
  })

  it("does nothing without targets", async () => {
    vi.stubEnv("FORMS_WEBHOOK_URL", "")
    const f = vi.fn()
    vi.stubGlobal("fetch", f)
    await sendFormWebhook("form.submitted", { x: 1 })
    expect(f).not.toHaveBeenCalled()
  })

  it("posts a signed event to every target and swallows failures", async () => {
    vi.stubEnv("FORMS_WEBHOOK_URL", "https://a.example.com,https://b.example.com")
    vi.stubEnv("FORMS_WEBHOOK_SECRET", "k")
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const calls: any[] = []
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      calls.push({ url, init })
      if (url.includes("b.")) throw new Error("down")
      return new Response("ok")
    }))
    await sendFormWebhook("form.submitted", { form_slug: "s" })
    expect(calls).toHaveLength(2)
    const { init } = calls[0]
    expect(init.headers["X-Formsmith-Event"]).toBe("form.submitted")
    expect(init.headers["X-Formsmith-Signature"]).toBe(signWebhookBody(init.body, "k"))
    expect(JSON.parse(init.body)).toMatchObject({ event: "form.submitted", data: { form_slug: "s" } })
  })
})

describe("formThemeStyle", () => {
  it("maps hex colours to CSS variables", () => {
    expect(formThemeStyle({ primaryColor: "#123456", buttonColor: "#abc", buttonTextColor: "#ffffff" })).toEqual({
      "--gold": "#123456", "--goldtext": "#123456", "--btn": "#abc", "--btn-ink": "#ffffff",
    })
  })
  it("ignores anything that is not a plain hex colour", () => {
    expect(formThemeStyle({ primaryColor: "red; background:url(x)", buttonColor: "rgb(0,0,0)" })).toEqual({})
    expect(formThemeStyle(null)).toEqual({})
  })
})

describe("escapeHtml", () => {
  it("escapes the five HTML-significant characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;")
    expect(escapeHtml(null)).toBe("")
  })
})

describe("getStoredUtm", () => {
  function fakeBrowser(search: string, store: Record<string, string> = {}) {
    vi.stubGlobal("window", { location: { search } })
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v },
    })
    return store
  }

  it("returns {} on the server", async () => {
    const { getStoredUtm } = await import("@/components/forms/utm")
    expect(getStoredUtm()).toEqual({})
  })

  it("reads utm_* from the URL and remembers them for the visit", async () => {
    const { getStoredUtm } = await import("@/components/forms/utm")
    const store = fakeBrowser("?utm_source=news&utm_campaign=spring&other=x")
    expect(getStoredUtm()).toEqual({ utm_source: "news", utm_campaign: "spring" })
    fakeBrowser("", store)
    expect(getStoredUtm()).toEqual({ utm_source: "news", utm_campaign: "spring" })
  })

  it("survives corrupt storage", async () => {
    const { getStoredUtm } = await import("@/components/forms/utm")
    fakeBrowser("", { "formsmith:utm": "{not json" })
    expect(getStoredUtm()).toEqual({})
  })
})
