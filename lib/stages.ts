import type { Rec } from './records'

// ============================================================
// LEAD STAGES — shown exactly as they are in GoHighLevel.
// A synced lead's `status` IS its GHL stage name (e.g. "Objection: Money"),
// and meta.stage_pos is its position on the GHL board, so every screen can
// list the stages in board order. Leads added by hand (bot / import) keep
// whatever status they were given and sort after the GHL stages.
// ============================================================

const norm = (s: string) => (s || '').toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()

// Won = money came in. Lost = dropped out. Everything else is still in play.
const WON = new Set(['paid', 'paid - vip', 'closed', 'won'])
const LOST = new Set(['lost'])

export const isWon = (stage: string) => WON.has(norm(stage))
export const isLost = (stage: string) => LOST.has(norm(stage))
export const isOpen = (stage: string) => !isWon(stage) && !isLost(stage)

// "Stuck" = waiting on the lead: an objection, or no reply yet. These are the
// people to chase first (the same idea as the Sales Admin tab).
export function objectionOf(stage: string): string | null {
  const s = (stage || '').trim()
  const m = s.match(/^objection\s*:\s*(.+)$/i)
  if (m) return m[1].trim()
  if (norm(s) === 'no reply yet') return 'No reply'
  return null
}
export const isStuck = (stage: string) => objectionOf(stage) !== null

// Whole days since a date (or null).
export function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return null
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000))
}

export type StageCount = { name: string; pos: number; count: number; value: number }
export type Pipeline = {
  stages: StageCount[] // board order, every stage that has a lead (GHL stages always listed)
  open: number
  openValue: number
  stuck: number
  stuckValue: number
  won: number
  wonValue: number
  lost: number
  oldestStuckDays: number | null
  syncedAt: string | null
}

export const leadRows = (rows: Rec[]) => rows.filter(r => r.category === 'lead')
export const stageOf = (r: Rec) => r.status || '(no stage)'
export const stagePos = (r: Rec) => (typeof r.meta?.stage_pos === 'number' ? r.meta.stage_pos : 999)
export const stageSince = (r: Rec): string | null => r.meta?.stage_since || r.created_at || null

// The whole pipeline in GHL board order. `allStages` (from the last sync) makes
// empty stages show as 0 instead of disappearing.
export function getPipeline(rows: Rec[], allStages: { name: string; pos: number }[] = []): Pipeline {
  const leads = leadRows(rows)
  const map = new Map<string, StageCount>()
  for (const s of allStages) map.set(s.name, { name: s.name, pos: s.pos, count: 0, value: 0 })
  for (const r of leads) {
    const name = stageOf(r)
    const cur = map.get(name) ?? { name, pos: stagePos(r), count: 0, value: 0 }
    cur.count++
    cur.value += Number(r.amount || 0)
    map.set(name, cur)
  }
  const stages = [...map.values()].sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name))

  const sumV = (xs: Rec[]) => xs.reduce((s, r) => s + Number(r.amount || 0), 0)
  const open = leads.filter(r => isOpen(stageOf(r)))
  const stuck = leads.filter(r => isStuck(stageOf(r)))
  const won = leads.filter(r => isWon(stageOf(r)))
  const stuckDays = stuck.map(r => daysSince(stageSince(r)) ?? 0)
  const syncedAt = leads.map(r => r.meta?.synced_at).filter(Boolean).sort().pop() ?? null

  return {
    stages,
    open: open.length,
    openValue: sumV(open),
    stuck: stuck.length,
    stuckValue: sumV(stuck),
    won: won.length,
    wonValue: sumV(won),
    lost: leads.filter(r => isLost(stageOf(r))).length,
    oldestStuckDays: stuckDays.length ? Math.max(...stuckDays) : null,
    syncedAt,
  }
}

// A WhatsApp link for a Malaysian phone number (or null).
export function waLink(phone: string | null | undefined): string | null {
  const d = String(phone || '').replace(/\D/g, '')
  if (d.length < 8) return null
  const intl = d.startsWith('60') ? d : d.startsWith('0') ? '6' + d : d
  return `https://wa.me/${intl}`
}
