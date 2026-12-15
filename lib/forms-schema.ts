import { sql } from "@/lib/db"

/** Idempotent DDL for the form builder. Safe to run on every boot. */
export async function initializeFormsSchema(): Promise<void> {
  await sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`
  await sql`
    CREATE TABLE IF NOT EXISTS forms (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      settings JSONB NOT NULL DEFAULT '{}',
      theme JSONB NOT NULL DEFAULT '{}',
      fields JSONB NOT NULL DEFAULT '[]',
      welcome_screen JSONB NOT NULL DEFAULT '{}',
      thank_you_screens JSONB NOT NULL DEFAULT '[]',
      logic_jumps JSONB NOT NULL DEFAULT '[]',
      calculations JSONB NOT NULL DEFAULT '[]',
      notification_emails TEXT[],
      workspace TEXT DEFAULT 'default',
      is_template BOOLEAN NOT NULL DEFAULT false,
      template_category TEXT,
      views INTEGER NOT NULL DEFAULT 0,
      starts INTEGER NOT NULL DEFAULT 0,
      submissions_count INTEGER NOT NULL DEFAULT 0,
      partial_submissions INTEGER NOT NULL DEFAULT 0,
      avg_completion_seconds INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS form_submissions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      form_id UUID NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
      respondent_email TEXT,
      respondent_name TEXT,
      answers JSONB NOT NULL DEFAULT '{}',
      hidden_fields JSONB NOT NULL DEFAULT '{}',
      metadata JSONB NOT NULL DEFAULT '{}',
      score INTEGER,
      outcome TEXT,
      is_complete BOOLEAN NOT NULL DEFAULT true,
      landed_at TIMESTAMPTZ,
      submitted_at TIMESTAMPTZ DEFAULT NOW()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS idx_form_submissions_form ON form_submissions(form_id)`
  await sql`CREATE INDEX IF NOT EXISTS idx_form_submissions_email ON form_submissions(respondent_email)`
  await sql`CREATE INDEX IF NOT EXISTS idx_form_submissions_complete ON form_submissions(form_id, is_complete)`
  await sql`
    CREATE TABLE IF NOT EXISTS form_uploads (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      form_id UUID NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS idx_form_uploads_form ON form_uploads(form_id)`
  await sql`
    CREATE TABLE IF NOT EXISTS form_activity (
      id BIGSERIAL PRIMARY KEY,
      action TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `
}
