<p align="center">
  <img src="docs/assets/banner.svg" alt="Formsmith" width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6366f1?style=flat-square" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-336791?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/field%20types-27-f59e0b?style=flat-square" alt="27 field types" />
  <img src="https://img.shields.io/badge/webhooks-HMAC%20signed-a855f7?style=flat-square" alt="Signed webhooks" />
  <img src="https://img.shields.io/badge/tests-41-22c55e?style=flat-square" alt="Tests" />
</p>

<h3 align="center">Self-hosted forms, surveys and quizzes. Typeform-style experience, your own database.</h3>

<p align="center">
A visual builder, 27 field types, logic, scoring, file uploads and e-signatures,<br/>
a calm public form page, analytics, CSV and Excel export, and signed webhooks. One Next.js app and one Postgres database.
</p>

---

## Table of contents

- [Why Formsmith](#why-formsmith)
- [What you get](#what-you-get)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Building a form](#building-a-form)
- [Field types](#field-types)
- [Logic, scoring and outcomes](#logic-scoring-and-outcomes)
- [Sharing and embedding](#sharing-and-embedding)
- [Email](#email)
- [Webhooks](#webhooks)
- [File uploads](#file-uploads)
- [Analytics and export](#analytics-and-export)
- [HTTP API](#http-api)
- [Data model](#data-model)
- [Theming the public form](#theming-the-public-form)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project layout](#project-layout)
- [Known limits](#known-limits)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License and credit](#license-and-credit)

---

## Why Formsmith

Hosted form tools are pleasant until you hit the response cap, need the data in your own database, or want a webhook without a paid plan. Formsmith is a small, readable codebase you own outright.

| | Hosted form SaaS | Formsmith |
|---|---|---|
| **Where responses live** | Vendor's cloud | Your Postgres, next to your other data |
| **Response limits** | Monthly caps per tier | None. Your disk is the limit |
| **Uploads** | Vendor storage, size tiers | Stored in your database, admin-only downloads |
| **Integrations** | Marketplace, paid tiers | Signed JSON webhooks (global) plus a per-form webhook |
| **Branding** | "Made with ..." badge unless you pay | A tiny "Powered by" line you can switch off per form |
| **Export** | CSV on most plans | CSV and real `.xlsx`, both protected against formula injection |
| **Code** | Closed | MIT, plain TypeScript you can read in an afternoon |

---

## What you get

**Builder (`/admin/forms`)**
- Start from scratch or from **10 templates**: contact form, customer feedback (NPS), event registration, job application, scored quiz, newsletter signup, product order, consultation request, website feedback, employee pulse check.
- Three-pane editor: question list with up and down reordering, live preview in the form's own colours, and a property panel for the selected field.
- Tabs for **Build**, **Logic**, **Design**, **Share**, **Responses** and **Analytics**.
- Draft, published, closed and archived states; duplicate any form in one click.
- Every builder action (create, update, publish, close, duplicate, delete, bulk delete of responses) is written to an audit table.

**Public form (`/f/<slug>`)**
- Three layouts: **typeform** (one question at a time, keyboard driven: Enter to continue, A/B/C shortcuts on choices), **standard** (one page) and **card**.
- Welcome screen with an optional time estimate, progress bar, question numbers.
- Conditional thank-you screens (by answer or by score), confetti, a call-to-action button, an optional redirect, and the score when the form is a quiz.
- Password protection (bcrypt), response caps, open and close dates, one response per person (by email, or by IP for anonymous forms).
- Hidden fields and UTM tags (`utm_source` and friends) travel with the response.
- Light and dark themes that follow the visitor's system setting; reduced motion respected.
- A honeypot field and per-IP rate limits keep bots out without a CAPTCHA.

**Responses and analytics**
- Searchable response list, a detail view per response, delete one or all.
- Views, starts, completions, completion rate, average completion time, responses over time, per-question breakdowns and the NPS score.
- Export to **CSV** or **Excel (.xlsx)**.

---

## How it works

```mermaid
flowchart LR
    V[Visitor] -->|GET /f/slug| P[Public form page]
    P -->|POST start / upload / submit| API[Form API]
    API -->|validate, score, pick outcome| L[lib/forms.ts]
    L --> DB[(Postgres)]
    L -->|owner alert + confirmation| M[SMTP]
    L -->|form.submitted, HMAC signed| W[FORMS_WEBHOOK_URL]
    L -->|per-form webhook| PW[Webhook URL in form settings]
    A[Admin] -->|cookie session| B[Builder /admin/forms]
    B --> AAPI[Admin API]
    AAPI --> L
```

Everything a response touches happens server-side in `submitForm()` (`lib/forms.ts`): the answers are validated against the form's fields again (the browser is never trusted), the score is computed from the stored correct answers (they are stripped from the public copy of the form), the matching thank-you screen is chosen, and the response is written. Emails and webhooks run after the write and can never fail a submission.

---

## Quick start

**Requirements:** Node.js 22+, PostgreSQL 14+ (16 recommended), or Docker.

```bash
git clone https://github.com/Adnanali5454/formsmith.git
cd formsmith
cp .env.example .env          # set ADMIN_PASSWORD and SESSION_SECRET
docker compose up -d db       # or point DATABASE_URL at your own Postgres
npm ci
npm run dev                   # http://localhost:3000/admin
```

The schema creates itself on the first request. Sign in with `ADMIN_PASSWORD`, click **New Form**, pick a template, press **Publish**, and open the link from the **Share** tab.

**Everything in Docker:**

```bash
docker compose --profile full up --build
```

---

## Configuration

All settings are environment variables; `.env.example` documents every one.

| Variable | Required | Default | What it does |
|---|---|---|---|
| `DATABASE_URL` | yes | | Postgres connection string. Add `?sslmode=require` for managed databases. |
| `ADMIN_PASSWORD` | yes | | The single admin's password for `/admin`. |
| `SESSION_SECRET` | yes | | 32+ random characters used to sign the admin session cookie. |
| `NEXT_PUBLIC_APP_URL` | recommended | | Public origin. Used for absolute file links in exports. |
| `NEXT_PUBLIC_APP_NAME` | no | `Formsmith` | Browser tab title for the admin. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | no | | Outgoing mail. Without `SMTP_HOST`, emails are logged instead of sent. |
| `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | no | `no-reply@example.com` | The From address on every email. |
| `FORMS_WEBHOOK_URL` | no | | One or more comma-separated URLs that receive every completed response. |
| `FORMS_WEBHOOK_SECRET` | no | | Signs global webhook requests (`X-Formsmith-Signature`). |
| `DATABASE_POOL_MAX` | no | `10` | Maximum Postgres connections. |
| `TEST_DATABASE_URL` | tests only | | A throwaway database for the integration tests. |

---

## Building a form

1. **Build.** Add fields from the palette, reorder them with the arrows, and edit the label, description, placeholder, required flag, validation (min and max, length, pattern) and type-specific options in the right-hand panel.
2. **Logic.** Show or hide a field based on earlier answers, or add logic jumps that skip to a later question or straight to the end.
3. **Design.** Layout, colours (primary, background, text, button, button text), font, question size, rounded corners, logo and cover image, and the "Powered by" line. The same tab holds the form settings: require email, one or many responses per person, progress bar, question numbers, scoring, password, notification emails, confirmation email (subject and message), per-form webhook, response cap, open and close times, and the link preview title, description and image.
4. **Share.** Copy the link or the `<iframe>` embed code.
5. **Responses** and **Analytics.** Read, search, delete and export.

---

## Field types

| Group | Types |
|---|---|
| **Text** | `short_text`, `long_text`, `email`, `phone`, `url`, `number` |
| **Choice** | `single_select`, `multi_select`, `dropdown`, `picture_choice`, `yes_no`, `ranking` |
| **Scales** | `rating` (stars, hearts, thumbs or smileys), `opinion_scale`, `nps`, `matrix` |
| **Structured** | `contact_info`, `address`, `date` |
| **Agreement** | `consent`, `legal`, `signature` (drawn on a canvas, stored as an image) |
| **Files** | `file_upload` |
| **Layout** | `heading`, `statement`, `divider` |
| **Data** | `hidden` (filled from the URL, never shown) |

---

## Logic, scoring and outcomes

- **Show and hide.** Each field can carry conditions (`equals`, `not_equals`, `contains`, `not_contains`, `greater_than`, `less_than`, `is_empty`, `is_not_empty`, `starts_with`, `ends_with`) on earlier answers.
- **Logic jumps.** In the typeform layout, a jump from a question moves the respondent to a later question or to the end when its conditions match (all, or any).
- **Scoring.** Turn on scoring, give choice questions a correct answer and points. The score is computed on the server, and the correct answers never reach the browser.
- **Outcomes.** Add several thank-you screens. Each non-default screen can have conditions on answers or on `__score` (the computed score); the first match wins, otherwise the default screen is shown. `{{score}}` in a message is replaced with the score. The bundled quiz template shows "Excellent!" at 80 points and above and "Good effort!" below.

---

## Sharing and embedding

Every published form lives at `/f/<slug>`. The slug is generated from the title and made unique automatically.

```html
<iframe src="https://forms.example.com/f/customer-feedback" width="100%" height="600" frameborder="0"></iframe>
```

Add query parameters for hidden fields and attribution: `/f/customer-feedback?utm_source=newsletter&utm_campaign=spring`. UTM values are remembered for the visit, so a form opened a few pages later still records them.

Form pages set Open Graph tags from the form's SEO settings, so links unfurl nicely in chat apps.

---

## Email

Formsmith sends two kinds of email, both optional:

- **Owner alert** for each response to every address in the form's notification list (up to 10). It lists every answer, and replying goes straight to the respondent when they gave an email.
- **Confirmation** to the respondent, with your own subject and body, when the form has "Send confirmation email" on and the respondent gave an email.

Configure SMTP with the `SMTP_*` variables. Without `SMTP_HOST`, the app logs `[mail] not sent` lines instead, which is handy in development. All header values are stripped of line breaks and all HTML is escaped.

---

## Webhooks

There are two independent webhook paths.

**Global, signed (environment).** Set `FORMS_WEBHOOK_URL` to one or more comma-separated URLs. Every completed response on every form is posted as:

```http
POST /your/endpoint
Content-Type: application/json
User-Agent: Formsmith-Webhook/1.0
X-Formsmith-Event: form.submitted
X-Formsmith-Timestamp: 1765843200
X-Formsmith-Signature: sha256=8d0c1f...
```

```json
{
  "event": "form.submitted",
  "sent_at": "2026-12-15T20:00:00.000Z",
  "data": {
    "form_id": "6b0f...",
    "form_title": "Customer Feedback Survey",
    "form_slug": "customer-feedback",
    "submission_id": "92c6...",
    "email": "ada@example.com",
    "name": "Ada",
    "answers": { "q1": 10, "q2": "Great support" },
    "hidden_fields": { "utm_source": "newsletter" },
    "score": null,
    "outcome": "ty-default"
  }
}
```

Verify the signature by computing an HMAC-SHA256 of the raw request body with `FORMS_WEBHOOK_SECRET`:

```js
import crypto from "node:crypto"

export function verify(rawBody, header, secret) {
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex")
  return header.length === expected.length && crypto.timingSafeEqual(Buffer.from(header), Buffer.from(expected))
}
```

**Per form (builder).** Each form can also post its own responses to a "Webhook URL" in its settings. The URL is checked when it is saved and again before each call: only `http(s)`, and no localhost, private ranges or cloud metadata addresses.

Delivery is best effort in both cases: a short timeout, no retries, and a failure never breaks a submission. Point them at Zapier, Make, n8n, a CRM or your own endpoint.

---

## File uploads

- Up to **5 MB** per file; PDF, Word, Excel, CSV, text, RTF, JPEG, PNG, GIF and WebP.
- Three checks on every file: extension allow-list, MIME allow-list, and **magic bytes** (a renamed executable is refused).
- 10 uploads per IP per hour per form.
- Files are stored in Postgres (`form_uploads`, `BYTEA`), so there is no bucket to configure and database backups include them. They are deleted with their form.
- Downloads at `/api/forms/files/<id>` are **admin only** (uploads are often CVs or IDs), sent with `nosniff`, a sandboxing CSP and `no-store`. Images and PDFs open inline; everything else downloads.

If you expect many large files, swap the two functions in `lib/uploads.ts` for an S3 client; nothing else changes.

---

## Analytics and export

Per form: views (each load of the public page), starts (first interaction), complete and partial responses, completion rate, average completion time, responses over time, a breakdown per question (choice counts, rating averages, text counts) and the NPS score (promoters minus detractors).

Overview: total forms, published forms, total responses, total views and overall completion.

**Export** from the Responses tab as CSV or `.xlsx`. Every cell that starts with `=`, `+`, `-`, `@`, tab or carriage return is prefixed with `'`, so a malicious answer cannot run as a spreadsheet formula. File answers are exported as absolute links when `NEXT_PUBLIC_APP_URL` is set.

---

## HTTP API

**Public** (rate limited per IP):

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/forms/:slug` | The published form, with secrets, stats and correct answers removed. Counts a view. |
| `POST` | `/api/forms/:slug/start` | Count a start. |
| `POST` | `/api/forms/:slug/verify-password` | Unlock a password-protected form. |
| `POST` | `/api/forms/:slug/upload` | Upload one file (multipart, field `file`). |
| `POST` | `/api/forms/:slug/partial` | Save a partial response. |
| `POST` | `/api/forms/:slug/submit` | Submit a response. `400` invalid, `403` not open yet, `404` not published, `409` already answered, `410` closed or full, `429` rate limited. |

**Admin** (session cookie from `/admin/login`):

| Method | Path | Purpose |
|---|---|---|
| `GET`, `POST` | `/api/admin/forms` | List forms; create one (optionally `{ "templateId": "..." }`). |
| `GET`, `PATCH`, `DELETE` | `/api/admin/forms/:id` | Read, update, delete a form. |
| `POST` | `/api/admin/forms/:id/publish`, `/close`, `/duplicate` | Change state or copy. |
| `GET` | `/api/admin/forms/:id/stats` | Analytics for one form. |
| `GET`, `DELETE` | `/api/admin/forms/:id/submissions` | List (search, paging) or delete all responses. |
| `GET`, `DELETE` | `/api/admin/forms/:id/submissions/:subId` | One response. |
| `GET` | `/api/admin/forms/:id/export?format=csv\|xlsx` | Download responses. |
| `GET` | `/api/admin/forms/stats`, `/api/admin/forms/templates` | Overview numbers; the template gallery. |
| `GET` | `/api/forms/files/:id` | Download an uploaded file. |

---

## Data model

| Table | Holds |
|---|---|
| `forms` | Title, slug, status, and JSON columns for fields, settings, theme, welcome screen, thank-you screens and logic jumps; notification emails; view, start and response counters. |
| `form_submissions` | Answers, hidden fields, metadata (IP, user agent, referrer), score, outcome, complete or partial, timings. |
| `form_uploads` | Uploaded files (`BYTEA`), name, type and size, linked to their form. |
| `form_activity` | Admin audit trail. |
| `rate_limits` | Fixed-window counters for the public endpoints. |

Every table is created idempotently on boot (`lib/forms-schema.ts`); there is no migration step to run.

---

## Theming the public form

The public page reads every colour and font from CSS variables in `components/forms/theme.css`, scoped to `.fs` so they never collide with the admin's Tailwind tokens. Edit that file to rebrand every form at once, including the dark theme.

Per form, the **Primary**, **Button** and **Button Text** colours from the Design tab override the accent for that form only. Only plain hex colours are accepted, so a stored value can never inject other CSS.

---

## Security

- **Admin:** a single owner signs in with `ADMIN_PASSWORD`; the session is an HMAC-signed, `httpOnly`, `sameSite=lax` cookie. Every admin route and page checks it.
- **Server-side validation:** required fields, emails, numbers, ranges and lengths are re-checked on submit; payloads over 500 KB are refused.
- **No secrets to the browser:** passwords, webhook URLs, notification lists, confirmation templates, counters and quiz answers are removed from the public copy of a form. A password-protected form sends no fields until the password is verified.
- **Passwords** are hashed with bcrypt (cost 12).
- **SSRF guard** on per-form webhooks; **formula-injection guard** on exports; **magic-byte checks** on uploads.
- **Abuse:** honeypot field, per-IP rate limits on every public endpoint, one-response-per-person, response caps.
- **Email:** HTML escaped, header values stripped of line breaks.

Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

---

## Testing

```bash
npm run typecheck
npm test                                                         # unit tests
TEST_DATABASE_URL=postgres://app:app@localhost:5432/formsmith_test npm test   # plus integration tests
```

41 tests cover URL safety, bcrypt and legacy password hashes (and that an autosave never re-hashes a stored hash), the public sanitiser, server-side validation, template integrity (unique ids, correct answers that exist, a quiz that adds up to 100), webhook signing and failure handling, per-form colour overrides, UTM capture, and, against a real Postgres: the form lifecycle, scoring with conditional outcomes, emails (escaped, with reply-to), partial responses, search and deletion, CSV and Excel export with formula injection neutralised, uploads deleted with their form, analytics, and the submit endpoint's status codes (400, 403, 404, 409, 410, honeypot). CI runs typecheck, both suites against a Postgres service, and a production build.

---

## Deployment

Formsmith is a standard Next.js server (`output: "standalone"`).

- **Docker:** `docker build -t formsmith .` then run with your `.env`; the image serves on port 3000.
- **Any Node host:** `npm ci && npm run build && npm start`.
- **Vercel or similar:** works with a managed Postgres (Neon, Supabase, RDS). Uploads are stored in the database, so no extra storage is needed.

Put it behind HTTPS and set `NEXT_PUBLIC_APP_URL` to the public origin. A subdomain such as `forms.example.com` works well.

---

## Project layout

```
app/
  f/[slug]/               public form page
  admin/forms/            builder, responses and analytics (FormsClient.tsx)
  api/forms/              public API: form, start, password, upload, partial, submit, files
  api/admin/forms/        admin API: CRUD, publish, close, duplicate, stats, submissions, export, templates
components/
  forms/                  FormRenderer, SignaturePad, theme.css, forms.css, UTM capture, colour overrides
  ui/                     shadcn/ui primitives
lib/
  forms.ts                types, templates, CRUD, validation, scoring, submission pipeline, export, stats
  forms-schema.ts         tables, created on boot
  uploads.ts              file storage in Postgres
  webhooks.ts             signed global webhooks
  activity.ts             admin audit trail
  db.ts, schema.ts        tiny pg client and self-creating schema
  admin-auth.ts           signed admin session
  rate-limit.ts, mailer.ts
tests/                    Vitest: unit and Postgres integration
```

---

## Known limits

- One admin account. Multi-user workspaces are on the roadmap.
- Required-field checks on the server do not evaluate show/hide logic, so a field that logic can hide should not be marked required.
- The partial-response endpoint exists but the bundled renderer does not call it yet.
- "One response per person" is checked before the insert, so two truly simultaneous submissions from the same email can both succeed.
- Webhooks are best effort (no retry queue).

---

## Roadmap

- [ ] Evaluate show/hide logic in server-side validation
- [ ] Autosave partial responses from the renderer
- [ ] Multiple admins with roles
- [ ] Webhook retries with a delivery log
- [ ] Payment fields (Stripe Checkout)
- [ ] Calculated fields and answer piping (`{{field}}` in later questions)
- [ ] S3 storage adapter for uploads

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Keep `npm run typecheck` and `npm test` green, add a test beside any change to validation, scoring or the submit pipeline, and never commit real respondent data.

---

## License and credit

Released under the [MIT License](LICENSE). Copyright © 2026 **Syed Ali Adnan**.

You are free to use, modify and distribute this software, including commercially. If you use Formsmith or build on it, please credit **Syed Ali Adnan** with a link to [github.com/Adnanali5454](https://github.com/Adnanali5454) and keep the copyright notice in copies of the code.
