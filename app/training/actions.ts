'use server'

// In-house training inquiries: add (from a GHL contact or typed), update, remove.
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { supabase, supabaseConfigured } from '@/lib/supabase'

const s = (f: FormData, k: string) => String(f.get(k) ?? '').trim().slice(0, 500)

export async function addInquiry(form: FormData): Promise<void> {
  if (!supabaseConfigured) redirect('/training?err=db')
  const name = s(form, 'name')
  if (!name) redirect('/training?err=name')
  const contactId = s(form, 'contact_id')
  const { error } = await supabase.from('records').insert({
    source: 'manual',
    external_id: contactId ? `training:${contactId}` : null,
    category: 'training',
    title: name,
    status: 'New',
    amount: 0,
    notes: s(form, 'notes') || null,
    meta: {
      contact_id: contactId || null,
      phone: s(form, 'phone') || null,
      email: s(form, 'email') || null,
      company: s(form, 'company') || null,
      headcount: s(form, 'headcount') || null,
      weekday: s(form, 'weekday') || null,
      offered: s(form, 'offered') || null,
    },
  })
  if (error) redirect(`/training?err=${error.code === '23505' ? 'dup' : 'db'}`)
  revalidatePath('/training')
  redirect('/training')
}

export async function updateInquiry(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  if (!supabaseConfigured || !id) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'training').single()
  if (!data) return
  await supabase
    .from('records')
    .update({
      status: s(form, 'status') || 'New',
      notes: s(form, 'notes') || null,
      meta: {
        ...(data.meta ?? {}),
        weekday: s(form, 'weekday') || null,
        headcount: s(form, 'headcount') || null,
        offered: s(form, 'offered') || null,
      },
    })
    .eq('id', id)
    .eq('category', 'training')
  revalidatePath('/training')
}

export async function removeInquiry(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  if (!supabaseConfigured || !id) return
  await supabase.from('records').delete().eq('id', id).eq('category', 'training')
  revalidatePath('/training')
}
