'use server'

// "Sync from GHL now" on the Leads tab — the same sync the daily cron runs.
import { revalidatePath } from 'next/cache'
import { syncGhlLeads } from '@/lib/ghl-sync'

export async function syncNow(): Promise<void> {
  await syncGhlLeads()
  revalidatePath('/leads')
  revalidatePath('/')
}

// ✓ Done: hide a lead everywhere (board, Priority 10, brief, bot) — and keep it hidden after every sync.
import { supabase, supabaseConfigured } from '@/lib/supabase'

export async function markLeadDone(form: FormData): Promise<void> {
  const key = String(form.get('key') || '')
  const name = String(form.get('name') || '').slice(0, 200)
  if (!supabaseConfigured || !key) return
  await supabase.from('records').upsert(
    { source: 'manual', external_id: `done:${key}`, category: 'done', title: name, status: 'done', amount: 0,
      meta: { key, kind: 'lead', stage: String(form.get('stage') || ''), done_at: new Date().toISOString() } },
    { onConflict: 'external_id' },
  )
  revalidatePath('/leads'); revalidatePath('/')
}

export async function reopenLead(form: FormData): Promise<void> {
  const key = String(form.get('key') || '')
  if (!supabaseConfigured || !key) return
  await supabase.from('records').delete().eq('external_id', `done:${key}`).eq('category', 'done')
  revalidatePath('/leads'); revalidatePath('/')
}
