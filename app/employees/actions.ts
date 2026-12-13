'use server'

// "Run now" on the AI Team page — runs one agent; its result lands in Telegram.
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { runTeamAgent } from '@/agents/team'
import { TEAM_KEYS } from '@/agents/team-meta'

export async function runNow(form: FormData): Promise<void> {
  const key = String(form.get('key') || '')
  const owner = process.env.OWNER_CHAT_ID?.trim()
  if (!TEAM_KEYS.has(key) || !owner) redirect('/employees?ran=error')
  const r = await runTeamAgent(key, { chatId: owner })
  revalidatePath('/employees')
  redirect(`/employees?ran=${encodeURIComponent(key)}&ok=${r.ok ? 1 : 0}`)
}
