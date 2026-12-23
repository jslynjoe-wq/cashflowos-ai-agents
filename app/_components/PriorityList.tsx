import type { Priority } from '@/lib/priority'
import { waLink } from '@/lib/stages'
import { markContacted } from '@/app/outreach/actions'
import { shotDate, type ShotNote } from '@/lib/shots'

const LOCATION = process.env.GHL_LOCATION_ID?.trim() || 'CPj3hFQUoD6vi8H3KFET'

// The Priority 10: who to message first, why, and whether their chat is open.
export default function PriorityList({ items, note, notes }: { items: Priority[]; note?: string; notes?: Map<string, ShotNote> }) {
  if (items.length === 0) return <div className="empty">{note || 'No open leads yet — sync from GHL on the Leads tab.'}</div>
  return (
    <div className="prio">
      {items.map((p, i) => {
        const r = p.rec
        const wa = waLink(r.meta?.phone)
        const ghl = r.meta?.contact_id ? `https://app.gohighlevel.com/v2/location/${LOCATION}/contacts/detail/${r.meta.contact_id}` : null
        return (
          <div className="pr" key={r.id}>
            <span className="pn">{i + 1}</span>
            <div className="pb">
              <p className="pt">
                {r.title} <span className="pill">{r.status}</span>{' '}
                <span className={`chat ${p.chat}`} title={p.chatNote}>
                  {p.chat === 'open' ? '🟢 Chat open' : p.chat === 'replied' ? '🟡 Chat closed' : '⚪ No chat'}
                </span>
              </p>
              {(() => {
                const n = r.meta?.contact_id ? notes?.get(r.meta.contact_id) : undefined
                return n ? <p className="shotnote">📸 {shotDate(n.at)} · {n.label}{n.summary ? ` — ${n.summary.slice(0, 120)}` : ''}</p> : null
              })()}
              <ul className="why">
                {p.reasons.map(x => <li key={x}>{x}</li>)}
              </ul>
              <p className="pa">
                <small>{p.chatNote}{p.contactedDaysAgo != null ? ` · you contacted ${p.contactedDaysAgo === 0 ? 'today' : `${p.contactedDaysAgo}d ago`}` : ''}</small>
              </p>
              <div className="btnrow" style={{ flexWrap: 'wrap' }}>
                {wa && <a className="btn sm ghost" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
                {ghl && <a className="btn sm ghost" href={ghl} target="_blank" rel="noreferrer">Open in GHL</a>}
                <form action={markContacted}>
                  <input type="hidden" name="name" value={r.title} />
                  <input type="hidden" name="contact_id" value={r.meta?.contact_id ?? ''} />
                  <button className="btn sm" type="submit">✓ I contacted</button>
                </form>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
