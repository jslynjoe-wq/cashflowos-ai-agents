'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { supabase, supabaseConfigured } from '@/lib/supabase'

const s = (f: FormData, k: string, n = 2000) => String(f.get(k) ?? '').trim().slice(0, n)

export async function addPost(form: FormData): Promise<void> {
  const title = s(form, 'title', 200)
  const date = s(form, 'date', 10)
  if (!supabaseConfigured || !title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) redirect('/content?err=1')
  await supabase.from('records').insert({
    source: 'manual',
    category: 'content',
    title,
    status: 'scheduled',
    amount: 0,
    due_date: date,
    notes: s(form, 'caption') || null,
    meta: { platform: s(form, 'platform', 40) || 'WhatsApp Community', format: s(form, 'format', 40) || 'post', time: s(form, 'time', 5) || null },
  })
  revalidatePath('/content')
  redirect(`/content?d=${date}`)
}

export async function setPostStatus(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  const status = s(form, 'status', 20)
  if (!supabaseConfigured || !id || !['draft', 'scheduled', 'posted'].includes(status)) return
  await supabase.from('records').update({ status }).eq('id', id).eq('category', 'content')
  revalidatePath('/content')
}

export async function removePost(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  if (!supabaseConfigured || !id) return
  await supabase.from('records').delete().eq('id', id).eq('category', 'content')
  revalidatePath('/content')
}
