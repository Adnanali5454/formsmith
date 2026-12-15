/**
 * Admin audit trail. Every builder action (create, publish, close, delete...) is written to the
 * `form_activity` table so you can see who changed what and when. Never throws: an audit write
 * must not fail the action it describes.
 */
import { sql } from "@/lib/db"

export async function logActivity(action: string, detail: string): Promise<void> {
  try {
    await sql`INSERT INTO form_activity (action, detail) VALUES (${action.slice(0, 80)}, ${detail.slice(0, 500)})`
  } catch (err) {
    console.warn("[activity] write failed:", err instanceof Error ? err.message : err)
  }
}
