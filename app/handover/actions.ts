'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { scanHandover } from '@/lib/handover'

export async function scanChats(): Promise<void> {
  let msg = ''
  try { msg = (await scanHandover()).message } catch (e: any) { msg = `Scan failed: ${String(e?.message || e).slice(0, 120)}` }
  revalidatePath('/handover')
  redirect(`/handover?msg=${encodeURIComponent(msg)}`)
}

export async function setHandoverStatus(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  const status = String(form.get('status') || '')
  if (!supabaseConfigured || !id || !['To do', 'Done'].includes(status)) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'handover').single()
  if (!data) return
  await supabase.from('records').update({ status, meta: { ...data.meta, completed_at: status === 'Done' ? new Date().toISOString() : null } }).eq('id', id).eq('category', 'handover')
  revalidatePath('/handover')
}
