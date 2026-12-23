import 'server-only'
import { supabase, supabaseConfigured } from './supabase'
import { paidContactIds, hasPaidTag } from './paid'
import { searchConversationsByText, getConversationMessages, getInboundSince } from './ghl'

// ============================================================
// Invoice / receipt / quotation requests.
//   scan   → finds chats (last 30 days) where the CONTACT asked for one
//   reply  → after you ask for their billing details, shows what they sent back
// Rows live in `records` (category 'docreq'): To do → Asked → Done.
// ============================================================

export const BILLING_TAG = 'cm1d-ask-billing-details'
export const DOC_TYPES = ['Invoice', 'Receipt', 'Quotation'] as const
export type DocType = (typeof DOC_TYPES)[number]

export const BILLING_TEMPLATE =
  'Hello, to prepare your document, please send me the details below:\n\n' +
  '* Document needed (Invoice / Receipt / Quotation):\n' +
  '* Company name:\n' +
  '* Company registration no. (SSM):\n' +
  '* Billing address:\n' +
  '* Contact person & email:\n' +
  '* Number of tickets / attendees:'

const PATTERNS: Record<DocType, RegExp> = {
  Invoice: /\binvoice|\binvois\b/i,
  Receipt: /\breceipt|\bresit\b/i,
  Quotation: /\bquotation|\bquote\b|\bquoted\b|\bsebut\s?harga\b/i,
}
const TERMS = ['invoice', 'receipt', 'quotation', 'quote']

// Drop quoted email history ("> …", "On … wrote:") so only what the person actually typed is read.
export function ownWords(body: string): string {
  const cut = body.split(/\n\s*(On .{5,80} wrote:|-{3,}\s*Original|From:\s)/i)[0]
  return cut.split('\n').filter(l => !l.trim().startsWith('>')).join('\n').trim()
}

export async function scanRequests(): Promise<{ found: number; added: number; message: string }> {
  if (!supabaseConfigured) return { found: 0, added: 0, message: 'Supabase is not configured.' }
  const since = Date.now() - 30 * 86_400_000
  const hits = new Map<string, Awaited<ReturnType<typeof searchConversationsByText>>[number]>()
  for (const t of TERMS) for (const c of await searchConversationsByText(t, since)) if (c.contactId && !hits.has(c.convoId)) hits.set(c.convoId, c)

  // Paid students only: a paid ticket order in GHL, or a purchase tag.
  const paid = await paidContactIds()
  const isPaid = (c: { contactId: string; tags: string[] }) => paid.has(c.contactId) || hasPaidTag(c.tags)
  const list = [...hits.values()].filter(isPaid)
  // Tidy: untouched auto-found rows for people who never paid are removed.
  const { data: stale } = await supabase.from('records').select('id,meta').eq('category', 'docreq').eq('source', 'ghl').eq('status', 'To do')
  const drop = (stale ?? []).filter(r => r.meta?.contact_id && !paid.has(r.meta.contact_id)).map(r => r.id)
  if (drop.length) await supabase.from('records').delete().in('id', drop)
  const found: { c: (typeof list)[number]; type: DocType; snippet: string; at: number }[] = []
  for (let i = 0; i < list.length; i += 6) {
    await Promise.all(list.slice(i, i + 6).map(async c => {
      try {
        const all = await getConversationMessages(c.convoId, 40)
        for (const m of all.filter(x => x.inbound && x.at >= since)) {
          const text = ownWords(m.body)
          const type = DOC_TYPES.find(t => PATTERNS[t].test(text))
          if (!type) continue
          // Already handled? You (or an automation) wrote back after the request with a file
          // attached or the word invoice/receipt/quotation — treat it as done, don't re-list it.
          const handled = all.some(x => !x.inbound && x.at > m.at && (x.files > 0 || PATTERNS[type].test(ownWords(x.body))))
          if (!handled) found.push({ c, type, snippet: text.slice(0, 280), at: m.at })
          break
        }
      } catch { /* one bad chat must not stop the scan */ }
    }))
  }

  let added = 0
  for (const f of found) {
    const ext = `docreq:${f.c.contactId}:${f.type}`
    const { data: ex } = await supabase.from('records').select('id').eq('external_id', ext).maybeSingle()
    if (ex) continue
    const { error } = await supabase.from('records').insert({
      source: 'ghl', external_id: ext, category: 'docreq', title: f.c.name, status: 'To do', amount: 0,
      meta: { contact_id: f.c.contactId, phone: f.c.phone, email: f.c.email, type: f.type, snippet: f.snippet, requested_at: new Date(f.at).toISOString() },
    })
    if (!error) added++
  }
  return { found: found.length, added, message: `Found ${found.length} request${found.length === 1 ? '' : 's'} in the last 30 days (${added} new).` }
}

// What they sent back after you asked for their billing details.
export async function checkBillingReplies(): Promise<{ checked: number; replied: number }> {
  if (!supabaseConfigured) return { checked: 0, replied: 0 }
  const { data } = await supabase.from('records').select('id,meta').eq('category', 'docreq').eq('status', 'Asked')
  let replied = 0
  const rows = data ?? []
  for (let i = 0; i < rows.length; i += 5) {
    await Promise.all(rows.slice(i, i + 5).map(async r => {
      try {
        const msgs = await getInboundSince(r.meta.contact_id, Date.parse(r.meta.asked_at || '') || 0)
        const text = msgs.map(m => ownWords(m.body)).filter(Boolean).join('\n---\n')
        if (!text) return
        await supabase.from('records').update({ meta: { ...r.meta, reply_text: text.slice(0, 3000), replied_at: new Date().toISOString() } }).eq('id', r.id)
        replied++
      } catch { /* keep going */ }
    }))
  }
  return { checked: rows.length, replied }
}
