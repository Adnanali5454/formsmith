"use client"

import { useState, useEffect, useCallback, useRef, useMemo } from "react"
import SignaturePad from "./SignaturePad"
import { getStoredUtm } from "./utm"
import "./forms.css"

// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

interface Form {
  id: string; title: string; slug: string; description: string | null; status: string
  settings: any; theme: any; fields: any[]; welcome_screen: any; thank_you_screens: any[]
  logic_jumps: any[]; calculations: any[]
}

interface ThankYouScreen {
  id: string; isDefault: boolean; title: string; message: string; showConfetti: boolean
  imageUrl: string | null; redirectUrl: string | null; redirectDelay: number
  ctaText: string | null; ctaUrl: string | null; showShareButtons: boolean; showScore: boolean
  conditions: any[] | null
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════

/** Validate URL is safe (http/https only, no javascript: etc.) */
function isSafeUrl(url: string): boolean {
  if (!url) return false
  if (url.startsWith("/") && !url.startsWith("//")) return true
  try { const u = new URL(url); return u.protocol === "https:" || u.protocol === "http:" } catch { return false }
}

/**
 * The public form. It renders inside a `.fs` root (theme tokens in components/forms/theme.css) (the page supplies it, see app/f/[slug]/page.tsx).
 */
export default function FormRenderer({ form: initialForm }: { form: Form }) {
  // Form state — may be replaced after password verification
  const [form, setForm] = useState(initialForm)
  const theme = form.theme || {}
  const settings = form.settings || {}
  const layout: string = theme.layout || "typeform"
  const isTypeform = layout === "typeform"
  const isCard = layout === "card"

  // State
  const [showWelcome, setShowWelcome] = useState(form.welcome_screen?.enabled || false)
  const [showPassword, setShowPassword] = useState(!!settings.passwordProtection)
  const [passwordInput, setPasswordInput] = useState("")
  const [passwordError, setPasswordError] = useState("")
  const [currentStep, setCurrentStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, any>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const [score, setScore] = useState<number | null>(null)
  const [activeThankYou, setActiveThankYou] = useState<ThankYouScreen | null>(null)
  const [showConfetti, setShowConfetti] = useState(false)
  const [landedAt] = useState(new Date().toISOString())
  const [respondentEmail, setRespondentEmail] = useState("")
  const [respondentName, setRespondentName] = useState("")
  const containerRef = useRef<HTMLDivElement>(null)
  const [uploading, setUploading] = useState(false)

  // Question size. Colours and the font come from the site's tokens, not from the form's own theme.
  const qSize: "s" | "m" | "l" = theme.questionFontSize === "small" ? "s" : theme.questionFontSize === "medium" ? "m" : "l"

  // Visible fields (logic evaluation)
  const visibleFields = useMemo(() => {
    return form.fields.filter(field => {
      if (field.logic) {
        const matches = field.logic.conditions.every((cond: any) => evaluateCondition(answers[cond.fieldId], cond.operator, cond.value))
        return field.logic.action === "show" ? matches : !matches
      }
      return true
    })
  }, [form.fields, answers])

  // Navigation sequence for typeform (logic jumps)
  const getNextFieldIdx = useCallback((fromIdx: number): number => {
    const currentField = visibleFields[fromIdx]
    if (!currentField) return fromIdx + 1

    // Check logic jumps
    for (const jump of form.logic_jumps || []) {
      if (jump.fromFieldId === currentField.id) {
        const condMet = jump.conditionLogic === "or"
          ? jump.conditions.some((c: any) => evaluateCondition(answers[c.fieldId], c.operator, c.value))
          : jump.conditions.every((c: any) => evaluateCondition(answers[c.fieldId], c.operator, c.value))
        if (condMet) {
          if (jump.action === "jump_to_end") return visibleFields.length
          if (jump.action === "jump_to" && jump.targetFieldId) {
            const targetIdx = visibleFields.findIndex(f => f.id === jump.targetFieldId)
            if (targetIdx >= 0) return targetIdx
          }
        }
      }
    }
    return fromIdx + 1
  }, [visibleFields, answers, form.logic_jumps])

  // Record form start
  useEffect(() => {
    fetch(`/api/forms/${encodeURIComponent(form.slug)}/start`, { method: "POST" }).catch(() => {})
  }, [form.slug])

  // Parse URL params for hidden fields
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search)
      const hidden: Record<string, any> = {}
      form.fields.filter(f => f.type === "hidden").forEach(f => {
        if (f.properties?.urlParam) {
          const val = params.get(f.properties.urlParam)
          if (val) hidden[f.id] = val
        }
      })
      if (Object.keys(hidden).length > 0) {
        setAnswers(prev => ({ ...prev, ...hidden }))
      }
    }
  }, [form.fields])

  // Password verification — loads full form data from API on success
  const verifyPassword = async () => {
    try {
      const res = await fetch(`/api/forms/${encodeURIComponent(form.slug)}/verify-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordInput }),
      })
      if (res.ok) {
        const fullForm = await res.json()
        setForm(fullForm) // Replace minimal form with full data
        setShowPassword(false)
        setPasswordError("")
        if (fullForm.welcome_screen?.enabled) setShowWelcome(true)
      } else {
        setPasswordError("Incorrect password")
      }
    } catch { setPasswordError("Something went wrong") }
  }

  // Validate field
  const validateField = useCallback((field: any, value: any): string | null => {
    if (field.required && (value == null || value === "" || (Array.isArray(value) && value.length === 0))) {
      return "This field is required"
    }
    if (field.type === "email" && value) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "Please enter a valid email"
    }
    if (field.type === "url" && value) {
      try { new URL(value) } catch { return "Please enter a valid URL" }
    }
    if (field.validations) {
      const v = field.validations
      if (v.minLength && typeof value === "string" && value.length < v.minLength) return v.customError || `Minimum ${v.minLength} characters`
      if (v.maxLength && typeof value === "string" && value.length > v.maxLength) return v.customError || `Maximum ${v.maxLength} characters`
      if (v.min != null && Number(value) < v.min) return v.customError || `Minimum value is ${v.min}`
      if (v.max != null && Number(value) > v.max) return v.customError || `Maximum value is ${v.max}`
    }
    return null
  }, [])

  // Update answer
  const setAnswer = useCallback((fieldId: string, value: any) => {
    setAnswers(prev => {
      const next = { ...prev, [fieldId]: value }
      // Extract respondent email/name from contact_info fields
      const field = form.fields.find(f => f.id === fieldId)
      if (field?.type === "contact_info" && typeof value === "object") {
        if (value.email) setRespondentEmail(value.email)
        if (value.name) setRespondentName(value.name)
      }
      if (field?.type === "email") setRespondentEmail(value)
      return next
    })
    // Clear error
    setErrors(prev => { const n = { ...prev }; delete n[fieldId]; return n })
  }, [form.fields])

  // Submit
  const handleSubmit = async () => {
    // Validate all visible fields
    const newErrors: Record<string, string> = {}
    for (const field of visibleFields) {
      if (["heading", "statement", "divider"].includes(field.type)) continue
      const err = validateField(field, answers[field.id])
      if (err) newErrors[field.id] = err
    }
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      if (isTypeform) {
        const firstErrIdx = visibleFields.findIndex(f => newErrors[f.id])
        if (firstErrIdx >= 0) setCurrentStep(firstErrIdx)
      }
      return
    }

    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/forms/${encodeURIComponent(form.slug)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers,
          hiddenFields: Object.fromEntries(form.fields.filter(f => f.type === "hidden").map(f => [f.id, answers[f.id]])),
          respondentEmail: respondentEmail || null,
          respondentName: respondentName || null,
          landedAt,
          ...getStoredUtm(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Submission failed")

      setScore(data.score)
      const ty = data.thankYouScreen || form.thank_you_screens?.[0] || null
      setActiveThankYou(ty)
      setIsSubmitted(true)
      if (ty?.showConfetti) setShowConfetti(true)
      if (ty?.redirectUrl && isSafeUrl(ty.redirectUrl)) {
        setTimeout(() => { window.location.href = ty.redirectUrl! }, (ty.redirectDelay || 3) * 1000)
      }
    } catch (e: any) {
      setErrors({ _form: e.message })
    }
    setIsSubmitting(false)
  }

  // Typeform navigation
  const goNext = useCallback(() => {
    const field = visibleFields[currentStep]
    if (field && !["heading", "statement", "divider"].includes(field.type)) {
      const err = validateField(field, answers[field.id])
      if (err) { setErrors(prev => ({ ...prev, [field.id]: err })); return }
    }
    const next = getNextFieldIdx(currentStep)
    if (next >= visibleFields.length) {
      handleSubmit()
    } else {
      setCurrentStep(next)
    }
  }, [currentStep, visibleFields, answers, validateField, getNextFieldIdx])

  // The delayed auto-advance below must run the latest goNext, or it validates and submits answers from before the choice.
  const goNextRef = useRef(goNext)
  useEffect(() => { goNextRef.current = goNext }, [goNext])

  const goPrev = useCallback(() => {
    if (currentStep > 0) setCurrentStep(currentStep - 1)
  }, [currentStep])

  // Auto-advance for certain field types
  const handleAutoAdvance = useCallback((fieldId: string, value: any) => {
    const current = visibleFields[currentStep]
    // A statement screen's Continue button has no answer to store: it only moves on.
    if (isTypeform && current?.type === "statement") { goNext(); return }
    setAnswer(fieldId, value)
    if (isTypeform) {
      const field = visibleFields[currentStep]
      if (field && ["single_select", "yes_no", "rating", "opinion_scale", "nps"].includes(field.type)) {
        setTimeout(() => goNextRef.current(), 400)
      }
    }
  }, [isTypeform, currentStep, visibleFields, setAnswer, goNext])

  // Keyboard handler
  useEffect(() => {
    if (!isTypeform || isSubmitted || showWelcome || showPassword) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault()
        goNext()
      }
      if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault()
        goNext()
      }
      if (e.key === "ArrowUp") {
        e.preventDefault()
        goPrev()
      }
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [isTypeform, isSubmitted, showWelcome, showPassword, goNext, goPrev])

  // File upload handler
  const handleFileUpload = async (fieldId: string, file: File) => {
    // Enforce the field's max size client-side (the UI advertises a limit).
    const field = (form.fields || []).find((f: any) => f.id === fieldId)
    const maxMB = field?.properties?.maxSizeMB || 5
    if (file.size > maxMB * 1024 * 1024) {
      setErrors((prev) => ({ ...prev, [fieldId]: `File too large. Maximum ${maxMB}MB.` }))
      return
    }
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch(`/api/forms/${encodeURIComponent(form.slug)}/upload`, { method: "POST", body: formData })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setAnswer(fieldId, data.url)
    } catch (e: any) {
      setErrors(prev => ({ ...prev, [fieldId]: e.message }))
    }
    setUploading(false)
  }

  // Progress
  const inputFields = visibleFields.filter(f => !["heading", "statement", "divider", "hidden"].includes(f.type))
  const answeredCount = inputFields.filter(f => answers[f.id] != null && answers[f.id] !== "").length
  const progress = inputFields.length > 0 ? Math.round((answeredCount / inputFields.length) * 100) : 0

  // ═══ RENDER: Password Gate ═══
  if (showPassword) {
    return (
      <div className="frm">
        <main id="main" className="frm-center">
          <div className="frm-box frm-box--gate">
            <h1>{form.title}</h1>
            <p className="meta">This form is password protected</p>
            <div className="act">
              <input type="password" value={passwordInput} onChange={e => setPasswordInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && verifyPassword()}
                placeholder="Password" aria-label="Password" aria-invalid={passwordError ? true : undefined} className="frm-in" />
              {passwordError && <p className="frm-err" role="alert">{passwordError}</p>}
              <button type="button" onClick={verifyPassword} className="btn btn--primary btn--lg">Enter</button>
            </div>
          </div>
        </main>
      </div>
    )
  }

  // ═══ RENDER: Thank You ═══
  if (isSubmitted && activeThankYou) {
    let message = activeThankYou.message
    if (score != null) message = message.replace("{{score}}", String(score))

    return (
      <div className="frm">
        {showConfetti && <QuietConfetti />}
        <main id="main" className="frm-center">
          <div className="frm-box" role="status">
            {activeThankYou.showScore && score != null && <div className="frm-score">{score}</div>}
            <h1>{activeThankYou.title}</h1>
            <p className="lede">{message}</p>
            {activeThankYou.ctaText && activeThankYou.ctaUrl && isSafeUrl(activeThankYou.ctaUrl) && (
              <div className="act">
                <a href={activeThankYou.ctaUrl} rel="noopener noreferrer" className="btn btn--primary btn--lg">
                  {activeThankYou.ctaText}
                </a>
              </div>
            )}
            {theme.showBranding !== false && <Branding />}
          </div>
        </main>
      </div>
    )
  }

  // ═══ RENDER: Welcome Screen ═══
  if (showWelcome) {
    const ws = form.welcome_screen
    return (
      <div className="frm">
        <main id="main" className="frm-center">
          <div className="frm-box">
            {theme.logoUrl && <img src={theme.logoUrl} alt="" className="frm-logo" />}
            <h1>{ws.title || form.title}</h1>
            {ws.description && <p className="lede">{ws.description}</p>}
            {ws.showTimeEstimate && ws.estimatedMinutes && (
              <p className="meta">Takes about {ws.estimatedMinutes} minute{ws.estimatedMinutes > 1 ? "s" : ""}</p>
            )}
            <div className="act">
              <button type="button" onClick={() => setShowWelcome(false)} className="btn btn--primary btn--lg">
                {ws.buttonText || "Start"}
              </button>
            </div>
            {theme.showBranding !== false && <Branding />}
          </div>
        </main>
      </div>
    )
  }

  // ═══ RENDER: Typeform Layout ═══
  if (isTypeform) {
    const field = visibleFields[currentStep]
    if (!field) return null
    const stepInputFields = visibleFields.filter(f => !["heading", "statement", "divider", "hidden"].includes(f.type))
    const currentInputIdx = stepInputFields.findIndex(f => f.id === field.id)

    return (
      <div className="frm" ref={containerRef}>
        <div className="frm-top">
          <span className="t">{form.title}</span>
          {settings.showQuestionNumbers !== false && currentInputIdx >= 0 && (
            <span className="c">{currentInputIdx + 1} / {stepInputFields.length}</span>
          )}
          {settings.showProgressBar !== false && (
            <div className="frm-progress" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <i style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>

        <main id="main" className="frm-stage">
          <div className="frm-col" key={field.id}>
            <RenderField
              field={field} value={answers[field.id]} error={errors[field.id]}
              onChange={(val) => setAnswer(field.id, val)}
              onAutoAdvance={(val) => handleAutoAdvance(field.id, val)}
              onFileUpload={(file) => handleFileUpload(field.id, file)}
              uploading={uploading}
              qSize={qSize} isTypeform
              questionNumber={settings.showQuestionNumbers !== false && currentInputIdx >= 0 ? currentInputIdx + 1 : undefined}
            />

            {errors._form && <p className="frm-err" role="alert">{errors._form}</p>}

            {/* OK button */}
            {!["statement"].includes(field.type) && (
              <div className="frm-next">
                <button type="button" onClick={goNext} disabled={isSubmitting} className="btn btn--primary">
                  {currentStep >= visibleFields.length - 1 ? (settings.submitButtonText || "Submit") : "OK"}
                  <Icon name="check" />
                </button>
                <span className="frm-hint">Press <kbd>Enter</kbd></span>
              </div>
            )}
          </div>
        </main>

        <div className="frm-bar">
          <div className="frm-nav">
            <button type="button" onClick={goPrev} disabled={currentStep === 0} className="btn" aria-label="Previous question">
              <Icon name="up" />
            </button>
            <button type="button" onClick={goNext} className="btn" aria-label="Next question">
              <Icon name="down" />
            </button>
          </div>
          {theme.showBranding !== false && <Branding bare />}
        </div>
      </div>
    )
  }

  // ═══ RENDER: Standard / Card Layout ═══
  return (
    <div className={`frm${isCard ? " frm--card" : ""}`} ref={containerRef}>
      {/* Cover image */}
      {theme.coverImageUrl && <img src={theme.coverImageUrl} alt="" className="frm-cover" />}

      {/* Progress bar */}
      {settings.showProgressBar !== false && (
        <div className="frm-progress frm-progress--sticky" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <i style={{ width: `${progress}%` }} />
        </div>
      )}

      <main id="main" className="frm-wrap">
        {/* Logo */}
        {theme.logoUrl && (
          <img src={theme.logoUrl} alt="" className={`frm-logo frm-logo--${theme.logoPosition === "center" ? "center" : theme.logoPosition === "right" ? "right" : "left"}`} />
        )}

        {/* Title */}
        <h1>{form.title}</h1>
        {form.description && <p className="lede">{form.description}</p>}

        {/* Fields */}
        <div className="frm-fields">
          {visibleFields.map((field) => {
            const isInput = !["heading", "statement", "divider", "hidden"].includes(field.type)
            const inputIdx = isInput ? inputFields.indexOf(field) + 1 : undefined
            return (
              <div key={field.id} className={isCard ? "frm-card" : undefined}>
                <RenderField
                  field={field} value={answers[field.id]} error={errors[field.id]}
                  onChange={(val) => setAnswer(field.id, val)}
                  onAutoAdvance={(val) => setAnswer(field.id, val)}
                  onFileUpload={(file) => handleFileUpload(field.id, file)}
                  uploading={uploading}
                  qSize="s" isTypeform={false}
                  questionNumber={settings.showQuestionNumbers !== false ? inputIdx : undefined}
                />
              </div>
            )
          })}
        </div>

        {errors._form && <p className="frm-err" role="alert">{errors._form}</p>}

        <div className="frm-submit">
          <button type="button" onClick={handleSubmit} disabled={isSubmitting} className="btn btn--primary btn--lg">
            {isSubmitting ? "Submitting" : settings.submitButtonText || "Submit"}
          </button>
        </div>

        {theme.showBranding !== false && <Branding />}
      </main>
    </div>
  )
}

function Branding({ bare = false }: { bare?: boolean }) {
  return (
    <p className="frm-brand">
      {bare ? <a href="https://github.com/Adnanali5454/formsmith">Powered by Formsmith</a> : <>Powered by <a href="https://github.com/Adnanali5454/formsmith">Formsmith</a></>}
    </p>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// ICONS (line, stroke 1.5, they take the colour of the text around them)
// ═══════════════════════════════════════════════════════════════════════════════

const ICONS: Record<string, React.ReactNode> = {
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  cross: <path d="M6 6l12 12M18 6L6 18" />,
  up: <path d="M6 14l6-6 6 6" />,
  down: <path d="M6 10l6 6 6-6" />,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.15 1 5.85L12 16.9l-5.25 2.8 1-5.85L3.5 9.7l5.9-.9L12 3.5z" />,
  heart: <path d="M12 20s-7-4.35-7-10a4 4 0 017-2.65A4 4 0 0119 10c0 5.65-7 10-7 10z" />,
  thumbs: <path d="M7 11l3.5-7a2 2 0 012 2v3.5h5.2a2 2 0 012 2.3l-1 6.2a2 2 0 01-2 1.7H7V11zM7 11H4v9h3" />,
  smiley: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 14.25s1.2 2 3.5 2 3.5-2 3.5-2M9 10h.01M15 10h.01" />
    </>
  ),
}

function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name] ?? ICONS.star}
    </svg>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// FIELD RENDERER
// ═══════════════════════════════════════════════════════════════════════════════

function RenderField({ field, value, error, onChange, onAutoAdvance, onFileUpload, uploading, qSize, isTypeform, questionNumber }: {
  field: any; value: any; error?: string; onChange: (val: any) => void
  onAutoAdvance: (val: any) => void; onFileUpload: (file: File) => void; uploading: boolean
  qSize: "s" | "m" | "l"; isTypeform: boolean; questionNumber?: number
}) {
  const inputId = `f-${field.id}`
  const labelId = `${inputId}-label`
  const errId = `${inputId}-err`

  // Simple inputs are named by a real <label>; groups of buttons by a heading the group points at.
  const heading = (as: "label" | "p") => {
    const inner = (
      <>
        {questionNumber && <span className="n">{questionNumber}.</span>}
        {field.label}
        {field.required && <span className="frm-req" aria-hidden="true">*</span>}
      </>
    )
    return (
      <div className={`frm-q frm-q--${qSize}`}>
        {as === "label" ? <label className="t" id={labelId} htmlFor={inputId}>{inner}</label> : <p className="t" id={labelId}>{inner}</p>}
        {field.description && <p className="d">{field.description}</p>}
      </div>
    )
  }
  const label = heading("label")
  const groupLabel = heading("p")
  const groupProps = { role: "group" as const, "aria-labelledby": labelId }
  const inputProps = { id: inputId, "aria-required": field.required ? true : undefined, "aria-invalid": error ? true : undefined, "aria-describedby": error ? errId : undefined }

  const errorEl = error && <p className="frm-err" id={errId} role="alert">{error}</p>

  // Layout fields
  if (field.type === "heading") {
    const Tag = field.properties?.size === "h3" ? "h3" : field.properties?.size === "h4" ? "h4" : "h2"
    return <Tag className={Tag === "h2" ? "frm-h2" : Tag === "h3" ? "frm-h3" : "frm-h4"}>{field.label}</Tag>
  }
  if (field.type === "divider") return <hr className="frm-hr" />
  if (field.type === "statement") {
    return (
      <div>
        {field.properties?.showQuotationMarks && <span className="frm-qmark" aria-hidden="true">&ldquo;</span>}
        <div className={`frm-q frm-q--${qSize}`}>
          <p className="t">{field.label}</p>
          {field.description && <p className="d">{field.description}</p>}
        </div>
        {isTypeform && (
          <button type="button" onClick={() => onAutoAdvance(true)} className="btn btn--primary">
            {field.properties?.buttonText || "Continue"}
          </button>
        )}
      </div>
    )
  }
  if (field.type === "hidden") return null

  // Text inputs
  if (["short_text", "email", "phone", "url", "number"].includes(field.type)) {
    const type = field.type === "short_text" ? "text" : field.type === "phone" ? "tel" : field.type
    return (
      <div>
        {label}
        <div className="frm-row">
          {field.properties?.prefix && <span className="frm-aff">{field.properties.prefix}</span>}
          <input type={type} value={value || ""} onChange={e => onChange(field.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)}
            placeholder={field.placeholder || ""} className="frm-in" {...inputProps}
            min={field.properties?.min} max={field.properties?.max} step={field.properties?.step} />
          {field.properties?.suffix && <span className="frm-aff">{field.properties.suffix}</span>}
        </div>
        {errorEl}
      </div>
    )
  }

  if (field.type === "long_text") {
    return (
      <div>
        {label}
        <textarea value={value || ""} onChange={e => onChange(e.target.value)}
          placeholder={field.placeholder || ""} rows={field.properties?.rows || 4}
          className="frm-in" {...inputProps} />
        {isTypeform && <p className="frm-note">Shift + Enter for a new line</p>}
        {errorEl}
      </div>
    )
  }

  // Choice fields
  if (field.type === "single_select") {
    const options = field.properties?.options || []
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className={`frm-opts${field.properties?.layout === "grid" ? " frm-opts--grid" : ""}`}>
          {options.map((opt: any, i: number) => (
            <button type="button" key={opt.id} onClick={() => onAutoAdvance(opt.value)} className="frm-opt" aria-pressed={value === opt.value}>
              <span className="frm-key" aria-hidden="true">
                {value === opt.value ? <Icon name="check" size={12} /> : String.fromCharCode(65 + i)}
              </span>
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
        {errorEl}
      </div>
    )
  }

  if (field.type === "multi_select") {
    const options = field.properties?.options || []
    const selected = Array.isArray(value) ? value : []
    const toggle = (v: string) => {
      const next = selected.includes(v) ? selected.filter((s: string) => s !== v) : [...selected, v]
      onChange(next)
    }
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className="frm-opts">
          {options.map((opt: any) => (
            <button type="button" key={opt.id} onClick={() => toggle(opt.value)} className="frm-opt" aria-pressed={selected.includes(opt.value)}>
              <span className="frm-key" aria-hidden="true">
                {selected.includes(opt.value) && <Icon name="check" size={12} />}
              </span>
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
        {errorEl}
      </div>
    )
  }

  if (field.type === "dropdown") {
    const options = field.properties?.options || []
    return (
      <div>
        {label}
        <select value={value || ""} onChange={e => onChange(e.target.value)} className="frm-in" {...inputProps}>
          <option value="">Select</option>
          {options.map((opt: any) => <option key={opt.id} value={opt.value}>{opt.label}</option>)}
        </select>
        {errorEl}
      </div>
    )
  }

  if (field.type === "yes_no") {
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className="frm-yn">
          <button type="button" onClick={() => onAutoAdvance(true)} className="frm-opt" aria-pressed={value === true}>
            <Icon name="check" /> Yes
          </button>
          <button type="button" onClick={() => onAutoAdvance(false)} className="frm-opt" aria-pressed={value === false}>
            <Icon name="cross" /> No
          </button>
        </div>
        {errorEl}
      </div>
    )
  }

  // Rating fields
  if (field.type === "rating") {
    const max = field.properties?.maxRating || 5
    const icon = field.properties?.icon || "star"
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className="frm-rate">
          {Array.from({ length: max }).map((_, i) => (
            <button type="button" key={i} onClick={() => onAutoAdvance(i + 1)} data-on={value != null && i < value ? "true" : "false"}
              aria-label={`${i + 1} of ${max}`} aria-pressed={value === i + 1}>
              <Icon name={icon in ICONS ? icon : "star"} size={32} />
            </button>
          ))}
        </div>
        {errorEl}
      </div>
    )
  }

  if (field.type === "opinion_scale") {
    const min = field.properties?.min ?? 1
    const max = field.properties?.max ?? 5
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className="frm-scale">
          {Array.from({ length: max - min + 1 }).map((_, i) => {
            const num = min + i
            return (
              <button type="button" key={num} onClick={() => onAutoAdvance(num)} className="frm-opt" aria-pressed={value === num}>
                {num}
              </button>
            )
          })}
        </div>
        {field.properties?.showLabels && (
          <div className="frm-scale-lbl">
            <span>{field.properties?.minLabel}</span>
            <span>{field.properties?.maxLabel}</span>
          </div>
        )}
        {errorEl}
      </div>
    )
  }

  if (field.type === "nps") {
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className="frm-scale frm-scale--nps">
          {Array.from({ length: 11 }).map((_, i) => (
            <button type="button" key={i} onClick={() => onAutoAdvance(i)} className="frm-opt" aria-pressed={value === i}>
              {i}
            </button>
          ))}
        </div>
        <div className="frm-scale-lbl">
          <span>{field.properties?.leftLabel}</span>
          <span>{field.properties?.centerLabel}</span>
          <span>{field.properties?.rightLabel}</span>
        </div>
        {errorEl}
      </div>
    )
  }

  // Date
  if (field.type === "date") {
    return (
      <div>
        {label}
        <input type={field.properties?.includeTime ? "datetime-local" : "date"}
          value={value || ""} onChange={e => onChange(e.target.value)}
          className="frm-in frm-in--auto" {...inputProps} />
        {errorEl}
      </div>
    )
  }

  // File upload
  if (field.type === "file_upload") {
    return (
      <div>
        {groupLabel}
        <div {...groupProps}>
          <button type="button" className="frm-file" onClick={() => document.getElementById(`file-${field.id}`)?.click()}>
            {uploading ? (
              <span>Uploading</span>
            ) : value ? (
              <>
                <span>File uploaded</span>
                <small>{value}</small>
              </>
            ) : (
              <>
                <span>Choose a file</span>
                <small>Maximum {field.properties?.maxSizeMB || 5} MB</small>
              </>
            )}
          </button>
          <input id={`file-${field.id}`} type="file" hidden
            accept={field.properties?.allowedTypes?.join(",")}
            onChange={e => { if (e.target.files?.[0]) onFileUpload(e.target.files[0]) }} />
        </div>
        {errorEl}
      </div>
    )
  }

  // Legal / Consent
  if (field.type === "legal" || field.type === "consent") {
    return (
      <div>
        <label className="frm-check">
          <input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} {...inputProps} />
          <span>
            {field.properties?.text || field.label}
            {field.properties?.linkUrl && isSafeUrl(field.properties.linkUrl) && (
              <a href={field.properties.linkUrl} target="_blank" rel="noopener noreferrer">
                {field.properties.linkText || "Learn more"}
              </a>
            )}
            {field.required && <span className="frm-req" aria-hidden="true">*</span>}
          </span>
        </label>
        {errorEl}
      </div>
    )
  }

  // Contact info
  if (field.type === "contact_info") {
    const v = (typeof value === "object" && value) || {}
    const p = field.properties || {}
    const update = (key: string, val: string) => onChange({ ...v, [key]: val })
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className="frm-stack">
          {p.showName && <input placeholder="Full name" aria-label="Full name" autoComplete="name" value={v.name || ""} onChange={e => update("name", e.target.value)} className="frm-in" />}
          {p.showEmail && <input type="email" placeholder="Email" aria-label="Email" autoComplete="email" value={v.email || ""} onChange={e => update("email", e.target.value)} className="frm-in" />}
          {p.showPhone && <input type="tel" placeholder="Phone" aria-label="Phone" autoComplete="tel" value={v.phone || ""} onChange={e => update("phone", e.target.value)} className="frm-in" />}
          {p.showCompany && <input placeholder="Company" aria-label="Company" autoComplete="organization" value={v.company || ""} onChange={e => update("company", e.target.value)} className="frm-in" />}
          {p.showRole && <input placeholder="Role" aria-label="Role" autoComplete="organization-title" value={v.role || ""} onChange={e => update("role", e.target.value)} className="frm-in" />}
        </div>
        {errorEl}
      </div>
    )
  }

  // Address
  if (field.type === "address") {
    const v = (typeof value === "object" && value) || {}
    const p = field.properties || {}
    const update = (key: string, val: string) => onChange({ ...v, [key]: val })
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className="frm-stack">
          <input placeholder="Address line 1" aria-label="Address line 1" autoComplete="address-line1" value={v.line1 || ""} onChange={e => update("line1", e.target.value)} className="frm-in" />
          {p.includeLine2 && <input placeholder="Address line 2" aria-label="Address line 2" autoComplete="address-line2" value={v.line2 || ""} onChange={e => update("line2", e.target.value)} className="frm-in" />}
          <div className="frm-two">
            <input placeholder="City" aria-label="City" autoComplete="address-level2" value={v.city || ""} onChange={e => update("city", e.target.value)} className="frm-in" />
            {p.includeState && <input placeholder="State" aria-label="State" autoComplete="address-level1" value={v.state || ""} onChange={e => update("state", e.target.value)} className="frm-in" />}
          </div>
          <div className="frm-two">
            {p.includeZip && <input placeholder="ZIP" aria-label="ZIP" autoComplete="postal-code" value={v.zip || ""} onChange={e => update("zip", e.target.value)} className="frm-in" />}
            {p.includeCountry && <input placeholder="Country" aria-label="Country" autoComplete="country-name" value={v.country || ""} onChange={e => update("country", e.target.value)} className="frm-in" />}
          </div>
        </div>
        {errorEl}
      </div>
    )
  }

  // Signature
  if (field.type === "signature") {
    return (
      <div>
        {groupLabel}
        <SignaturePad value={value} onChange={onChange} />
        {errorEl}
      </div>
    )
  }

  // Matrix
  if (field.type === "matrix") {
    const rows = field.properties?.rows || []
    const cols = field.properties?.columns || []
    const v = (typeof value === "object" && value) || {}
    const setCell = (rowId: string, colLabel: string) => {
      if (field.properties?.allowMultiplePerRow) {
        const current = Array.isArray(v[rowId]) ? v[rowId] : []
        const next = current.includes(colLabel) ? current.filter((c: string) => c !== colLabel) : [...current, colLabel]
        onChange({ ...v, [rowId]: next })
      } else {
        onChange({ ...v, [rowId]: colLabel })
      }
    }
    return (
      <div>
        {groupLabel}
        <div className="frm-mx">
          <table>
            <thead>
              <tr>
                <th></th>
                {cols.map((col: any) => <th key={col.id}>{col.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row: any) => (
                <tr key={row.id}>
                  <td>{row.label}</td>
                  {cols.map((col: any) => {
                    const selected = field.properties?.allowMultiplePerRow
                      ? Array.isArray(v[row.id]) && v[row.id].includes(col.label)
                      : v[row.id] === col.label
                    return (
                      <td key={col.id}>
                        <button type="button" onClick={() => setCell(row.id, col.label)} className="frm-dot" aria-pressed={selected}
                          aria-label={`${row.label}: ${col.label}`}>
                          {selected && <Icon name="check" size={12} />}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {errorEl}
      </div>
    )
  }

  // Ranking
  if (field.type === "ranking") {
    const options = field.properties?.options || []
    const ranked = Array.isArray(value) ? value : options.map((o: any) => o.label)
    const moveUp = (idx: number) => {
      if (idx === 0) return
      const next = [...ranked]
      ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
      onChange(next)
    }
    const moveDown = (idx: number) => {
      if (idx >= ranked.length - 1) return
      const next = [...ranked]
      ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
      onChange(next)
    }
    return (
      <div>
        {groupLabel}
        <ol aria-labelledby={labelId} className="frm-rank">
          {ranked.map((item: string, i: number) => (
            <li key={item}>
              <span className="i">{i + 1}</span>
              <span className="l">{item}</span>
              <div className="frm-mv">
                <button type="button" onClick={() => moveUp(i)} disabled={i === 0} aria-label={`Move ${item} up`}><Icon name="up" /></button>
                <button type="button" onClick={() => moveDown(i)} disabled={i >= ranked.length - 1} aria-label={`Move ${item} down`}><Icon name="down" /></button>
              </div>
            </li>
          ))}
        </ol>
        {errorEl}
      </div>
    )
  }

  // Picture choice
  if (field.type === "picture_choice") {
    const options = field.properties?.options || []
    const isMulti = field.properties?.allowMultiple
    const selected = isMulti ? (Array.isArray(value) ? value : []) : [value]
    const toggle = (v: string) => {
      if (isMulti) {
        const sel = Array.isArray(value) ? value : []
        onChange(sel.includes(v) ? sel.filter((s: string) => s !== v) : [...sel, v])
      } else {
        onAutoAdvance(v)
      }
    }
    const cols = field.properties?.layout === "grid-4" ? " frm-pics--4" : field.properties?.layout === "grid-3" ? " frm-pics--3" : ""
    return (
      <div>
        {groupLabel}
        <div {...groupProps} className={`frm-pics${cols}`}>
          {options.map((opt: any) => (
            <button type="button" key={opt.id} onClick={() => toggle(opt.value)} className="frm-pic" aria-pressed={selected.includes(opt.value)}>
              {opt.imageUrl && <img src={opt.imageUrl} alt={field.properties?.showLabels !== false ? "" : opt.label} />}
              {field.properties?.showLabels !== false && <p>{opt.label}</p>}
            </button>
          ))}
        </div>
        {errorEl}
      </div>
    )
  }

  // Fallback
  return (
    <div>
      {label}
      <input type="text" value={value || ""} onChange={e => onChange(e.target.value)}
        className="frm-in" {...inputProps} />
      {errorEl}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONFETTI (pure CSS, accent and ink only, off under reduced motion)
// ═══════════════════════════════════════════════════════════════════════════════

function QuietConfetti() {
  const colors = ["#6366f1", "#111827", "#a5b4fc", "#94a3b8"]
  return (
    <div className="frm-confetti" aria-hidden="true">
      {Array.from({ length: 30 }).map((_, i) => (
        <i key={i} style={{
          left: `${Math.random() * 100}%`,
          width: 4 + (i % 3) * 4,
          height: 4 + ((i + 1) % 3) * 4,
          backgroundColor: colors[i % colors.length],
          borderRadius: i % 2 ? "50%" : 2,
          animationDelay: `${Math.random() * 2}s`,
          animationDuration: `${2 + Math.random() * 2}s`,
        }} />
      ))}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// LOGIC EVALUATOR
// ═══════════════════════════════════════════════════════════════════════════════

function evaluateCondition(actual: any, operator: string, expected: any): boolean {
  const a = actual == null ? "" : String(actual)
  const e = expected == null ? "" : String(expected)
  switch (operator) {
    case "equals": return a === e
    case "not_equals": return a !== e
    case "contains": return a.includes(e)
    case "not_contains": return !a.includes(e)
    case "greater_than": return Number(a) > Number(e)
    case "less_than": return Number(a) < Number(e)
    case "is_empty": return !a
    case "is_not_empty": return !!a
    case "starts_with": return a.startsWith(e)
    case "ends_with": return a.endsWith(e)
    default: return false
  }
}
