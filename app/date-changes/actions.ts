'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { scanDateChanges, checkDateReplies, DATE_TAG } from '@/lib/datechg'
import { addContactTags } from '@/lib/ghl'

const go = (msg: string) => redirect(`/date-changes?msg=${encodeURIComponent(msg)}`)
const s = (f: FormData, k: string, n = 300) => String(f.get(k) ?? '').trim().slice(0, n)

export async function scanDates(): Promise<void> {
  let msg = ''
  try { msg = (await scanDateChanges()).message } catch (e: any) { msg = `Scan failed: ${String(e?.message || e).slice(0, 120)}` }
  revalidatePath('/date-changes')
  go(msg)
}

export async function checkDates(): Promise<void> {
  let msg = ''
  try { const r = await checkDateReplies(); msg = `Checked ${r.checked} chats — ${r.replied} with a reply.` } catch (e: any) { msg = `Check failed: ${String(e?.message || e).slice(0, 120)}` }
  revalidatePath('/date-changes')
  go(msg)
}

// Type one in by hand (someone told you on a call / personal WhatsApp).
export async function addDateChange(form: FormData): Promise<void> {
  const name = s(form, 'name', 200)
  if (!supabaseConfigured || !name) go('Please enter a name.')
  await supabase.from('records').insert({
    source: 'manual', category: 'datechg', title: name, status: 'To do', amount: 0,
    meta: { phone: s(form, 'phone', 40) || null, snippet: s(form, 'note', 280) || null, requested_at: new Date().toISOString() },
  })
  revalidatePath('/date-changes')
  redirect('/date-changes')
}

export async function askNewDate(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  if (!supabaseConfigured || !id) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'datechg').single()
  if (!data?.meta?.contact_id) go('This one was typed in by hand, so there is no GHL contact to tag. Message them yourself, then tap “I already asked”.')
  let msg = ''
  try {
    await addContactTags(data!.meta.contact_id, [DATE_TAG])
    await supabase.from('records').update({ status: 'Asked', meta: { ...data!.meta, asked_at: new Date().toISOString() } }).eq('id', id)
  } catch (e: any) { msg = `Could not tag in GHL: ${String(e?.message || e).slice(0, 100)}` }
  revalidatePath('/date-changes')
  if (msg) go(msg)
}

export async function updateDateChange(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  const status = s(form, 'status', 10)
  if (!supabaseConfigured || !id || !['To do', 'Asked', 'Done'].includes(status)) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'datechg').single()
  if (!data) return
  const meta = {
    ...data.meta,
    new_date: s(form, 'new_date', 60) || data.meta?.new_date || null,
    ...(status === 'Asked' && !data.meta?.asked_at ? { asked_at: new Date().toISOString() } : {}),
    ...(status === 'Done' ? { done_at: new Date().toISOString() } : {}),
  }
  await supabase.from('records').update({ status, meta }).eq('id', id).eq('category', 'datechg')
  revalidatePath('/date-changes')
}
