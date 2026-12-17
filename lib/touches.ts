import 'server-only'
import { supabase, supabaseConfigured } from './supabase'

// "I contacted this lead myself" — logged with one tap, because chats you have
// on your own phone never reach GHL. Stored as category='touch' rows (the lead
// sync never touches them).
export type Touch = { id: number; name: string; contact_id: string | null; at: string; channel: string }

export async function getTouches(days = 30): Promise<Touch[]> {
  if (!supabaseConfigured) return []
  const since = new Date(Date.now() - days * 86_400_000).toISOString()
  const { data } = await supabase
    .from('records')
    .select('id,title,meta,created_at')
    .eq('category', 'touch')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
  return (data ?? []).map(r => ({
    id: r.id,
    name: r.title,
    contact_id: r.meta?.contact_id ?? null,
    at: r.created_at,
    channel: r.meta?.channel ?? 'whatsapp',
  }))
}

export const touchMap = (ts: Touch[]) => {
  const m = new Map<string, number>()
  for (const t of ts) if (t.contact_id) m.set(t.contact_id, Math.max(m.get(t.contact_id) ?? 0, Date.parse(t.at)))
  return m
}
