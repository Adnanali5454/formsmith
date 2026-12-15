import { NextResponse } from "next/server"
import { saveUpload } from "@/lib/uploads"
import { getPublishedForm } from "@/lib/forms"
import { rateLimit, getClientIp } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const MAX_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_EXTENSIONS = new Set(["pdf", "doc", "docx", "xls", "xlsx", "csv", "txt", "rtf", "jpg", "jpeg", "png", "gif", "webp"])
const ALLOWED_MIMES = new Set([
  "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv", "text/plain", "application/rtf",
  "image/jpeg", "image/png", "image/gif", "image/webp",
])

// Magic byte signatures for content validation
const MAGIC_BYTES: Record<string, number[][]> = {
  pdf: [[0x25, 0x50, 0x44, 0x46]],                    // %PDF
  jpg: [[0xFF, 0xD8, 0xFF]],                           // JPEG SOI
  jpeg: [[0xFF, 0xD8, 0xFF]],
  png: [[0x89, 0x50, 0x4E, 0x47]],                     // .PNG
  gif: [[0x47, 0x49, 0x46, 0x38]],                     // GIF8
  webp: [[0x52, 0x49, 0x46, 0x46]],                    // RIFF (WebP container)
  doc: [[0xD0, 0xCF, 0x11, 0xE0]],                     // OLE2 compound
  xls: [[0xD0, 0xCF, 0x11, 0xE0]],
  docx: [[0x50, 0x4B, 0x03, 0x04]],                    // PK (ZIP-based)
  xlsx: [[0x50, 0x4B, 0x03, 0x04]],
  rtf: [[0x7B, 0x5C, 0x72, 0x74]],                     // {\rt
}

function validateMagicBytes(buffer: ArrayBuffer, ext: string): boolean {
  const signatures = MAGIC_BYTES[ext]
  if (!signatures) return true // No signature check for txt/csv
  const bytes = new Uint8Array(buffer.slice(0, 8))
  return signatures.some((sig) => sig.every((b, i) => bytes[i] === b))
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const ip = getClientIp(request)
    const { slug } = await params
    if (!/^[a-z0-9][a-z0-9-]{0,100}$/.test(slug)) {
      return NextResponse.json({ error: "Invalid form" }, { status: 400 })
    }

    // Verify form exists and is published
    const form = await getPublishedForm(slug)
    if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 })

    const rl = await rateLimit(`form-upload:${slug}:${ip}`, 10, 3600000)
    if (!rl.success) return NextResponse.json({ error: "Upload limit reached" }, { status: 429 })

    const formData = await request.formData()
    const file = formData.get("file") as File
    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 })
    if (file.size > MAX_SIZE) return NextResponse.json({ error: "File too large (max 5MB)" }, { status: 400 })

    // Validate file extension
    const nameParts = file.name.split(".")
    const ext = (nameParts.length > 1 ? nameParts.pop() : "")?.toLowerCase() || ""
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json({ error: "File type not allowed" }, { status: 400 })
    }

    // Validate MIME type
    if (!ALLOWED_MIMES.has(file.type)) {
      return NextResponse.json({ error: "File type not allowed" }, { status: 400 })
    }

    // Validate magic bytes to prevent extension/MIME spoofing
    const buffer = await file.arrayBuffer()
    if (!validateMagicBytes(buffer, ext)) {
      return NextResponse.json({ error: "File content does not match its type" }, { status: 400 })
    }

    const stored = await saveUpload({ formId: form.id, filename: file.name, contentType: file.type, data: Buffer.from(buffer) })
    return NextResponse.json({ url: stored.url, id: stored.id, filename: file.name, size: file.size })
  } catch (err: any) {
    console.error("[form upload]", err)
    return NextResponse.json({ error: "Upload failed" }, { status: 500 })
  }
}
