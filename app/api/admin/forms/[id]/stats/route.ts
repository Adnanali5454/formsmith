import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getFormStats } from "@/lib/forms"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id } = await params
    const stats = await getFormStats(id)
    return NextResponse.json(stats)
  } catch (err: any) {
    console.error("[admin stats]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
