import 'server-only'

// GoHighLevel (GHL) connection: lead sync and the Pipeline Keeper agent.
// Reads YOUR leads (assigned to GHL_USER_ID) from the two hot-lead pipelines and
// can move a lead to another stage. The key lives only on the server.

const BASE = 'https://services.leadconnectorhq.com'
const env = (k: string) => (process.env[k] ?? '').trim()

export const GHL_KEY = () => env('GHL_API_KEY')
export const LOCATION_ID = () => env('GHL_LOCATION_ID') || 'CPj3hFQUoD6vi8H3KFET'
export const MY_USER_ID = () => env('GHL_USER_ID') || 'EaYYLKFAWMRPqVZXgm3c'

// The pipelines the admin panel tracks (CM1D + CM2D Hot Leads).
export const TRACKED_PIPELINES = [
  { id: '2oVHW91CcGFVGa88Kj3I', short: 'CM1D' },
  { id: '3NcIwvTv6uJ6m7fqP951', short: 'CM2D' },
]

export type Stage = { id: string; name: string; position: number }
export type Pipeline = { id: string; name: string; short: string; stages: Stage[] }
export type Lead = {
  id: string
  contactId: string | null
  name: string
  phone: string | null
  email: string | null
  value: number
  status: string
  pipelineId: string
  stageId: string
  stageSince: string | null
  updatedAt: string | null
  source: string | null
}

async function ghl(path: string, init?: RequestInit) {
  const res = await fetch(BASE + path, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000), // never let a slow GHL hang the daily job
    headers: {
      Authorization: `Bearer ${GHL_KEY()}`,
      Version: '2021-07-28',
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`GHL ${res.status}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

export async function getPipelines(): Promise<Pipeline[]> {
  const data = await ghl(`/opportunities/pipelines?locationId=${LOCATION_ID()}`)
  const all: { id: string; name: string; stages: Stage[] }[] = data.pipelines ?? []
  return TRACKED_PIPELINES.flatMap(t => {
    const p = all.find(x => x.id === t.id)
    if (!p) return []
    const stages = [...p.stages].sort((a, b) => a.position - b.position).map(s => ({ id: s.id, name: s.name, position: s.position }))
    return [{ id: p.id, name: p.name, short: t.short, stages }]
  })
}

// All of my leads in one pipeline (follows GHL's cursor pages, max 20 pages).
export async function getMyLeads(pipelineId: string): Promise<Lead[]> {
  const out: Lead[] = []
  let cursor = ''
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({
      location_id: LOCATION_ID(),
      pipeline_id: pipelineId,
      assigned_to: MY_USER_ID(),
      status: 'all',
      limit: '100',
    })
    const data = await ghl(`/opportunities/search?${q}${cursor}`)
    for (const o of data.opportunities ?? []) {
      out.push({
        id: o.id,
        contactId: o.contactId ?? o.contact?.id ?? null,
        name: o.contact?.name || o.name || 'Unnamed',
        phone: o.contact?.phone ?? null,
        email: o.contact?.email ?? null,
        value: Number(o.monetaryValue || 0),
        status: o.status,
        pipelineId: o.pipelineId,
        stageId: o.pipelineStageId,
        stageSince: o.lastStageChangeAt ?? o.createdAt ?? null,
        updatedAt: o.updatedAt ?? null,
        source: o.source ?? null,
      })
    }
    const meta = data.meta ?? {}
    if (!meta.nextPage || !meta.startAfterId) break
    cursor = `&startAfter=${meta.startAfter}&startAfterId=${meta.startAfterId}`
  }
  return out
}

export async function getOpportunity(id: string) {
  const data = await ghl(`/opportunities/${encodeURIComponent(id)}`)
  return data.opportunity ?? data
}

export async function moveOpportunity(id: string, pipelineId: string, stageId: string) {
  return ghl(`/opportunities/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ pipelineId, pipelineStageId: stageId }),
  })
}

// Add a note to a contact (Pipeline Keeper leaves a trail of what it changed).
export async function addContactNote(contactId: string, body: string) {
  return ghl(`/contacts/${encodeURIComponent(contactId)}/notes`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  })
}

// Find contacts by name / phone / email / company (for the In-house Training list).
export type ContactHit = { id: string; name: string; phone: string | null; email: string | null; company: string | null }
export async function searchContacts(q: string): Promise<ContactHit[]> {
  const query = q.trim().slice(0, 75)
  if (!query) return []
  // The current search endpoint (finds by name, phone in any format, email or company).
  const data = await ghl('/contacts/search', { method: 'POST', body: JSON.stringify({ locationId: LOCATION_ID(), pageLimit: 10, query }) })
  return (data.contacts ?? []).map((c: any) => ({
    id: c.id,
    name: c.contactName || [c.firstName, c.lastName].filter(Boolean).join(' ') || [c.firstNameLowerCase, c.lastNameLowerCase].filter(Boolean).join(' ') || 'Unnamed',
    phone: c.phone ?? null,
    email: c.email ?? null,
    company: c.companyName ?? null,
  }))
}

// My GHL conversations, newest first (follows cursor pages, max 5 x 100).
// One batch call gives every lead's chat state, so the app never asks GHL per lead.
export type Convo = {
  contactId: string
  convoId: string
  lastMessageDate: number
  lastInboundWa: number | null   // last time THEY wrote on WhatsApp (opens the 24h reply window)
  lastManual: number | null      // last time I wrote by hand
  lastDirection: 'inbound' | 'outbound' | null
  unread: number
}
export async function getMyConversations(): Promise<Map<string, Convo>> {
  const out = new Map<string, Convo>()
  let after = ''
  for (let page = 0; page < 5; page++) {
    const q = new URLSearchParams({
      locationId: LOCATION_ID(),
      assignedTo: MY_USER_ID(),
      limit: '100',
      sortBy: 'last_message_date',
      sort: 'desc',
    })
    const data = await ghl(`/conversations/search?${q}${after}`)
    const items: any[] = data.conversations ?? []
    for (const c of items) {
      if (!c.contactId || out.has(c.contactId)) continue
      out.set(c.contactId, {
        contactId: c.contactId,
        convoId: c.id,
        lastMessageDate: Number(c.lastMessageDate || 0),
        lastInboundWa: c.lastInboundWhatsappMessageDate ? Number(c.lastInboundWhatsappMessageDate) : null,
        lastManual: c.lastManualMessageDate ? Number(c.lastManualMessageDate) : null,
        lastDirection: c.lastMessageDirection === 'inbound' || c.lastMessageDirection === 'outbound' ? c.lastMessageDirection : null,
        unread: Number(c.unreadCount || 0),
      })
    }
    const last = items[items.length - 1]
    if (items.length < 100 || !last?.sort?.[0]) break
    after = `&startAfterDate=${last.sort[0]}`
  }
  return out
}

// ---------- Orders (ticket purchases) ----------
export type PaidOrder = {
  id: string
  contactId: string
  contactName: string
  contactEmail: string | null
  amount: number
  source: string
  createdAt: string
}
// Every paid order (pages of 100).
export async function listPaidOrders(): Promise<PaidOrder[]> {
  const out: PaidOrder[] = []
  for (let offset = 0; offset < 3000; offset += 100) {
    const q = new URLSearchParams({ altType: 'location', altId: LOCATION_ID(), paymentStatus: 'paid', limit: '100', offset: String(offset) })
    const data = await ghl(`/payments/orders?${q}`)
    const items: any[] = data.data ?? []
    for (const o of items) {
      out.push({
        id: o._id,
        contactId: o.contactId,
        contactName: o.contactName || 'Unnamed',
        contactEmail: o.contactEmail ?? null,
        amount: Number(o.amount || 0),
        source: o.sourceName || '',
        createdAt: o.createdAt,
      })
    }
    if (items.length < 100) break
  }
  return out
}
// One order's line items → ticket count + product name.
export async function getOrderItems(id: string): Promise<{ qty: number; name: string }[]> {
  const q = new URLSearchParams({ altType: 'location', altId: LOCATION_ID() })
  const o = await ghl(`/payments/orders/${encodeURIComponent(id)}?${q}`)
  return (o.items ?? []).map((i: any) => ({ qty: Number(i.qty ?? 1) || 1, name: String(i.name || i.product?.name || '') }))
}
export async function getContact(id: string): Promise<{ phone: string | null; email: string | null }> {
  const d = await ghl(`/contacts/${encodeURIComponent(id)}`)
  const c = d.contact ?? d
  return { phone: c.phone ?? null, email: c.email ?? null }
}
export async function addContactTags(contactId: string, tags: string[]) {
  return ghl(`/contacts/${encodeURIComponent(contactId)}/tags`, { method: 'POST', body: JSON.stringify({ tags }) })
}
// What the contact wrote to me after a given time (text messages, newest last).
export async function getInboundSince(contactId: string, sinceMs: number): Promise<{ body: string; at: number }[]> {
  const q = new URLSearchParams({ locationId: LOCATION_ID(), contactId })
  const s = await ghl(`/conversations/search?${q}`)
  const convo = (s.conversations ?? [])[0]
  if (!convo?.id) return []
  const m = await ghl(`/conversations/${encodeURIComponent(convo.id)}/messages?limit=50`)
  const list: any[] = m.messages?.messages ?? m.messages ?? []
  return list
    .filter(x => x.direction === 'inbound' && x.body && Date.parse(x.dateAdded) > sinceMs)
    .map(x => ({ body: String(x.body), at: Date.parse(x.dateAdded) }))
    .sort((a, b) => a.at - b.at)
}

// Conversations whose messages mention a word (GHL searches message text), newest first.
export async function searchConversationsByText(term: string, sinceMs: number): Promise<{ contactId: string; convoId: string; name: string; phone: string | null; email: string | null; lastAt: number; tags: string[] }[]> {
  const out: any[] = []
  let after = ''
  for (let page = 0; page < 3; page++) {
    const q = new URLSearchParams({ locationId: LOCATION_ID(), query: term, limit: '100', sortBy: 'last_message_date', sort: 'desc' })
    const data = await ghl(`/conversations/search?${q}${after}`)
    const items: any[] = data.conversations ?? []
    for (const c of items) {
      if (Number(c.lastMessageDate || 0) < sinceMs) return out
      out.push({ contactId: c.contactId, convoId: c.id, name: c.contactName || c.fullName || 'Unnamed', phone: c.phone ?? null, email: c.email ?? null, lastAt: Number(c.lastMessageDate || 0), tags: Array.isArray(c.tags) ? c.tags.map((t: any) => String(t).toLowerCase()) : [] })
    }
    const last = items[items.length - 1]
    if (items.length < 100 || !last?.sort?.[0]) break
    after = `&startAfterDate=${last.sort[0]}`
  }
  return out
}
export async function getConversationMessages(convoId: string, limit = 50): Promise<{ body: string; at: number; inbound: boolean; files: number }[]> {
  const m = await ghl(`/conversations/${encodeURIComponent(convoId)}/messages?limit=${limit}`)
  const list: any[] = m.messages?.messages ?? m.messages ?? []
  return list.filter(x => x.body || x.attachments?.length).map(x => ({ body: String(x.body || ''), at: Date.parse(x.dateAdded), inbound: x.direction === 'inbound', files: Array.isArray(x.attachments) ? x.attachments.length : 0 }))
}

// ---------- Contact notes (the running "Contacted on … / called on …" log) ----------
export type GhlNote = { id: string; body: string; at: number }
export async function getContactNotes(contactId: string): Promise<GhlNote[]> {
  const d = await ghl(`/contacts/${encodeURIComponent(contactId)}/notes`)
  return (d.notes ?? [])
    .map((n: any) => ({ id: n.id, body: String(n.body || ''), at: Date.parse(n.dateAdded || n.createdAt || '') || 0 }))
    .sort((a: GhlNote, b: GhlNote) => b.at - a.at)
}
export async function updateContactNote(contactId: string, noteId: string, body: string) {
  return ghl(`/contacts/${encodeURIComponent(contactId)}/notes/${encodeURIComponent(noteId)}`, {
    method: 'PUT',
    body: JSON.stringify({ body }),
  })
}

// ---------- Chats assigned to me (the AI bot hands them over to a human) ----------
export type AssignedChat = {
  convoId: string
  contactId: string
  name: string
  phone: string | null
  email: string | null
  tags: string[]
  lastMessageDate: number
  lastInboundWa: number | null
  lastDirection: 'inbound' | 'outbound' | null
  lastBody: string
  unread: number
}
export async function getAssignedChats(sinceMs: number): Promise<AssignedChat[]> {
  const out: AssignedChat[] = []
  let after = ''
  for (let page = 0; page < 6; page++) {
    const q = new URLSearchParams({ locationId: LOCATION_ID(), assignedTo: MY_USER_ID(), limit: '100', sortBy: 'last_message_date', sort: 'desc' })
    const data = await ghl(`/conversations/search?${q}${after}`)
    const items: any[] = data.conversations ?? []
    let stop = false
    for (const c of items) {
      const at = Number(c.lastMessageDate || 0)
      if (at && at < sinceMs) { stop = true; break }
      if (!c.contactId || !c.id) continue
      out.push({
        convoId: c.id, contactId: c.contactId,
        name: c.contactName || c.fullName || [c.firstName, c.lastName].filter(Boolean).join(' ') || c.phone || 'Unnamed',
        phone: c.phone ?? null, email: c.email ?? null, tags: Array.isArray(c.tags) ? c.tags : [],
        lastMessageDate: at,
        lastInboundWa: c.lastInboundWhatsappMessageDate ? Number(c.lastInboundWhatsappMessageDate) : null,
        lastDirection: c.lastMessageDirection === 'inbound' || c.lastMessageDirection === 'outbound' ? c.lastMessageDirection : null,
        lastBody: String(c.lastMessageBody || '').slice(0, 200),
        unread: Number(c.unreadCount || 0),
      })
    }
    const last = items[items.length - 1]
    if (stop || items.length < 100 || !last?.sort?.[0]) break
    after = `&startAfterDate=${last.sort[0]}`
  }
  return out
}
