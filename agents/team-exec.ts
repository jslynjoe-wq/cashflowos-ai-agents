// Executors for the team agents that CHANGE something — they only ever run after
// your YES (the CAS in lib/actions.ts guarantees exactly once). Leaf module: no
// import of lib/actions, so agents/registry.ts can import it without a cycle.
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { logRun } from '@/lib/runs'
import { moveOpportunity, addContactNote } from '@/lib/ghl'
import { addAttendees, type Attendee } from '@/lib/attendees'

// 🗂️ Pipeline Keeper — move the opportunity in GHL, leave a note, mirror locally.
export async function pipelineKeeperExec(p: any): Promise<any> {
  if (!p?.opportunity_id || !p?.pipeline_id || !p?.stage_id) throw new Error('missing GHL ids')
  await moveOpportunity(p.opportunity_id, p.pipeline_id, p.stage_id)

  let noted = false
  if (p.contact_id) {
    try {
      await addContactNote(
        p.contact_id,
        `ELLA OS · Pipeline Keeper: moved from "${p.from}" to "${p.to}" after ${p.days} days (approved by Ariella).`,
      )
      noted = true
    } catch (e) {
      console.error('[CFO] pipeline-keeper note failed (move still done):', e)
    }
  }

  if (supabaseConfigured && p.record_id) {
    const { data } = await supabase.from('records').select('meta').eq('id', p.record_id).maybeSingle()
    await supabase
      .from('records')
      .update({
        status: p.to,
        meta: { ...(data?.meta || {}), stage_id: p.stage_id, stage_pos: p.stage_pos, stage_since: new Date().toISOString(), objection: null },
      })
      .eq('id', p.record_id)
  }
  const result = { kind: 'record_updated', title: p.name, status: p.to, record_id: p.record_id, ghl: true, noted }
  await logRun('pipeline-keeper', 'ok', result)
  return result
}

// 📝 EventOps Entry — append attendees to the Google Sheet (de-duplicated there).
export async function eventOpsExec(p: any): Promise<any> {
  const rows: Attendee[] = Array.isArray(p?.rows) ? p.rows : []
  if (!rows.length) throw new Error('no attendees to add')
  const r = await addAttendees(rows)
  const result = { kind: 'attendees_added', event: rows[0]?.event, ...r }
  await logRun('eventops-entry', 'ok', result)
  return result
}
