'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { scanRequests, checkBillingReplies, BILLING_TAG } from '@/lib/docreq'
import { addContactTags } from '@/lib/ghl'

const go = (msg: string) => redirect(`/requests?msg=${encodeURIComponent(msg)}`)

export async function scanDocRequests(): Promise<void> {
  let msg = ''
  try { msg = (await scanRequests()).message } catch (e: any) { msg = `Scan failed: ${String(e?.message || e).slice(0, 120)}` }
  revalidatePath('/requests')
  go(msg)
}

export async function checkDocReplies(): Promise<void> {
  let msg = ''
  try { const r = await checkBillingReplies(); msg = `Checked ${r.checked} chats — ${r.replied} with a reply.` } catch (e: any) { msg = `Check failed: ${String(e?.message || e).slice(0, 120)}` }
  revalidatePath('/requests')
  go(msg)
}

// Tag the contact → your GHL workflow (trigger: tag added) sends the billing-details message.
export async function askBilling(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  if (!supabaseConfigured || !id) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'docreq').single()
  if (!data?.meta?.contact_id) return
  let msg = ''
  try {
    await addContactTags(data.meta.contact_id, [BILLING_TAG])
    await supabase.from('records').update({ status: 'Asked', meta: { ...data.meta, asked_at: new Date().toISOString() } }).eq('id', id)
  } catch (e: any) { msg = `Could not tag in GHL: ${String(e?.message || e).slice(0, 100)}` }
  revalidatePath('/requests')
  if (msg) go(msg)
}

export async function setDocStatus(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  const status = String(form.get('status') || '')
  if (!supabaseConfigured || !id || !['To do', 'Asked', 'Done'].includes(status)) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'docreq').single()
  if (!data) return
  const meta = { ...data.meta, ...(status === 'Asked' ? { asked_at: new Date().toISOString() } : {}) }
  await supabase.from('records').update({ status, meta }).eq('id', id).eq('category', 'docreq')
  revalidatePath('/requests')
}
