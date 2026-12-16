import 'server-only'
import type { Rec } from './records'
import { rm, todayISO } from './records'
import { getPipeline, isOpen, isWon, isStuck, objectionOf, stageOf, stageSince, daysSince } from './stages'

// 🔒 Don't edit — this keeps your robot safe.
// The Jarvis bot's HANDS. Instead of dumping your whole table into the prompt,
// Claude picks ONE of these small tools, the server runs it against your records,
// and the result comes back grounded. This IS the foundational agent loop:
//   Claude decides → the server runs the tool → Claude reads the result → answers.
// Cheaper (no full-table dumps), and money answers are always grounded in a real
// query, never guessed.
//
// Every tool here is READ-ONLY. None of them writes a row, sends a message, or
// moves money — Jarvis answers questions; it never acts. (Acting is the HITL
// engine's job, behind an approval.)

// The tool schema handed to Claude. `escalate` is the human escape hatch: Claude
// calls it (instead of guessing) when the user is stuck, frustrated, or asks for
// something outside these read tools.
export const BOT_TOOLS = [
  {
    name: 'list_overdue',
    description:
      'List everything past its due date and not yet done — tasks, follow-ups, content.',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'get_funnel',
    description:
      'The owner\'s CM1D Hot Leads pipeline, synced daily from GoHighLevel: every GHL stage in board order ' +
      'with lead count + RM value, plus open / stuck (objection or no reply) / paid totals. Use for ' +
      '"how\'s my pipeline?", "pipeline value?", "how many leads in X?". Always use the exact GHL stage names.',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'list_leads',
    description:
      'List leads, optionally filtered. Each lead has its GHL stage, deal value (RM), objection and days in ' +
      'stage (longest-waiting first). Use for "show me open leads", "who is stuck on money?", "who is ready to pay?".',
    input_schema: {
      type: 'object' as const,
      properties: {
        stage: {
          type: 'string',
          description:
            'Optional. "open" = still in play, "stuck" = any objection or no reply, "paid" = won, ' +
            'or (part of) a GHL stage name, e.g. "Objection: Money", "money", "Ready to pay", "Hot". Omit for all.',
        },
      },
    },
  },
  {
    name: 'tasks_due',
    description:
      'Open tasks, optionally within a time window, sorted by deadline, with the owner from meta. ' +
      'Use for "what\'s due this week?", "what tasks are open?", "what\'s due today?".',
    input_schema: {
      type: 'object' as const,
      properties: {
        window: {
          type: 'string',
          enum: ['today', 'week', 'all'],
          description: 'today = due on/before today, week = next 7 days, all = every open task. Default week.',
        },
      },
    },
  },
  {
    name: 'content_status',
    description:
      'Content pipeline: what is posted, scheduled, or still a draft — with platform/format and ' +
      '(for posted) views. Use for "what\'s scheduled?", "what content is coming up?".',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'who_to_followup',
    description:
      'People (customers + quiet leads) who have gone silent, ranked by how long since last contact, ' +
      'with their next step. Use for "who do I need to follow up with?", "who should I chase?".',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'pending_vs_won',
    description:
      'Pipeline split: RM already won (paid leads) vs RM still pending (open pipeline). ' +
      'Use for "how much is pending vs won?", "what\'s in the pipeline value?".',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'attention_today',
    description:
      'The daily triage in one call: leads ready to pay (close first) + leads stuck on an objection / no reply ' +
      '(longest-waiting first, with GHL stage + RM) + tasks due today + proposals waiting for a YES. ' +
      'Use for "what needs my attention today?", "what should I look at?".',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'draft_followup',
    description:
      'Pull one person\'s context (last contact, company, deal, next step) so you can COMPOSE a short, ' +
      'friendly follow-up message for the OWNER to copy and send themselves. Use for "draft a follow-up ' +
      'for <name>", "write <name> a nudge". You draft the text in your reply — you NEVER send it, and you ' +
      'must never claim it was sent.',
    input_schema: {
      type: 'object' as const,
      properties: { name: { type: 'string', description: 'The person / customer / lead name to draft for.' } },
      required: ['name'],
    },
  },
  {
    name: 'search_records',
    description:
      'Find records whose title, notes, or details match a search word. Optionally filter to one ' +
      'category (lead, customer, content, task).',
    input_schema: {
      type: 'object' as const,
      properties: {
        query: { type: 'string', description: 'The word or name to look for.' },
        category: {
          type: 'string',
          enum: ['lead', 'customer', 'content', 'task'],
          description: 'Optional — restrict the search to one category.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'escalate',
    description:
      'Flag the human owner and stop. Use this — instead of guessing — when the user is frustrated, ' +
      'asks to talk to a human, wants something these read tools cannot do, or you have already tried ' +
      'twice and failed. Never invent a number you cannot ground in a tool result.',
    input_schema: {
      type: 'object' as const,
      properties: { reason: { type: 'string', description: 'One short line on why you are escalating.' } },
      required: ['reason'],
    },
  },
]

const sum = (rows: Rec[]) => rows.reduce((s, r) => s + Number(r.amount || 0), 0)
const PAID = new Set(['paid', 'done', 'closed', 'reversed'])

// ------------------------------------------------------------
// runBotTool() — execute ONE tool against the already-fetched records. Returns a
// compact JSON string (the caller wraps it in <<<DATA…DATA>>> as untrusted data).
// `escalate` returns a sentinel the loop watches for. Never throws.
// ------------------------------------------------------------
export function runBotTool(name: string, input: any, rows: Rec[]): string {
  try {
    if (name === 'escalate') {
      return JSON.stringify({ escalated: true, reason: String(input?.reason || 'flagged') })
    }

    if (name === 'list_overdue') {
      const today = todayISO()
      const overdue = rows
        .filter(r => r.due_date && r.due_date < today && !PAID.has((r.status || '').toLowerCase()))
        .map(r => ({
          title: r.title,
          category: r.category,
          amount: r.amount,
          due_date: r.due_date,
          status: r.status,
        }))
      return JSON.stringify({ count: overdue.length, overdue })
    }

    if (name === 'search_records') {
      const q = String(input?.query || '').toLowerCase().trim()
      const cat = input?.category
      const hits = rows
        .filter(r => (cat ? r.category === cat : true))
        .filter(r => {
          if (!q) return true
          const hay = `${r.title} ${r.notes || ''} ${JSON.stringify(r.meta || {})}`.toLowerCase()
          return hay.includes(q)
        })
        .slice(0, 25)
        .map(r => ({
          title: r.title,
          category: r.category,
          status: r.status,
          amount: r.amount,
          due_date: r.due_date,
          ...r.meta,
          phone: undefined, // phone numbers never go to the AI
          contact_id: undefined,
        }))
      return JSON.stringify({ count: hits.length, results: hits })
    }

    if (name === 'get_funnel') {
      const p = getPipeline(rows)
      return JSON.stringify({
        source: 'GoHighLevel CM1D Hot Leads (synced daily)',
        stages: p.stages.map(s => ({ stage: s.name, leads: s.count, value: rm(s.value) })),
        open_leads: p.open,
        open_pipeline_value: rm(p.openValue),
        stuck_objection_or_no_reply: p.stuck,
        stuck_value: rm(p.stuckValue),
        paid_last_90_days: p.won,
        paid_value: rm(p.wonValue),
        oldest_stuck_days: p.oldestStuckDays,
      })
    }

    if (name === 'list_leads') {
      const q = String(input?.stage || '').toLowerCase().trim()
      const leads = rows.filter(r => r.category === 'lead')
      const pick = !q
        ? leads
        : q === 'open'
          ? leads.filter(r => isOpen(stageOf(r)))
          : q === 'stuck'
            ? leads.filter(r => isStuck(stageOf(r)))
            : q === 'paid' || q === 'won' || q === 'closed'
              ? leads.filter(r => isWon(stageOf(r)))
              : leads.filter(r => stageOf(r).toLowerCase().includes(q))
      const out = pick
        .map(r => ({
          name: r.title,
          stage: stageOf(r),
          objection: objectionOf(stageOf(r)),
          value: rm(r.amount),
          days_in_stage: daysSince(stageSince(r)),
        }))
        .sort((a, b) => (b.days_in_stage ?? 0) - (a.days_in_stage ?? 0))
      return JSON.stringify({ count: out.length, total_value: rm(sum(pick)), leads: out.slice(0, 40), truncated: out.length > 40 })
    }

    if (name === 'tasks_due') {
      const today = todayISO()
      const window: 'today' | 'week' | 'all' =
        input?.window === 'today' || input?.window === 'all' ? input.window : 'week'
      const weekAhead = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)
      const openTasks = rows.filter(r => r.category === 'task' && !PAID.has((r.status || '').toLowerCase()))
      const picked = openTasks.filter(r => {
        if (window === 'all') return true
        if (!r.due_date) return false // undated tasks only show in the 'all' window
        if (window === 'today') return r.due_date <= today
        return r.due_date <= weekAhead
      })
      const out = picked
        .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))
        .map(r => ({ task: r.title, due_date: r.due_date, owner: r.meta?.owner || null, status: r.status }))
      return JSON.stringify({ window, count: out.length, tasks: out })
    }

    if (name === 'content_status') {
      const content = rows.filter(r => r.category === 'content')
      const byState = (s: string) =>
        content
          .filter(r => (r.status || '').toLowerCase() === s)
          .map(r => ({
            title: r.title,
            platform: r.meta?.platform || null,
            format: r.meta?.format || null,
            views: r.meta?.views ?? null,
            scheduled_for: r.due_date,
          }))
      return JSON.stringify({
        posted: byState('posted'),
        scheduled: byState('scheduled'),
        draft: byState('draft'),
      })
    }

    if (name === 'who_to_followup') {
      const today = Date.parse(todayISO())
      const people = rows.filter(
        r =>
          r.category === 'customer' ||
          (r.category === 'lead' && isOpen(stageOf(r))),
      )
      const out = people
        .map(r => {
          // Accept either meta key — last_contact (new) or last_touch (V1/real data).
          const last = r.meta?.last_contact || r.meta?.last_touch || r.meta?.stage_since || r.created_at?.slice(0, 10) || null
          const days = last ? Math.floor((today - Date.parse(last)) / 86_400_000) : 999
          return {
            name: r.meta?.customer || r.title,
            company: r.meta?.company || null,
            stage: r.category === 'lead' ? stageOf(r) : null,
            value: r.category === 'lead' ? rm(r.amount) : null,
            last_contact: last,
            days_since_contact: days,
            next: r.meta?.next || null,
          }
        })
        .sort((a, b) => b.days_since_contact - a.days_since_contact)
        .slice(0, 15)
      return JSON.stringify({ count: out.length, follow_up: out })
    }

    if (name === 'pending_vs_won') {
      const leads = rows.filter(r => r.category === 'lead')
      const won = sum(leads.filter(r => isWon(stageOf(r))))
      const pending = sum(leads.filter(r => isOpen(stageOf(r))))
      return JSON.stringify({ won, pending, display: { won: rm(won), pending: rm(pending) } })
    }

    if (name === 'attention_today') {
      const today = todayISO()
      const tasksToday = rows
        .filter(r => r.category === 'task' && !PAID.has((r.status || '').toLowerCase()) && r.due_date && r.due_date <= today)
        .map(r => ({ task: r.title, owner: r.meta?.owner || null, due_date: r.due_date }))
      const stuckLeads = rows
        .filter(r => r.category === 'lead' && isStuck(stageOf(r)))
        .map(r => ({ lead: r.title, stage: stageOf(r), value: rm(r.amount), days_in_stage: daysSince(stageSince(r)) ?? 0 }))
        .sort((a, b) => b.days_in_stage - a.days_in_stage)
      const readyToPay = rows
        .filter(r => r.category === 'lead' && /ready to pay|hrdc/i.test(stageOf(r)))
        .map(r => ({ lead: r.title, stage: stageOf(r), value: rm(r.amount), days_in_stage: daysSince(stageSince(r)) ?? 0 }))
      return JSON.stringify({
        ready_to_pay_close_these_first: readyToPay,
        stuck_leads_longest_first: stuckLeads.slice(0, 10),
        stuck_leads_total: stuckLeads.length,
        tasks_due_today: tasksToday,
        // waiting_approvals is filled by the caller (needs an async DB read); the
        // owner also sees them in the app + the morning brief.
        note: 'Proposals waiting for your YES are in the Approvals tab and your morning brief.',
        summary_counts: { ready_to_pay: readyToPay.length, stuck_leads: stuckLeads.length, tasks_due_today: tasksToday.length },
      })
    }

    if (name === 'draft_followup') {
      const q = String(input?.name || '').toLowerCase().trim()
      const person = rows.find(
        r =>
          (r.category === 'customer' || r.category === 'lead') &&
          (`${r.title} ${r.meta?.customer || ''} ${r.meta?.company || ''}`.toLowerCase().includes(q)),
      )
      if (!person) {
        return JSON.stringify({ found: false, note: `No customer or lead matching "${input?.name}". Ask the owner who they mean.` })
      }
      return JSON.stringify({
        found: true,
        name: person.meta?.customer || person.title,
        company: person.meta?.company || null,
        stage_or_status: person.status,
        deal_value: person.category === 'lead' ? rm(person.amount) : null,
        last_contact: person.meta?.last_contact || null,
        next_step: person.meta?.next || null,
        instruction:
          'Compose a SHORT, warm follow-up message (2-3 sentences) for the OWNER to copy and send. ' +
          'Do not include placeholders they must fill. NEVER say it has been sent — end your reply making clear ' +
          'it is a draft for them to send themselves.',
      })
    }

    return JSON.stringify({ error: `unknown tool "${name}"` })
  } catch (e: any) {
    // A tool must never crash the bot — degrade to a calm, grounded "couldn't run".
    console.error('[CFO] bot tool failed:', e)
    return JSON.stringify({ error: 'that lookup failed — try rephrasing' })
  }
}
