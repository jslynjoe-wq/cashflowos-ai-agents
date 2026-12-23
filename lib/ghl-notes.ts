import 'server-only'
import { getContactNotes, addContactNote, updateContactNote, type GhlNote } from './ghl'

// ============================================================
// The note you keep on each GHL contact, in your own style:
//   Contacted on 21 Dec (Ariella WhatsApp) asked for invoice, called on 22 Dec
// We find the latest note that starts with "Contacted on" and add to it
// (a new line for a new contact, ", called on …" for a call). No such note → we
// create one. Writes happen only when you tap the button in Telegram.
// ============================================================

export const OWNER = process.env.OWNER_NAME?.trim() || 'Ariella'
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// "21 Dec" for a date (default: today, Malaysia time).
export function dayLabel(d?: Date | string | null): string {
  const t = d ? new Date(d) : new Date()
  const my = new Date((Number.isFinite(t.getTime()) ? t : new Date()).getTime() + 8 * 3_600_000)
  return `${my.getUTCDate()} ${MON[my.getUTCMonth()]}`
}

const isLog = (n: GhlNote) => /^\s*contacted on/i.test(n.body)

export async function readLog(contactId: string): Promise<{ note: GhlNote | null; last: string }> {
  const note = (await getContactNotes(contactId)).find(isLog) ?? null
  const last = note ? note.body.trim().split('\n').filter(Boolean).pop() ?? '' : ''
  return { note, last }
}

// "Contacted on 21 Dec (Ariella WhatsApp) asked for …"
export const contactLine = (day: string, askedFor: string) =>
  `Contacted on ${day} (${OWNER} WhatsApp)${askedFor ? ` asked for ${askedFor.replace(/\s+/g, ' ').trim().slice(0, 120)}` : ''}`

export async function addContactedLine(contactId: string, line: string): Promise<'updated' | 'created'> {
  const { note } = await readLog(contactId)
  if (note) {
    await updateContactNote(contactId, note.id, `${note.body.trimEnd()}\n${line}`)
    return 'updated'
  }
  await addContactNote(contactId, line)
  return 'created'
}

// ", called on 22 Dec" on the last line (or a new "Called on …" note when there is no log yet).
export async function addCalledOn(contactId: string, day: string): Promise<{ how: 'updated' | 'created' | 'already'; line: string }> {
  const { note } = await readLog(contactId)
  if (!note) {
    const line = `Called on ${day} (${OWNER} phone)`
    await addContactNote(contactId, line)
    return { how: 'created', line }
  }
  const lines = note.body.trimEnd().split('\n')
  const lastLine = lines[lines.length - 1]
  if (new RegExp(`called on ${day}\\b`, 'i').test(lastLine)) return { how: 'already', line: lastLine }
  lines[lines.length - 1] = `${lastLine}, called on ${day}`
  await updateContactNote(contactId, note.id, lines.join('\n'))
  return { how: 'updated', line: lines[lines.length - 1] }
}
