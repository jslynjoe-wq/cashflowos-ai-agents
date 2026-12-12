// 👉 Sales Admin — your objection tracker for the CM1D + CM2D Hot Leads
// pipelines in GoHighLevel. Shows ONLY leads assigned to you (GHL_USER_ID),
// groups the stuck ones by objection, and lets you move a lead to a new stage.
import { getPipelines, getMyLeads, GHL_KEY, LOCATION_ID, type Lead, type Pipeline } from '@/lib/ghl'
import { rm } from '@/lib/records'
import Stat from '@/app/_components/Stat'
import MoveLead from '@/app/_components/MoveLead'

export const dynamic = 'force-dynamic'

// Which stages count as "stuck on an objection", and what to call them.
// CM1D has one stage per objection; CM2D's closest are "Thinking" and "No Reply".
function bucketFor(stageName: string): string | null {
  const n = stageName.toLowerCase()
  const m = stageName.match(/^objection:\s*(.+)$/i)
  if (m) return m[1].trim()
  if (n.startsWith('no reply')) return 'No reply'
  if (n.startsWith('thinking')) return 'Thinking / decision pending'
  return null
}

const DAY = 86_400_000
const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / DAY)) : 0)
const wa = (phone: string | null) => (phone ? `https://wa.me/${phone.replace(/\D/g, '')}` : null)

export default async function Admin() {
  if (!GHL_KEY()) {
    return (
      <>
        <h1 className="ph">Sales Admin 🎯</h1>
        <p className="cap">Your objection tracker for CM1D + CM2D Hot Leads.</p>
        <div className="empty">
          Not connected to GoHighLevel yet — add <code>GHL_API_KEY</code> to <code>.env</code> and to Vercel, then refresh.
        </div>
      </>
    )
  }

  let pipelines: Pipeline[] = []
  let leads: Lead[] = []
  let error: string | null = null
  try {
    pipelines = await getPipelines()
    leads = (await Promise.all(pipelines.map(p => getMyLeads(p.id)))).flat()
  } catch (e) {
    console.error('[admin] GHL load failed', e)
    error = 'Could not reach GoHighLevel. Check the GHL_API_KEY and its scopes, then refresh.'
  }

  const stageById = new Map(pipelines.flatMap(p => p.stages.map(s => [s.id, { ...s, pipe: p }] as const)))
  const open = leads.filter(l => l.status === 'open')

  // Stuck leads = open leads sitting in an objection-type stage.
  const stuck = open
    .map(l => {
      const st = stageById.get(l.stageId)
      const bucket = st ? bucketFor(st.name) : null
      return bucket && st ? { ...l, bucket, stageName: st.name, pipe: st.pipe, days: daysSince(l.stageSince) } : null
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.days - a.days)

  const buckets = new Map<string, { count: number; value: number }>()
  for (const s of stuck) {
    const b = buckets.get(s.bucket) ?? { count: 0, value: 0 }
    b.count++; b.value += s.value
    buckets.set(s.bucket, b)
  }
  const bucketRows = [...buckets.entries()].sort((a, b) => b[1].count - a[1].count)
  const maxCount = Math.max(1, ...bucketRows.map(([, b]) => b.count))
  const atStake = stuck.reduce((s, l) => s + l.value, 0)
  const oldest = stuck[0]?.days ?? 0
  const loc = LOCATION_ID()

  return (
    <>
      <h1 className="ph">Sales Admin 🎯</h1>
      <p className="cap">Your objection tracker — only your leads in CM1D + CM2D Hot Leads, live from GoHighLevel.</p>

      {error ? <div className="empty">{error}</div> : (
        <>
          <div className="grid">
            <Stat label="My open leads" value={open.length} />
            <Stat label="🙋 Stuck on an objection" value={stuck.length} yes={stuck.length > 0} />
            <Stat label="RM at stake" value={rm(atStake)} />
            <Stat label="Oldest stuck" value={stuck.length ? `${oldest} days` : '—'} />
          </div>

          <h2 className="sh">Objections</h2>
          {bucketRows.length === 0 ? (
            <div className="empty">No leads stuck on an objection right now. 🎉</div>
          ) : (
            <div className="obj-list">
              {bucketRows.map(([name, b]) => (
                <a key={name} className="obj-row" href={`#${encodeURIComponent(name)}`}>
                  <span className="obj-name">{name}</span>
                  <span className="obj-bar"><span style={{ width: `${(b.count / maxCount) * 100}%` }} /></span>
                  <span className="obj-n">{b.count}</span>
                  <span className="obj-v">{rm(b.value)}</span>
                </a>
              ))}
            </div>
          )}

          {bucketRows.map(([name]) => (
            <section key={name} id={encodeURIComponent(name)}>
              <h2 className="sh">{name} <span className="dim">· who to chase, oldest first</span></h2>
              <table className="tbl">
                <thead>
                  <tr><th>Lead</th><th>Pipeline</th><th>Stuck</th><th>Value</th><th>Contact</th><th>Move to</th></tr>
                </thead>
                <tbody>
                  {stuck.filter(s => s.bucket === name).map(s => (
                    <tr key={s.id}>
                      <td data-label="Lead">
                        {s.contactId ? (
                          <a href={`https://app.gohighlevel.com/v2/location/${loc}/contacts/detail/${s.contactId}`} target="_blank" rel="noreferrer">{s.name}</a>
                        ) : s.name}
                        {s.source ? <div className="dim sm">{s.source}</div> : null}
                      </td>
                      <td data-label="Pipeline"><span className="pill">{s.pipe.short}</span></td>
                      <td data-label="Stuck"><span className={`pill ${s.days >= 7 ? 'overdue' : s.days >= 3 ? 'pending' : 'open'}`}>{s.days}d</span></td>
                      <td data-label="Value">{rm(s.value)}</td>
                      <td data-label="Contact">
                        {wa(s.phone) ? <a href={wa(s.phone)!} target="_blank" rel="noreferrer">WhatsApp</a> : '—'}
                      </td>
                      <td data-label="Move to"><MoveLead id={s.id} current={s.stageId} stages={s.pipe.stages} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}

          <h2 className="sh">All my leads by stage</h2>
          <div className="stage-cols">
            {pipelines.map(p => (
              <div key={p.id} className="stage-card">
                <p className="stage-title">{p.name}</p>
                {p.stages.map(s => {
                  const n = leads.filter(l => l.stageId === s.id).length
                  return (
                    <div key={s.id} className={`stage-row${bucketFor(s.name) ? ' is-obj' : ''}${n ? '' : ' zero'}`}>
                      <span>{s.name}</span><span>{n}</span>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}
