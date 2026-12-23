import { getRecords, type Rec } from '@/lib/records'
import { getPipeline, stageOf, stageSince, daysSince, isStuck, waLink } from '@/lib/stages'
import { getLastSync } from '@/lib/ghl-sync'
import Empty from '@/app/_components/Empty'
import { shotNotes, shotDate, type ShotNote } from '@/lib/shots'
import { syncNow, markLeadDone, reopenLead } from './actions'

export const dynamic = 'force-dynamic'

// The Leads tab = your GoHighLevel board, one column per GHL stage in board
// order. Inside each column the lead waiting LONGEST in that stage is first —
// that's who to chase. Each card: value, days in stage, WhatsApp + GHL links.
const LOCATION = process.env.GHL_LOCATION_ID?.trim() || 'CPj3hFQUoD6vi8H3KFET'

function Card({ r, note }: { r: Rec; note?: ShotNote }) {
  const days = daysSince(stageSince(r))
  const wa = waLink(r.meta?.phone)
  const ghl = r.meta?.contact_id
    ? `https://app.gohighlevel.com/v2/location/${LOCATION}/contacts/detail/${r.meta.contact_id}`
    : null
  return (
    <div className={`kc${note ? ' shot' : ''}`}>
      <p className="t">{r.title}</p>
      {note && (
        <p className="shotnote" title={note.summary}>
          📸 {shotDate(note.at)} · {note.label}{note.count > 1 ? ` (×${note.count})` : ''}
          {note.summary ? <><br />{note.summary.slice(0, 90)}</> : null}
        </p>
      )}
      <p className="s">
        {days == null ? '—' : `${days}d in stage`}
      </p>
      {(wa || ghl) && (
        <p className="a">
          {wa && <a href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
          {ghl && <a href={ghl} target="_blank" rel="noreferrer">Open in GHL</a>}
        </p>
      )}
      {r.external_id && (
        <form action={markLeadDone}>
          <input type="hidden" name="key" value={r.external_id} />
          <input type="hidden" name="name" value={r.title} />
          <input type="hidden" name="stage" value={r.status} />
          <button className="btn sm ghost" type="submit">✓ Done</button>
        </form>
      )}
    </div>
  )
}

export default async function Leads() {
  const [everything, last] = await Promise.all([getRecords({ withCompleted: true }), getLastSync()])
  const doneKeys = new Set(everything.filter(r => r.category === 'done').map(r => r.meta?.key as string))
  const isDone = (r: Rec) => !!r.external_id && doneKeys.has(r.external_id)
  const rows = everything.filter(r => r.category !== 'done' && !(r.category === 'lead' && isDone(r)))
  const completed = everything.filter(r => r.category === 'lead' && isDone(r))
  const notes = shotNotes(everything)
  const leads = rows.filter(r => r.category === 'lead')
  const pipeline = getPipeline(rows, last.stages)
  const when = last.at
    ? new Date(last.at).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' })
    : 'never'

  return (
    <>
      <h1 className="ph">Leads 🎯</h1>
      <p className="cap">
        Your CM1D Hot Leads, stage by stage as in GoHighLevel. Longest-waiting first — chase from the top.
      </p>
      <form action={syncNow} className="syncbar">
        <button className="btn-sync" type="submit">🔄 Sync from GHL now</button>
        <span className="synced" style={{ margin: 0 }}>
          Last synced: {when} · syncs daily at 9am · move leads in GHL
        </span>
      </form>
      {last.failed && <div className="banner warn">⚠️ {last.failed}</div>}

      {leads.length === 0 ? (
        <Empty label="leads" />
      ) : (
        <div className="board">
          {pipeline.stages.map(st => {
            const inCol = leads
              .filter(r => stageOf(r) === st.name)
              .sort((a, b) => (daysSince(stageSince(b)) ?? 0) - (daysSince(stageSince(a)) ?? 0))
            return (
              <div className={`col${isStuck(st.name) ? ' stuck' : ''}`} key={st.name} id={encodeURIComponent(st.name)}>
                <h3 style={{ textTransform: 'none' }}>
                  {st.name} <span style={{ color: 'var(--dim)' }}>({inCol.length})</span>
                </h3>
                {inCol.length === 0 ? (
                  <p className="kc s" style={{ color: 'var(--dim)' }}>No leads here.</p>
                ) : (
                  inCol.map(r => <Card key={r.id} r={r} note={r.meta?.contact_id ? notes.get(r.meta.contact_id) : undefined} />)
                )}
              </div>
            )
          })}
        </div>
      )}

      <h3 style={{ margin: '22px 0 6px' }}>Completed ({completed.length})</h3>
      <p className="cap">Leads you marked Done. They stay hidden after every GHL sync.</p>
      {completed.length === 0 ? (
        <div className="empty">Nothing completed yet.</div>
      ) : (
        <table className="tbl">
          <thead><tr><th>Lead</th><th>Stage when done</th><th></th></tr></thead>
          <tbody>
            {completed.map(r => (
              <tr key={r.id}>
                <td data-label="Lead">{r.title}</td>
                <td data-label="Stage when done">{r.status}</td>
                <td>
                  <form action={reopenLead}>
                    <input type="hidden" name="key" value={r.external_id ?? ''} />
                    <button className="btn sm ghost" type="submit">Reopen</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
