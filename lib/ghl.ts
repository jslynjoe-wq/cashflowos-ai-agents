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
  const data = await ghl(`/contacts/?locationId=${LOCATION_ID()}&query=${encodeURIComponent(query)}&limit=10`)
  return (data.contacts ?? []).map((c: any) => ({
    id: c.id,
    name: c.contactName || [c.firstName, c.lastName].filter(Boolean).join(' ') || 'Unnamed',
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
