import { requireAdmin } from "@/lib/admin-auth"
import { redirect } from "next/navigation"
import FormsClient from "./FormsClient"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export default async function FormsPage() {
  const auth = await requireAdmin()
  if (auth) redirect("/admin/login")
  return <FormsClient />
}
