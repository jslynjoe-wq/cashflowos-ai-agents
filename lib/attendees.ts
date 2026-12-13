import 'server-only'
import { getSetting } from './settings'

// ============================================================
// Attendees live in a Google Sheet (the database). ELLA OS talks to it through a
// tiny Google Apps Script web app bound to that sheet (see scripts/attendees-sheet.gs):
//   GET  <url>            → { ok, rows: Attendee[] }
//   POST <url> {rows:[…]} → { ok, added, skipped }   (dedupes by event + phone/email/name)
// The web-app URL is saved with /setsheet in Telegram (settings key attendee_sheet_url).
// ============================================================

export type Attendee = {
  added_at?: string
  event: string
  name: string
  phone?: string
  email?: string
  company?: string
  ticket?: string
  lead?: string
  source?: string
  notes?: string
}

export const DEFAULT_EVENT = 'CM1D 17 Jan 2027'

export async function sheetUrl(): Promise<string | null> {
  const u = await getSetting<string | null>('attendee_sheet_url', null)
  return u && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u) ? u : null
}

export async function listAttendees(): Promise<{ ok: boolean; rows: Attendee[]; error?: string }> {
  const url = await sheetUrl()
  if (!url) return { ok: false, rows: [], error: 'Attendee sheet not connected yet — send /setsheet <web app URL> to the bot.' }
  try {
    const res = await fetch(url, { cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(20_000) })
    const data = await res.json()
    return { ok: !!data.ok, rows: (data.rows ?? []) as Attendee[] }
  } catch (e: any) {
    return { ok: false, rows: [], error: `Could not read the attendee sheet: ${String(e?.message || e).slice(0, 120)}` }
  }
}

export async function addAttendees(rows: Attendee[]): Promise<{ added: number; skipped: number }> {
  const url = await sheetUrl()
  if (!url) throw new Error('Attendee sheet not connected yet — send /setsheet <web app URL> to the bot.')
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // Apps Script reads e.postData.contents
    body: JSON.stringify({ rows }),
    redirect: 'follow',
    signal: AbortSignal.timeout(30_000),
  })
  const data = await res.json().catch(() => ({}))
  if (!data.ok) throw new Error(`Attendee sheet refused the rows (${res.status}).`)
  return { added: Number(data.added || 0), skipped: Number(data.skipped || 0) }
}

export const digits = (s?: string | null) => String(s || '').replace(/\D/g, '')
