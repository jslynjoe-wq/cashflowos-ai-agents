'use server'

import { revalidatePath } from 'next/cache'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { searchContacts } from '@/lib/ghl'
import { addContactedLine, contactLine, dayLabel } from '@/lib/ghl-notes'

const back = (form: FormData) => {
  const p = String(form.get('path') || '')
  if (/^\/[a-z-]+$/.test(p)) revalidatePath(p)
}

// An entry that only has a phone number: find the person in GHL and fill in the real name,
// contact id, email and company (so the 📸 note, Open in GHL and the paid check all work).
export async function matchToGhl(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  if (!supabaseConfigured || !id) return
  const { data: r } = await supabase.from('records').select('title,meta').eq('id', id).single()
  if (!r) return
  const digits = String(r.meta?.phone || r.title || '').replace(/\D/g, '')
  if (digits.length < 8) return
  const hits = await searchContacts(digits).catch(() => [])
  const hit = hits.find(h => String(h.phone || '').replace(/\D/g, '').endsWith(digits.slice(-8)))
  if (!hit) return
  await supabase.from('records').update({
    title: hit.name,
    meta: { ...r.meta, contact_id: hit.id, phone: hit.phone ?? r.meta?.phone ?? null, email: hit.email ?? r.meta?.email ?? null, company: hit.company ?? r.meta?.company ?? null, matched_from: r.title },
  }).eq('id', id)
  back(form)
}

// Write this entry into the contact's GHL "Contacted on …" note (only when you tap it).
export async function noteToGhl(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  if (!supabaseConfigured || !id) return
  const { data: r } = await supabase.from('records').select('title,meta').eq('id', id).single()
  if (!r?.meta?.contact_id) return
  const asked = String(r.meta.snippet || r.meta.type || '').replace(/\s+/g, ' ').slice(0, 110)
  await addContactedLine(r.meta.contact_id, contactLine(dayLabel(r.meta.requested_at), asked))
  await supabase.from('records').update({ meta: { ...r.meta, ghl_noted_at: new Date().toISOString() } }).eq('id', id)
  back(form)
}
