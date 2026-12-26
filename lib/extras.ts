import 'server-only'
import { supabase, supabaseConfigured } from './supabase'
import { listPaidOrders, getOrderItems, getContact, getInboundSince, type PaidOrder } from './ghl'

// ============================================================
// Multi-ticket buyers: someone who bought 2+ tickets (one order with quantity 2+,
// or several orders) needs to send the OTHER attendees' details.
//   scan   → reads GHL paid orders, finds those buyers, saves one row each
//   replies→ reads their GHL chat for the reply, pulls out Name / Phone / Email
// Rows live in `records` (category 'extra'): status To ask → Asked → Replied → Complete.
// ============================================================

export const ASK_TAG = 'cm1d-ask-attendee-details'
export const ASK_TEMPLATE =
  'Hello, please provide me the other attendees details for registration and homework purposes below:\n\n* Name:\n* Phone:\n* Email:'

export type Person = { name: string; phone: string; email: string }

const SINGLE_PRICES = new Set([300, 347, 397, 497, 697, 797, 997, 1497, 1997])
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const isTicketSource = (s: string) => /CM1D|Claude 1 Day/i.test(s) && !/OTO|upgrade/i.test(s)

// "[SUN 17 JAN] VIP …" → "CM1D 17 Jan 2027" (year = the next such date after the order).
export function eventOf(itemName: string, orderAt: string): string | null {
  const m = itemName.match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i)
  if (!m) return null
  const mon = MONTHS.indexOf(m[2].toLowerCase())
  const od = new Date(orderAt)
  const year = mon < od.getUTCMonth() ? od.getUTCFullYear() + 1 : od.getUTCFullYear()
  return `CM1D ${Number(m[1])} ${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()} ${year}`
}

// Pull "Name / Phone / Email" blocks out of a reply (one block per attendee).
export function parsePeople(text: string): Person[] {
  const people: Person[] = []
  let cur: Person | null = null
  const push = () => { if (cur && (cur.name || cur.email || cur.phone)) people.push(cur); cur = null }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s*\-•\d.)]+/, '').trim()
    const kv = line.match(/^(name|nama|phone|tel|mobile|hp|whatsapp|email|e-mail)\s*[:：-]\s*(.*)$/i)
    if (kv) {
      const k = kv[1].toLowerCase(), v = kv[2].trim()
      if (k === 'name' || k === 'nama') { if (cur && cur.name) push(); cur = cur ?? { name: '', phone: '', email: '' }; cur.name = v }
      else { cur = cur ?? { name: '', phone: '', email: '' }; if (/mail/.test(k)) cur.email = v; else cur.phone = v }
    } else if (!line) { /* blank: keep block open */ }
  }
  push()
  return people.filter(p => p.name || p.email || p.phone)
}

export type ScanResult = { found: number; added: number; message: string }

export async function scanMultiBuyers(): Promise<ScanResult> {
  if (!supabaseConfigured) return { found: 0, added: 0, message: 'Supabase is not configured.' }
  const orders = (await listPaidOrders()).filter(o => isTicketSource(o.source))
  const byContact = new Map<string, PaidOrder[]>()
  for (const o of orders) byContact.set(o.contactId, [...(byContact.get(o.contactId) ?? []), o])

  // Orders worth opening: the buyer has several orders, or the amount is not a single ticket price.
  const open: PaidOrder[] = []
  for (const list of byContact.values())
    for (const o of list) if (list.length > 1 || !SINGLE_PRICES.has(o.amount)) open.push(o)

  const detail = new Map<string, { qty: number; name: string }[]>()
  for (let i = 0; i < open.length; i += 6) {
    await Promise.all(open.slice(i, i + 6).map(async o => { try { detail.set(o.id, await getOrderItems(o.id)) } catch { /* keep going */ } }))
  }

  type Agg = { contactId: string; name: string; email: string | null; tickets: number; orders: number; event: string; last: string }
  const agg = new Map<string, Agg>()
  for (const o of orders) {
    const items = detail.get(o.id)
    const qty = items ? items.reduce((s, i) => s + i.qty, 0) || 1 : 1
    const event = (items?.map(i => eventOf(i.name, o.createdAt)).find(Boolean) as string | undefined) ?? 'CM1D (date unknown)'
    const key = `${o.contactId}|${event}`
    const a = agg.get(key) ?? { contactId: o.contactId, name: o.contactName, email: o.contactEmail, tickets: 0, orders: 0, event, last: o.createdAt }
    a.tickets += qty; a.orders += 1; if (o.createdAt > a.last) a.last = o.createdAt
    agg.set(key, a)
  }
  // Every upcoming workshop date (17 Jan, 31 Jan, …) or orders whose date could not be read, and only 2+ tickets.
  const today = Date.now() - 86_400_000
  const upcoming = (ev: string) => {
    const m = ev.match(/(\d{1,2}) ([A-Za-z]{3}) (\d{4})/)
    return !m || Date.parse(`${m[1]} ${m[2]} ${m[3]} 23:59 UTC`) >= today
  }
  const multi = [...agg.values()].filter(a => a.tickets > 1 && upcoming(a.event))

  let added = 0
  for (const a of multi) {
    const ext = `extra:${a.contactId}:${a.event}`
    const { data: ex } = await supabase.from('records').select('id,meta').eq('external_id', ext).maybeSingle()
    if (ex) {
      await supabase.from('records').update({ meta: { ...ex.meta, tickets: a.tickets, orders: a.orders } }).eq('id', ex.id)
      continue
    }
    let phone: string | null = null, email = a.email
    try { const c = await getContact(a.contactId); phone = c.phone; email = c.email ?? email } catch { /* optional */ }
    const { error } = await supabase.from('records').insert({
      source: 'ghl', external_id: ext, category: 'extra', title: a.name, status: 'To ask', amount: 0,
      meta: { contact_id: a.contactId, phone, email, tickets: a.tickets, orders: a.orders, event: a.event, last_order_at: a.last },
    })
    if (!error) added++
  }
  return { found: multi.length, added, message: `Found ${multi.length} buyers with 2+ tickets (${added} new).` }
}

// Look in each open buyer's GHL chat for a reply that carries attendee details.
export async function checkReplies(): Promise<{ checked: number; replied: number }> {
  if (!supabaseConfigured) return { checked: 0, replied: 0 }
  const { data } = await supabase.from('records').select('id,status,meta').eq('category', 'extra').in('status', ['To ask', 'Asked'])
  let replied = 0
  const rows = data ?? []
  for (let i = 0; i < rows.length; i += 5) {
    await Promise.all(rows.slice(i, i + 5).map(async r => {
      try {
        // Asked → only replies after the ask; otherwise after the purchase.
        const since = Date.parse(r.meta?.asked_at || r.meta?.last_order_at || '') || 0
        const msgs = await getInboundSince(r.meta.contact_id, since)
        const text = msgs.map(m => m.body).join('\n')
        const people = parsePeople(text)
        if (!people.length) return
        await supabase.from('records').update({
          status: 'Replied',
          meta: { ...r.meta, people, reply_text: text.slice(0, 2000), replied_at: new Date().toISOString() },
        }).eq('id', r.id)
        replied++
      } catch { /* one bad chat must not stop the rest */ }
    }))
  }
  return { checked: rows.length, replied }
}
