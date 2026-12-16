import 'server-only'
import { randomUUID } from 'crypto'
import type { Rec } from './records'
import { rm } from './records'
import { runAutopilot, proposeAndNotify } from './actions'
import { TEAM } from '@/agents/team-meta'
import { runTeamAgent, extractAttendees, proposeAttendees } from '@/agents/team'
import { sheetUrl } from './attendees'

// 🔒 Don't edit — this keeps your robot safe.
// The Jarvis bot's WRITE hands (V2). Where lib/bot-tools.ts only READS, these
// tools ACT — but every one of them goes through the SAME approval engine the
// team agents use (lib/actions.ts), so the autonomy dial applies exactly:
//   🟢 small + reversible (add a task/lead) → autopilot: it runs once, then
//      tells you, with a /undo escape hatch.
//   🟡 pipeline truth (move a lead, add attendees) → propose: Approve/Reject
//      buttons go to Telegram; nothing happens until you tap ✅.
//   🔴 message a customer / move money / delete → NOT a tool. It does not exist.
// Nothing here writes a row directly — it all funnels through runAutopilot /
// proposeAndNotify, which is the only once-only execution path.

// The tool schemas handed to Claude alongside the read tools. Claude picks one
// when the owner asks to add/log/mark/update something.
export const BOT_ACTION_TOOLS = [
  {
    name: 'add_task',
    description:
      'Add an open task/to-do. Reversible, so it just does it (🟢) and gives an /undo. ' +
      'Use for "add task: chase supplier Friday", "remind me to call the printer".',
    input_schema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string', description: 'What the task is.' },
        due_date: { type: 'string', description: 'Optional YYYY-MM-DD deadline.' },
        owner: { type: 'string', description: 'Optional person responsible.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_lead',
    description:
      'Add a new lead to THIS app only (it lands in the "Hot" column; GoHighLevel is not changed — tell the ' +
      'owner to also add it in GHL if it should stay). Reversible, so it just does it (🟢) with an /undo. ' +
      'Use for "add lead Angela, RM8000, ig", "new lead: Koperasi ABC".',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Lead / person / company name.' },
        value: { type: 'number', description: 'Optional deal value in RM.' },
        source: { type: 'string', description: 'Optional where it came from (ig, referral, ad).' },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_lead_status',
    description:
      'Move a lead to a new stage. Leads synced from GoHighLevel can only be moved in GHL ' +
      '(this tool will say so). Use for "move Angela to Ready to pay".',
    input_schema: {
      type: 'object' as const,
      properties: {
        lead: { type: 'string', description: 'Lead / customer name to match.' },
        stage: { type: 'string', description: 'The GHL stage name to move them to, e.g. "Ready to pay".' },
      },
      required: ['lead', 'stage'],
    },
  },
  {
    name: 'add_attendees',
    description:
      'EventOps Entry: add workshop attendees to the Attendees Google Sheet. Use when the owner pastes ' +
      'attendee details (names, phones, emails, companies) or says "add these attendees". Asks first (🟡).',
    input_schema: {
      type: 'object' as const,
      properties: { details: { type: 'string', description: 'The pasted attendee details, verbatim.' } },
      required: ['details'],
    },
  },
  {
    name: 'run_team_agent',
    description:
      'Run one of the 8 Claude Malaysia AI team agents now; it sends its own result to this chat. ' +
      'inquiry-responder (new inquiries, or draft a reply to a customer question given as input), ' +
      'lead-followup (closing messages + pay links), pipeline-keeper (propose GHL stage tidy-ups), ' +
      'shift-reporter (report for Leo), attendee-collector (paid leads missing attendee details), ' +
      'eventops-entry (attendee sheet totals), poster-designer (make a poster; input = the idea), ' +
      'post-scheduler (today\'s community post, filled in). After it runs, reply in ONE short line.',
    input_schema: {
      type: 'object' as const,
      properties: {
        agent: { type: 'string', enum: ['inquiry-responder', 'lead-followup', 'pipeline-keeper', 'shift-reporter', 'attendee-collector', 'eventops-entry', 'poster-designer', 'post-scheduler'] },
        input: { type: 'string', description: 'Optional: the customer question (inquiry-responder) or poster idea (poster-designer).' },
      },
      required: ['agent'],
    },
  },
]

export const ACTION_TOOL_NAMES = new Set(BOT_ACTION_TOOLS.map(t => t.name))

export type BotActionCtx = { chatId: number; rows: Rec[] }

// Find at most a few candidate rows by fuzzy name/title match within a category.
function matchRows(rows: Rec[], category: string, q: string): Rec[] {
  const needle = q.toLowerCase().trim()
  return rows.filter(r => {
    if (r.category !== category) return false
    const hay = `${r.title} ${r.meta?.customer || ''} ${r.meta?.company || ''}`.toLowerCase()
    return needle ? hay.includes(needle) : false
  })
}

// ------------------------------------------------------------
// runBotAction — execute ONE action tool. Returns a compact JSON string the loop
// feeds back to Claude (so Claude can phrase the final reply, including any /undo
// id or "tap Approve above"). Every write goes through the CAS engine; a duplicate
// or lost race degrades to a calm status. Never throws.
// ------------------------------------------------------------
export async function runBotAction(name: string, input: any, ctx: BotActionCtx): Promise<string> {
  const { chatId, rows } = ctx
  try {
    // ---- 🟡 add_attendees — EventOps Entry (asks before writing the sheet). ----
    if (name === 'add_attendees') {
      if (!(await sheetUrl())) return JSON.stringify({ status: 'error', message: 'The attendee sheet is not connected yet (owner sends /setsheet <url>).' })
      const list = await extractAttendees(String(input?.details || ''), rows)
      if (!list.length) return JSON.stringify({ status: 'not_found', message: 'No attendee names found in that.' })
      const ok = await proposeAttendees(String(chatId), list)
      return JSON.stringify(ok
        ? { status: 'proposed', zone: 'yellow', sent_buttons: true, count: list.length, tell_user: `Proposed ${list.length} attendees — tap ✅ to add them to the sheet.` }
        : { status: 'noop', message: 'Those attendees were already proposed.' })
    }

    // ---- run_team_agent — one of the 8 org-chart agents (it reports itself). ----
    if (name === 'run_team_agent') {
      const key = String(input?.agent || '')
      if (!TEAM.some(a => a.key === key)) return JSON.stringify({ status: 'error', message: 'Unknown agent.' })
      const r = await runTeamAgent(key, { chatId: String(chatId), arg: input?.input ? String(input.input) : undefined })
      return JSON.stringify({ status: r.ok ? 'done' : 'error', agent: key, summary: r.summary, note: 'The agent already sent its result above.' })
    }

    // ---- 🟢 add_task — reversible → autopilot. ----
    if (name === 'add_task') {
      const title = String(input?.title || '').trim()
      if (!title) return JSON.stringify({ status: 'error', message: 'What is the task?' })
      const done = await runAutopilot('add-task', {
        op: 'insert', category: 'task', title, status: 'open',
        due_date: input?.due_date || null,
        meta: { owner: input?.owner || undefined },
        idempotencyKey: randomUUID(),
      })
      if (!done) return JSON.stringify({ status: 'noop', message: 'Already added.' })
      return JSON.stringify({
        status: 'added', zone: 'green', record_id: done.row.id, task: title,
        due_date: input?.due_date || null, undo: `/undo-${done.row.id}`,
        tell_user: 'Added it (autopilot, reversible). Offer the /undo id.',
      })
    }

    // ---- 🟢 add_lead — reversible → autopilot. ----
    if (name === 'add_lead') {
      const nm = String(input?.name || '').trim()
      if (!nm) return JSON.stringify({ status: 'error', message: 'What is the lead name?' })
      const value = Number(input?.value)
      const done = await runAutopilot('add-lead', {
        op: 'insert', category: 'lead', title: nm,
        amount: Number.isFinite(value) ? value : 0,
        status: 'Hot',
        meta: { customer: nm, source: input?.source || undefined, stage_pos: 0 },
        idempotencyKey: randomUUID(),
      })
      if (!done) return JSON.stringify({ status: 'noop', message: 'Already added.' })
      return JSON.stringify({
        status: 'added', zone: 'green', record_id: done.row.id, lead: nm,
        value: Number.isFinite(value) ? rm(value) : null, stage: 'Hot',
        undo: `/undo-${done.row.id}`, tell_user: 'Added the lead (autopilot). Offer the /undo id.',
      })
    }

    // ---- 🟡 update_lead_status — resolve, then ask first. ----
    if (name === 'update_lead_status') {
      const stage = String(input?.stage || '').trim()
      if (!stage) return JSON.stringify({ status: 'error', message: 'Which stage?' })
      const matches = matchRows(rows, 'lead', String(input?.lead || ''))
      if (matches.length === 0) return JSON.stringify({ status: 'not_found', message: `No lead matching "${input?.lead}".` })
      if (matches.length > 1) {
        return JSON.stringify({ status: 'ambiguous', message: 'Which lead?', candidates: matches.slice(0, 5).map(r => ({ id: r.id, name: r.meta?.customer || r.title, stage: r.status })) })
      }
      const lead = matches[0]
      if (lead.source === 'ghl' || lead.meta?.opportunity_id) {
        return JSON.stringify({
          status: 'use_ghl',
          message:
            `${lead.title} lives in GoHighLevel (now: ${lead.status}). Move them in GHL; ` +
            `the app picks it up at the next sync (daily 9am, or Leads → Sync now).`,
        })
      }
      const row = await proposeAndNotify({
        agentKey: 'lead-status',
        idempotencyKey: randomUUID(),
        payload: { op: 'update', record_id: lead.id, status: stage },
        chatId,
        text: `🎯 Move <b>${lead.meta?.customer || lead.title}</b> to <b>${stage}</b>? (Approve to update the pipeline.)`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, record_id: lead.id, tell_user: `Proposed moving "${lead.meta?.customer || lead.title}" to ${stage} — buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already proposed.' },
      )
    }

    return JSON.stringify({ status: 'error', message: `unknown action "${name}"` })
  } catch (e: any) {
    console.error('[CFO] bot action failed:', e)
    return JSON.stringify({ status: 'error', message: 'that action failed — try again or do it in the app' })
  }
}
