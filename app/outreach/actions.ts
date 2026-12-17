'use server'

import { revalidatePath } from 'next/cache'
import { supabase, supabaseConfigured } from '@/lib/supabase'

// One tap: "I contacted this lead". Keeps the list of who you've reached personally.
export async function markContacted(form: FormData): Promise<void> {
  if (!supabaseConfigured) return
  const name = String(form.get('name') || '').slice(0, 200)
  if (!name) return
  await supabase.from('records').insert({
    source: 'manual',
    category: 'touch',
    title: name,
    status: 'contacted',
    amount: 0,
    meta: {
      contact_id: String(form.get('contact_id') || '') || null,
      channel: String(form.get('channel') || 'whatsapp'),
    },
  })
  revalidatePath('/')
  revalidatePath('/outreach')
}
