import { sql } from "@/lib/db"
import { sendMail } from "@/lib/mailer"
import { sendFormWebhook } from "@/lib/webhooks"
import { escapeHtml } from "@/lib/utils"
import ExcelJS from "exceljs"
import { createHash, timingSafeEqual, randomUUID } from "crypto"

// ═══════════════════════════════════════════════════════════════════════════════
// SECURITY HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

/** Strip dangerous formula prefixes from cell values for CSV/XLSX export */
function sanitizeCellValue(val: string): string {
  if (!val) return val
  const s = String(val)
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`
  return s
}

/** Validate URL is safe (https or relative path only, no javascript:/data: etc.) */
export function isSafeUrl(url: string): boolean {
  if (!url) return false
  if (url.startsWith("/") && !url.startsWith("//")) return true // relative path
  try {
    const u = new URL(url)
    return u.protocol === "https:" || u.protocol === "http:"
  } catch { return false }
}

/** Block SSRF: reject private IPs, localhost, cloud metadata endpoints */
function isSafeWebhookUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol)) return false
    const hostname = parsed.hostname.toLowerCase()
    if (['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(hostname)) return false
    if (hostname === '169.254.169.254' || hostname === 'metadata.google.internal') return false
    if (hostname.endsWith('.internal') || hostname.endsWith('.local')) return false
    // Block private IP ranges via numeric parsing
    const parts = hostname.split('.').map(Number)
    if (parts.length === 4 && parts.every(n => !isNaN(n))) {
      if (parts[0] === 10) return false
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return false
      if (parts[0] === 192 && parts[1] === 168) return false
      if (parts[0] === 127) return false
      if (parts[0] === 0) return false
      // Link-local
      if (parts[0] === 169 && parts[1] === 254) return false
    }
    return true
  } catch { return false }
}

/** True when a stored value is already a password hash (bcrypt, or a legacy SHA-256 hex digest). */
export function isPasswordHash(value: string): boolean {
  return /^\$2[aby]\$\d{2}\$/.test(value) || /^[0-9a-f]{64}$/.test(value)
}

/** Hash a form password (bcrypt) */
export async function hashPassword(password: string): Promise<string> {
  const bcrypt = await import("bcryptjs")
  return await bcrypt.hash(password, 12)
}

/** Password comparison — supports both new bcrypt and legacy SHA256 hashes */
export async function verifyPassword(input: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith('$2')) {
    const bcrypt = await import("bcryptjs")
    return await bcrypt.compare(input, storedHash)
  }
  const inputHash = createHash("sha256").update(input).digest("hex")
  const a = Buffer.from(inputHash, "utf8")
  const b = Buffer.from(storedHash, "utf8")
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/** Strip sensitive fields from a form before sending to public clients */
export function sanitizeFormForPublic(form: any): any {
  const sanitized = { ...form }
  // Strip internal stats
  delete sanitized.notification_emails
  delete sanitized.views
  delete sanitized.starts
  delete sanitized.submissions_count
  delete sanitized.partial_submissions
  delete sanitized.avg_completion_seconds
  // Strip sensitive settings
  if (sanitized.settings) {
    sanitized.settings = { ...sanitized.settings }
    delete sanitized.settings.passwordProtection
    delete sanitized.settings.webhookUrl
    delete sanitized.settings.confirmationEmailSubject
    delete sanitized.settings.confirmationEmailBody
    delete sanitized.settings.notifyOnEachSubmission
  }
  // Strip quiz correct answers
  if (sanitized.fields) {
    sanitized.fields = sanitized.fields.map((f: any) => {
      if (f.score?.correctAnswer != null) {
        return { ...f, score: { points: f.score.points } }
      }
      return f
    })
  }
  return sanitized
}

/** Sanitize string: strip HTML tags and limit length */
function sanitizeString(val: string, maxLen = 10000): string {
  if (!val) return val
  return String(val).replace(/<[^>]*>/g, "").slice(0, maxLen)
}

/** Sanitize object keys: reject __proto__, constructor, prototype */
function sanitizeObjectKeys(obj: Record<string, any>): Record<string, any> {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj || {}
  const clean: Record<string, any> = {}
  for (const key of Object.keys(obj)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue
    clean[key] = obj[key]
  }
  return clean
}

/** Validate email format */
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254
}

/** Strip CRLF from strings to prevent email header injection */
function stripCRLF(val: string): string {
  return String(val || "").replace(/[\r\n]/g, " ")
}

// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export interface FormField {
  id: string
  type: string
  label: string
  description: string | null
  placeholder: string | null
  required: boolean
  properties: Record<string, any>
  validations: { minLength?: number; maxLength?: number; min?: number; max?: number; pattern?: string; customError?: string } | null
  logic: { action: "show" | "hide"; conditions: { fieldId: string; operator: string; value: any }[] } | null
  imageUrl: string | null
  videoUrl: string | null
  score: { correctAnswer?: any; points?: number } | null
  ref: string | null
}

export interface FormSettings {
  requireEmail?: boolean
  allowMultiple?: boolean
  closeAfterCount?: number | null
  closeAfterDate?: string | null
  showProgressBar?: boolean
  showQuestionNumbers?: boolean
  submitButtonText?: string
  redirectUrl?: string | null
  webhookUrl?: string | null
  language?: string
  enablePartialSubmit?: boolean
  partialSubmitFields?: string[]
  enableScoring?: boolean
  showScoreToRespondent?: boolean
  passwordProtection?: string | null
  scheduledOpen?: string | null
  scheduledClose?: string | null
  notifyOnEachSubmission?: boolean
  confirmationEmail?: boolean
  confirmationEmailSubject?: string
  confirmationEmailBody?: string
  metaTitle?: string | null
  metaDescription?: string | null
  metaImage?: string | null
}

export interface FormTheme {
  layout?: "standard" | "typeform" | "card"
  primaryColor?: string
  backgroundColor?: string
  textColor?: string
  buttonColor?: string
  buttonTextColor?: string
  fontFamily?: "system" | "georgia" | "inter" | "mono"
  questionFontSize?: "small" | "medium" | "large"
  logoUrl?: string | null
  logoPosition?: "left" | "center" | "right"
  coverImageUrl?: string | null
  backgroundImageUrl?: string | null
  backgroundOpacity?: number
  roundedCorners?: "none" | "small" | "medium" | "large"
  animationType?: "slide" | "fade" | "none"
  showBranding?: boolean
}

export interface WelcomeScreen {
  enabled?: boolean
  title?: string
  description?: string
  buttonText?: string
  imageUrl?: string | null
  videoUrl?: string | null
  showTimeEstimate?: boolean
  estimatedMinutes?: number
}

export interface ThankYouScreen {
  id: string
  isDefault: boolean
  title: string
  message: string
  showConfetti: boolean
  imageUrl: string | null
  redirectUrl: string | null
  redirectDelay: number
  ctaText: string | null
  ctaUrl: string | null
  showShareButtons: boolean
  showScore: boolean
  conditions: { fieldId: string; operator: string; value: any }[] | null
}

export interface LogicJump {
  id: string
  fromFieldId: string
  conditions: { fieldId: string; operator: string; value: any }[]
  conditionLogic: "and" | "or"
  action: "jump_to" | "jump_to_end" | "show" | "hide"
  targetFieldId: string | null
  targetThankYouId: string | null
}

export interface Calculation {
  id: string
  name: string
  formula: string
  referencedFields: string[]
}

export interface Form {
  id: string
  title: string
  slug: string
  description: string | null
  status: string
  settings: FormSettings
  theme: FormTheme
  fields: FormField[]
  welcome_screen: WelcomeScreen
  thank_you_screens: ThankYouScreen[]
  logic_jumps: LogicJump[]
  calculations: Calculation[]
  notification_emails: string[] | null
  workspace: string
  is_template: boolean
  template_category: string | null
  views: number
  starts: number
  submissions_count: number
  partial_submissions: number
  avg_completion_seconds: number
  created_at: string
  updated_at: string
}

export interface FormSubmission {
  id: string
  form_id: string
  respondent_email: string | null
  respondent_name: string | null
  answers: Record<string, any>
  hidden_fields: Record<string, any>
  metadata: Record<string, any>
  score: number | null
  outcome: string | null
  is_complete: boolean
  landed_at: string | null
  submitted_at: string
}

export interface FormStats {
  totalResponses: number
  completeResponses: number
  partialResponses: number
  views: number
  starts: number
  completionRate: number
  avgCompletionSeconds: number
  submissionsOverTime: { date: string; count: number }[]
  fieldStats: Record<string, any>
  npsScore: number | null
}

export interface FormTemplate {
  id: string
  title: string
  description: string
  category: string
  icon: string
  fields: FormField[]
  settings: FormSettings
  theme: FormTheme
  welcome_screen: WelcomeScreen
  thank_you_screens: ThankYouScreen[]
}

// ═══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80)
}

function uid(): string {
  return crypto.randomUUID().slice(0, 8)
}

// ═══════════════════════════════════════════════════════════════════════════════
// TEMPLATES (10 pre-built)
// ═══════════════════════════════════════════════════════════════════════════════

function makeField(type: string, label: string, overrides: Partial<FormField> = {}): FormField {
  return {
    id: uid(),
    type,
    label,
    description: null,
    placeholder: null,
    required: false,
    properties: {},
    validations: null,
    logic: null,
    imageUrl: null,
    videoUrl: null,
    score: null,
    ref: null,
    ...overrides,
  }
}

function makeOption(label: string, value?: string) {
  return { id: uid(), label, value: value || label }
}

export const FORM_TEMPLATES: FormTemplate[] = [
  // Template 1: Contact Form
  {
    id: "contact-form",
    title: "Contact Form",
    description: "Simple contact form with email, subject, and message fields.",
    category: "general",
    icon: "MessageSquare",
    settings: { requireEmail: true, allowMultiple: true, showProgressBar: false, showQuestionNumbers: false, notifyOnEachSubmission: true },
    theme: { layout: "standard", primaryColor: "#6366F1", backgroundColor: "#ffffff", textColor: "#111827", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "medium", roundedCorners: "medium", showBranding: true },
    welcome_screen: { enabled: false },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "Thanks for reaching out!", message: "We usually reply within one or two business days.", showConfetti: false, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: "Back to home", ctaUrl: "/", showShareButtons: false, showScore: false, conditions: null }],
    fields: [
      makeField("contact_info", "Your Contact Information", { required: true, properties: { showName: true, showEmail: true, showPhone: true, showCompany: false, showRole: false } }),
      makeField("short_text", "Subject", { required: true, placeholder: "What is this regarding?" }),
      makeField("dropdown", "Inquiry Type", { required: true, properties: { options: [makeOption("General Inquiry"), makeOption("Sales"), makeOption("Support"), makeOption("Partnership"), makeOption("Press"), makeOption("Other")], searchable: false, alphabeticalSort: false } }),
      makeField("long_text", "Your Message", { required: true, placeholder: "Tell us more...", properties: { rows: 5 } }),
      makeField("consent", "Send me occasional product updates", { properties: { text: "Send me occasional product updates", linkUrl: null, linkText: null } }),
    ],
  },
  // Template 2: Customer Feedback Survey
  {
    id: "customer-feedback",
    title: "Customer Feedback Survey",
    description: "Measure satisfaction with NPS, ratings, and open-ended feedback.",
    category: "feedback",
    icon: "ThumbsUp",
    settings: { requireEmail: false, allowMultiple: false, showProgressBar: true, showQuestionNumbers: true, notifyOnEachSubmission: true },
    theme: { layout: "typeform", primaryColor: "#6366F1", backgroundColor: "#111827", textColor: "#ffffff", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "large", roundedCorners: "medium", animationType: "slide", showBranding: true },
    welcome_screen: { enabled: true, title: "We Value Your Feedback", description: "Your honest insights help us improve. This takes about 2 minutes.", buttonText: "Start", showTimeEstimate: true, estimatedMinutes: 2 },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "Thank you for your feedback!", message: "Your insights directly shape how we improve.", showConfetti: true, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: null, ctaUrl: null, showShareButtons: false, showScore: false, conditions: null }],
    fields: [
      makeField("nps", "How likely are you to recommend us to a colleague?", { required: true, properties: { leftLabel: "Not at all likely", centerLabel: "Neutral", rightLabel: "Extremely likely" } }),
      makeField("opinion_scale", "How satisfied are you with your overall experience?", { required: true, properties: { min: 1, max: 5, minLabel: "Very dissatisfied", maxLabel: "Very satisfied", startAtZero: false, showLabels: true } }),
      makeField("single_select", "What did you enjoy most?", { properties: { options: [makeOption("Product quality"), makeOption("Customer service"), makeOption("Pricing"), makeOption("Ease of use"), makeOption("Overall experience"), makeOption("Other")], layout: "list", allowOther: true, alphabetShortcuts: true } }),
      makeField("single_select", "What area needs the most improvement?", { properties: { options: [makeOption("Product quality"), makeOption("Customer service"), makeOption("Pricing"), makeOption("Ease of use"), makeOption("Overall experience"), makeOption("Other")], layout: "list", allowOther: true, alphabetShortcuts: true } }),
      makeField("long_text", "Tell us more — what went well and what could be better?", { placeholder: "Your thoughts...", properties: { rows: 4 } }),
      makeField("yes_no", "Would you use our services again?", {}),
      makeField("email", "Your email (optional, for follow-up)", { placeholder: "you@example.com" }),
    ],
  },
  // Template 3: Event Registration
  {
    id: "event-registration",
    title: "Event Registration",
    description: "Collect attendee info, dietary requirements, and session preferences.",
    category: "events",
    icon: "CalendarCheck",
    settings: { requireEmail: true, allowMultiple: false, showProgressBar: true, showQuestionNumbers: true, notifyOnEachSubmission: true, confirmationEmail: true, confirmationEmailSubject: "You're Registered!", confirmationEmailBody: "Thank you for registering! We look forward to seeing you there." },
    theme: { layout: "standard", primaryColor: "#6366F1", backgroundColor: "#ffffff", textColor: "#111827", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "medium", roundedCorners: "medium", showBranding: true },
    welcome_screen: { enabled: false },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "You're registered!", message: "Check your email for confirmation and event details.", showConfetti: true, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: null, ctaUrl: null, showShareButtons: true, showScore: false, conditions: null }],
    fields: [
      makeField("heading", "Event Registration", { properties: { size: "h2" } }),
      makeField("contact_info", "Your Details", { required: true, properties: { showName: true, showEmail: true, showPhone: true, showCompany: false, showRole: false } }),
      makeField("short_text", "Organization / Company", { placeholder: "Your company name" }),
      makeField("dropdown", "How did you hear about this event?", { properties: { options: [makeOption("Social Media"), makeOption("Email Newsletter"), makeOption("Word of Mouth"), makeOption("Company Website"), makeOption("LinkedIn"), makeOption("Other")], searchable: false, alphabeticalSort: false } }),
      makeField("single_select", "Dietary Requirements", { properties: { options: [makeOption("None"), makeOption("Vegetarian"), makeOption("Vegan"), makeOption("Halal"), makeOption("Kosher"), makeOption("Gluten-free"), makeOption("Other")], layout: "list", allowOther: true, alphabetShortcuts: true } }),
      makeField("multi_select", "Which sessions interest you?", { properties: { options: [makeOption("Keynote"), makeOption("Workshop A"), makeOption("Workshop B"), makeOption("Networking Lunch"), makeOption("Panel Discussion")], layout: "list", allowOther: false } }),
      makeField("long_text", "Special accommodations or questions?", { placeholder: "Let us know if you need anything special..." }),
      makeField("legal", "I agree to the event terms and conditions and the privacy policy", { required: true, properties: { text: "I agree to the event terms and conditions and the privacy policy", linkUrl: null, linkText: null } }),
    ],
  },
  // Template 4: Job Application
  {
    id: "job-application",
    title: "Job Application",
    description: "Structured application with resume upload, experience, and availability.",
    category: "hr",
    icon: "Briefcase",
    settings: { requireEmail: true, allowMultiple: true, showProgressBar: true, showQuestionNumbers: true, notifyOnEachSubmission: true },
    theme: { layout: "typeform", primaryColor: "#6366F1", backgroundColor: "#111827", textColor: "#ffffff", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "large", roundedCorners: "medium", animationType: "slide", showBranding: true },
    welcome_screen: { enabled: true, title: "Join Our Team", description: "We're excited you're interested! This takes about 5 minutes.", buttonText: "Let's go", showTimeEstimate: true, estimatedMinutes: 5 },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "Application received!", message: "We'll review it carefully and respond within 5 business days.", showConfetti: true, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: null, ctaUrl: null, showShareButtons: false, showScore: false, conditions: null }],
    fields: [
      makeField("statement", "Thanks for your interest in joining the team! Let's learn a bit about you.", { properties: { buttonText: "Let's go", showQuotationMarks: false } }),
      makeField("contact_info", "Your Contact Info", { required: true, properties: { showName: true, showEmail: true, showPhone: true, showCompany: false, showRole: false } }),
      makeField("short_text", "Position you're applying for", { required: true, placeholder: "e.g. Marketing Manager" }),
      makeField("url", "LinkedIn profile URL", { placeholder: "https://linkedin.com/in/..." }),
      makeField("file_upload", "Upload your resume", { required: true, properties: { maxSizeMB: 5, allowedTypes: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], maxFiles: 1 } }),
      makeField("dropdown", "Years of relevant experience", { required: true, properties: { options: [makeOption("Less than 1 year"), makeOption("1-3 years"), makeOption("3-5 years"), makeOption("5-10 years"), makeOption("10+ years")], searchable: false, alphabeticalSort: false } }),
      makeField("long_text", "Why are you interested in this role?", { required: true, placeholder: "Tell us what excites you about this opportunity..." }),
      makeField("long_text", "What unique strengths do you bring?", { required: true, placeholder: "What sets you apart?" }),
      makeField("opinion_scale", "Rate your expertise level in this field", { required: true, properties: { min: 1, max: 10, minLabel: "Beginner", maxLabel: "Expert", startAtZero: false, showLabels: true } }),
      makeField("single_select", "When can you start?", { properties: { options: [makeOption("Immediately"), makeOption("Within 2 weeks"), makeOption("Within 1 month"), makeOption("2+ months"), makeOption("Flexible")], layout: "list", allowOther: false, alphabetShortcuts: true } }),
      makeField("single_select", "Expected salary range", { properties: { options: [makeOption("Under $50K"), makeOption("$50K-$75K"), makeOption("$75K-$100K"), makeOption("$100K-$150K"), makeOption("$150K+"), makeOption("Prefer not to say")], layout: "list", allowOther: false, alphabetShortcuts: true } }),
      makeField("legal", "I confirm all information provided is accurate and complete", { required: true, properties: { text: "I confirm all information provided is accurate and complete", linkUrl: null, linkText: null } }),
    ],
  },
  // Template 5: General Knowledge Quiz (scored, with conditional outcome screens)
  {
    id: "knowledge-quiz",
    title: "Web Basics Quiz",
    description: "5-question scored quiz with a different thank-you screen for high and low scores.",
    category: "quiz",
    icon: "Brain",
    settings: { requireEmail: false, enableScoring: true, showScoreToRespondent: true, showProgressBar: true, showQuestionNumbers: true },
    theme: { layout: "typeform", primaryColor: "#6366F1", backgroundColor: "#111827", textColor: "#ffffff", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "large", roundedCorners: "medium", animationType: "slide", showBranding: true },
    welcome_screen: { enabled: true, title: "How well do you know the web?", description: "5 quick questions. See how you score.", buttonText: "Start Quiz", showTimeEstimate: true, estimatedMinutes: 2 },
    thank_you_screens: [
      { id: uid(), isDefault: true, title: "Excellent!", message: "You scored {{score}}/100. You really know your stuff.", showConfetti: true, imageUrl: null, redirectUrl: null, redirectDelay: 5, ctaText: null, ctaUrl: null, showShareButtons: true, showScore: true, conditions: null },
      { id: uid(), isDefault: false, title: "Good effort!", message: "You scored {{score}}/100. There is always more to learn.", showConfetti: false, imageUrl: null, redirectUrl: null, redirectDelay: 5, ctaText: null, ctaUrl: null, showShareButtons: true, showScore: true, conditions: [{ fieldId: "__score", operator: "less_than", value: 80 }] },
    ],
    fields: [
      makeField("statement", "5 questions about how the web works. Let's see how you score.", { properties: { buttonText: "Start Quiz", showQuotationMarks: false } }),
      makeField("single_select", "What does HTTP stand for?", { required: true, properties: { options: [{ id: uid(), label: "HyperText Transfer Protocol", value: "HyperText Transfer Protocol" }, { id: uid(), label: "High Transfer Text Process", value: "High Transfer Text Process" }, { id: uid(), label: "Hosted Text Transport Path", value: "Hosted Text Transport Path" }, { id: uid(), label: "HyperText Typing Protocol", value: "HyperText Typing Protocol" }], layout: "list", allowOther: false, alphabetShortcuts: true }, score: { correctAnswer: "HyperText Transfer Protocol", points: 20 } }),
      makeField("single_select", "Which HTTP status code means Not Found?", { required: true, properties: { options: [{ id: uid(), label: "200", value: "200" }, { id: uid(), label: "301", value: "301" }, { id: uid(), label: "404", value: "404" }, { id: uid(), label: "500", value: "500" }], layout: "list", allowOther: false, alphabetShortcuts: true }, score: { correctAnswer: "404", points: 20 } }),
      makeField("single_select", "What does DNS translate?", { required: true, properties: { options: [{ id: uid(), label: "Domain names to IP addresses", value: "Domain names to IP addresses" }, { id: uid(), label: "Images to text", value: "Images to text" }, { id: uid(), label: "HTML to CSS", value: "HTML to CSS" }, { id: uid(), label: "Emails to phone numbers", value: "Emails to phone numbers" }], layout: "list", allowOther: false, alphabetShortcuts: true }, score: { correctAnswer: "Domain names to IP addresses", points: 20 } }),
      makeField("single_select", "Which language styles web pages?", { required: true, properties: { options: [{ id: uid(), label: "CSS", value: "CSS" }, { id: uid(), label: "SQL", value: "SQL" }, { id: uid(), label: "Bash", value: "Bash" }, { id: uid(), label: "YAML", value: "YAML" }], layout: "list", allowOther: false, alphabetShortcuts: true }, score: { correctAnswer: "CSS", points: 20 } }),
      makeField("single_select", "What does the 'S' in HTTPS indicate?", { required: true, properties: { options: [{ id: uid(), label: "Secure (encrypted with TLS)", value: "Secure (encrypted with TLS)" }, { id: uid(), label: "Static", value: "Static" }, { id: uid(), label: "Server-side", value: "Server-side" }, { id: uid(), label: "Streaming", value: "Streaming" }], layout: "list", allowOther: false, alphabetShortcuts: true }, score: { correctAnswer: "Secure (encrypted with TLS)", points: 20 } }),
    ],
  },
  // Template 6: Newsletter Signup
  {
    id: "newsletter-signup",
    title: "Newsletter Signup",
    description: "Quick email capture with topic preferences.",
    category: "marketing",
    icon: "Newspaper",
    settings: { requireEmail: true, allowMultiple: false, showProgressBar: false, showQuestionNumbers: false, notifyOnEachSubmission: true },
    theme: { layout: "card", primaryColor: "#6366F1", backgroundColor: "#111827", textColor: "#ffffff", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "medium", roundedCorners: "medium", showBranding: true },
    welcome_screen: { enabled: false },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "Welcome aboard!", message: "Check your inbox for a welcome email with your first insights.", showConfetti: true, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: null, ctaUrl: null, showShareButtons: false, showScore: false, conditions: null }],
    fields: [
      makeField("email", "Your email address", { required: true, placeholder: "you@example.com" }),
      makeField("short_text", "First name", { placeholder: "Your first name" }),
      makeField("multi_select", "What topics interest you?", { properties: { options: [makeOption("Product News"), makeOption("Tutorials"), makeOption("Case Studies"), makeOption("Events"), makeOption("Engineering"), makeOption("AI & Technology")], layout: "list", allowOther: false } }),
      makeField("consent", "I agree to receive emails. Unsubscribe anytime.", { required: true, properties: { text: "I agree to receive emails. Unsubscribe anytime.", linkUrl: null, linkText: null } }),
    ],
  },
  // Template 7: Product Order Form
  {
    id: "product-order",
    title: "Product Order Form",
    description: "Collect orders with product selection, quantity, and shipping.",
    category: "business",
    icon: "ShoppingCart",
    settings: { requireEmail: true, allowMultiple: true, showProgressBar: true, showQuestionNumbers: true, notifyOnEachSubmission: true, confirmationEmail: true, confirmationEmailSubject: "Order Received!", confirmationEmailBody: "Thank you for your order! We'll send payment instructions shortly." },
    theme: { layout: "standard", primaryColor: "#6366F1", backgroundColor: "#ffffff", textColor: "#111827", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "medium", roundedCorners: "medium", showBranding: true },
    welcome_screen: { enabled: false },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "Order received!", message: "You'll get a confirmation email with payment instructions within the hour.", showConfetti: true, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: null, ctaUrl: null, showShareButtons: false, showScore: false, conditions: null }],
    fields: [
      makeField("heading", "Place Your Order", { properties: { size: "h2" } }),
      makeField("contact_info", "Your Details", { required: true, properties: { showName: true, showEmail: true, showPhone: true, showCompany: false, showRole: false } }),
      makeField("address", "Shipping Address", { required: true, properties: { includeCountry: true, includeLine2: true, includeState: true, includeZip: true } }),
      makeField("dropdown", "Select Product", { required: true, properties: { options: [makeOption("Starter Pack — $49"), makeOption("Pro Pack — $149"), makeOption("Team Pack — $399"), makeOption("Custom Order — Quote")], searchable: false, alphabeticalSort: false } }),
      makeField("number", "Quantity", { required: true, properties: { min: 1, max: 10, step: 1 } }),
      makeField("long_text", "Special instructions or requirements", { placeholder: "Any special requests?" }),
      makeField("single_select", "Preferred payment method", { properties: { options: [makeOption("Credit Card"), makeOption("PayPal"), makeOption("Bank Transfer"), makeOption("Invoice")], layout: "list", allowOther: false, alphabetShortcuts: true } }),
      makeField("legal", "I agree to the terms of service and refund policy", { required: true, properties: { text: "I agree to the terms of service and refund policy", linkUrl: null, linkText: null } }),
    ],
  },
  // Template 8: Consultation Booking Request
  {
    id: "consultation-booking",
    title: "Consultation Booking Request",
    description: "Collect meeting preferences, topic, urgency, and availability.",
    category: "booking",
    icon: "Clock",
    settings: { requireEmail: true, allowMultiple: true, showProgressBar: true, showQuestionNumbers: true, notifyOnEachSubmission: true },
    theme: { layout: "typeform", primaryColor: "#6366F1", backgroundColor: "#111827", textColor: "#ffffff", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "large", roundedCorners: "medium", animationType: "slide", showBranding: true },
    welcome_screen: { enabled: true, title: "Book a Consultation", description: "Tell us a little about what you need and when suits you.", buttonText: "Get Started", showTimeEstimate: true, estimatedMinutes: 3 },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "Request received!", message: "We will check availability and follow up with confirmed times.", showConfetti: false, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: null, ctaUrl: null, showShareButtons: false, showScore: false, conditions: null }],
    fields: [
      makeField("statement", "Let's Find a Time to Connect", { properties: { buttonText: "Get Started", showQuotationMarks: false } }),
      makeField("contact_info", "Your Details", { required: true, properties: { showName: true, showEmail: true, showPhone: true, showCompany: false, showRole: false } }),
      makeField("short_text", "Company / Organization", { placeholder: "Your organization" }),
      makeField("single_select", "What would you like to discuss?", { required: true, properties: { options: [makeOption("Product Demo"), makeOption("Onboarding Help"), makeOption("Collaboration / Partnership"), makeOption("Technical Question"), makeOption("Pricing"), makeOption("General Discussion")], layout: "list", allowOther: false, alphabetShortcuts: true } }),
      makeField("single_select", "Preferred meeting format", { properties: { options: [makeOption("Video Call — Zoom/Meet"), makeOption("Phone Call"), makeOption("In Person")], layout: "list", allowOther: false, alphabetShortcuts: true } }),
      makeField("date", "Preferred date and time", { required: true, properties: { includeTime: true, format: "US" } }),
      makeField("long_text", "What should we know before the meeting?", { placeholder: "A little context helps us prepare..." }),
      makeField("opinion_scale", "How urgent is this?", { properties: { min: 1, max: 5, minLabel: "Flexible timeline", maxLabel: "Very urgent", startAtZero: false, showLabels: true } }),
    ],
  },
  // Template 9: Website Feedback
  {
    id: "website-feedback",
    title: "Website Feedback",
    description: "Collect UX feedback with ratings, matrix, NPS, and suggestions.",
    category: "feedback",
    icon: "Monitor",
    settings: { requireEmail: false, allowMultiple: true, showProgressBar: true, showQuestionNumbers: true },
    theme: { layout: "typeform", primaryColor: "#6366F1", backgroundColor: "#111827", textColor: "#ffffff", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "large", roundedCorners: "medium", animationType: "slide", showBranding: true },
    welcome_screen: { enabled: true, title: "Help Us Improve", description: "Quick website feedback — takes about 3 minutes.", buttonText: "Start", showTimeEstimate: true, estimatedMinutes: 3 },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "Thank you!", message: "Your feedback directly shapes the next update.", showConfetti: true, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: null, ctaUrl: null, showShareButtons: false, showScore: false, conditions: null }],
    fields: [
      makeField("rating", "How would you rate your overall experience on this website?", { required: true, properties: { maxRating: 5, icon: "star" } }),
      makeField("single_select", "What brought you here?", { properties: { options: [makeOption("Search engine"), makeOption("Social media"), makeOption("Referral from someone"), makeOption("LinkedIn"), makeOption("Direct / bookmarked"), makeOption("Other")], layout: "list", allowOther: true, alphabetShortcuts: true } }),
      makeField("yes_no", "Did you find what you were looking for?", {}),
      makeField("single_select", "What device are you using?", { properties: { options: [makeOption("Desktop / Laptop"), makeOption("Tablet"), makeOption("Mobile phone")], layout: "list", allowOther: false, alphabetShortcuts: true } }),
      makeField("matrix", "Rate the following aspects of the site", { properties: { rows: [{ id: uid(), label: "Design & aesthetics" }, { id: uid(), label: "Loading speed" }, { id: uid(), label: "Navigation & usability" }, { id: uid(), label: "Content quality" }, { id: uid(), label: "Mobile experience" }], columns: [{ id: uid(), label: "Poor" }, { id: uid(), label: "Fair" }, { id: uid(), label: "Good" }, { id: uid(), label: "Excellent" }], allowMultiplePerRow: false } }),
      makeField("long_text", "What's one thing you'd improve about this website?", { placeholder: "Your suggestion..." }),
      makeField("nps", "How likely are you to recommend this site to a friend or colleague?", { properties: { leftLabel: "Not at all likely", centerLabel: "Neutral", rightLabel: "Extremely likely" } }),
      makeField("email", "Your email (optional)", { placeholder: "you@example.com" }),
    ],
  },
  // Template 10: Employee Pulse Check
  {
    id: "employee-pulse",
    title: "Employee Pulse Check",
    description: "Anonymous weekly check-in with happiness, workload, and feedback.",
    category: "hr",
    icon: "Heart",
    settings: { requireEmail: false, allowMultiple: true, showProgressBar: true, showQuestionNumbers: true },
    theme: { layout: "typeform", primaryColor: "#6366F1", backgroundColor: "#111827", textColor: "#ffffff", buttonColor: "#6366F1", buttonTextColor: "#ffffff", fontFamily: "system", questionFontSize: "large", roundedCorners: "medium", animationType: "slide", showBranding: true },
    welcome_screen: { enabled: true, title: "Team Pulse Check", description: "Quick and anonymous — your honest feedback shapes our workplace. Takes 2 minutes.", buttonText: "Begin", showTimeEstimate: true, estimatedMinutes: 2 },
    thank_you_screens: [{ id: uid(), isDefault: true, title: "Thank you for your honesty", message: "Your voice helps us build a better workplace for everyone.", showConfetti: false, imageUrl: null, redirectUrl: null, redirectDelay: 3, ctaText: null, ctaUrl: null, showShareButtons: false, showScore: false, conditions: null }],
    fields: [
      makeField("statement", "Quick Pulse Check — 100% Anonymous", { properties: { buttonText: "Begin", showQuotationMarks: false } }),
      makeField("opinion_scale", "How happy are you at work right now?", { required: true, properties: { min: 1, max: 10, minLabel: "Not at all happy", maxLabel: "Couldn't be happier", startAtZero: false, showLabels: true } }),
      makeField("single_select", "How does your workload feel this week?", { required: true, properties: { options: [makeOption("Too light — I need more to do"), makeOption("Just right — manageable and productive"), makeOption("Slightly heavy — stretched but coping"), makeOption("Way too heavy — burning out")], layout: "list", allowOther: false, alphabetShortcuts: true } }),
      makeField("yes_no", "Do you feel recognized and valued by your manager?", {}),
      makeField("ranking", "Rank what matters most to you right now", { properties: { options: [makeOption("Work-life balance"), makeOption("Career growth opportunities"), makeOption("Compensation & benefits"), makeOption("Team culture & relationships"), makeOption("Recognition & feedback")] } }),
      makeField("single_select", "What's your biggest challenge right now?", { properties: { options: [makeOption("Workload & time management"), makeOption("Communication gaps"), makeOption("Lack of resources or tools"), makeOption("Motivation & engagement"), makeOption("Personal issues affecting work"), makeOption("None — things are going well")], layout: "list", allowOther: false, alphabetShortcuts: true } }),
      makeField("long_text", "Anything you want leadership to know? (completely optional)", { placeholder: "Speak freely..." }),
      makeField("rating", "Overall, how was your week?", { properties: { maxRating: 5, icon: "smiley" } }),
    ],
  },
]

// ═══════════════════════════════════════════════════════════════════════════════
// CRUD FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════════

export async function getForms(opts: { search?: string; status?: string; workspace?: string } = {}) {
  const { search, status, workspace } = opts
  let query = `SELECT * FROM forms WHERE is_template = false`
  const params: any[] = []
  let idx = 1
  if (status) { query += ` AND status = $${idx++}`; params.push(status) }
  if (workspace) { query += ` AND workspace = $${idx++}`; params.push(workspace) }
  if (search) { query += ` AND (title ILIKE $${idx} OR slug ILIKE $${idx})`; params.push(`%${search}%`); idx++ }
  query += ` ORDER BY updated_at DESC`
  const rows = await sql.query(query, params)
  return rows as Form[]
}

export async function getForm(id: string): Promise<Form | null> {
  const rows = await sql`SELECT * FROM forms WHERE id = ${id}`
  return rows[0] || null
}

export async function getPublishedForm(slug: string): Promise<Form | null> {
  const rows = await sql`SELECT * FROM forms WHERE slug = ${slug} AND status IN ('published', 'closed')`
  return rows[0] || null
}

export async function createForm(data: { title: string; description?: string; fields?: FormField[]; settings?: FormSettings; theme?: FormTheme; welcome_screen?: WelcomeScreen; thank_you_screens?: ThankYouScreen[]; logic_jumps?: LogicJump[]; calculations?: Calculation[]; notification_emails?: string[] }): Promise<Form> {
  let slug = slugify(data.title)
  // Ensure unique slug
  const existing = await sql`SELECT id FROM forms WHERE slug = ${slug}`
  if (existing.length > 0) slug = `${slug}-${uid()}`

  // Hash password if present, validate webhook
  let settings = data.settings || {}
  if (settings.passwordProtection && !isPasswordHash(settings.passwordProtection)) settings = { ...settings, passwordProtection: await hashPassword(settings.passwordProtection) }
  if (settings.webhookUrl && !isSafeWebhookUrl(settings.webhookUrl)) settings = { ...settings, webhookUrl: null }

  // Validate notification emails
  const emails = data.notification_emails?.filter(e => isValidEmail(e)).slice(0, 10) || null

  const rows = await sql`
    INSERT INTO forms (title, slug, description, fields, settings, theme, welcome_screen, thank_you_screens, logic_jumps, calculations, notification_emails)
    VALUES (
      ${data.title}, ${slug}, ${data.description || null},
      ${JSON.stringify(data.fields || [])}, ${JSON.stringify(settings)},
      ${JSON.stringify(data.theme || {})}, ${JSON.stringify(data.welcome_screen || {})},
      ${JSON.stringify(data.thank_you_screens || [])}, ${JSON.stringify(data.logic_jumps || [])},
      ${JSON.stringify(data.calculations || [])}, ${emails}
    ) RETURNING *
  `
  return rows[0]
}

export async function updateForm(id: string, data: Partial<Form>): Promise<Form | null> {
  const setClauses: string[] = []
  const params: any[] = []
  let idx = 1
  // slug removed: auto-generated from title, not directly settable
  const allowedFields = ["title", "description", "settings", "theme", "fields", "welcome_screen", "thank_you_screens", "logic_jumps", "calculations", "notification_emails"]
  for (const key of allowedFields) {
    if (key in data) {
      let val = (data as any)[key]
      // Validate notification_emails are real emails
      if (key === "notification_emails" && Array.isArray(val)) {
        val = val.filter((e: string) => isValidEmail(e)).slice(0, 10)
      }
      // Hash a new plain-text password. The builder autosaves the whole settings object, so a value that is
      // already a hash is the stored one coming back and must not be hashed again.
      if (key === "settings" && typeof val === "object" && val?.passwordProtection && !isPasswordHash(val.passwordProtection)) {
        val = { ...val, passwordProtection: await hashPassword(val.passwordProtection) }
      }
      // Validate webhookUrl in settings
      if (key === "settings" && typeof val === "object" && val?.webhookUrl) {
        if (!isSafeWebhookUrl(val.webhookUrl)) {
          val = { ...val, webhookUrl: null }
        }
      }
      setClauses.push(`${key} = $${idx++}`)
      params.push(typeof val === "object" && val !== null && !Array.isArray(val) ? JSON.stringify(val) : Array.isArray(val) && key !== "notification_emails" ? JSON.stringify(val) : val)
    }
  }
  if (setClauses.length === 0) return getForm(id)
  setClauses.push(`updated_at = NOW()`)
  params.push(id)
  const query = `UPDATE forms SET ${setClauses.join(", ")} WHERE id = $${idx} RETURNING *`
  const rows = await sql.query(query, params)
  return rows[0] || null
}

export async function publishForm(id: string): Promise<Form | null> {
  const rows = await sql`UPDATE forms SET status = 'published', updated_at = NOW() WHERE id = ${id} RETURNING *`
  return rows[0] || null
}

export async function closeForm(id: string): Promise<Form | null> {
  const rows = await sql`UPDATE forms SET status = 'closed', updated_at = NOW() WHERE id = ${id} RETURNING *`
  return rows[0] || null
}

export async function archiveForm(id: string): Promise<Form | null> {
  const rows = await sql`UPDATE forms SET status = 'archived', updated_at = NOW() WHERE id = ${id} RETURNING *`
  return rows[0] || null
}

export async function deleteForm(id: string): Promise<boolean> {
  const rows = await sql`DELETE FROM forms WHERE id = ${id} RETURNING id`
  return rows.length > 0
}

export async function duplicateForm(id: string): Promise<Form | null> {
  const original = await getForm(id)
  if (!original) return null
  return createForm({
    title: `${original.title} (Copy)`,
    description: original.description || undefined,
    fields: original.fields,
    settings: original.settings,
    theme: original.theme,
    welcome_screen: original.welcome_screen,
    thank_you_screens: original.thank_you_screens,
    logic_jumps: original.logic_jumps,
    calculations: original.calculations,
    notification_emails: original.notification_emails || undefined,
  })
}

// ═══════════════════════════════════════════════════════════════════════════════
// FORM TRACKING & SUBMISSIONS
// ═══════════════════════════════════════════════════════════════════════════════

export async function recordFormView(slug: string) {
  await sql`UPDATE forms SET views = views + 1 WHERE slug = ${slug}`
}

export async function recordFormStart(slug: string) {
  await sql`UPDATE forms SET starts = starts + 1 WHERE slug = ${slug}`
}

/** Validate submission answers server-side */
export function validateSubmission(form: Form, answers: Record<string, any>): string | null {
  // Check payload size
  const serialized = JSON.stringify(answers)
  if (serialized.length > 500_000) return "Submission data too large"

  for (const field of form.fields) {
    if (["heading", "statement", "divider", "hidden"].includes(field.type)) continue
    const val = answers[field.id]
    // Required field check
    if (field.required) {
      if (val == null || val === "" || (Array.isArray(val) && val.length === 0)) {
        return `${field.label} is required`
      }
    }
    if (val == null || val === "") continue
    // Type-specific validation
    if (field.type === "email" && typeof val === "string") {
      if (!isValidEmail(val)) return `Invalid email in ${field.label}`
    }
    if (field.type === "number" && typeof val !== "number" && isNaN(Number(val))) {
      return `${field.label} must be a number`
    }
    if (field.validations) {
      const v = field.validations
      if (v.maxLength && typeof val === "string" && val.length > v.maxLength) {
        return `${field.label} exceeds maximum length`
      }
      if (v.min != null && Number(val) < v.min) return `${field.label} below minimum`
      if (v.max != null && Number(val) > v.max) return `${field.label} above maximum`
    }
    // String length cap for text fields
    if (typeof val === "string" && val.length > 50000) {
      return `${field.label} value too long`
    }
  }
  return null
}

export async function submitForm(formId: string, data: {
  answers: Record<string, any>
  hiddenFields?: Record<string, any>
  respondentEmail?: string | null
  respondentName?: string | null
  landedAt?: string | null
  metadata?: Record<string, any>
}): Promise<{ submission: FormSubmission; score: number | null; thankYouScreen: ThankYouScreen | null }> {
  const form = await getForm(formId)
  if (!form) throw new Error("Form not found")

  // Sanitize inputs
  data.answers = sanitizeObjectKeys(data.answers)
  data.hiddenFields = sanitizeObjectKeys(data.hiddenFields || {})
  if (data.respondentEmail) data.respondentEmail = stripCRLF(data.respondentEmail).slice(0, 254)
  if (data.respondentName) data.respondentName = sanitizeString(data.respondentName, 200)

  // Validate landedAt
  if (data.landedAt) {
    const landed = new Date(data.landedAt).getTime()
    if (isNaN(landed) || landed > Date.now() + 60000 || landed < Date.now() - 86400000) {
      data.landedAt = null // Invalid: future, >24h old, or garbage
    }
  }

  // Server-side answer validation
  const validationError = validateSubmission(form, data.answers)
  if (validationError) throw new Error(validationError)

  // Calculate score
  let score: number | null = null
  if (form.settings.enableScoring) {
    score = 0
    for (const field of form.fields) {
      if (field.score?.correctAnswer != null && field.score.points) {
        const answer = data.answers[field.id]
        if (answer === field.score.correctAnswer) {
          score += field.score.points
        }
      }
    }
  }

  // Resolve thank-you screen
  let thankYouScreen: ThankYouScreen | null = null
  const screens = form.thank_you_screens || []
  // Check conditional screens first
  for (const screen of screens) {
    if (screen.conditions && screen.conditions.length > 0 && !screen.isDefault) {
      const matches = screen.conditions.every(cond => {
        if (cond.fieldId === "__score") {
          return evaluateCondition(score, cond.operator, cond.value)
        }
        return evaluateCondition(data.answers[cond.fieldId], cond.operator, cond.value)
      })
      if (matches) { thankYouScreen = screen; break }
    }
  }
  if (!thankYouScreen) {
    thankYouScreen = screens.find(s => s.isDefault) || screens[0] || null
  }

  // Calculate completion time
  let completionSeconds = 0
  if (data.landedAt) {
    completionSeconds = Math.round((Date.now() - new Date(data.landedAt).getTime()) / 1000)
  }

  // Insert submission
  const rows = await sql`
    INSERT INTO form_submissions (form_id, respondent_email, respondent_name, answers, hidden_fields, metadata, score, outcome, is_complete, landed_at)
    VALUES (${formId}, ${data.respondentEmail || null}, ${data.respondentName || null},
      ${JSON.stringify(data.answers)}, ${JSON.stringify(data.hiddenFields || {})},
      ${JSON.stringify(data.metadata || {})}, ${score}, ${thankYouScreen?.id || null}, true, ${data.landedAt || null})
    RETURNING *
  `
  const submission = rows[0] as FormSubmission

  // Update form counters
  await sql`
    UPDATE forms SET
      submissions_count = submissions_count + 1,
      avg_completion_seconds = CASE WHEN submissions_count > 0 THEN ((avg_completion_seconds * submissions_count) + ${completionSeconds}) / (submissions_count + 1) ELSE ${completionSeconds} END,
      updated_at = NOW()
    WHERE id = ${formId}
  `

  // Global signed webhook (FORMS_WEBHOOK_URL), fire-and-forget
  void sendFormWebhook("form.submitted", {
    form_id: formId,
    form_title: form.title,
    form_slug: form.slug,
    submission_id: submission.id,
    email: data.respondentEmail || null,
    name: data.respondentName || null,
    answers: data.answers,
    hidden_fields: data.hiddenFields || {},
    score,
    outcome: thankYouScreen?.id || null,
  })

  // Send notification emails (non-fatal)
  if (form.notification_emails?.length && form.settings.notifyOnEachSubmission !== false) {
    const answerLines = Object.entries(data.answers).map(([fId, val]) => {
      const field = form.fields.find(f => f.id === fId)
      const safeVal = typeof val === "object" ? JSON.stringify(val) : stripCRLF(String(val))
      return `${stripCRLF(field?.label || fId)}: ${safeVal}`
    })
    const text = `New submission on "${stripCRLF(form.title)}"\n\n${data.respondentEmail ? `From: ${stripCRLF(data.respondentEmail)}\n` : ""}${answerLines.join("\n")}`
    const html = `<p>New submission on <strong>${escapeHtml(form.title)}</strong></p>${data.respondentEmail ? `<p>From: ${escapeHtml(data.respondentEmail)}</p>` : ""}<ul>${answerLines.map(l => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`
    for (const notifEmail of form.notification_emails) {
      if (!isValidEmail(notifEmail)) continue
      await sendMail({
        to: notifEmail,
        subject: stripCRLF(`New response: ${form.title}`),
        text,
        html,
        replyTo: data.respondentEmail && isValidEmail(data.respondentEmail) ? stripCRLF(data.respondentEmail) : undefined,
      }).catch((err) => console.error("[forms] notification email failed:", err instanceof Error ? err.message : err))
    }
  }

  // Custom webhook (non-fatal) — validate URL at runtime to prevent SSRF
  if (form.settings.webhookUrl && isSafeWebhookUrl(form.settings.webhookUrl)) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 10000)
      await fetch(form.settings.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ form_id: formId, form_title: form.title, submission_id: submission.id, email: data.respondentEmail, name: data.respondentName, answers: data.answers, score }),
        signal: controller.signal,
      }).catch(() => {})
      clearTimeout(timeout)
    } catch {}
  }

  // Confirmation email to respondent (non-fatal)
  if (form.settings.confirmationEmail && data.respondentEmail && isValidEmail(data.respondentEmail)) {
    const body = form.settings.confirmationEmailBody || "We've received your response. Thank you!"
    await sendMail({
      to: stripCRLF(data.respondentEmail),
      subject: stripCRLF(form.settings.confirmationEmailSubject || "Thank you for your response"),
      text: body,
      html: `<p>${escapeHtml(body).replace(/\n/g, "<br>")}</p>`,
    }).catch((err) => console.error("[forms] confirmation email failed:", err instanceof Error ? err.message : err))
  }

  return { submission, score, thankYouScreen }
}

export async function savePartialSubmission(formId: string, data: {
  answers: Record<string, any>
  hiddenFields?: Record<string, any>
  respondentEmail?: string | null
  respondentName?: string | null
  landedAt?: string | null
}): Promise<FormSubmission> {
  const rows = await sql`
    INSERT INTO form_submissions (form_id, respondent_email, respondent_name, answers, hidden_fields, is_complete, landed_at)
    VALUES (${formId}, ${data.respondentEmail || null}, ${data.respondentName || null},
      ${JSON.stringify(data.answers)}, ${JSON.stringify(data.hiddenFields || {})}, false, ${data.landedAt || null})
    RETURNING *
  `
  await sql`UPDATE forms SET partial_submissions = partial_submissions + 1 WHERE id = ${formId}`
  return rows[0]
}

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

// ═══════════════════════════════════════════════════════════════════════════════
// SUBMISSIONS CRUD
// ═══════════════════════════════════════════════════════════════════════════════

export async function getSubmissions(formId: string, opts: { search?: string; isComplete?: boolean; limit?: number; offset?: number } = {}) {
  const { search, isComplete } = opts
  const limit = Math.min(Math.max(1, opts.limit || 25), 10000) // clamp 1-10000
  const offset = Math.max(0, opts.offset || 0)
  let query = `SELECT * FROM form_submissions WHERE form_id = $1`
  const params: any[] = [formId]
  let idx = 2
  if (isComplete !== undefined) { query += ` AND is_complete = $${idx++}`; params.push(isComplete) }
  if (search) { query += ` AND (respondent_email ILIKE $${idx} OR respondent_name ILIKE $${idx})`; params.push(`%${search}%`); idx++ }
  query += ` ORDER BY submitted_at DESC LIMIT $${idx++} OFFSET $${idx}`
  params.push(limit, offset)

  const countQuery = `SELECT COUNT(*)::int AS c FROM form_submissions WHERE form_id = $1${isComplete !== undefined ? ` AND is_complete = $2` : ""}`
  const countParams = isComplete !== undefined ? [formId, isComplete] : [formId]

  const [rows, countRows] = await Promise.all([sql.query(query, params), sql.query(countQuery, countParams)])
  return { submissions: rows as FormSubmission[], total: countRows[0].c }
}

export async function getSubmission(formId: string, subId: string): Promise<FormSubmission | null> {
  const rows = await sql`SELECT * FROM form_submissions WHERE id = ${subId} AND form_id = ${formId}`
  return rows[0] || null
}

export async function deleteSubmission(formId: string, subId: string): Promise<boolean> {
  const rows = await sql`DELETE FROM form_submissions WHERE id = ${subId} AND form_id = ${formId} RETURNING is_complete`
  if (rows.length > 0) {
    if (rows[0].is_complete) {
      await sql`UPDATE forms SET submissions_count = GREATEST(submissions_count - 1, 0) WHERE id = ${formId}`
    } else {
      await sql`UPDATE forms SET partial_submissions = GREATEST(partial_submissions - 1, 0) WHERE id = ${formId}`
    }
    return true
  }
  return false
}

export async function deleteAllSubmissions(formId: string): Promise<number> {
  const rows = await sql`DELETE FROM form_submissions WHERE form_id = ${formId} RETURNING id`
  await sql`UPDATE forms SET submissions_count = 0, partial_submissions = 0 WHERE id = ${formId}`
  return rows.length
}

// ═══════════════════════════════════════════════════════════════════════════════
// EXPORT
// ═══════════════════════════════════════════════════════════════════════════════

export async function exportSubmissionsCSV(formId: string): Promise<string> {
  const form = await getForm(formId)
  if (!form) throw new Error("Form not found")
  const { submissions } = await getSubmissions(formId, { limit: 10000 })

  const inputFields = form.fields.filter(f => !["heading", "statement", "divider"].includes(f.type))
  const headers = ["#", "Submitted At", "Email", "Name", ...(form.settings.enableScoring ? ["Score"] : []), ...buildFieldHeaders(inputFields)]
  const rows = submissions.map((sub, i) => {
    const row: string[] = [
      String(i + 1),
      sub.submitted_at ? new Date(sub.submitted_at).toISOString() : "",
      sub.respondent_email || "",
      sub.respondent_name || "",
      ...(form.settings.enableScoring ? [String(sub.score ?? "")] : []),
      ...buildFieldValues(inputFields, sub.answers),
    ]
    return row
  })

  const csvLines = [headers, ...rows].map(row => row.map(cell => `"${sanitizeCellValue(String(cell)).replace(/"/g, '""')}"`).join(","))
  return csvLines.join("\n")
}

export async function exportSubmissionsXLSX(formId: string): Promise<Buffer> {
  const form = await getForm(formId)
  if (!form) throw new Error("Form not found")
  const { submissions } = await getSubmissions(formId, { limit: 10000 })

  const inputFields = form.fields.filter(f => !["heading", "statement", "divider"].includes(f.type))
  const headers = ["#", "Submitted At", "Email", "Name", ...(form.settings.enableScoring ? ["Score"] : []), ...buildFieldHeaders(inputFields)]
  const rows = submissions.map((sub, i) => [
    i + 1,
    sub.submitted_at ? new Date(sub.submitted_at).toISOString() : "",
    sub.respondent_email || "",
    sub.respondent_name || "",
    ...(form.settings.enableScoring ? [sub.score ?? ""] : []),
    ...buildFieldValues(inputFields, sub.answers),
  ])

  // Sanitize all cell values to prevent formula injection
  const sanitizedRows = rows.map(row => row.map(cell => typeof cell === "string" ? sanitizeCellValue(cell) : cell))
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet("Responses")
  ws.addRow(headers.map(h => sanitizeCellValue(String(h))))
  ws.getRow(1).font = { bold: true }
  for (const row of sanitizedRows) ws.addRow(row)
  ws.views = [{ state: "frozen", ySplit: 1 }]
  return Buffer.from(await wb.xlsx.writeBuffer())
}

function buildFieldHeaders(fields: FormField[]): string[] {
  const headers: string[] = []
  for (const f of fields) {
    if (f.type === "contact_info") {
      const p = f.properties || {}
      if (p.showName) headers.push(`${f.label} - Name`)
      if (p.showEmail) headers.push(`${f.label} - Email`)
      if (p.showPhone) headers.push(`${f.label} - Phone`)
      if (p.showCompany) headers.push(`${f.label} - Company`)
      if (p.showRole) headers.push(`${f.label} - Role`)
    } else if (f.type === "address") {
      headers.push(`${f.label} - Line 1`)
      if (f.properties?.includeLine2) headers.push(`${f.label} - Line 2`)
      headers.push(`${f.label} - City`)
      if (f.properties?.includeState) headers.push(`${f.label} - State`)
      if (f.properties?.includeZip) headers.push(`${f.label} - Zip`)
      if (f.properties?.includeCountry) headers.push(`${f.label} - Country`)
    } else if (f.type === "matrix") {
      for (const row of (f.properties?.rows || [])) {
        headers.push(`${f.label} - ${row.label}`)
      }
    } else {
      headers.push(f.label)
    }
  }
  return headers
}

function buildFieldValues(fields: FormField[], answers: Record<string, any>): string[] {
  const values: string[] = []
  for (const f of fields) {
    const val = answers[f.id]
    if (f.type === "contact_info") {
      const p = f.properties || {}
      const v = (typeof val === "object" && val) || {}
      if (p.showName) values.push(v.name || "")
      if (p.showEmail) values.push(v.email || "")
      if (p.showPhone) values.push(v.phone || "")
      if (p.showCompany) values.push(v.company || "")
      if (p.showRole) values.push(v.role || "")
    } else if (f.type === "address") {
      const v = (typeof val === "object" && val) || {}
      values.push(v.line1 || "")
      if (f.properties?.includeLine2) values.push(v.line2 || "")
      values.push(v.city || "")
      if (f.properties?.includeState) values.push(v.state || "")
      if (f.properties?.includeZip) values.push(v.zip || "")
      if (f.properties?.includeCountry) values.push(v.country || "")
    } else if (f.type === "matrix") {
      for (const row of (f.properties?.rows || [])) {
        const rowVal = val?.[row.id]
        values.push(Array.isArray(rowVal) ? rowVal.join("; ") : rowVal || "")
      }
    } else if (f.type === "yes_no") {
      values.push(val === true ? "Yes" : val === false ? "No" : "")
    } else if (f.type === "signature") {
      values.push(val ? "Provided" : "")
    } else if (f.type === "file_upload") {
      const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "")
      const abs = (u: unknown) => (typeof u === "string" && u.startsWith("/") ? base + u : u)
      values.push(Array.isArray(val) ? val.map(abs).join("; ") : (abs(val) as string) || "")
    } else if (f.type === "multi_select" || f.type === "ranking") {
      values.push(Array.isArray(val) ? val.join("; ") : val || "")
    } else {
      values.push(val == null ? "" : String(val))
    }
  }
  return values
}

// ═══════════════════════════════════════════════════════════════════════════════
// STATS
// ═══════════════════════════════════════════════════════════════════════════════

export async function getFormStats(formId: string): Promise<FormStats> {
  const form = await getForm(formId)
  if (!form) throw new Error("Form not found")

  const [total, complete, partial] = await Promise.all([
    sql`SELECT COUNT(*)::int AS c FROM form_submissions WHERE form_id = ${formId}`,
    sql`SELECT COUNT(*)::int AS c FROM form_submissions WHERE form_id = ${formId} AND is_complete = true`,
    sql`SELECT COUNT(*)::int AS c FROM form_submissions WHERE form_id = ${formId} AND is_complete = false`,
  ])

  const submissionsOverTime = await sql`
    SELECT DATE(submitted_at) AS date, COUNT(*)::int AS count
    FROM form_submissions WHERE form_id = ${formId} AND is_complete = true
    GROUP BY DATE(submitted_at) ORDER BY DATE(submitted_at) DESC LIMIT 30
  `

  // Per-field stats
  const { submissions } = await getSubmissions(formId, { limit: 10000, isComplete: true })
  const fieldStats: Record<string, any> = {}
  const inputFields = form.fields.filter(f => !["heading", "statement", "divider", "hidden"].includes(f.type))

  for (const field of inputFields) {
    const answers = submissions.map(s => s.answers[field.id]).filter(v => v != null)
    if (["single_select", "dropdown", "picture_choice"].includes(field.type)) {
      const counts: Record<string, number> = {}
      for (const a of answers) { counts[String(a)] = (counts[String(a)] || 0) + 1 }
      fieldStats[field.id] = { type: "choice", counts, total: answers.length }
    } else if (field.type === "multi_select") {
      const counts: Record<string, number> = {}
      for (const a of answers) { if (Array.isArray(a)) a.forEach((v: string) => { counts[v] = (counts[v] || 0) + 1 }) }
      fieldStats[field.id] = { type: "multi_choice", counts, total: answers.length }
    } else if (["rating", "opinion_scale", "number"].includes(field.type)) {
      const nums = answers.map(Number).filter(n => !isNaN(n))
      const avg = nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : 0
      const distribution: Record<number, number> = {}
      for (const n of nums) distribution[n] = (distribution[n] || 0) + 1
      fieldStats[field.id] = { type: "numeric", avg: Math.round(avg * 10) / 10, min: Math.min(...nums), max: Math.max(...nums), distribution, total: nums.length }
    } else if (field.type === "nps") {
      const nums = answers.map(Number).filter(n => !isNaN(n))
      const detractors = nums.filter(n => n <= 6).length
      const passives = nums.filter(n => n === 7 || n === 8).length
      const promoters = nums.filter(n => n >= 9).length
      const npsScore = nums.length ? Math.round(((promoters - detractors) / nums.length) * 100) : 0
      fieldStats[field.id] = { type: "nps", npsScore, detractors, passives, promoters, total: nums.length }
    } else if (field.type === "yes_no") {
      const yes = answers.filter(a => a === true).length
      const no = answers.filter(a => a === false).length
      fieldStats[field.id] = { type: "yes_no", yes, no, total: answers.length }
    } else if (field.type === "ranking") {
      const rankSums: Record<string, { sum: number; count: number }> = {}
      for (const a of answers) {
        if (Array.isArray(a)) a.forEach((item: string, idx: number) => {
          if (!rankSums[item]) rankSums[item] = { sum: 0, count: 0 }
          rankSums[item].sum += idx + 1
          rankSums[item].count++
        })
      }
      const avgRanks: Record<string, number> = {}
      for (const [k, v] of Object.entries(rankSums)) avgRanks[k] = Math.round((v.sum / v.count) * 10) / 10
      fieldStats[field.id] = { type: "ranking", avgRanks, total: answers.length }
    } else if (field.type === "matrix") {
      const heatmap: Record<string, Record<string, number>> = {}
      for (const a of answers) {
        if (typeof a === "object" && a) {
          for (const [rowId, colVal] of Object.entries(a)) {
            if (!heatmap[rowId]) heatmap[rowId] = {}
            const vals = Array.isArray(colVal) ? colVal : [colVal]
            for (const v of vals) heatmap[rowId][String(v)] = (heatmap[rowId][String(v)] || 0) + 1
          }
        }
      }
      fieldStats[field.id] = { type: "matrix", heatmap, total: answers.length }
    } else {
      fieldStats[field.id] = { type: "text", count: answers.length }
    }
  }

  // Global NPS
  const npsField = form.fields.find(f => f.type === "nps")
  let npsScore: number | null = null
  if (npsField && fieldStats[npsField.id]) {
    npsScore = fieldStats[npsField.id].npsScore
  }

  return {
    totalResponses: total[0].c,
    completeResponses: complete[0].c,
    partialResponses: partial[0].c,
    views: form.views,
    starts: form.starts,
    completionRate: form.starts > 0 ? Math.min(100, Math.round((complete[0].c / form.starts) * 100)) : 0,
    avgCompletionSeconds: form.avg_completion_seconds,
    submissionsOverTime: submissionsOverTime.map((r: any) => ({ date: r.date, count: r.count })),
    fieldStats,
    npsScore,
  }
}

export async function getFormsOverviewStats() {
  const [counts] = await sql`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'published')::int AS published,
      COALESCE(SUM(submissions_count), 0)::int AS submissions,
      COALESCE(SUM(views), 0)::int AS views,
      CASE WHEN SUM(starts) > 0 THEN LEAST(100, ROUND((SUM(submissions_count)::numeric / SUM(starts)::numeric) * 100)) ELSE 0 END AS completion_rate
    FROM forms WHERE is_template = false AND status != 'archived'
  `
  return {
    total: counts.total,
    published: counts.published,
    submissions: counts.submissions,
    views: counts.views,
    completionRate: Number(counts.completion_rate),
  }
}
