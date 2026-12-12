import 'server-only'
import { supabase, supabaseConfigured } from './supabase'
import { getPipelines, getMyLeads, GHL_KEY } from './ghl'
import { logRun } from './runs'
import { isWon, objectionOf } from './stages'

// ============================================================
// GHL → Supabase daily sync.
// Copies YOUR leads (assigned to GHL_USER_ID) from the CM1D Hot Leads pipeline
// into the `records` table so the Dashboard, Leads tab, morning brief and the
// Telegram bot all see the real pipeline.
//
//   • Keeps: every OPEN lead, plus leads that reached a Paid stage in the last
//     90 days (so wins still show).
//   • status = the GHL stage name, exactly as on the board.
//   • amount = the GHL opportunity value (RM).
//   • Each row is keyed by external_id = "ghl:<opportunity id>", so a re-run
//     UPDATES rows instead of duplicating them.
//   • Leads that left (lost / closed / reassigned) are removed from the app —
//     only rows this sync created (source = 'ghl'); nothing else is touched.
// GHL stays the source of truth: move leads in GHL or on the Sales Admin tab.
// ============================================================

export const SYNC_KEY = 'ghl-sync'
const SYNC_PIPELINES = ['CM1D'] // short names from lib/ghl TRACKED_PIPELINES
const PAID_WINDOW_DAYS = 90

export type SyncResult = {
  ok: boolean
  message: string
  fetched?: number
  kept?: number
  removed?: number
  stages?: { name: string; pos: number }[]
}

export async function syncGhlLeads(): Promise<SyncResult> {
  if (!supabaseConfigured) return { ok: false, message: 'Supabase is not configured.' }
  if (!GHL_KEY()) return { ok: false, message: 'GHL_API_KEY is not set.' }

  const now = new Date().toISOString()
  const paidCutoff = Date.now() - PAID_WINDOW_DAYS * 86_400_000

  try {
    const pipelines = (await getPipelines()).filter(p => SYNC_PIPELINES.includes(p.short))
    if (pipelines.length === 0) throw new Error('CM1D pipeline not found in GHL.')

    const rows: any[] = []
    const stages: { name: string; pos: number }[] = []
    let fetched = 0

    for (const p of pipelines) {
      const byId = new Map(p.stages.map(s => [s.id, s]))
      p.stages.forEach(s => stages.push({ name: s.name, pos: s.position }))
      const leads = await getMyLeads(p.id)
      fetched += leads.length

      for (const l of leads) {
        const stage = byId.get(l.stageId)
        if (!stage) continue
        const won = isWon(stage.name) || l.status === 'won'
        const recentWin = won && Date.parse(l.stageSince || l.updatedAt || '') >= paidCutoff
        if (!(l.status === 'open' || recentWin)) continue

        rows.push({
          source: 'ghl',
          external_id: `ghl:${l.id}`,
          category: 'lead',
          title: l.name,
          status: stage.name,
          amount: l.value,
          due_date: null,
          notes: null,
          meta: {
            pipeline: p.short,
            stage_pos: stage.position,
            stage_id: stage.id,
            stage_since: l.stageSince,
            objection: objectionOf(stage.name),
            phone: l.phone,
            contact_id: l.contactId,
            opportunity_id: l.id,
            ghl_status: l.status,
            lead_source: l.source,
            updated_at: l.updatedAt,
            synced_at: now,
          },
        })
      }
    }

    // Upsert in chunks (update existing leads in place, insert new ones).
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase
        .from('records')
        .upsert(rows.slice(i, i + 200), { onConflict: 'external_id' })
      if (error) throw new Error(`Supabase upsert: ${error.message}`)
    }

    // Remove synced leads that are no longer kept. Safety: if GHL suddenly
    // returns nothing, keep what we have rather than wiping the pipeline.
    const keep = new Set(rows.map(r => r.external_id))
    let removed = 0
    if (rows.length > 0) {
      const { data: existing, error } = await supabase
        .from('records')
        .select('id, external_id')
        .eq('source', 'ghl')
      if (error) throw new Error(`Supabase read: ${error.message}`)
      const gone = (existing ?? []).filter(r => !keep.has(r.external_id)).map(r => r.id)
      for (let i = 0; i < gone.length; i += 200) {
        const { error: delErr } = await supabase.from('records').delete().in('id', gone.slice(i, i + 200))
        if (delErr) throw new Error(`Supabase delete: ${delErr.message}`)
      }
      removed = gone.length
    }

    const message = `Synced ${rows.length} leads from GHL (${fetched} fetched, ${removed} removed).`
    await logRun(SYNC_KEY, 'ok', { kept: rows.length, fetched, removed, stages, synced_at: now })
    return { ok: true, message, fetched, kept: rows.length, removed, stages }
  } catch (e: any) {
    const message = `GHL sync failed: ${String(e?.message || e).slice(0, 200)}`
    console.error('[CFO]', message)
    await logRun(SYNC_KEY, 'failed', { error: message })
    return { ok: false, message }
  }
}

// The stage list + time of the last successful sync (for board order + "last synced").
export async function getLastSync(): Promise<{ at: string | null; stages: { name: string; pos: number }[]; failed: string | null }> {
  if (!supabaseConfigured) return { at: null, stages: [], failed: null }
  const { data } = await supabase
    .from('agent_runs')
    .select('outcome, detail, finished_at')
    .eq('agent_key', SYNC_KEY)
    .order('finished_at', { ascending: false })
    .limit(10)
  const runs = data ?? []
  const lastOk = runs.find(r => r.outcome === 'ok')
  const latest = runs[0]
  return {
    at: lastOk?.detail?.synced_at ?? lastOk?.finished_at ?? null,
    stages: lastOk?.detail?.stages ?? [],
    failed: latest && latest.outcome !== 'ok' ? latest.detail?.error ?? 'Last sync failed.' : null,
  }
}
