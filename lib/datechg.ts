import 'server-only'
import { supabase, supabaseConfigured } from './supabase'
import { paidContactIds, hasPaidTag } from './paid'
import { searchConversationsByText, getConversationMessages, getInboundSince } from './ghl'
import { ownWords } from './docreq'

// ============================================================
// Date-change requests: someone asks to move their seat to another date,
// postpone, transfer, or says they can't make it.
//   scan   → finds chats (last 30 days) where the CONTACT asked
//   reply  → after you ask which date they want, shows what they answered
// Rows live in `records` (category 'datechg'): To do → Asked → Done.
// ============================================================

export const DATE_TAG = 'cm1d-ask-new-date'
export const DATE_TEMPLATE =
  'Hello, noted your request to change your date. Please reply with the details below and I will update your registration:\n\n' +
  '* Name:\n' +
  '* Phone / email used to buy the ticket:\n' +
  '* Current event date:\n' +
  '* New date you would like:'

export const WANTS_CHANGE =
  /re-?schedul|postpon|\bdefer|change (the |my |our )?(date|session|day|seat)|another (date|session|day)|different (date|session|day)|next (session|date|class|batch)|move (me |my |us |our )?(to|seat|registration|ticket)|transfer (my|the|our)|can('|’)?t (make|attend|come)|cannot (make|attend|come)|unable to (make|attend)|tukar (tarikh|date)|tangguh/i
const TERMS = ['reschedule', 'postpone', 'change date', 'another date', 'transfer', 'cannot attend', "can't make", 'tukar tarikh', 'next session']

export async function scanDateChanges(): Promise<{ found: number; added: number; message: string }> {
  if (!supabaseConfigured) return { found: 0, added: 0, message: 'Supabase is not configured.' }
  const since = Date.now() - 30 * 86_400_000
  const hits = new Map<string, Awaited<ReturnType<typeof searchConversationsByText>>[number]>()
  for (const t of TERMS) for (const c of await searchConversationsByText(t, since)) if (c.contactId && !hits.has(c.convoId)) hits.set(c.convoId, c)

  // Paid students only: a paid ticket order in GHL, or a purchase tag.
  const paid = await paidContactIds()
  const isPaid = (c: { contactId: string; tags: string[] }) => paid.has(c.contactId) || hasPaidTag(c.tags)
  const list = [...hits.values()].filter(isPaid)
  // Tidy: untouched auto-found rows for people who never paid are removed.
  const { data: stale } = await supabase.from('records').select('id,meta').eq('category', 'datechg').eq('source', 'ghl').eq('status', 'To do')
  const drop = (stale ?? []).filter(r => r.meta?.contact_id && !paid.has(r.meta.contact_id)).map(r => r.id)
  if (drop.length) await supabase.from('records').delete().in('id', drop)
  const found: { c: (typeof list)[number]; snippet: string; at: number }[] = []
  for (let i = 0; i < list.length; i += 6) {
    await Promise.all(list.slice(i, i + 6).map(async c => {
      try {
        const all = await getConversationMessages(c.convoId, 40)
        for (const m of all.filter(x => x.inbound && x.at >= since)) {
          const text = ownWords(m.body)
          if (!WANTS_CHANGE.test(text)) continue
          // Already handled? You wrote back afterwards saying it was moved / updated.
          const handled = all.some(x => !x.inbound && x.at > m.at && /moved|reschedul|transferr?ed|new date|updated your|done/i.test(ownWords(x.body)))
          if (!handled) found.push({ c, snippet: text.slice(0, 280), at: m.at })
          break
        }
      } catch { /* one bad chat must not stop the scan */ }
    }))
  }

  let added = 0
  for (const f of found) {
    const ext = `datechg:${f.c.contactId}`
    const { data: ex } = await supabase.from('records').select('id').eq('external_id', ext).maybeSingle()
    if (ex) continue
    const { error } = await supabase.from('records').insert({
      source: 'ghl', external_id: ext, category: 'datechg', title: f.c.name, status: 'To do', amount: 0,
      meta: { contact_id: f.c.contactId, phone: f.c.phone, email: f.c.email, snippet: f.snippet, requested_at: new Date(f.at).toISOString() },
    })
    if (!error) added++
  }
  return { found: found.length, added, message: `Found ${found.length} date-change request${found.length === 1 ? '' : 's'} in the last 30 days (${added} new).` }
}

export async function checkDateReplies(): Promise<{ checked: number; replied: number }> {
  if (!supabaseConfigured) return { checked: 0, replied: 0 }
  const { data } = await supabase.from('records').select('id,meta').eq('category', 'datechg').eq('status', 'Asked')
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
