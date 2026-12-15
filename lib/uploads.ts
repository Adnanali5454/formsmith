import { sql } from "@/lib/db"

/**
 * File uploads from public forms are stored in Postgres (`form_uploads.data`, BYTEA).
 *
 * That keeps the app to one moving part: no bucket, no volume, and backups of the database include
 * the files. Uploads are capped at 5 MB and rate limited, so this stays small for typical use. If you
 * expect many large files, swap `saveUpload` / `readUpload` for an S3 client; nothing else changes.
 */

export interface StoredUpload {
  id: string
  url: string
}

export async function saveUpload(input: { formId: string; filename: string; contentType: string; data: Buffer }): Promise<StoredUpload> {
  const rows = await sql`
    INSERT INTO form_uploads (form_id, filename, content_type, size_bytes, data)
    VALUES (${input.formId}, ${input.filename.slice(0, 200)}, ${input.contentType}, ${input.data.length}, ${input.data})
    RETURNING id
  `
  const id = rows[0].id as string
  return { id, url: `/api/forms/files/${id}` }
}

export async function readUpload(id: string): Promise<{ filename: string; contentType: string; data: Buffer } | null> {
  const rows = await sql`SELECT filename, content_type, data FROM form_uploads WHERE id = ${id}`
  if (!rows[0]) return null
  return { filename: rows[0].filename, contentType: rows[0].content_type, data: rows[0].data }
}
