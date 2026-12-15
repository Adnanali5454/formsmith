/**
 * UTM capture for public forms. The first time a visitor lands with utm_* parameters they are kept in
 * sessionStorage, so a form opened later in the same visit still records where the visitor came from.
 * The values are sent with the submission as hidden fields.
 */
const KEY = "formsmith:utm"
const PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const

export function getStoredUtm(): Record<string, string> {
  if (typeof window === "undefined") return {}
  const fromUrl: Record<string, string> = {}
  try {
    const sp = new URLSearchParams(window.location.search)
    for (const k of PARAMS) {
      const v = sp.get(k)
      if (v) fromUrl[k] = v.slice(0, 200)
    }
    if (Object.keys(fromUrl).length > 0) {
      sessionStorage.setItem(KEY, JSON.stringify(fromUrl))
      return fromUrl
    }
    const stored = JSON.parse(sessionStorage.getItem(KEY) || "{}")
    return stored && typeof stored === "object" ? stored : {}
  } catch {
    return fromUrl
  }
}
