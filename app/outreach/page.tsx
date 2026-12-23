import { getRecords } from '@/lib/records'
import { getTouches } from '@/lib/touches'
import { getMyConversations, GHL_KEY, type Convo } from '@/lib/ghl'
import { daysSince } from '@/lib/stages'
import ShotBadge from '@/app/_components/ShotBadge'
import { shotNotes, noteOf } from '@/lib/shots'

export const dynamic = 'force-dynamic'

// Everyone you've reached personally: leads you wrote to from GHL (it records
// your manual messages) plus the ones you tapped "✓ I contacted" on.
export default async function Outreach() {
  const [rows, touches] = await Promise.all([getRecords(), getTouches(30)])
  let convos = new Map<string, Convo>()
  let err = ''
  if (GHL_KEY()) { try { convos = await getMyConversations() } catch { err = 'GHL chat history unavailable right now.' } }

  const notes = shotNotes(rows)
  const list = new Map<string, { name: string; stage: string; at: number; via: string; cid?: string }>()
  for (const r of rows.filter(x => x.category === 'lead')) {
    const c = r.meta?.contact_id ? convos.get(r.meta.contact_id) : undefined
    if (c?.lastManual && Date.now() - c.lastManual < 30 * 86_400_000) list.set(r.title, { name: r.title, stage: r.status, at: c.lastManual, via: 'GHL message', cid: r.meta?.contact_id })
  }
  for (const t of touches) {
    const at = Date.parse(t.at)
    const cur = list.get(t.name)
    const stage = rows.find(r => r.category === 'lead' && r.title === t.name)?.status ?? '—'
    if (!cur || at > cur.at) list.set(t.name, { name: t.name, stage, at, via: 'You tapped “contacted”', cid: t.contact_id ?? undefined })
  }
  const out = [...list.values()].sort((a, b) => b.at - a.at)

  return (
    <>
      <h1 className="ph">Contacted 📞</h1>
      <p className="cap">Leads you&apos;ve reached personally in the last 30 days — newest first. Tap “✓ I contacted” on a Priority lead after you chat on your own WhatsApp.</p>
      {err && <div className="banner warn">⚠️ {err}</div>}
      {out.length === 0 ? (
        <div className="empty">Nobody yet.</div>
      ) : (
        <table className="tbl">
          <thead><tr><th>Lead</th><th>Stage</th><th>When</th><th>Source</th></tr></thead>
          <tbody>
            {out.map(o => {
              const d = daysSince(new Date(o.at).toISOString())
              return (
                <tr key={o.name}>
                  <td data-label="Lead">{o.name}<ShotBadge note={noteOf(notes, { contact_id: o.cid }, o.name)} /></td>
                  <td data-label="Stage">{o.stage}</td>
                  <td data-label="When">{d === 0 ? 'Today' : `${d}d ago`}</td>
                  <td data-label="Source">{o.via}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </>
  )
}
