import type { Rec } from './records'
import type { Convo } from './ghl'
import { stageOf, stageSince, daysSince, isOpen, objectionOf } from './stages'

// ============================================================
// Priority 10 — who to message first today, and WHY.
// Plain points, no AI: every point has a reason in words you can read.
// ============================================================

export type ChatState = 'open' | 'replied' | 'none'
export type Priority = {
  rec: Rec
  score: number
  reasons: string[]
  chat: ChatState
  chatNote: string
  contactedDaysAgo: number | null
}

const DAY = 86_400_000

export function scoreLeads(leads: Rec[], convos: Map<string, Convo>, touches: Map<string, number>, limit = 10): Priority[] {
  const now = Date.now()
  const out: Priority[] = []
  for (const r of leads) {
    const stage = stageOf(r)
    if (!isOpen(stage)) continue
    const cid: string | undefined = r.meta?.contact_id
    const c = cid ? convos.get(cid) : undefined
    const days = daysSince(stageSince(r)) ?? 0
    let score = 0
    const reasons: string[] = []

    // 1. They wrote and you haven't answered.
    if (c?.lastDirection === 'inbound') {
      score += 40
      reasons.push(c.unread > 0 ? `They messaged you last (${c.unread} unread) — reply first` : 'They messaged you last — waiting on you')
    }
    // 2. Stage.
    if (/^hot$/i.test(stage)) { score += 25; reasons.push('Stage: Hot') }
    else if (/ready to pay|hrdc/i.test(stage)) { score += 30; reasons.push(`Stage: ${stage} — close it`) }
    else if (/^open$/i.test(stage)) { score += 10; reasons.push('Stage: Open') }
    const obj = objectionOf(stage)
    if (obj && !/no reply/i.test(obj)) {
      score += /money|timing|hrdc|approval/i.test(obj) ? 12 : 6
      reasons.push(`Objection: ${obj} — you can answer this`)
    }
    if (obj && /no reply/i.test(obj)) { score += 5; reasons.push('No reply yet — one more nudge') }
    // 3. Warmth / going cold.
    const lastTalk = c?.lastMessageDate ? Math.floor((now - c.lastMessageDate) / DAY) : null
    if (lastTalk != null && lastTalk <= 3) { score += 10; reasons.push(`Chatted ${lastTalk === 0 ? 'today' : `${lastTalk}d ago`}`) }
    if (days >= 3 && days <= 14) { score += 10; reasons.push(`${days}d in this stage — going cold`) }
    else if (days > 30) { score -= 10 }
    // 4. Chat window.
    let chat: ChatState = 'none'
    let chatNote = 'No chat yet'
    if (c) {
      chat = 'replied'
      chatNote = 'Chat exists — window closed'
      if (c.lastInboundWa && now - c.lastInboundWa < DAY) {
        chat = 'open'
        const hrs = Math.max(1, Math.floor((DAY - (now - c.lastInboundWa)) / 3_600_000))
        chatNote = `Chat open · ${hrs}h left to reply freely`
        score += 15
        reasons.push('WhatsApp window is open right now')
      }
    }
    // 5. Don't pester: contacted in the last 2 days → drop.
    const ours = [c?.lastManual ?? null, cid ? touches.get(cid) ?? null : null].filter((x): x is number => x != null)
    const lastMine = ours.length ? Math.max(...ours) : null
    const contactedDaysAgo = lastMine ? Math.floor((now - lastMine) / DAY) : null
    if (contactedDaysAgo != null && contactedDaysAgo <= 1 && c?.lastDirection !== 'inbound') { score -= 30 }

    out.push({ rec: r, score, reasons: reasons.slice(0, 4), chat, chatNote, contactedDaysAgo })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}
