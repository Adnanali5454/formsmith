import { NextResponse } from "next/server"
import { readUpload } from "@/lib/uploads"
import { requireAdmin } from "@/lib/admin-auth"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const INLINE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"])

/**
 * Download a file a respondent uploaded. Admin only: uploads can contain personal documents
 * (resumes, IDs), so they are never public. Images and PDFs open inline, everything else downloads.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const file = await readUpload(id)
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const disposition = INLINE_TYPES.has(file.contentType) ? "inline" : "attachment"
  const safeName = file.filename.replace(/[^\w.\- ]+/g, "_")
  return new NextResponse(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.data.length),
      "Content-Disposition": `${disposition}; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "private, no-store",
    },
  })
}
