import { getRecords, rm, type Rec } from '@/lib/records'
import { getPipeline, stageOf, stageSince, daysSince, isStuck, waLink } from '@/lib/stages'
import { getLastSync } from '@/lib/ghl-sync'
import Empty from '@/app/_components/Empty'
import { syncNow } from './actions'

export const dynamic = 'force-dynamic'

// The Leads tab = your GoHighLevel board, one column per GHL stage in board
// order. Inside each column the lead waiting LONGEST in that stage is first —
// that's who to chase. Each card: value, days in stage, WhatsApp + GHL links.
const LOCATION = process.env.GHL_LOCATION_ID?.trim() || 'CPj3hFQUoD6vi8H3KFET'

function Card({ r }: { r: Rec }) {
  const days = daysSince(stageSince(r))
  const wa = waLink(r.meta?.phone)
  const ghl = r.meta?.contact_id
    ? `https://app.gohighlevel.com/v2/location/${LOCATION}/contacts/detail/${r.meta.contact_id}`
    : null
  return (
    <div className="kc">
      <p className="t">{r.title}</p>
      <p className="s">
        {r.amount ? rm(r.amount) : 'No value'} · {days == null ? '—' : `${days}d in stage`}
      </p>
      {(wa || ghl) && (
        <p className="a">
          {wa && <a href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
          {ghl && <a href={ghl} target="_blank" rel="noreferrer">Open in GHL</a>}
        </p>
      )}
    </div>
  )
}

export default async function Leads() {
  const [rows, last] = await Promise.all([getRecords(), getLastSync()])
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
          Last synced: {when} · syncs daily at 9am · move leads in GHL or Sales Admin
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
                  {st.name} <span style={{ color: 'var(--dim)' }}>({inCol.length}{st.value ? ` · ${rm(st.value)}` : ''})</span>
                </h3>
                {inCol.length === 0 ? (
                  <p className="kc s" style={{ color: 'var(--dim)' }}>No leads here.</p>
                ) : (
                  inCol.map(r => <Card key={r.id} r={r} />)
                )}
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
