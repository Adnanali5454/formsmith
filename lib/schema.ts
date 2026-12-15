import { initializeFormsSchema } from "@/lib/forms-schema"

/** Idempotent schema. Every statement must be safe to run on every boot. */
export async function initializeSchema(): Promise<void> {
  await initializeFormsSchema()
}
