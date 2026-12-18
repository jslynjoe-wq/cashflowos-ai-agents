'use server'

import { revalidatePath } from 'next/cache'
import { supabase, supabaseConfigured } from '@/lib/supabase'

// Tick a task off (→ Completed list) or bring it back.
export async function setTaskDone(form: FormData): Promise<void> {
  const id = Number(form.get('id'))
  const done = form.get('done') === '1'
  if (!supabaseConfigured || !id) return
  const { data } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'task').single()
  if (!data) return
  await supabase.from('records')
    .update({ status: done ? 'done' : 'open', meta: { ...(data.meta ?? {}), completed_at: done ? new Date().toISOString() : null } })
    .eq('id', id).eq('category', 'task')
  revalidatePath('/tasks')
}
