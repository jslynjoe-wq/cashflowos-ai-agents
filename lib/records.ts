import { supabase, supabaseConfigured } from './supabase'

// One row of the business spine. The whole app reads this single table.
// `meta` is a free-form bag of extra fields each tab can use (a lead's next
// follow-up, a content item's platform/format/views) — so we stay ONE table.
export type Rec = {
  id: number
  title: string
  status: string
  amount: number
  category: string | null
  due_date: string | null
  notes: string | null
  meta: Record<string, any>
  created_at: string
  source?: string | null      // where it came from: ghl | drive | telegram | null (typed in)
  external_id?: string | null // its id there, so daily syncs update instead of duplicating
}

// The categories this app uses. Each tab owns one so the numbers never bleed across tabs.
export const CATEGORIES = ['lead', 'customer', 'content', 'task', 'training'] as const
export type Category = (typeof CATEGORIES)[number]

// Retired categories: the old Cash In / Cash Out money rows and Vault documents.
// Their rows stay in the database untouched, but the app and the bot no longer
// read them.
const RETIRED = new Set(['cash_in', 'cash_out', 'doc'])

// A lead's `status` is its GoHighLevel stage name (see lib/stages.ts + lib/ghl-sync.ts).

// Every tab calls this, then filters in its own way.
export async function getRecords(): Promise<Rec[]> {
  // Before Supabase is wired (placeholder env), skip the fetch entirely — a bad
  // or unreachable URL otherwise hangs ~7s per request before failing. The
  // ConnStatus banner tells the user to add their keys. (Found in the live run.)
  if (!supabaseConfigured) return []
  const { data, error } = await supabase
    .from('records')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) console.warn('[CFO] could not read records:', error.message)
  // Default meta to {} so a row added before the meta column existed never crashes a tab.
  return (data ?? [])
    .filter(r => !RETIRED.has(r.category))
    .map(r => ({ ...r, meta: r.meta ?? {} })) as Rec[]
}

// Read one field out of a record's meta bag, with a dash fallback for display.
export const m = (r: Rec, k: string) => {
  const v = r.meta?.[k]
  return v === undefined || v === null || v === '' ? '—' : v
}

// Format a number as Malaysian Ringgit for display.
export const rm = (n: number) => 'RM ' + Number(n || 0).toLocaleString('en-MY')

// Today as YYYY-MM-DD (for due-date comparisons + seeds).
export const todayISO = () => new Date().toISOString().slice(0, 10)

// How many proposals are waiting for a YES right now (status 'proposed', unexpired).
// Powers the 🙋 sidebar badge. Returns 0 before Supabase is wired (no hang).
export async function getPendingCount(): Promise<number> {
  if (!supabaseConfigured) return 0
  const { count, error } = await supabase
    .from('agent_actions')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'proposed')
    .gt('expires_at', new Date().toISOString())
  if (error) return 0
  return count ?? 0
}

// The lead pipeline (your GHL stages, in board order) lives in lib/stages.ts.
