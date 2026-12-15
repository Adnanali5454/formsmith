import crypto from "crypto"

/**
 * Global outbound webhooks.
 *
 * Set FORMS_WEBHOOK_URL (one URL, or several separated by commas) to receive a JSON POST for every
 * completed submission on every form (event `form.submitted`). With FORMS_WEBHOOK_SECRET set, each
 * request carries `X-Formsmith-Signature: sha256=<hex HMAC of the raw body>` and `X-Formsmith-Timestamp`,
 * so the receiver can verify it came from this app.
 *
 * This is separate from the per-form "Webhook URL" setting in the builder, which posts one form's
 * submissions to one URL. Delivery is best effort: a 5 second timeout, no retries, and a failure never
 * breaks a submission. Point it at Zapier, Make, n8n, a CRM or your own endpoint.
 */

export type FormWebhookEvent = "form.submitted"

export function webhookTargets(): string[] {
  return (process.env.FORMS_WEBHOOK_URL || "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u))
}

export function signWebhookBody(body: string, secret: string): string {
  return "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex")
}

export async function sendFormWebhook(event: FormWebhookEvent, data: Record<string, unknown>): Promise<void> {
  const targets = webhookTargets()
  if (targets.length === 0) return
  const body = JSON.stringify({ event, sent_at: new Date().toISOString(), data })
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "Formsmith-Webhook/1.0",
    "X-Formsmith-Event": event,
    "X-Formsmith-Timestamp": String(Math.floor(Date.now() / 1000)),
  }
  const secret = process.env.FORMS_WEBHOOK_SECRET
  if (secret) headers["X-Formsmith-Signature"] = signWebhookBody(body, secret)

  await Promise.all(
    targets.map(async (url) => {
      try {
        const res = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(5000) })
        if (!res.ok) console.warn(`[webhook] ${event} -> ${new URL(url).host}: HTTP ${res.status}`)
      } catch (err) {
        console.warn(`[webhook] ${event} -> ${new URL(url).host} failed:`, err instanceof Error ? err.message : err)
      }
    }),
  )
}
