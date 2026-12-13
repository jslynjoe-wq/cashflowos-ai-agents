import { runTeamAgent, runGroup, MORNING_TEAM } from '@/agents/team'
import { TEAM_KEYS } from '@/agents/team-meta'

// Cloud scheduler entry point for the AI team (Supabase Cron calls this; your laptop
// can be off). Fail-closed Bearer CRON_SECRET, same as /api/cron-daily.
//   ?key=morning-team     → Inquiry Responder, Lead Follow-up, Attendee Collector, Pipeline Keeper
//   ?key=<agent-key>      → one agent (e.g. post-scheduler at 12:30, shift-reporter at 18:00)
// Results go to OWNER_CHAT_ID on Telegram.
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('forbidden', { status: 401 })
  }
  const owner = process.env.OWNER_CHAT_ID?.trim()
  if (!owner) return Response.json({ ok: false, error: 'OWNER_CHAT_ID not set' }, { status: 500 })

  const key = new URL(req.url).searchParams.get('key') || ''
  if (key === 'morning-team') return Response.json({ ok: true, ran: await runGroup(MORNING_TEAM, owner) })
  if (!TEAM_KEYS.has(key)) return Response.json({ ok: false, error: `unknown agent "${key}"` }, { status: 400 })
  const r = await runTeamAgent(key, { chatId: owner })
  return Response.json({ ok: r.ok, ran: { [key]: r.summary } }, { status: r.ok ? 200 : 500 })
}
