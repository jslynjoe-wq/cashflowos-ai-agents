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
    // A screenshot may be matched to a GHL contact, or only show a phone number: index both.
    const cid: string | undefined = r.meta?.contact?.id
    const raw = r.meta?.contact?.phone || r.meta?.ex?.phone || (/^[+\d][\d\s()-]{7,}$/.test(String(r.meta?.ex?.contact_name || '')) ? r.meta.ex.contact_name : '')
    const tail = phoneTail(raw)
    const keys = [cid, tail ? `p:${tail}` : null].filter(Boolean) as string[]
    if (!keys.length) continue
    const prev = keys.map(k => out.get(k)).find(Boolean)
    if (prev) { prev.count++; for (const k of keys) if (!out.has(k)) out.set(k, prev); continue }
    const intents: string[] = (r.meta?.ex?.intents ?? []).filter((i: string) => i !== 'other')
    const note: ShotNote = {
      at: r.created_at,
      label: intents.map(i => LABEL[i] ?? i).join(' + ') || 'Chat',
      summary: String(r.meta?.ex?.summary ?? ''),
      count: 1,
    }
    for (const k of keys) out.set(k, note)
  }
  return out
}

// Last 8 digits of a phone number (so +60 13-394 2625 and 0133942625 match).
export const phoneTail = (p?: string | null) => {
  const d = String(p ?? '').replace(/\D/g, '')
  return d.length >= 8 ? d.slice(-8) : ''
}

// The note for an entry: by its GHL contact id, else by its phone number.
export const noteOf = (notes: Map<string, ShotNote> | undefined, meta?: Record<string, any>, title?: string): ShotNote | undefined => {
  if (!notes) return undefined
  if (meta?.contact_id && notes.get(meta.contact_id)) return notes.get(meta.contact_id)
  const tail = phoneTail(meta?.phone) || phoneTail(title)
  return tail ? notes.get(`p:${tail}`) : undefined
}

export const shotDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' })
