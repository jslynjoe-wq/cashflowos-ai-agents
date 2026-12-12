import { syncGhlLeads } from '@/lib/ghl-sync'

// Run the GHL → Supabase lead sync on demand (the daily cron also runs it).
// Same fail-closed lock as the cron: needs "Authorization: Bearer <CRON_SECRET>".
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  const authed = !!secret && req.headers.get('authorization') === `Bearer ${secret}`
  if (!authed) return new Response('forbidden', { status: 401 })
  const result = await syncGhlLeads()
  return Response.json(result, { status: result.ok ? 200 : 500 })
}
