import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getFormsOverviewStats } from "@/lib/forms"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET() {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const stats = await getFormsOverviewStats()
    return NextResponse.json(stats)
  } catch (err: any) {
    console.error("[admin forms stats]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
