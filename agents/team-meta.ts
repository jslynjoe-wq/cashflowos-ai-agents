// ============================================================
// Claude Malaysia — the org chart as data.
//   Level 1: the leader. Level 2: four departments. Level 3: one AI agent per role.
// Used by the AI Employees tab, the Telegram /team command and the scheduler.
// Safety: agents DRAFT anything a customer would see (you press send), and ASK
// before changing GoHighLevel or the attendee sheet. Nothing moves money.
// ============================================================

export const LEADER = { name: 'Ariella', title: 'CEO / Leader', org: 'Claude Malaysia' }

export type DeptKey = 'sales' | 'crm' | 'events' | 'marketing'

export const DEPARTMENTS: { key: DeptKey; label: string }[] = [
  { key: 'sales', label: 'Sales & Support' },
  { key: 'crm', label: 'CRM & Reporting' },
  { key: 'events', label: 'Event Ops' },
  { key: 'marketing', label: 'Marketing & Design' },
]

export type TeamAgent = {
  key: string
  dept: DeptKey
  label: string
  emoji: string
  role: string      // the line on the org chart
  does: string      // what it actually does, in one sentence
  when: string      // when it runs
  autonomy: string  // 🟢 / 🟡 / ✍️ — how far it may go on its own
  argHint?: string  // what you can type after its /command
}

export const TEAM: TeamAgent[] = [
  {
    key: 'inquiry-responder',
    dept: 'sales',
    label: 'Inquiry Responder',
    emoji: '💬',
    role: 'Chats & calls',
    does: 'Drafts a first WhatsApp reply + call script for every new inquiry (Hot/Open in the last 2 days). Paste a customer question after the command and it drafts the answer from the workshop FAQ.',
    when: 'Daily 8:05am · or /inquiry-responder <question>',
    autonomy: '✍️ Drafts only — you tap to open WhatsApp and send.',
    argHint: 'a customer question',
  },
  {
    key: 'lead-followup',
    dept: 'sales',
    label: 'Lead Follow-up',
    emoji: '💰',
    role: 'Close & pay links',
    does: 'Writes the closing message for Ready to pay, HRDC, PM-your-number and Money-objection leads, with the right pay link already in it.',
    when: 'Daily 8:05am · or /lead-followup',
    autonomy: '✍️ Drafts only — you tap to open WhatsApp and send.',
  },
  {
    key: 'pipeline-keeper',
    dept: 'crm',
    label: 'Pipeline Keeper',
    emoji: '🗂️',
    role: 'Notes, tags, stages',
    does: 'Spots leads parked too long (no reply 14d+, objection 21d+, Hot/Open 14d+) and proposes the stage move in GoHighLevel, leaving a note on the contact.',
    when: 'Daily 8:05am (max 5 a day) · or /pipeline-keeper',
    autonomy: '🟡 Asks first — nothing changes in GHL until you tap Approve.',
  },
  {
    key: 'shift-reporter',
    dept: 'crm',
    label: 'Shift Reporter',
    emoji: '📋',
    role: 'Report to Leo',
    does: 'At 6pm writes the day’s shift report (moves, payments, new inquiries, stuck leads, tomorrow’s focus) as one message you forward to Leo.',
    when: 'Daily 6:00pm · or /shift-reporter',
    autonomy: '✍️ Drafts only — you forward it to Leo.',
  },
  {
    key: 'attendee-collector',
    dept: 'events',
    label: 'Attendee Collector',
    emoji: '🎟️',
    role: 'Multi-ticket details',
    does: 'Finds paid leads whose attendees are not on the sheet yet (multi-ticket first) and drafts the “send me each attendee’s details” message.',
    when: 'Daily 8:05am · or /attendee-collector',
    autonomy: '✍️ Drafts only — you tap to open WhatsApp and send.',
  },
  {
    key: 'eventops-entry',
    dept: 'events',
    label: 'EventOps Entry',
    emoji: '📝',
    role: 'Add attendees',
    does: 'Paste attendee details (any format) and it adds them to the Attendees sheet — de-duplicated, with ticket and lead linked. Without details it shows the sheet totals.',
    when: 'On demand · /eventops-entry <details> or just paste them to the bot',
    autonomy: '🟡 Asks first — shows the rows, adds them when you tap Approve.',
    argHint: 'attendee names / phones / emails',
  },
  {
    key: 'poster-designer',
    dept: 'marketing',
    label: 'Poster Designer',
    emoji: '🎨',
    role: 'Webinar posters',
    does: 'Writes the copy and renders a 1080×1350 poster (ready for WhatsApp, IG, FB) from the live workshop details.',
    when: 'On demand · /poster-designer <idea>',
    autonomy: '🟢 Makes the image and sends it to you — you decide where to post.',
    argHint: 'what the poster is about',
  },
  {
    key: 'post-scheduler',
    dept: 'marketing',
    label: 'Post Scheduler',
    emoji: '📣',
    role: 'WhatsApp community',
    does: 'At 12:30pm sends today’s community post from the Post Library with every [PLACEHOLDER] filled in, ready to paste at 1pm, then marks it posted when you tap ✅.',
    when: 'Daily 12:30pm · or /post-scheduler',
    autonomy: '✍️ Drafts the post · 🟡 asks before marking it posted.',
  },
]

export const TEAM_KEYS = new Set(TEAM.map(a => a.key))
export const teamAgent = (key: string) => TEAM.find(a => a.key === key)
