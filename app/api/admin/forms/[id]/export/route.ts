import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { exportSubmissionsCSV, exportSubmissionsXLSX, getForm } from "@/lib/forms"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin()
  if (authError) return authError
  try {
    const { id } = await params
    const { searchParams } = new URL(request.url)
    const format = searchParams.get("format") || "csv"
    const form = await getForm(id)
    if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const safeName = form.title.replace(/[^a-z0-9]/gi, "_").slice(0, 40)

    if (format === "xlsx") {
      const buffer = await exportSubmissionsXLSX(id)
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${safeName}_responses.xlsx"`,
        },
      })
    }

    const csv = await exportSubmissionsCSV(id)
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="${safeName}_responses.csv"`,
      },
    })
  } catch (err: any) {
    console.error("[admin export]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
