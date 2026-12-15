import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getPublishedForm, sanitizeFormForPublic, recordFormView } from "@/lib/forms"
import FormRenderer from "@/components/forms/FormRenderer"
import { formThemeStyle } from "@/components/forms/form-theme"
import "@/components/forms/theme.css"
import "@/components/forms/forms.css"

function FormPageShell({ theme, children }: { theme?: any; children: React.ReactNode }) {
  return <div className="fs" style={formThemeStyle(theme)}>{children}</div>
}

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const form = await getPublishedForm(slug)
  if (!form) return { title: "Form Not Found" }
  return {
    title: form.settings?.metaTitle || form.title,
    description: form.settings?.metaDescription || form.description || `Fill out ${form.title}`,
    openGraph: {
      title: form.settings?.metaTitle || form.title,
      description: form.settings?.metaDescription || form.description || undefined,
      images: form.settings?.metaImage ? [form.settings.metaImage] : undefined,
    },
  }
}

export default async function FormPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const form = await getPublishedForm(slug)
  if (!form) notFound()

  // Check if closed
  if (form.status === "closed") {
    return (
      <FormPageShell theme={form.theme}>
        <div className="frm">
          <main id="main" className="frm-center">
            <div className="frm-box">
              <h1>This form is no longer accepting responses</h1>
              <p className="lede">The form &quot;{form.title}&quot; has been closed. Thank you for your interest.</p>
              <div className="act">
                <a href="/" className="btn btn--primary">Back to home</a>
              </div>
            </div>
          </main>
        </div>
      </FormPageShell>
    )
  }

  // Count the view (fire-and-forget; a failed counter must never break the page)
  recordFormView(form.slug).catch(() => {})

  // If password-protected, only pass minimal data (no fields, no sensitive settings)
  if (form.settings?.passwordProtection) {
    const minimalForm = {
      id: form.id,
      title: form.title,
      slug: form.slug,
      description: form.description,
      status: form.status,
      settings: { passwordProtection: true }, // boolean flag only, not the actual hash
      theme: form.theme,
      fields: [],
      welcome_screen: {},
      thank_you_screens: [],
      logic_jumps: [],
      calculations: [],
    }
    return <FormPageShell theme={form.theme}><FormRenderer form={minimalForm} /></FormPageShell>
  }

  // Strip sensitive data before passing to client
  return <FormPageShell theme={form.theme}><FormRenderer form={sanitizeFormForPublic(form)} /></FormPageShell>
}
