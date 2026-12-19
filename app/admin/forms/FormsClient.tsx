"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { toast } from "sonner"
import {
  Plus, Search, MoreHorizontal, Eye, Copy, Download, Trash2, ExternalLink,
  GripVertical, ChevronDown, ChevronUp, ChevronRight, X, Check, Save, Loader2,
  Type, AlignLeft, Mail, Phone, Hash, Link, CircleDot, CheckSquare,
  Image, ToggleLeft, Star, Sliders, TrendingUp, Grid3x3, ArrowUpDown,
  Calendar, Upload, MessageSquare, Heading, Minus, Scale, ShieldCheck,
  UserCircle, MapPin, EyeOff, PenTool, ClipboardList, BarChart3,
  FileText, Sparkles, Share2, Settings, Brain, Newspaper, Briefcase,
  ShoppingCart, Clock, Monitor, Heart, CalendarCheck, ThumbsUp,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

interface Form {
  id: string; title: string; slug: string; description: string | null; status: string
  settings: any; theme: any; fields: any[]; welcome_screen: any; thank_you_screens: any[]
  logic_jumps: any[]; calculations: any[]; notification_emails: string[] | null
  views: number; starts: number; submissions_count: number; partial_submissions: number
  avg_completion_seconds: number; created_at: string; updated_at: string
}

interface Template {
  id: string; title: string; description: string; category: string; icon: string; fieldCount: number
}

interface Submission {
  id: string; form_id: string; respondent_email: string | null; respondent_name: string | null
  answers: Record<string, any>; hidden_fields: Record<string, any>; metadata: Record<string, any>
  score: number | null; outcome: string | null; is_complete: boolean; landed_at: string | null; submitted_at: string
}

type View = "list" | "builder"
type BuilderTab = "build" | "logic" | "design" | "share" | "responses" | "analytics"

const FIELD_TYPE_ICONS: Record<string, any> = {
  short_text: Type, long_text: AlignLeft, email: Mail, phone: Phone, number: Hash, url: Link,
  single_select: CircleDot, multi_select: CheckSquare, dropdown: ChevronDown, picture_choice: Image,
  yes_no: ToggleLeft, rating: Star, opinion_scale: Sliders, nps: TrendingUp,
  matrix: Grid3x3, ranking: ArrowUpDown, date: Calendar, file_upload: Upload,
  statement: MessageSquare, heading: Heading, divider: Minus, legal: Scale, consent: ShieldCheck,
  contact_info: UserCircle, address: MapPin, hidden: EyeOff, signature: PenTool,
}

const FIELD_CATEGORIES = [
  { label: "Text", types: ["short_text", "long_text", "email", "phone", "url", "number"] },
  { label: "Choice", types: ["single_select", "multi_select", "dropdown", "picture_choice", "yes_no"] },
  { label: "Rating", types: ["rating", "opinion_scale", "nps"] },
  { label: "Advanced", types: ["matrix", "ranking"] },
  { label: "Contact", types: ["contact_info", "address"] },
  { label: "Date & Upload", types: ["date", "file_upload"] },
  { label: "Legal", types: ["legal", "consent"] },
  { label: "Layout", types: ["heading", "statement", "divider"] },
  { label: "Hidden", types: ["hidden", "signature"] },
]

const TEMPLATE_ICONS: Record<string, any> = {
  MessageSquare, ThumbsUp, CalendarCheck, Briefcase, Brain, Newspaper,
  ShoppingCart, Clock, Monitor, Heart,
}

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700",
  published: "bg-green-100 text-green-700",
  closed: "bg-red-100 text-red-700",
  archived: "bg-yellow-100 text-yellow-700",
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════

export default function FormsClient() {
  const [view, setView] = useState<View>("list")
  const [forms, setForms] = useState<Form[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [editingForm, setEditingForm] = useState<Form | null>(null)
  const [activeTab, setActiveTab] = useState<BuilderTab>("build")
  const [showNewModal, setShowNewModal] = useState(false)
  const [templates, setTemplates] = useState<Template[]>([])
  const [overviewStats, setOverviewStats] = useState<any>(null)

  // ═══ Data Fetching ═══
  const fetchForms = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (search) params.set("search", search)
      if (statusFilter) params.set("status", statusFilter)
      const res = await fetch(`/api/admin/forms?${params}`)
      const data = await res.json()
      setForms(data.forms || [])
    } catch { toast.error("Failed to load forms") }
    setLoading(false)
  }, [search, statusFilter])

  useEffect(() => { fetchForms() }, [fetchForms])

  useEffect(() => {
    fetch("/api/admin/forms/stats").then(r => r.json()).then(setOverviewStats).catch(() => {})
  }, [])

  const fetchTemplates = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/forms/templates")
      if (res.ok) {
        const data = await res.json()
        setTemplates(data.templates || [])
      } else {
        toast.error("Failed to load form templates")
      }
    } catch (err: any) {
      toast.error(`Network error loading templates: ${err.message}`)
    }
  }, [])

  // ═══ Actions ═══
  const createForm = async (title: string, templateId?: string) => {
    try {
      const res = await fetch("/api/admin/forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, templateId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success("Form created")
      setShowNewModal(false)
      openBuilder(data.form)
    } catch (e: any) { toast.error(e.message) }
  }

  const openBuilder = async (form: Form) => {
    // Re-fetch to get full data
    const res = await fetch(`/api/admin/forms/${form.id}`)
    const data = await res.json()
    setEditingForm(data.form)
    setActiveTab("build")
    setView("builder")
  }

  const duplicateForm = async (id: string) => {
    const res = await fetch(`/api/admin/forms/${id}/duplicate`, { method: "POST" })
    if (res.ok) { toast.success("Form duplicated"); fetchForms() }
    else toast.error("Failed to duplicate")
  }

  const deleteFormAction = async (id: string) => {
    if (!confirm("Delete this form and all its responses?")) return
    const res = await fetch(`/api/admin/forms/${id}`, { method: "DELETE" })
    if (res.ok) { toast.success("Form deleted"); fetchForms() }
    else toast.error("Failed to delete")
  }

  const publishFormAction = async (id: string) => {
    const res = await fetch(`/api/admin/forms/${id}/publish`, { method: "POST" })
    if (res.ok) {
      toast.success("Form published")
      const data = await res.json()
      if (editingForm?.id === id) setEditingForm(data.form)
      fetchForms()
    } else toast.error("Failed to publish")
  }

  const closeFormAction = async (id: string) => {
    const res = await fetch(`/api/admin/forms/${id}/close`, { method: "POST" })
    if (res.ok) {
      toast.success("Form closed")
      const data = await res.json()
      if (editingForm?.id === id) setEditingForm(data.form)
      fetchForms()
    } else toast.error("Failed to close")
  }

  const exportForm = async (id: string, format: string) => {
    window.open(`/api/admin/forms/${id}/export?format=${format}`, "_blank")
  }

  // ═══ RENDER ═══
  if (view === "builder" && editingForm) {
    return <FormBuilder form={editingForm} setForm={setEditingForm} activeTab={activeTab} setActiveTab={setActiveTab} onBack={() => { setView("list"); fetchForms() }} onPublish={() => publishFormAction(editingForm.id)} onClose={() => closeFormAction(editingForm.id)} />
  }

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Forms</h1>
          <p className="text-sm text-gray-500 mt-1">Build and manage forms with a Typeform-like experience</p>
        </div>
        <Button onClick={() => { setShowNewModal(true); fetchTemplates() }} className="gap-2 bg-[#111827]">
          <Plus className="w-4 h-4" /> New Form
        </Button>
      </div>

      {/* ═══ Stats Cards ═══ */}
      {overviewStats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          {[
            { label: "Total Forms", value: overviewStats.total, icon: ClipboardList, color: "text-[#111827]" },
            { label: "Published", value: overviewStats.published, icon: Eye, color: "text-green-600" },
            { label: "Submissions", value: overviewStats.submissions, icon: FileText, color: "text-blue-600" },
            { label: "Total Views", value: overviewStats.views, icon: BarChart3, color: "text-purple-600" },
            { label: "Completion", value: `${overviewStats.completionRate}%`, icon: Check, color: "text-[#6366F1]" },
          ].map(s => (
            <Card key={s.label}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-gray-500">{s.label}</CardTitle>
                <s.icon className={`w-4 h-4 ${s.color}`} />
              </CardHeader>
              <CardContent><div className={`text-2xl font-bold ${s.color}`}>{s.value}</div></CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ═══ Search / Filter ═══ */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search forms..." className="w-full pl-10 pr-4 py-2 border rounded-lg text-sm"
          />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="border rounded-lg px-3 py-2 text-sm">
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      {/* ═══ Forms Table ═══ */}
      {loading ? (
        <div className="text-center py-12 text-gray-400">Loading...</div>
      ) : forms.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-600 mb-2">No forms yet</h3>
            <p className="text-sm text-gray-400 mb-4">Create your first form or start from a template</p>
            <Button onClick={() => { setShowNewModal(true); fetchTemplates() }} className="bg-[#111827]">
              <Plus className="w-4 h-4 mr-2" /> Create Form
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="bg-white border rounded-lg overflow-x-auto max-h-[calc(100vh-280px)] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b sticky top-0 z-10">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Form</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Status</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600 hidden sm:table-cell">Responses</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Views</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Completion</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Updated</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {forms.map(form => (
                <tr key={form.id} className="border-b last:border-0 hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => openBuilder(form)} className="font-medium text-[#111827] hover:underline text-left">
                        {form.title}
                      </button>
                      {form.status === "published" && (
                        <a href={`/f/${form.slug}`} target="_blank" rel="noopener noreferrer" title="View live form" className="text-green-600 hover:text-green-800 shrink-0">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    {form.description && <p className="text-xs text-gray-400 mt-0.5 truncate max-w-xs">{form.description}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[form.status] || "bg-gray-100"}`}>
                      {form.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right hidden sm:table-cell">{form.submissions_count}</td>
                  <td className="px-4 py-3 text-right hidden md:table-cell">{form.views}</td>
                  <td className="px-4 py-3 text-right hidden md:table-cell">
                    {form.starts > 0 ? `${Math.min(100, Math.round((form.submissions_count / form.starts) * 100))}%` : "—"}
                  </td>
                  <td className="px-4 py-3 text-right text-gray-400 text-xs hidden lg:table-cell">
                    {new Date(form.updated_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <FormActionsMenu
                      form={form}
                      onEdit={() => openBuilder(form)}
                      onDuplicate={() => duplicateForm(form.id)}
                      onDelete={() => deleteFormAction(form.id)}
                      onPublish={() => publishFormAction(form.id)}
                      onClose={() => closeFormAction(form.id)}
                      onExportCSV={() => exportForm(form.id, "csv")}
                      onExportXLSX={() => exportForm(form.id, "xlsx")}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ═══ New Form Modal ═══ */}
      {showNewModal && <NewFormModal templates={templates} onCreate={createForm} onClose={() => setShowNewModal(false)} />}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// FORM ACTIONS MENU
// ═══════════════════════════════════════════════════════════════════════════════

function FormActionsMenu({ form, onEdit, onDuplicate, onDelete, onPublish, onClose, onExportCSV, onExportXLSX }: {
  form: Form; onEdit: () => void; onDuplicate: () => void; onDelete: () => void; onPublish: () => void; onClose: () => void; onExportCSV: () => void; onExportXLSX: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="p-1 hover:bg-gray-100 rounded"><MoreHorizontal className="w-4 h-4" /></button>
      {open && (
        <div className="absolute right-0 top-8 z-20 bg-white border rounded-lg shadow-lg py-1 w-44">
          <button onClick={() => { onEdit(); setOpen(false) }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 w-full text-left"><Settings className="w-3.5 h-3.5" /> Edit</button>
          {form.status === "published" && (
            <a href={`/f/${form.slug}`} target="_blank" className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 w-full text-left"><ExternalLink className="w-3.5 h-3.5" /> Preview</a>
          )}
          <button onClick={() => { onDuplicate(); setOpen(false) }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 w-full text-left"><Copy className="w-3.5 h-3.5" /> Duplicate</button>
          {form.status !== "published" && (
            <button onClick={() => { onPublish(); setOpen(false) }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 w-full text-left text-green-600"><Eye className="w-3.5 h-3.5" /> Publish</button>
          )}
          {form.status === "published" && (
            <button onClick={() => { onClose(); setOpen(false) }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 w-full text-left text-red-600"><X className="w-3.5 h-3.5" /> Close</button>
          )}
          <button onClick={() => { onExportCSV(); setOpen(false) }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 w-full text-left"><Download className="w-3.5 h-3.5" /> Export CSV</button>
          <button onClick={() => { onExportXLSX(); setOpen(false) }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 w-full text-left"><Download className="w-3.5 h-3.5" /> Export XLSX</button>
          <hr className="my-1" />
          <button onClick={() => { onDelete(); setOpen(false) }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-red-50 w-full text-left text-red-600"><Trash2 className="w-3.5 h-3.5" /> Delete</button>
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// NEW FORM MODAL
// ═══════════════════════════════════════════════════════════════════════════════

function NewFormModal({ templates, onCreate, onClose }: { templates: Template[]; onCreate: (title: string, templateId?: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"scratch" | "template">("scratch")
  const [title, setTitle] = useState("")

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl max-w-2xl w-full max-h-[80vh] overflow-auto">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-lg font-bold">Create New Form</h2>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <div className="flex border-b">
          <button onClick={() => setTab("scratch")} className={`px-6 py-3 text-sm font-medium border-b-2 ${tab === "scratch" ? "border-[#111827] text-[#111827]" : "border-transparent text-gray-500"}`}>
            Start from scratch
          </button>
          <button onClick={() => setTab("template")} className={`px-6 py-3 text-sm font-medium border-b-2 ${tab === "template" ? "border-[#111827] text-[#111827]" : "border-transparent text-gray-500"}`}>
            Use a template
          </button>
        </div>
        <div className="p-6">
          {tab === "scratch" ? (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Form Title</label>
                <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Contact Form" className="w-full border rounded-lg px-3 py-2 text-sm" autoFocus />
              </div>
              <Button onClick={() => title.trim() && onCreate(title.trim())} disabled={!title.trim()} className="bg-[#111827]">Create Form</Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              {templates.map(t => {
                const Icon = TEMPLATE_ICONS[t.icon] || ClipboardList
                return (
                  <button key={t.id} onClick={() => onCreate(t.title, t.id)} className="border rounded-lg p-4 text-left hover:border-[#6366F1] hover:bg-indigo-50/40 transition-all">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-10 h-10 bg-[#111827] rounded-lg flex items-center justify-center">
                        <Icon className="w-5 h-5 text-[#6366F1]" />
                      </div>
                      <div>
                        <h3 className="font-medium text-sm">{t.title}</h3>
                        <span className="text-xs text-gray-400">{t.fieldCount} fields</span>
                      </div>
                    </div>
                    <p className="text-xs text-gray-500">{t.description}</p>
                    <span className="inline-block mt-2 text-xs px-2 py-0.5 bg-gray-100 rounded">{t.category}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// FORM BUILDER
// ═══════════════════════════════════════════════════════════════════════════════

function FormBuilder({ form, setForm, activeTab, setActiveTab, onBack, onPublish, onClose }: {
  form: Form; setForm: (f: Form) => void; activeTab: BuilderTab; setActiveTab: (t: BuilderTab) => void
  onBack: () => void; onPublish: () => void; onClose: () => void
}) {
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle")
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(form.fields[0]?.id || null)
  const [showFieldPicker, setShowFieldPicker] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const selectedField = form.fields.find(f => f.id === selectedFieldId) || null

  // Auto-save
  const autoSave = useCallback(async (updatedForm: Form) => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      setSaveStatus("saving")
      try {
        const res = await fetch(`/api/admin/forms/${updatedForm.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: updatedForm.title,
            description: updatedForm.description,
            fields: updatedForm.fields,
            settings: updatedForm.settings,
            theme: updatedForm.theme,
            welcome_screen: updatedForm.welcome_screen,
            thank_you_screens: updatedForm.thank_you_screens,
            logic_jumps: updatedForm.logic_jumps,
            calculations: updatedForm.calculations,
            notification_emails: updatedForm.notification_emails,
          }),
        })
        if (res.ok) {
          const data = await res.json()
          setForm(data.form)
          setSaveStatus("saved")
          setTimeout(() => setSaveStatus("idle"), 2000)
        }
      } catch {
        setSaveStatus("idle")
      }
    }, 2000)
  }, [setForm])

  const updateForm = useCallback((updates: Partial<Form>) => {
    const updated = { ...form, ...updates }
    setForm(updated)
    autoSave(updated)
  }, [form, setForm, autoSave])

  const updateField = useCallback((fieldId: string, updates: Partial<any>) => {
    const newFields = form.fields.map(f => f.id === fieldId ? { ...f, ...updates } : f)
    updateForm({ fields: newFields })
  }, [form.fields, updateForm])

  const addField = useCallback((type: string) => {
    const id = crypto.randomUUID().slice(0, 8)
    const labels: Record<string, string> = {
      short_text: "Short text", long_text: "Long text", email: "Email", phone: "Phone", number: "Number", url: "URL",
      single_select: "Choose one", multi_select: "Choose many", dropdown: "Dropdown", picture_choice: "Picture choice",
      yes_no: "Yes or No", rating: "Rating", opinion_scale: "Scale", nps: "NPS Score",
      matrix: "Matrix", ranking: "Ranking", date: "Date", file_upload: "File upload",
      statement: "Statement", heading: "Heading", divider: "", legal: "Legal", consent: "Consent",
      contact_info: "Contact info", address: "Address", hidden: "Hidden field", signature: "Signature",
    }
    const props: Record<string, any> = {
      single_select: { options: [{ id: crypto.randomUUID().slice(0, 8), label: "Option 1", value: "Option 1" }], layout: "list", allowOther: false, alphabetShortcuts: true },
      multi_select: { options: [{ id: crypto.randomUUID().slice(0, 8), label: "Option 1", value: "Option 1" }], layout: "list", allowOther: false },
      dropdown: { options: [{ id: crypto.randomUUID().slice(0, 8), label: "Option 1", value: "Option 1" }], searchable: false, alphabeticalSort: false },
      rating: { maxRating: 5, icon: "star" },
      opinion_scale: { min: 1, max: 5, startAtZero: false, showLabels: true },
      nps: { leftLabel: "Not likely", centerLabel: "Neutral", rightLabel: "Very likely" },
      matrix: { rows: [{ id: crypto.randomUUID().slice(0, 8), label: "Row 1" }], columns: [{ id: crypto.randomUUID().slice(0, 8), label: "Column 1" }], allowMultiplePerRow: false },
      ranking: { options: [{ id: crypto.randomUUID().slice(0, 8), label: "Item 1" }] },
      file_upload: { maxSizeMB: 10, allowedTypes: ["application/pdf", "image/jpeg", "image/png"], maxFiles: 1 },
      date: { includeTime: false, format: "US" },
      heading: { size: "h2" },
      statement: { buttonText: "Continue", showQuotationMarks: false },
      contact_info: { showName: true, showEmail: true, showPhone: false, showCompany: false, showRole: false },
      address: { includeCountry: true, includeLine2: false, includeState: true, includeZip: true },
    }
    const newField = {
      id, type, label: labels[type] || type, description: null, placeholder: null,
      required: false, properties: props[type] || {}, validations: null, logic: null,
      imageUrl: null, videoUrl: null, score: null, ref: null,
    }
    updateForm({ fields: [...form.fields, newField] })
    setSelectedFieldId(id)
    setShowFieldPicker(false)
  }, [form.fields, updateForm])

  const removeField = useCallback((fieldId: string) => {
    updateForm({ fields: form.fields.filter(f => f.id !== fieldId) })
    if (selectedFieldId === fieldId) setSelectedFieldId(form.fields[0]?.id || null)
  }, [form.fields, selectedFieldId, updateForm])

  const moveField = useCallback((fromIdx: number, toIdx: number) => {
    const newFields = [...form.fields]
    const [moved] = newFields.splice(fromIdx, 1)
    newFields.splice(toIdx, 0, moved)
    updateForm({ fields: newFields })
  }, [form.fields, updateForm])

  const tabs: { key: BuilderTab; label: string }[] = [
    { key: "build", label: "Build" }, { key: "logic", label: "Logic" },
    { key: "design", label: "Design" }, { key: "share", label: "Share" },
    { key: "responses", label: "Responses" }, { key: "analytics", label: "Analytics" },
  ]

  return (
    <div className="max-w-[1400px] mx-auto">
      {/* ═══ Header ═══ */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="text-sm text-gray-500 hover:text-gray-700">← Back</button>
          <input
            type="text" value={form.title}
            onChange={e => updateForm({ title: e.target.value })}
            className="text-xl font-bold bg-transparent border-none outline-none"
          />
          <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[form.status] || ""}`}>{form.status}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-400">
            {saveStatus === "saving" && <><Loader2 className="w-3 h-3 inline animate-spin mr-1" />Saving...</>}
            {saveStatus === "saved" && <><Check className="w-3 h-3 inline text-green-500 mr-1" />Saved</>}
          </span>
          {form.status !== "published" && (
            <Button onClick={onPublish} size="sm" className="bg-green-600 hover:bg-green-700 text-white">Publish</Button>
          )}
          {form.status === "published" && (
            <>
              <a href={`/f/${form.slug}`} target="_blank" rel="noopener noreferrer">
                <Button size="sm" variant="outline" className="gap-1.5"><ExternalLink className="w-3.5 h-3.5" /> View Form</Button>
              </a>
              <Button onClick={onClose} size="sm" variant="outline" className="text-red-600 border-red-200">Close Form</Button>
            </>
          )}
        </div>
      </div>

      {/* ═══ Tab Bar ═══ */}
      <div className="flex gap-1 bg-gray-100 p-1 rounded-lg mb-4">
        {tabs.map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)} className={`px-4 py-2 text-sm rounded-md transition-all ${activeTab === t.key ? "bg-white shadow font-medium text-[#111827]" : "text-gray-500 hover:text-gray-700"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ═══ Tab Content ═══ */}
      {activeTab === "build" && (
        <BuildTab form={form} selectedFieldId={selectedFieldId} selectedField={selectedField}
          setSelectedFieldId={setSelectedFieldId} updateField={updateField} addField={addField}
          removeField={removeField} moveField={moveField}
          showFieldPicker={showFieldPicker} setShowFieldPicker={setShowFieldPicker} />
      )}
      {activeTab === "logic" && <LogicTab form={form} updateForm={updateForm} />}
      {activeTab === "design" && <DesignTab form={form} updateForm={updateForm} />}
      {activeTab === "share" && <ShareTab form={form} onPublish={onPublish} />}
      {activeTab === "responses" && <ResponsesTab form={form} />}
      {activeTab === "analytics" && <AnalyticsTab form={form} />}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// BUILD TAB
// ═══════════════════════════════════════════════════════════════════════════════

function BuildTab({ form, selectedFieldId, selectedField, setSelectedFieldId, updateField, addField, removeField, moveField, showFieldPicker, setShowFieldPicker }: {
  form: Form; selectedFieldId: string | null; selectedField: any; setSelectedFieldId: (id: string | null) => void
  updateField: (id: string, u: any) => void; addField: (type: string) => void; removeField: (id: string) => void
  moveField: (from: number, to: number) => void; showFieldPicker: boolean; setShowFieldPicker: (v: boolean) => void
}) {
  const inputFields = form.fields.filter(f => !["heading", "statement", "divider"].includes(f.type))
  let questionNum = 0

  return (
    <div className="grid grid-cols-12 gap-4" style={{ minHeight: "70vh" }}>
      {/* ═══ LEFT: Field List + Add Field ═══ */}
      <div className="col-span-3 flex flex-col gap-3" style={{ maxHeight: "75vh" }}>
        {/* Field list (scrollable) */}
        <div className="bg-white border rounded-lg p-3 overflow-y-auto flex-1 min-h-0">
          <div className="text-xs font-semibold text-gray-400 uppercase mb-2">Questions</div>
          {form.fields.map((field, idx) => {
            const isInput = !["heading", "statement", "divider"].includes(field.type)
            if (isInput) questionNum++
            const Icon = FIELD_TYPE_ICONS[field.type] || Type
            return (
              <button
                key={field.id}
                onClick={() => setSelectedFieldId(field.id)}
                className={`w-full flex items-center gap-2 px-2 py-2 rounded text-left text-sm mb-1 group transition-all ${selectedFieldId === field.id ? "bg-[#111827] text-white" : "hover:bg-gray-50"}`}
              >
                <GripVertical className="w-3 h-3 opacity-30" />
                {isInput && <span className="text-xs font-mono w-5 text-center">{questionNum}</span>}
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate flex-1">{field.label || field.type}</span>
                {field.required && <span className="w-1.5 h-1.5 bg-red-400 rounded-full flex-shrink-0" />}
                <span role="button" tabIndex={0} aria-label="Move up" onClick={e => { e.stopPropagation(); if (idx > 0) moveField(idx, idx - 1) }} className={`opacity-0 group-hover:opacity-100 ${idx === 0 ? "invisible" : ""}`}>
                  <ChevronUp className="w-3 h-3" />
                </span>
                <span role="button" tabIndex={0} aria-label="Move down" onClick={e => { e.stopPropagation(); if (idx < form.fields.length - 1) moveField(idx, idx + 1) }} className={`opacity-0 group-hover:opacity-100 ${idx === form.fields.length - 1 ? "invisible" : ""}`}>
                  <ChevronDown className="w-3 h-3" />
                </span>
                <span role="button" tabIndex={0} aria-label="Delete field" onClick={e => { e.stopPropagation(); removeField(field.id) }} className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-600">
                  <Trash2 className="w-3 h-3" />
                </span>
              </button>
            )
          })}
        </div>

        {/* Add Field button + inline picker (below field list, never clipped) */}
        <div>
          <Button variant="outline" size="sm" className="w-full" onClick={() => setShowFieldPicker(!showFieldPicker)}>
            <Plus className="w-3 h-3 mr-1" /> {showFieldPicker ? "Close" : "Add Field"}
          </Button>
          {showFieldPicker && (
            <div className="mt-2 bg-white border rounded-lg shadow-lg p-3 max-h-64 overflow-y-auto">
              {FIELD_CATEGORIES.map(cat => (
                <div key={cat.label} className="mb-2.5">
                  <div className="text-[10px] font-semibold text-gray-400 uppercase mb-1">{cat.label}</div>
                  <div className="grid grid-cols-2 gap-0.5">
                    {cat.types.map(type => {
                      const Icon = FIELD_TYPE_ICONS[type] || Type
                      return (
                        <button key={type} onClick={() => addField(type)} className="flex items-center gap-1.5 px-2 py-1.5 rounded text-xs hover:bg-gray-50 text-left">
                          <Icon className="w-3 h-3 text-gray-500 flex-shrink-0" /> {type.replace(/_/g, " ")}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ═══ CENTER: Preview ═══ */}
      <div className="col-span-5 bg-white border rounded-lg overflow-hidden" style={{ maxHeight: "75vh" }}>
        <div className="h-full overflow-y-auto p-6" style={{ backgroundColor: form.theme?.backgroundColor || "#111827" }}>
          {selectedField ? (
            <div className="max-w-md mx-auto">
              <FieldPreview field={selectedField} theme={form.theme || {}} />
            </div>
          ) : (
            <div className="flex items-center justify-center h-full">
              <p className="text-white/50 text-sm">Select a field to preview</p>
            </div>
          )}
        </div>
      </div>

      {/* ═══ RIGHT: Field Editor ═══ */}
      <div className="col-span-4 bg-white border rounded-lg p-4 overflow-y-auto" style={{ maxHeight: "75vh" }}>
        {selectedField ? (
          <FieldEditor field={selectedField} updateField={updateField} enableScoring={form.settings?.enableScoring} />
        ) : (
          <div className="text-center text-gray-400 py-12 text-sm">Select a field to edit its properties</div>
        )}
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// FIELD PREVIEW
// ═══════════════════════════════════════════════════════════════════════════════

function FieldPreview({ field, theme }: { field: any; theme: any }) {
  const textColor = theme.textColor || "#ffffff"
  const primaryColor = theme.primaryColor || "#6366F1"
  const btnColor = theme.buttonColor || "#6366F1"
  const btnTextColor = theme.buttonTextColor || "#ffffff"

  const labelClass = "font-semibold text-2xl mb-2"

  return (
    <div style={{ color: textColor }}>
      <p className={labelClass}>{field.label || "Untitled"}{field.required && <span className="text-red-400 ml-1">*</span>}</p>
      {field.description && <p className="text-sm mb-4 opacity-70">{field.description}</p>}

      {field.type === "short_text" && <input type="text" placeholder={field.placeholder || "Type your answer here..."} className="bg-transparent border-b-2 w-full py-2 text-lg outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
      {field.type === "long_text" && <textarea placeholder={field.placeholder || "Type your answer here..."} rows={3} className="bg-transparent border-b-2 w-full py-2 text-lg outline-none resize-none" style={{ borderColor: primaryColor, color: textColor }} />}
      {field.type === "email" && <input type="email" placeholder={field.placeholder || "name@example.com"} className="bg-transparent border-b-2 w-full py-2 text-lg outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
      {field.type === "phone" && <input type="tel" placeholder={field.placeholder || "+1 (555) 000-0000"} className="bg-transparent border-b-2 w-full py-2 text-lg outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
      {field.type === "number" && (
        <div className="flex items-center gap-2">
          {field.properties?.prefix && <span className="opacity-60">{field.properties.prefix}</span>}
          <input type="number" placeholder="0" className="bg-transparent border-b-2 py-2 text-lg outline-none flex-1" style={{ borderColor: primaryColor, color: textColor }} />
          {field.properties?.suffix && <span className="opacity-60">{field.properties.suffix}</span>}
        </div>
      )}
      {field.type === "url" && <input type="url" placeholder={field.placeholder || "https://"} className="bg-transparent border-b-2 w-full py-2 text-lg outline-none" style={{ borderColor: primaryColor, color: textColor }} />}

      {field.type === "single_select" && (
        <div className="space-y-2 mt-4">
          {(field.properties?.options || []).map((opt: any, i: number) => (
            <div key={opt.id} className="flex items-center gap-3 p-3 border rounded-lg cursor-pointer hover:border-opacity-100 transition-all" style={{ borderColor: `${primaryColor}50` }}>
              <span className="w-6 h-6 border-2 rounded flex items-center justify-center text-xs font-bold" style={{ borderColor: primaryColor, color: primaryColor }}>
                {String.fromCharCode(65 + i)}
              </span>
              <span>{opt.label}</span>
            </div>
          ))}
        </div>
      )}

      {field.type === "multi_select" && (
        <div className="space-y-2 mt-4">
          {(field.properties?.options || []).map((opt: any, i: number) => (
            <div key={opt.id} className="flex items-center gap-3 p-3 border rounded-lg cursor-pointer" style={{ borderColor: `${primaryColor}50` }}>
              <div className="w-5 h-5 border-2 rounded" style={{ borderColor: primaryColor }} />
              <span>{opt.label}</span>
            </div>
          ))}
        </div>
      )}

      {field.type === "yes_no" && (
        <div className="flex gap-4 mt-4">
          <button className="flex-1 p-4 border-2 rounded-lg text-center font-medium text-lg" style={{ borderColor: primaryColor }}>
            <span className="text-green-400 mr-2">✓</span> Yes
          </button>
          <button className="flex-1 p-4 border-2 rounded-lg text-center font-medium text-lg" style={{ borderColor: primaryColor }}>
            <span className="text-red-400 mr-2">✗</span> No
          </button>
        </div>
      )}

      {field.type === "rating" && (
        <div className="flex gap-2 mt-4">
          {Array.from({ length: field.properties?.maxRating || 5 }).map((_, i) => (
            <button key={i} className="text-3xl opacity-40 hover:opacity-100 transition-opacity">
              {field.properties?.icon === "heart" ? "♥" : field.properties?.icon === "smiley" ? "😊" : "★"}
            </button>
          ))}
        </div>
      )}

      {field.type === "opinion_scale" && (
        <div className="mt-4">
          <div className="flex gap-2">
            {Array.from({ length: (field.properties?.max || 5) - (field.properties?.min || 1) + 1 }).map((_, i) => (
              <button key={i} className="flex-1 p-3 border-2 rounded-lg text-center font-medium" style={{ borderColor: `${primaryColor}50` }}>
                {(field.properties?.min || 1) + i}
              </button>
            ))}
          </div>
          <div className="flex justify-between mt-2 text-xs opacity-50">
            <span>{field.properties?.minLabel}</span>
            <span>{field.properties?.maxLabel}</span>
          </div>
        </div>
      )}

      {field.type === "nps" && (
        <div className="mt-4">
          <div className="flex gap-1">
            {Array.from({ length: 11 }).map((_, i) => (
              <button key={i} className={`flex-1 p-2 rounded text-center text-sm font-medium ${i <= 6 ? "bg-red-500/20 text-red-300" : i <= 8 ? "bg-amber-500/20 text-amber-300" : "bg-green-500/20 text-green-300"}`}>
                {i}
              </button>
            ))}
          </div>
          <div className="flex justify-between mt-2 text-xs opacity-50">
            <span>{field.properties?.leftLabel}</span>
            <span>{field.properties?.centerLabel}</span>
            <span>{field.properties?.rightLabel}</span>
          </div>
        </div>
      )}

      {field.type === "dropdown" && (
        <select className="w-full bg-transparent border-b-2 py-2 text-lg outline-none" style={{ borderColor: primaryColor, color: textColor }}>
          <option value="">Select...</option>
          {(field.properties?.options || []).map((opt: any) => <option key={opt.id} value={opt.value}>{opt.label}</option>)}
        </select>
      )}

      {field.type === "date" && <input type={field.properties?.includeTime ? "datetime-local" : "date"} className="bg-transparent border-b-2 py-2 text-lg outline-none" style={{ borderColor: primaryColor, color: textColor }} />}

      {field.type === "file_upload" && (
        <div className="border-2 border-dashed rounded-lg p-8 text-center mt-4 opacity-60" style={{ borderColor: primaryColor }}>
          <Upload className="w-8 h-8 mx-auto mb-2" />
          <p className="text-sm">Drag and drop or click to upload</p>
          <p className="text-xs mt-1 opacity-50">Max {field.properties?.maxSizeMB || 5}MB</p>
        </div>
      )}

      {field.type === "statement" && (
        <div className="mt-4">
          {field.properties?.showQuotationMarks && <span className="text-4xl opacity-30">&ldquo;</span>}
          <button className="mt-4 px-6 py-3 rounded-lg font-medium" style={{ backgroundColor: btnColor, color: btnTextColor }}>
            {field.properties?.buttonText || "Continue"}
          </button>
        </div>
      )}

      {field.type === "heading" && <div />}
      {field.type === "divider" && <hr className="mt-4 opacity-30" />}

      {(field.type === "legal" || field.type === "consent") && (
        <div className="flex items-start gap-3 mt-4">
          <div className="w-5 h-5 border-2 rounded mt-1 flex-shrink-0" style={{ borderColor: primaryColor }} />
          <p className="text-sm opacity-80">{field.properties?.text || field.label}</p>
        </div>
      )}

      {field.type === "contact_info" && (
        <div className="space-y-3 mt-4">
          {field.properties?.showName && <input placeholder="Full name" className="bg-transparent border-b-2 w-full py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
          {field.properties?.showEmail && <input placeholder="Email" className="bg-transparent border-b-2 w-full py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
          {field.properties?.showPhone && <input placeholder="Phone" className="bg-transparent border-b-2 w-full py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
          {field.properties?.showCompany && <input placeholder="Company" className="bg-transparent border-b-2 w-full py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
          {field.properties?.showRole && <input placeholder="Role" className="bg-transparent border-b-2 w-full py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
        </div>
      )}

      {field.type === "address" && (
        <div className="space-y-3 mt-4">
          <input placeholder="Address line 1" className="bg-transparent border-b-2 w-full py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />
          {field.properties?.includeLine2 && <input placeholder="Address line 2" className="bg-transparent border-b-2 w-full py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="City" className="bg-transparent border-b-2 py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />
            {field.properties?.includeState && <input placeholder="State" className="bg-transparent border-b-2 py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {field.properties?.includeZip && <input placeholder="ZIP" className="bg-transparent border-b-2 py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
            {field.properties?.includeCountry && <input placeholder="Country" className="bg-transparent border-b-2 py-2 outline-none" style={{ borderColor: primaryColor, color: textColor }} />}
          </div>
        </div>
      )}

      {field.type === "signature" && (
        <div className="mt-4 border-2 rounded-lg p-4 text-center opacity-60" style={{ borderColor: primaryColor }}>
          <PenTool className="w-6 h-6 mx-auto mb-2" />
          <p className="text-sm">Draw your signature</p>
        </div>
      )}

      {field.type === "matrix" && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th></th>
                {(field.properties?.columns || []).map((col: any) => <th key={col.id} className="p-2 text-center opacity-70">{col.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {(field.properties?.rows || []).map((row: any) => (
                <tr key={row.id} className="border-t border-white/10">
                  <td className="py-2 pr-4">{row.label}</td>
                  {(field.properties?.columns || []).map((col: any) => (
                    <td key={col.id} className="text-center py-2"><div className="w-4 h-4 border-2 rounded-full mx-auto" style={{ borderColor: primaryColor }} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {field.type === "ranking" && (
        <div className="space-y-2 mt-4">
          {(field.properties?.options || []).map((opt: any, i: number) => (
            <div key={opt.id} className="flex items-center gap-3 p-3 border rounded-lg" style={{ borderColor: `${primaryColor}50` }}>
              <span className="w-6 h-6 rounded flex items-center justify-center text-xs font-bold" style={{ backgroundColor: `${primaryColor}30`, color: primaryColor }}>{i + 1}</span>
              <GripVertical className="w-4 h-4 opacity-30" />
              <span>{opt.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// FIELD EDITOR
// ═══════════════════════════════════════════════════════════════════════════════

function FieldEditor({ field, updateField, enableScoring }: { field: any; updateField: (id: string, u: any) => void; enableScoring?: boolean }) {
  const update = (u: any) => updateField(field.id, u)
  const updateProp = (key: string, value: any) => update({ properties: { ...field.properties, [key]: value } })

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1">Question Text</label>
        <textarea value={field.label} onChange={e => update({ label: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm resize-none" rows={2} />
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1">Description</label>
        <input type="text" value={field.description || ""} onChange={e => update({ description: e.target.value || null })} className="w-full border rounded-lg px-3 py-2 text-sm" placeholder="Optional description" />
      </div>

      {!["heading", "statement", "divider"].includes(field.type) && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={field.required} onChange={e => update({ required: e.target.checked })} className="rounded" />
          Required
        </label>
      )}

      {/* ═══ Type-specific properties ═══ */}
      {["short_text", "long_text", "email", "phone", "url"].includes(field.type) && (
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Placeholder</label>
          <input type="text" value={field.placeholder || ""} onChange={e => update({ placeholder: e.target.value || null })} className="w-full border rounded-lg px-3 py-2 text-sm" />
        </div>
      )}

      {["single_select", "multi_select", "dropdown"].includes(field.type) && (
        <OptionsEditor options={field.properties?.options || []} onChange={opts => updateProp("options", opts)} />
      )}

      {field.type === "single_select" && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={field.properties?.allowOther || false} onChange={e => updateProp("allowOther", e.target.checked)} className="rounded" /> Allow "Other"</label>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Layout</label>
            <select value={field.properties?.layout || "list"} onChange={e => updateProp("layout", e.target.value)} className="border rounded px-2 py-1 text-sm">
              <option value="list">List</option><option value="grid">Grid</option>
            </select>
          </div>
        </div>
      )}

      {field.type === "rating" && (
        <div className="space-y-2">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Max Rating</label>
            <input type="number" min={1} max={10} value={field.properties?.maxRating || 5} onChange={e => updateProp("maxRating", parseInt(e.target.value))} className="border rounded px-2 py-1 text-sm w-20" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Icon</label>
            <select value={field.properties?.icon || "star"} onChange={e => updateProp("icon", e.target.value)} className="border rounded px-2 py-1 text-sm">
              <option value="star">Star</option><option value="heart">Heart</option><option value="thumbs">Thumbs</option><option value="smiley">Smiley</option>
            </select>
          </div>
        </div>
      )}

      {field.type === "opinion_scale" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Min</label>
              <input type="number" value={field.properties?.min || 1} onChange={e => updateProp("min", parseInt(e.target.value))} className="border rounded px-2 py-1 text-sm w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Max</label>
              <input type="number" value={field.properties?.max || 5} onChange={e => updateProp("max", parseInt(e.target.value))} className="border rounded px-2 py-1 text-sm w-full" />
            </div>
          </div>
          <input type="text" placeholder="Min label" value={field.properties?.minLabel || ""} onChange={e => updateProp("minLabel", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
          <input type="text" placeholder="Max label" value={field.properties?.maxLabel || ""} onChange={e => updateProp("maxLabel", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
        </div>
      )}

      {field.type === "nps" && (
        <div className="space-y-2">
          <input type="text" placeholder="Left label" value={field.properties?.leftLabel || ""} onChange={e => updateProp("leftLabel", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
          <input type="text" placeholder="Center label" value={field.properties?.centerLabel || ""} onChange={e => updateProp("centerLabel", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
          <input type="text" placeholder="Right label" value={field.properties?.rightLabel || ""} onChange={e => updateProp("rightLabel", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
        </div>
      )}

      {field.type === "matrix" && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Rows</label>
            <OptionsEditor options={field.properties?.rows || []} onChange={rows => updateProp("rows", rows)} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Columns</label>
            <OptionsEditor options={field.properties?.columns || []} onChange={cols => updateProp("columns", cols)} />
          </div>
        </div>
      )}

      {field.type === "ranking" && <OptionsEditor options={field.properties?.options || []} onChange={opts => updateProp("options", opts)} />}

      {field.type === "file_upload" && (
        <div className="space-y-2">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Max Size (MB)</label>
            <input type="number" min={1} max={5} value={field.properties?.maxSizeMB || 5} onChange={e => updateProp("maxSizeMB", parseInt(e.target.value))} className="border rounded px-2 py-1 text-sm w-20" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Max Files</label>
            <input type="number" min={1} max={10} value={field.properties?.maxFiles || 1} onChange={e => updateProp("maxFiles", parseInt(e.target.value))} className="border rounded px-2 py-1 text-sm w-20" />
          </div>
        </div>
      )}

      {field.type === "date" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={field.properties?.includeTime || false} onChange={e => updateProp("includeTime", e.target.checked)} className="rounded" /> Include time
        </label>
      )}

      {field.type === "heading" && (
        <select value={field.properties?.size || "h2"} onChange={e => updateProp("size", e.target.value)} className="border rounded px-2 py-1 text-sm">
          <option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="h4">Heading 4</option>
        </select>
      )}

      {field.type === "statement" && (
        <input type="text" placeholder="Button text" value={field.properties?.buttonText || "Continue"} onChange={e => updateProp("buttonText", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
      )}

      {field.type === "contact_info" && (
        <div className="space-y-2">
          {["showName", "showEmail", "showPhone", "showCompany", "showRole"].map(key => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={field.properties?.[key] || false} onChange={e => updateProp(key, e.target.checked)} className="rounded" />
              {key.replace("show", "")}
            </label>
          ))}
        </div>
      )}

      {field.type === "address" && (
        <div className="space-y-2">
          {["includeLine2", "includeState", "includeZip", "includeCountry"].map(key => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={field.properties?.[key] || false} onChange={e => updateProp(key, e.target.checked)} className="rounded" />
              {key.replace("include", "")}
            </label>
          ))}
        </div>
      )}

      {(field.type === "legal" || field.type === "consent") && (
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Text</label>
          <textarea value={field.properties?.text || ""} onChange={e => updateProp("text", e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm" rows={3} />
        </div>
      )}

      {/* Scoring */}
      {enableScoring && !["heading", "statement", "divider", "hidden"].includes(field.type) && (
        <div className="border-t pt-3 mt-3">
          <div className="text-xs font-semibold text-gray-400 uppercase mb-2">Scoring</div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Correct Answer</label>
            <input type="text" value={field.score?.correctAnswer || ""} onChange={e => update({ score: { ...field.score, correctAnswer: e.target.value } })} className="w-full border rounded px-2 py-1 text-sm" />
          </div>
          <div className="mt-2">
            <label className="block text-xs font-medium text-gray-500 mb-1">Points</label>
            <input type="number" value={field.score?.points || 0} onChange={e => update({ score: { ...field.score, points: parseInt(e.target.value) } })} className="border rounded px-2 py-1 text-sm w-20" />
          </div>
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// OPTIONS EDITOR (shared for select, matrix, ranking)
// ═══════════════════════════════════════════════════════════════════════════════

function OptionsEditor({ options, onChange }: { options: any[]; onChange: (opts: any[]) => void }) {
  const addOption = () => onChange([...options, { id: crypto.randomUUID().slice(0, 8), label: `Option ${options.length + 1}`, value: `Option ${options.length + 1}` }])
  const removeOption = (idx: number) => onChange(options.filter((_, i) => i !== idx))
  const updateOption = (idx: number, label: string) => {
    const newOpts = [...options]
    newOpts[idx] = { ...newOpts[idx], label, value: label }
    onChange(newOpts)
  }

  return (
    <div className="space-y-1">
      {options.map((opt, i) => (
        <div key={opt.id} className="flex items-center gap-2">
          <GripVertical className="w-3 h-3 text-gray-300" />
          <input type="text" value={opt.label} onChange={e => updateOption(i, e.target.value)} className="flex-1 border rounded px-2 py-1 text-sm" />
          <button onClick={() => removeOption(i)} className="text-red-400 hover:text-red-600"><X className="w-3 h-3" /></button>
        </div>
      ))}
      <button onClick={addOption} className="text-xs text-blue-600 hover:underline mt-1">+ Add option</button>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// LOGIC TAB
// ═══════════════════════════════════════════════════════════════════════════════

function LogicTab({ form, updateForm }: { form: Form; updateForm: (u: Partial<Form>) => void }) {
  const jumps = form.logic_jumps || []

  const addJump = () => {
    updateForm({
      logic_jumps: [...jumps, {
        id: crypto.randomUUID().slice(0, 8),
        fromFieldId: form.fields[0]?.id || "",
        conditions: [{ fieldId: form.fields[0]?.id || "", operator: "equals", value: "" }],
        conditionLogic: "and" as const,
        action: "jump_to" as const,
        targetFieldId: null,
        targetThankYouId: null,
      }],
    })
  }

  const removeJump = (idx: number) => updateForm({ logic_jumps: jumps.filter((_, i) => i !== idx) })

  const updateJump = (idx: number, updates: any) => {
    const newJumps = [...jumps]
    newJumps[idx] = { ...newJumps[idx], ...updates }
    updateForm({ logic_jumps: newJumps })
  }

  return (
    <div className="max-w-3xl">
      <h3 className="text-lg font-semibold mb-4">Logic Jumps</h3>
      <p className="text-sm text-gray-500 mb-6">Skip questions or show/hide fields based on answers.</p>
      {jumps.map((jump, idx) => (
        <Card key={jump.id} className="mb-4">
          <CardContent className="pt-4">
            <div className="flex items-start gap-4">
              <div className="flex-1 space-y-3">
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-gray-500">When</span>
                  <select value={jump.conditions[0]?.fieldId || ""} onChange={e => updateJump(idx, { conditions: [{ ...jump.conditions[0], fieldId: e.target.value }] })} className="border rounded px-2 py-1 text-sm">
                    {form.fields.filter(f => !["heading", "divider"].includes(f.type)).map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                  <select value={jump.conditions[0]?.operator || "equals"} onChange={e => updateJump(idx, { conditions: [{ ...jump.conditions[0], operator: e.target.value }] })} className="border rounded px-2 py-1 text-sm">
                    <option value="equals">equals</option><option value="not_equals">not equals</option>
                    <option value="contains">contains</option><option value="is_empty">is empty</option>
                    <option value="is_not_empty">is not empty</option><option value="greater_than">greater than</option>
                    <option value="less_than">less than</option>
                  </select>
                  <input type="text" value={jump.conditions[0]?.value || ""} onChange={e => updateJump(idx, { conditions: [{ ...jump.conditions[0], value: e.target.value }] })} className="border rounded px-2 py-1 text-sm flex-1" placeholder="value" />
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-gray-500">Then</span>
                  <select value={jump.action} onChange={e => updateJump(idx, { action: e.target.value })} className="border rounded px-2 py-1 text-sm">
                    <option value="jump_to">Jump to</option><option value="jump_to_end">Jump to end</option>
                    <option value="show">Show field</option><option value="hide">Hide field</option>
                  </select>
                  {jump.action !== "jump_to_end" && (
                    <select value={jump.targetFieldId || ""} onChange={e => updateJump(idx, { targetFieldId: e.target.value })} className="border rounded px-2 py-1 text-sm">
                      {form.fields.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                    </select>
                  )}
                </div>
              </div>
              <button onClick={() => removeJump(idx)} className="text-red-400 hover:text-red-600 mt-1"><Trash2 className="w-4 h-4" /></button>
            </div>
          </CardContent>
        </Card>
      ))}
      <Button variant="outline" onClick={addJump} className="gap-2"><Plus className="w-4 h-4" /> Add Logic Rule</Button>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// DESIGN TAB
// ═══════════════════════════════════════════════════════════════════════════════

function DesignTab({ form, updateForm }: { form: Form; updateForm: (u: Partial<Form>) => void }) {
  const theme = form.theme || {}
  const welcome = form.welcome_screen || {}
  const thankYous = form.thank_you_screens || []

  const setTheme = (key: string, value: any) => updateForm({ theme: { ...theme, [key]: value } })
  const setWelcome = (key: string, value: any) => updateForm({ welcome_screen: { ...welcome, [key]: value } })
  const setSettings = (key: string, value: any) => updateForm({ settings: { ...form.settings, [key]: value } })

  return (
    <div className="max-w-2xl space-y-6">
      {/* Layout */}
      <section>
        <h3 className="font-semibold mb-3">Layout</h3>
        <div className="grid grid-cols-3 gap-3">
          {(["standard", "typeform", "card"] as const).map(layout => (
            <button key={layout} onClick={() => setTheme("layout", layout)} className={`p-4 border-2 rounded-lg text-center text-sm font-medium capitalize transition-all ${theme.layout === layout ? "border-[#6366F1] bg-indigo-50" : "border-gray-200"}`}>
              {layout}
            </button>
          ))}
        </div>
      </section>

      {/* Colors */}
      <section>
        <h3 className="font-semibold mb-3">Colors</h3>
        <div className="grid grid-cols-2 gap-3">
          {[
            { key: "primaryColor", label: "Primary", def: "#6366F1" },
            { key: "backgroundColor", label: "Background", def: "#111827" },
            { key: "textColor", label: "Text", def: "#ffffff" },
            { key: "buttonColor", label: "Button", def: "#6366F1" },
            { key: "buttonTextColor", label: "Button Text", def: "#ffffff" },
          ].map(c => (
            <div key={c.key} className="flex items-center gap-2">
              <input type="color" value={(theme as any)[c.key] || c.def} onChange={e => setTheme(c.key, e.target.value)} className="w-8 h-8 rounded cursor-pointer border" />
              <div>
                <span className="text-xs font-medium text-gray-500">{c.label}</span>
                <input type="text" value={(theme as any)[c.key] || c.def} onChange={e => setTheme(c.key, e.target.value)} className="block border rounded px-2 py-0.5 text-xs w-24" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Typography */}
      <section>
        <h3 className="font-semibold mb-3">Typography</h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Font</label>
            <select value={theme.fontFamily || "system"} onChange={e => setTheme("fontFamily", e.target.value)} className="border rounded px-2 py-1 text-sm w-full">
              <option value="system">System</option><option value="georgia">Georgia</option><option value="inter">Inter</option><option value="mono">Mono</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Question Size</label>
            <select value={theme.questionFontSize || "large"} onChange={e => setTheme("questionFontSize", e.target.value)} className="border rounded px-2 py-1 text-sm w-full">
              <option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option>
            </select>
          </div>
        </div>
      </section>

      {/* Style */}
      <section>
        <h3 className="font-semibold mb-3">Style</h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Corners</label>
            <select value={theme.roundedCorners || "medium"} onChange={e => setTheme("roundedCorners", e.target.value)} className="border rounded px-2 py-1 text-sm w-full">
              <option value="none">None</option><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Animation</label>
            <select value={theme.animationType || "slide"} onChange={e => setTheme("animationType", e.target.value)} className="border rounded px-2 py-1 text-sm w-full">
              <option value="slide">Slide</option><option value="fade">Fade</option><option value="none">None</option>
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm mt-3">
          <input type="checkbox" checked={theme.showBranding !== false} onChange={e => setTheme("showBranding", e.target.checked)} className="rounded" />
          Show "Powered by" branding
        </label>
      </section>

      {/* Welcome Screen */}
      <section>
        <h3 className="font-semibold mb-3">Welcome Screen</h3>
        <label className="flex items-center gap-2 text-sm mb-3">
          <input type="checkbox" checked={welcome.enabled || false} onChange={e => setWelcome("enabled", e.target.checked)} className="rounded" />
          Enable welcome screen
        </label>
        {welcome.enabled && (
          <div className="space-y-2 pl-6">
            <input type="text" placeholder="Title" value={welcome.title || ""} onChange={e => setWelcome("title", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
            <textarea placeholder="Description" value={welcome.description || ""} onChange={e => setWelcome("description", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" rows={2} />
            <input type="text" placeholder="Button text" value={welcome.buttonText || "Start"} onChange={e => setWelcome("buttonText", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={welcome.showTimeEstimate || false} onChange={e => setWelcome("showTimeEstimate", e.target.checked)} className="rounded" />
              Show time estimate
            </label>
            {welcome.showTimeEstimate && (
              <input type="number" value={welcome.estimatedMinutes || 2} onChange={e => setWelcome("estimatedMinutes", parseInt(e.target.value))} className="border rounded px-2 py-1 text-sm w-20" />
            )}
          </div>
        )}
      </section>

      {/* Thank You Screen */}
      <section>
        <h3 className="font-semibold mb-3">Thank You Screen</h3>
        {thankYous.map((screen, idx) => (
          <Card key={screen.id} className="mb-3">
            <CardContent className="pt-4 space-y-2">
              <input type="text" placeholder="Title" value={screen.title} onChange={e => { const newScreens = [...thankYous]; newScreens[idx] = { ...screen, title: e.target.value }; updateForm({ thank_you_screens: newScreens }) }} className="w-full border rounded px-2 py-1 text-sm" />
              <textarea placeholder="Message" value={screen.message} onChange={e => { const newScreens = [...thankYous]; newScreens[idx] = { ...screen, message: e.target.value }; updateForm({ thank_you_screens: newScreens }) }} className="w-full border rounded px-2 py-1 text-sm" rows={2} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={screen.showConfetti} onChange={e => { const newScreens = [...thankYous]; newScreens[idx] = { ...screen, showConfetti: e.target.checked }; updateForm({ thank_you_screens: newScreens }) }} className="rounded" />
                Show confetti
              </label>
            </CardContent>
          </Card>
        ))}
      </section>

      {/* Settings */}
      <section>
        <h3 className="font-semibold mb-3">Form Settings</h3>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.settings?.requireEmail !== false} onChange={e => setSettings("requireEmail", e.target.checked)} className="rounded" /> Require email</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.settings?.allowMultiple || false} onChange={e => setSettings("allowMultiple", e.target.checked)} className="rounded" /> Allow multiple submissions</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.settings?.showProgressBar !== false} onChange={e => setSettings("showProgressBar", e.target.checked)} className="rounded" /> Show progress bar</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.settings?.showQuestionNumbers !== false} onChange={e => setSettings("showQuestionNumbers", e.target.checked)} className="rounded" /> Show question numbers</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.settings?.enableScoring || false} onChange={e => setSettings("enableScoring", e.target.checked)} className="rounded" /> Enable scoring (quiz mode)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.settings?.confirmationEmail || false} onChange={e => setSettings("confirmationEmail", e.target.checked)} className="rounded" /> Send confirmation email</label>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Password protection</label>
            <div className="flex gap-2">
              <input type="password" autoComplete="new-password"
                placeholder={form.settings?.passwordProtection && isStoredHash(form.settings.passwordProtection) ? "Password set. Type to replace it" : "Leave empty for no password"}
                value={form.settings?.passwordProtection && !isStoredHash(form.settings.passwordProtection) ? form.settings.passwordProtection : ""}
                onChange={e => setSettings("passwordProtection", e.target.value || null)} className="w-full border rounded px-2 py-1 text-sm" />
              {form.settings?.passwordProtection && <Button variant="outline" size="sm" onClick={() => setSettings("passwordProtection", null)}>Remove</Button>}
            </div>
          </div>
        </div>
      </section>

      {/* Responses and notifications */}
      <section>
        <h3 className="font-semibold mb-3">Responses and notifications</h3>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Notification emails (comma-separated, up to 10)</label>
            <input type="text" placeholder="you@example.com, team@example.com" defaultValue={(form.notification_emails || []).join(", ")}
              onBlur={e => updateForm({ notification_emails: e.target.value.split(",").map(x => x.trim()).filter(Boolean) })} className="w-full border rounded px-2 py-1 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.settings?.notifyOnEachSubmission !== false} onChange={e => setSettings("notifyOnEachSubmission", e.target.checked)} className="rounded" /> Email me on each response</label>
          {form.settings?.confirmationEmail && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Confirmation subject</label>
                <input type="text" value={form.settings?.confirmationEmailSubject || ""} placeholder="Thank you for your response" onChange={e => setSettings("confirmationEmailSubject", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Confirmation message</label>
                <textarea rows={3} value={form.settings?.confirmationEmailBody || ""} placeholder="We've received your response. Thank you!" onChange={e => setSettings("confirmationEmailBody", e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Webhook URL (POST each response as JSON)</label>
            <input type="url" value={form.settings?.webhookUrl || ""} placeholder="https://hooks.example.com/forms" onChange={e => setSettings("webhookUrl", e.target.value || null)} className="w-full border rounded px-2 py-1 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Close after N responses</label>
              <input type="number" min={1} value={form.settings?.closeAfterCount ?? ""} placeholder="No limit" onChange={e => setSettings("closeAfterCount", e.target.value ? Math.max(1, parseInt(e.target.value)) : null)} className="w-full border rounded px-2 py-1 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Opens at</label>
              <input type="datetime-local" value={toLocalInput(form.settings?.scheduledOpen)} onChange={e => setSettings("scheduledOpen", e.target.value ? new Date(e.target.value).toISOString() : null)} className="w-full border rounded px-2 py-1 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Closes at</label>
              <input type="datetime-local" value={toLocalInput(form.settings?.scheduledClose)} onChange={e => setSettings("scheduledClose", e.target.value ? new Date(e.target.value).toISOString() : null)} className="w-full border rounded px-2 py-1 text-sm" />
            </div>
          </div>
        </div>
      </section>

      {/* SEO */}
      <section>
        <h3 className="font-semibold mb-3">Link preview (SEO)</h3>
        <div className="space-y-3">
          <input type="text" value={form.settings?.metaTitle || ""} placeholder="Title (defaults to the form title)" onChange={e => setSettings("metaTitle", e.target.value || null)} className="w-full border rounded px-2 py-1 text-sm" />
          <input type="text" value={form.settings?.metaDescription || ""} placeholder="Description" onChange={e => setSettings("metaDescription", e.target.value || null)} className="w-full border rounded px-2 py-1 text-sm" />
          <input type="url" value={form.settings?.metaImage || ""} placeholder="Share image URL (https://...)" onChange={e => setSettings("metaImage", e.target.value || null)} className="w-full border rounded px-2 py-1 text-sm" />
        </div>
      </section>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// SHARE TAB
// ═══════════════════════════════════════════════════════════════════════════════

function ShareTab({ form, onPublish }: { form: Form; onPublish: () => void }) {
  const baseUrl = typeof window !== "undefined" ? window.location.origin : ""
  const formUrl = `${baseUrl}/f/${form.slug}`
  const embedCode = `<iframe src="${formUrl}?embed=true" width="100%" height="600" frameborder="0"></iframe>`

  if (form.status !== "published") {
    return (
      <div className="max-w-md mx-auto text-center py-12">
        <Share2 className="w-12 h-12 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-gray-600 mb-2">Publish to share</h3>
        <p className="text-sm text-gray-400 mb-4">Your form needs to be published before you can share it.</p>
        <Button onClick={onPublish} className="bg-green-600 hover:bg-green-700">Publish Form</Button>
      </div>
    )
  }

  return (
    <div className="max-w-xl space-y-6">
      <section>
        <h3 className="font-semibold mb-2">Direct Link</h3>
        <div className="flex gap-2">
          <input type="text" readOnly value={formUrl} className="flex-1 border rounded-lg px-3 py-2 text-sm bg-gray-50" />
          <Button variant="outline" onClick={() => { navigator.clipboard.writeText(formUrl); toast.success("Copied!") }}>
            <Copy className="w-4 h-4" />
          </Button>
          <a href={formUrl} target="_blank" rel="noopener noreferrer">
            <Button variant="outline"><ExternalLink className="w-4 h-4" /></Button>
          </a>
        </div>
      </section>
      <section>
        <h3 className="font-semibold mb-2">Embed Code</h3>
        <textarea readOnly value={embedCode} rows={3} className="w-full border rounded-lg px-3 py-2 text-sm bg-gray-50 font-mono" />
        <Button variant="outline" size="sm" className="mt-2" onClick={() => { navigator.clipboard.writeText(embedCode); toast.success("Copied!") }}>
          Copy Embed Code
        </Button>
      </section>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// RESPONSES TAB
// ═══════════════════════════════════════════════════════════════════════════════

function ResponsesTab({ form }: { form: Form }) {
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState("")
  const [search, setSearch] = useState("")
  const [selectedSub, setSelectedSub] = useState<Submission | null>(null)

  const fetchSubs = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ limit: "25", offset: String(page * 25) })
      if (filter) params.set("filter", filter)
      if (search) params.set("search", search)
      const res = await fetch(`/api/admin/forms/${form.id}/submissions?${params}`)
      if (res.ok) {
        const data = await res.json()
        setSubmissions(data.submissions || [])
        setTotal(data.total || 0)
      } else {
        toast.error("Failed to load submissions")
      }
    } catch (err: any) {
      toast.error(`Network error loading submissions: ${err.message}`)
    } finally {
      setLoading(false)
    }
  }, [form.id, page, filter, search])

  useEffect(() => { fetchSubs() }, [fetchSubs])

  const deleteSub = async (subId: string) => {
    if (!confirm("Delete this submission?")) return
    await fetch(`/api/admin/forms/${form.id}/submissions/${subId}`, { method: "DELETE" })
    toast.success("Deleted")
    fetchSubs()
    setSelectedSub(null)
  }

  const deleteAll = async () => {
    if (!confirm("Delete ALL submissions for this form?")) return
    await fetch(`/api/admin/forms/${form.id}/submissions`, { method: "DELETE" })
    toast.success("All submissions deleted")
    fetchSubs()
  }

  const inputFields = form.fields.filter(f => !["heading", "statement", "divider", "hidden"].includes(f.type))

  if (selectedSub) {
    const subIdx = submissions.findIndex(s => s.id === selectedSub.id)
    return (
      <div className="max-w-2xl">
        <div className="flex items-center justify-between mb-4">
          <button onClick={() => setSelectedSub(null)} className="text-sm text-gray-500 hover:text-gray-700">← Back to table</button>
          <div className="flex items-center gap-2">
            {subIdx > 0 && <Button size="sm" variant="outline" onClick={() => setSelectedSub(submissions[subIdx - 1])}>Previous</Button>}
            {subIdx < submissions.length - 1 && <Button size="sm" variant="outline" onClick={() => setSelectedSub(submissions[subIdx + 1])}>Next</Button>}
            <Button size="sm" variant="outline" className="text-red-600" onClick={() => deleteSub(selectedSub.id)}><Trash2 className="w-3 h-3" /></Button>
          </div>
        </div>
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div className="flex items-center gap-4 text-sm text-gray-500 mb-4">
              <span>#{subIdx + 1}</span>
              <span>{new Date(selectedSub.submitted_at).toLocaleString()}</span>
              {selectedSub.respondent_email && <span>{selectedSub.respondent_email}</span>}
              {selectedSub.score != null && <span className="font-medium text-[#111827]">Score: {selectedSub.score}</span>}
              {!selectedSub.is_complete && <span className="text-amber-600">Partial</span>}
            </div>
            {inputFields.map(field => {
              const val = selectedSub.answers[field.id]
              return (
                <div key={field.id} className="border-b pb-3">
                  <p className="text-xs font-medium text-gray-400 mb-1">{field.label}</p>
                  <p className="text-sm">{formatAnswer(field, val)}</p>
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-500">{total} response{total !== 1 ? "s" : ""}</span>
          <select value={filter} onChange={e => setFilter(e.target.value)} className="border rounded px-2 py-1 text-sm">
            <option value="">All</option><option value="complete">Complete</option><option value="partial">Partial</option>
          </select>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search email..." className="pl-7 pr-3 py-1 border rounded text-sm w-40" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => window.open(`/api/admin/forms/${form.id}/export?format=csv`, "_blank")}><Download className="w-3 h-3 mr-1" /> CSV</Button>
          <Button size="sm" variant="outline" onClick={() => window.open(`/api/admin/forms/${form.id}/export?format=xlsx`, "_blank")}><Download className="w-3 h-3 mr-1" /> XLSX</Button>
          {total > 0 && <Button size="sm" variant="outline" className="text-red-600" onClick={deleteAll}><Trash2 className="w-3 h-3 mr-1" /> Delete All</Button>}
        </div>
      </div>

      {loading ? <div className="text-center py-8 text-gray-400">Loading...</div> : submissions.length === 0 ? (
        <div className="text-center py-12 text-gray-400">No submissions yet</div>
      ) : (
        <>
          <div className="border rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="text-left px-3 py-2 font-medium text-gray-500">#</th>
                  <th className="text-left px-3 py-2 font-medium text-gray-500">Date</th>
                  <th className="text-left px-3 py-2 font-medium text-gray-500">Email</th>
                  {form.settings?.enableScoring && <th className="text-right px-3 py-2 font-medium text-gray-500">Score</th>}
                  {inputFields.slice(0, 3).map(f => (
                    <th key={f.id} className="text-left px-3 py-2 font-medium text-gray-500 max-w-[150px] truncate">{f.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {submissions.map((sub, i) => (
                  <tr key={sub.id} className={`border-b cursor-pointer hover:bg-gray-50 ${!sub.is_complete ? "opacity-50" : ""}`} onClick={() => setSelectedSub(sub)}>
                    <td className="px-3 py-2">{page * 25 + i + 1}</td>
                    <td className="px-3 py-2 text-xs text-gray-400">{new Date(sub.submitted_at).toLocaleDateString()}</td>
                    <td className="px-3 py-2">{sub.respondent_email || "—"}</td>
                    {form.settings?.enableScoring && <td className="px-3 py-2 text-right font-medium">{sub.score ?? "—"}</td>}
                    {inputFields.slice(0, 3).map(f => (
                      <td key={f.id} className="px-3 py-2 max-w-[150px] truncate">{formatAnswer(f, sub.answers[f.id])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > 25 && (
            <div className="flex justify-center gap-2 mt-4">
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</Button>
              <span className="text-sm text-gray-400 self-center">Page {page + 1} of {Math.ceil(total / 25)}</span>
              <Button size="sm" variant="outline" disabled={(page + 1) * 25 >= total} onClick={() => setPage(p => p + 1)}>Next</Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function formatAnswer(field: any, val: any): string {
  if (val == null) return "—"
  if (field.type === "yes_no") return val === true ? "Yes" : "No"
  if (field.type === "signature") return val ? "Provided" : "—"
  if (field.type === "file_upload") return Array.isArray(val) ? val.length + " file(s)" : val ? "1 file" : "—"
  if (field.type === "multi_select" || field.type === "ranking") return Array.isArray(val) ? val.join(", ") : String(val)
  if (field.type === "matrix" && typeof val === "object") return Object.entries(val).map(([k, v]) => `${k}: ${v}`).join("; ")
  if (field.type === "contact_info" && typeof val === "object") return [val.name, val.email, val.phone].filter(Boolean).join(", ")
  if (field.type === "address" && typeof val === "object") return [val.line1, val.city, val.state, val.zip].filter(Boolean).join(", ")
  if (typeof val === "object") return JSON.stringify(val)
  return String(val)
}

// ═══════════════════════════════════════════════════════════════════════════════
// ANALYTICS TAB
// ═══════════════════════════════════════════════════════════════════════════════

function AnalyticsTab({ form }: { form: Form }) {
  const [stats, setStats] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch(`/api/admin/forms/${form.id}/stats`)
      .then(r => r.json())
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [form.id])

  if (loading) return <div className="text-center py-12 text-gray-400">Loading analytics...</div>
  if (!stats) return <div className="text-center py-12 text-gray-400">Failed to load analytics</div>

  const inputFields = form.fields.filter(f => !["heading", "statement", "divider", "hidden"].includes(f.type))

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
        {[
          { label: "Responses", value: stats.completeResponses },
          { label: "Views", value: stats.views },
          { label: "Starts", value: stats.starts },
          { label: "Completion", value: `${stats.completionRate}%` },
          { label: "Avg Time", value: stats.avgCompletionSeconds > 0 ? `${Math.round(stats.avgCompletionSeconds / 60)}m` : "—" },
          { label: "Partial", value: stats.partialResponses },
        ].map(s => (
          <Card key={s.label}>
            <CardContent className="pt-4">
              <p className="text-xs text-gray-500">{s.label}</p>
              <p className="text-xl font-bold text-[#111827]">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* NPS */}
      {stats.npsScore != null && (
        <Card>
          <CardHeader><CardTitle className="text-sm">NPS Score</CardTitle></CardHeader>
          <CardContent>
            <div className="text-center">
              <span className={`text-4xl font-bold ${stats.npsScore >= 50 ? "text-green-600" : stats.npsScore >= 0 ? "text-amber-600" : "text-red-600"}`}>
                {stats.npsScore > 0 ? "+" : ""}{stats.npsScore}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Submissions Over Time */}
      {stats.submissionsOverTime?.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-sm">Submissions Over Time (30 days)</CardTitle></CardHeader>
          <CardContent>
            <div className="flex items-end gap-1 h-32">
              {stats.submissionsOverTime.slice().reverse().map((d: any) => {
                const maxCount = Math.max(...stats.submissionsOverTime.map((s: any) => s.count), 1)
                const height = (d.count / maxCount) * 100
                return (
                  <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full group relative">
                    <div className="w-full rounded-t" style={{ height: `${Math.max(height, 4)}%`, backgroundColor: "#6366F1" }} />
                    <div className="absolute -top-6 bg-gray-800 text-white text-xs px-1 rounded opacity-0 group-hover:opacity-100 whitespace-nowrap">
                      {d.date}: {d.count}
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Per-Field Stats */}
      {inputFields.map(field => {
        const fs = stats.fieldStats?.[field.id]
        if (!fs) return null
        return (
          <Card key={field.id}>
            <CardHeader><CardTitle className="text-sm">{field.label}</CardTitle></CardHeader>
            <CardContent>
              {(fs.type === "choice" || fs.type === "multi_choice" || fs.type === "yes_no") && (
                <div className="space-y-2">
                  {fs.type === "yes_no" ? (
                    <>
                      <BarItem label="Yes" count={fs.yes} total={fs.total} color="bg-green-500" />
                      <BarItem label="No" count={fs.no} total={fs.total} color="bg-red-500" />
                    </>
                  ) : (
                    Object.entries(fs.counts as Record<string, number>)
                      .sort(([, a], [, b]) => (b as number) - (a as number))
                      .map(([label, count]) => <BarItem key={label} label={label} count={count as number} total={fs.total} color="bg-[#6366F1]" />)
                  )}
                </div>
              )}
              {fs.type === "numeric" && (
                <div className="flex gap-6 text-sm">
                  <div><span className="text-gray-500">Avg:</span> <strong>{fs.avg}</strong></div>
                  <div><span className="text-gray-500">Min:</span> <strong>{fs.min}</strong></div>
                  <div><span className="text-gray-500">Max:</span> <strong>{fs.max}</strong></div>
                  <div><span className="text-gray-500">Responses:</span> {fs.total}</div>
                </div>
              )}
              {fs.type === "nps" && (
                <div className="space-y-2">
                  <div className="text-center text-2xl font-bold">{fs.npsScore > 0 ? "+" : ""}{fs.npsScore}</div>
                  <div className="flex rounded-full overflow-hidden h-4">
                    {fs.total > 0 && (
                      <>
                        <div className="bg-red-500" style={{ width: `${(fs.detractors / fs.total) * 100}%` }} />
                        <div className="bg-amber-400" style={{ width: `${(fs.passives / fs.total) * 100}%` }} />
                        <div className="bg-green-500" style={{ width: `${(fs.promoters / fs.total) * 100}%` }} />
                      </>
                    )}
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Detractors: {fs.detractors}</span>
                    <span>Passives: {fs.passives}</span>
                    <span>Promoters: {fs.promoters}</span>
                  </div>
                </div>
              )}
              {fs.type === "ranking" && (
                <div className="space-y-1">
                  {Object.entries(fs.avgRanks as Record<string, number>)
                    .sort(([, a], [, b]) => (a as number) - (b as number))
                    .map(([label, rank]) => (
                      <div key={label} className="flex items-center gap-2 text-sm">
                        <span className="w-6 text-center font-medium text-[#111827]">{rank}</span>
                        <span>{label}</span>
                      </div>
                    ))}
                </div>
              )}
              {fs.type === "text" && <p className="text-sm text-gray-500">{fs.count} text response{fs.count !== 1 ? "s" : ""}</p>}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

function BarItem({ label, count, total, color }: { label: string; count: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm w-32 truncate">{label}</span>
      <div className="flex-1 bg-gray-100 rounded-full h-5 overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500 w-16 text-right">{count} ({pct}%)</span>
    </div>
  )
}

/** Mirrors isPasswordHash() in lib/forms.ts: a stored hash is never shown in the password box. */
function isStoredHash(value: string): boolean {
  return /^\$2[aby]\$\d{2}\$/.test(value) || /^[0-9a-f]{64}$/.test(value)
}

/** ISO timestamp to the value a datetime-local input expects, in the admin's own time zone. */
function toLocalInput(iso?: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
