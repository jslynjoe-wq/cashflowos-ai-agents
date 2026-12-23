import type { Rec } from './records'

// Leads you sent a WhatsApp screenshot of (to the Telegram bot) get a 📸 note:
// when, what the chat was about. Read from the saved screenshot readings.
export type ShotNote = { at: string; label: string; summary: string; count: number }

const LABEL: Record<string, string> = {
  doc_request: 'Doc request', date_change: 'Date change', inhouse_training: 'In-house training',
  attendee_details: 'Attendee details', payment: 'Payment', other: 'Chat',
}

// contact id → latest note (rows are newest first).
export function shotNotes(rows: Rec[]): Map<string, ShotNote> {
  const out = new Map<string, ShotNote>()
  for (const r of rows) {
    if (r.category !== 'shot') continue
    const cid: string | undefined = r.meta?.contact?.id
    if (!cid) continue
    const prev = out.get(cid)
    if (prev) { prev.count++; continue }
    const intents: string[] = (r.meta?.ex?.intents ?? []).filter((i: string) => i !== 'other')
    out.set(cid, {
      at: r.created_at,
      label: intents.map(i => LABEL[i] ?? i).join(' + ') || 'Chat',
      summary: String(r.meta?.ex?.summary ?? ''),
      count: 1,
    })
  }
  return out
}

export const shotDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' })
