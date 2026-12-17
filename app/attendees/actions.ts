'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { scanMultiBuyers, checkReplies, ASK_TAG } from '@/lib/extras'
import { addContactTags } from '@/lib/ghl'

export async function scanOrders(): Promise<void> {
  let msg = ''
  try { msg = (await scanMultiBuyers()).message } catch (e: any) { msg = `Scan failed: ${String(e?.message || e).slice(0, 120)}` }
  revalidatePath('/attendees')
  redirect(`/attendees?msg=${encodeURIComponent(msg)}`)
}

export async function checkExtraReplies(): Promise<void> {
  let msg = ''
  try { const r = await checkReplies(); msg = `Checked ${r.checked} chats — ${r.replied} new repl${r.replied === 1 ? 'y' : 'ies'}.` } catch (e: any) { msg = `Check failed: ${String(e?.message || e).slice(0, 120)}` }
  revalidatePath('/attendees')
  redirect(`/attendees?msg=${encodeURIComponent(msg)}`)
}

// Tag the buyer in GHL → your GHL workflow (trigger: tag added) sends the message.
export async function askViaGhl(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  if (!supabaseConfigured || !id) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'extra').single()
  if (!data?.meta?.contact_id) return
  let msg = ''
  try {
    await addContactTags(data.meta.contact_id, [ASK_TAG])
    await supabase.from('records').update({ status: 'Asked', meta: { ...data.meta, asked_at: new Date().toISOString() } }).eq('id', id)
  } catch (e: any) { msg = `Could not tag in GHL: ${String(e?.message || e).slice(0, 100)}` }
  revalidatePath('/attendees')
  if (msg) redirect(`/attendees?msg=${encodeURIComponent(msg)}`)
}

export async function setExtraStatus(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  const status = String(form.get('status') || '')
  if (!supabaseConfigured || !id || !['To ask', 'Asked', 'Replied', 'Complete'].includes(status)) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'extra').single()
  if (!data) return
  const meta = { ...data.meta, ...(status === 'Asked' ? { asked_at: new Date().toISOString() } : {}), ...(status === 'Complete' ? { completed_at: new Date().toISOString() } : {}) }
  await supabase.from('records').update({ status, meta }).eq('id', id).eq('category', 'extra')
  revalidatePath('/attendees')
}
