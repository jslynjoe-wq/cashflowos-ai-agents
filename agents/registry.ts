// The agent registry — the ONE place the app learns which robots exist.
//
// Two exports:
//   • AGENTS    — metadata for the "AI Employees" tab (label, emoji, autonomy note).
//   • EXECUTORS — the deterministic run() for each agent. 🔒 These are what
//                 actually write rows / file docs. The HITL engine (lib/actions.ts)
//                 calls EXECUTORS[agent_key] AFTER a proposal is approved (or on
//                 the 🟢 autopilot path).
//
// 👉 To add YOUR OWN agent: copy agents/_template into agents/<name>, fill the 4
//    knobs, then add ONE line to AGENTS below (and one to EXECUTORS if it acts).

export type AgentMeta = {
  key: string
  label: string
  emoji: string
  autonomyNote: string   // one line describing where its 🟢/🟡 dial sits
}

// Order here = order shown on the AI Employees tab.
export const AGENTS: AgentMeta[] = [
  {
    key: 'jarvis',
    label: 'Jarvis',
    emoji: '🤖',
    autonomyNote: 'Q&A over your leads, tasks and content on Telegram.',
  },
  // The Claude Malaysia team (8 agents, 4 departments) lives in agents/team-meta.ts.
]

// ------------------------------------------------------------
// EXECUTORS — deterministic, idempotent action runners.
//
// 🔒 Don't edit the CALL SHAPE — the HITL engine depends on it:
//    (payload) => Promise<any>   (the returned value is stored as the audit result)
//
// An executor is the ONLY thing that can actually "do" the action. It runs exactly
// ONCE, AFTER a YES or the 🟢 autopilot claim (the CAS in lib/actions.ts guarantees
// once-only). It is deterministic: same payload in → same rows out. Nothing in here
// sends to a customer, moves money, or deletes a row — the 🔴 NEVER-zone code
// simply does not live here. That's the whole safety guarantee.
//
// Executor shapes:
//   • writeRecord — adds or updates a records row (the Jarvis action tools).
//   • draftOnly   — hands back a DRAFT for a human to send (the gallery agents).
//     Note: no network call, nothing leaves the building.
// ------------------------------------------------------------
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { logRun } from '@/lib/runs'
import { pipelineKeeperExec, eventOpsExec } from './team-exec'

export type Executor = (payload: any) => Promise<any>

// ---- writeRecord: the bot ACTION-tool write (V2) ---------------------------
// The Jarvis action tools (add task / add lead / update lead stage) all funnel through here — AFTER a 🟡 approval or a 🟢 autopilot
// claim (the CAS in lib/actions.ts guarantees once-only). Two shapes:
//   • op:'insert' → writes a new `records` row and returns record_id (so /undo can
//     post a reversal).
//   • op:'update' → flips a status (+ optional meta) on an existing row (mark paid,
//     move a lead stage). Idempotent: setting an already-'paid' row to 'paid' is a
//     no-op net change.
// Nothing here sends a message, moves money, or deletes — the 🔴 NEVER zone does not
// live here, same guarantee as draftOnly.
async function writeRecord(agentKey: string, payload: any): Promise<any> {
  if (!supabaseConfigured) throw new Error('Supabase not configured — cannot write this yet.')
  const op = String(payload?.op || 'insert')

  if (op === 'update') {
    const recordId = Number(payload?.record_id)
    if (!Number.isFinite(recordId)) throw new Error('update needs a numeric record_id')
    const patch: Record<string, any> = {}
    if (payload?.status != null) patch.status = String(payload.status)
    if (payload?.meta && typeof payload.meta === 'object') patch.meta = payload.meta
    if (Object.keys(patch).length === 0) throw new Error('nothing to update')
    const { data, error } = await supabase.from('records').update(patch).eq('id', recordId).select()
    if (error) throw new Error(`could not update the record: ${error.message}`)
    const row = data?.[0]
    if (!row) throw new Error(`no record #${recordId} to update`)
    const result = {
      kind: 'record_updated',
      record_id: recordId,
      title: row.title,
      status: row.status,
      category: row.category,
    }
    await logRun(agentKey, 'ok', result)
    return result
  }

  // op:'insert' — a new business row (task / lead).
  const title = String(payload?.title || '').trim() || 'Untitled'
  const category = String(payload?.category || 'task')
  const rawAmount = Number(payload?.amount)
  const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 0
  const { data, error } = await supabase
    .from('records')
    .insert({
      title,
      status: String(payload?.status || 'open'),
      amount,
      category,
      due_date: payload?.due_date || null,
      notes: payload?.note || 'Added via Jarvis 🤖',
      meta: { ...(payload?.meta || {}), source: 'jarvis' },
    })
    .select()
  if (error) throw new Error(`could not add the ${category}: ${error.message}`)
  const recordId = data?.[0]?.id ?? null
  const result = { kind: 'record_created', record_id: recordId, title, category, amount }
  await logRun(agentKey, 'ok', result)
  return result
}

// ---- draftOnly: the gallery agents ----------------------------------------
// Produces a DRAFT the human reads and sends. There is deliberately no send here —
// customer-facing messages are 🔴 NEVER-zone. Returns the draft; logs the run.
async function draftOnly(agentKey: string, payload: any): Promise<any> {
  const result = {
    kind: 'draft' as const,
    channel: payload?.channel || 'manual',
    text: (payload?.text || '').toString().trim() || '(no draft text was provided)',
    ready_to_send: false as const, // always false — the robot never sends. You do.
    drafted_at: new Date().toISOString(),
  }
  await logRun(agentKey, 'ok', { drafted: true, channel: result.channel })
  return result
}

export const EXECUTORS: Record<string, Executor> = {
  // The Jarvis bot ACTION tools (V2) — all write through writeRecord, all pass the
  // same CAS/approval funnel. 🟢 add-task/add-lead autopilot; 🟡 lead-status asks first.
  'add-task': (p) => writeRecord('add-task', p),
  'add-lead': (p) => writeRecord('add-lead', p),
  'lead-status': (p) => writeRecord('lead-status', p),
  // The gallery agents — all DRAFT-only (a human sends).
  'cold-lead': (p) => draftOnly('cold-lead', p),
  'content-approval': (p) => draftOnly('content-approval', p),
  'leave-claim': (p) => draftOnly('leave-claim', p),
  'renewal-nudge': (p) => draftOnly('renewal-nudge', p),
  'viewing-followup': (p) => draftOnly('viewing-followup', p),
  // Claude Malaysia team agents that change data (always after your YES).
  'pipeline-keeper': (p) => pipelineKeeperExec(p),
  'eventops-entry': (p) => eventOpsExec(p),
  'post-scheduler': (p) => writeRecord('post-scheduler', p),
}

// ============================================================
// SCHEDULED CHECKS — the 'daily' agents the merged cron (/api/cron-daily) sweeps.
//
// 🔒 Don't edit the SHAPE. A scheduled agent's check() reads today's rows and
// returns a list of proposals to CREATE — it NEVER executes anything itself
// (scheduled agents still pass through the 🟡 ASK zone; the human decides). The
// cron calls propose() for each, so a stable idempotency_key (keyed by row + day)
// means re-running the cron never duplicates a proposal.
//
// 👉 To make YOUR daily agent run in the cron: add ONE entry here whose `key`
//    matches an EXECUTORS key above. Everything else (create → surface → approve →
//    execute-once → audit) is already wired.
// ============================================================
import type { Rec } from '@/lib/records'

// `auto: true` = this one is 🟢 graduated (autopilot: run it, then just tell me).
// Omitted/false = 🟡 ask first (the safe default every agent starts on).
export type ProposalDraft = { idempotencyKey: string; payload: any; text: string; auto?: boolean }
export type ScheduledCheck = {
  key: string
  label: string
  check: (rows: Rec[], today: string) => ProposalDraft[]
}

// No daily scheduled checks right now (the Overdue-Invoice Chaser was retired
// with the money tabs). Add one here to have the morning cron sweep it.
export const SCHEDULED: ScheduledCheck[] = []
