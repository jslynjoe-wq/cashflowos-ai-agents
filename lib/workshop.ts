import 'server-only'
import { getSetting } from './settings'

// ============================================================
// The CM1D Workshop Post Library (Google Sheet, link-shared, read-only here).
//   • Settings tab → [WORKSHOP DATE], [TICKET LINK], [QUESTIONS LINK], [TIME], …
//   • Posts tab    → every community post's ready-to-paste template.
// Read live (cached 10 min) so edits in the sheet show up without a deploy.
// ============================================================

const SHEET_ID = process.env.POST_LIBRARY_SHEET_ID?.trim() || '1bHirx7Gf6lCMl3Gkvs6GpQ8GByovKV_4bsNlTXnjf7Y'
const csvUrl = (tab: string) =>
  `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`

// RFC-4180 CSV (quoted fields may contain commas, quotes and new lines).
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

async function tab(name: string): Promise<string[][]> {
  const res = await fetch(csvUrl(name), { next: { revalidate: 600 }, signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Post Library "${name}" tab: HTTP ${res.status}`)
  return parseCsv(await res.text())
}

export type Post = { no: number; title: string; type: string; video: string; videoUrl: string; template: string }

// The Video cell is a =HYPERLINK(url, name), and the CSV export only carries the
// name. So the Posts tab has a "Video link" helper column that pulls the url out
// of the Video cell's formula. If someone pastes a bare url into Video, use that.
const asUrl = (s: string) => (/^https?:\/\/[^\s"<>]+$/i.test(s.trim()) ? s.trim() : '')

export async function getPostLibrary(): Promise<{ posts: Post[]; fields: Record<string, string> }> {
  const [posts, settings] = await Promise.all([tab('Posts'), tab('Settings')])
  const [head, ...body] = posts
  const col = (n: string) => head.findIndex(h => h.trim().toLowerCase() === n)
  const iNo = col('post'), iT = col('title'), iTy = col('type'), iV = col('video'), iVL = col('video link'), iTpl = col('template')
  const fields: Record<string, string> = {}
  // gviz can glue the header row onto the first field ("Post settings … Field [WORKSHOP DATE]"),
  // so take the [FIELD] at the END of column A, and drop a glued "Value " prefix in column B.
  for (const r of settings) {
    const k = (r[0] || '').trim().match(/\[[A-Z][A-Z ]*\]$/)?.[0]
    if (k) fields[k] = (r[1] || '').trim().replace(/^Value\s+/, '')
  }
  return {
    posts: body
      .filter(r => Number(r[iNo]))
      .map(r => ({
        no: Number(r[iNo]),
        title: r[iT] || '',
        type: r[iTy] || '',
        video: /^\s*(none|-|—)?\s*$/i.test(r[iV] || '') ? '' : r[iV],
        videoUrl: asUrl((iVL >= 0 && r[iVL]) || '') || asUrl(r[iV] || ''),
        template: r[iTpl] || '',
      })),
    fields,
  }
}

// The workshop day (ISO). Stored in settings so it can change without a deploy.
export async function workshopDate(): Promise<string> {
  return getSetting('workshop_date', '2027-01-17')
}

// Fill every [PLACEHOLDER] in a post. Countdown fields are computed from today;
// the rest come from the sheet's Settings tab. Returns the text + anything still
// missing (e.g. a blank [VENUE]) so the agent can warn before posting.
export function fillPost(
  template: string,
  fields: Record<string, string>,
  todayISO: string,
  workshopISO: string,
): { text: string; missing: string[] } {
  const days = Math.max(0, Math.round((Date.parse(workshopISO) - Date.parse(todayISO)) / 86_400_000))
  const values: Record<string, string> = {
    ...fields,
    '[DAYS TO GO]': String(days),
    '[WEEKS TO GO]': String(Math.max(1, Math.floor(days / 7))),
  }
  const missing = new Set<string>()
  let text = template.replace(/\[[A-Z][A-Z ]+\]/g, m => {
    const v = values[m]
    if (!v || /^\(?to confirm\)?$/i.test(v)) { missing.add(m); return m }
    return v
  })
  // [DEADLINE] is optional: drop the line when it's blank.
  if (missing.has('[DEADLINE]')) {
    text = text.split('\n').filter(l => !l.includes('[DEADLINE]')).join('\n')
    missing.delete('[DEADLINE]')
  }
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), missing: [...missing] }
}
