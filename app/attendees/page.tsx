import { listAttendees } from '@/lib/attendees'
import Stat from '@/app/_components/Stat'
import { getRecords } from '@/lib/records'
import { ASK_TEMPLATE, ASK_TAG, type Person } from '@/lib/extras'
import { scanOrders, checkExtraReplies, askViaGhl, setExtraStatus } from './actions'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Attendees = the Google Sheet (the database), read live through its Apps Script
// web app. EventOps Entry (Telegram) adds rows; Attendee Collector chases the
// paid leads who aren't on it yet.
export default async function Attendees({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams
  const [res, all] = await Promise.all([listAttendees(), getRecords()])
  const extras = all.filter(r => r.category === 'extra')
  const pending = extras.filter(r => r.status !== 'Complete')
  const completed = extras.filter(r => r.status === 'Complete')
  const doneCount = completed.length
  const rows = [...res.rows].reverse()
  const events = new Map<string, number>()
  for (const a of res.rows) events.set(a.event || '—', (events.get(a.event || '—') || 0) + 1)
  const companies = new Set(res.rows.map(a => (a.company || '').trim().toLowerCase()).filter(Boolean)).size

  return (
    <>
      <h1 className="ph">Attendees 🎟️</h1>
      <p className="cap">Who&apos;s coming — live from your attendee Google Sheet. Paste details to the bot (or /eventops_entry) to add people.</p>


      {msg ? <div className="banner">{msg}</div> : null}

      <h3 style={{ margin: '18px 0 6px' }}>Extra attendees — buyers with 2+ tickets</h3>
      <p className="cap">Found from your GHL orders. Ask each buyer for the other attendees&apos; details; when they reply, the details show here. Tap Complete after you&apos;ve updated the list in your event-ops sheet.</p>
      <form className="btnrow" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <button className="btn sm" formAction={scanOrders} type="submit">🔎 Scan GHL orders</button>
        <button className="btn sm ghost" formAction={checkExtraReplies} type="submit">💬 Check for replies</button>
      </form>
      <details style={{ marginBottom: 12 }}>
        <summary className="cap" style={{ cursor: 'pointer' }}>Message template + how to send it automatically in GHL</summary>
        <pre style={{ whiteSpace: 'pre-wrap', background: 'var(--paper-2)', padding: 12, borderRadius: 10, fontSize: 13 }}>{ASK_TEMPLATE}</pre>
        <ol style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
          <li>In GHL → Automation → Workflows → new workflow.</li>
          <li>Trigger: <b>Contact Tag</b> → tag added → <code>{ASK_TAG}</code>.</li>
          <li>Action: <b>Send WhatsApp</b> (or SMS/Email) with the message above. Outside the 24-hour window WhatsApp needs an approved template with the same text.</li>
          <li>Then tap <b>Ask in GHL</b> on a buyer below — it adds the tag and the workflow sends the message.</li>
        </ol>
      </details>

      {pending.length === 0 ? (
        <div className="empty">{extras.length === 0 ? 'Nothing yet — tap “Scan GHL orders”.' : 'All done ✅'}</div>
      ) : (
        pending.map(r => {
          const people: Person[] = r.meta?.people ?? []
          return (
            <div key={r.id} className="card" style={{ padding: 12, marginBottom: 8 }}>
              <strong>{r.title}</strong> · {r.meta?.tickets} tickets{r.meta?.orders > 1 ? ` (${r.meta.orders} orders)` : ''}{' '}
              <span className={`pill ${r.status === 'Replied' ? 'paid' : r.status === 'Asked' ? 'pending' : 'new'}`}>{r.status}</span>
              <br /><small>{[r.meta?.phone, r.meta?.email].filter(Boolean).join(' · ')} · {r.meta?.event}</small>
              {people.length > 0 && (
                <table className="tbl" style={{ margin: '8px 0' }}>
                  <thead><tr><th>Name</th><th>Phone</th><th>Email</th></tr></thead>
                  <tbody>{people.map((p, i) => <tr key={i}><td data-label="Name">{p.name || '—'}</td><td data-label="Phone">{p.phone || '—'}</td><td data-label="Email">{p.email || '—'}</td></tr>)}</tbody>
                </table>
              )}
              {r.status === 'Replied' && people.length === 0 && r.meta?.reply_text ? <p style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{r.meta.reply_text}</p> : null}
              <div className="btnrow" style={{ flexWrap: 'wrap', marginTop: 6 }}>
                {r.status === 'To ask' && <form action={askViaGhl}><input type="hidden" name="id" value={r.id} /><button className="btn sm" type="submit">Ask in GHL</button></form>}
                {r.status === 'To ask' && <form action={setExtraStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="Asked" /><button className="btn sm ghost" type="submit">I already asked</button></form>}
                <form action={setExtraStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="Complete" /><button className="btn sm" type="submit">✓ Complete</button></form>
              </div>
            </div>
          )
        })
      )}

      <h4 style={{ margin: '16px 0 6px' }}>Completed ({doneCount})</h4>
      {completed.length === 0 ? (
        <div className="empty">Nothing completed yet.</div>
      ) : (
        <table className="tbl">
          <thead><tr><th>Buyer</th><th>Tickets</th><th>Other attendees</th><th></th></tr></thead>
          <tbody>
            {completed.map(r => (
              <tr key={r.id}>
                <td data-label="Buyer">{r.title}</td>
                <td data-label="Tickets">{r.meta?.tickets}</td>
                <td data-label="Other attendees">{((r.meta?.people ?? []) as Person[]).map(p => p.name).filter(Boolean).join(', ') || '—'}</td>
                <td>
                  <form action={setExtraStatus}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="Replied" />
                    <button className="btn sm ghost" type="submit">Reopen</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 style={{ margin: '22px 0 6px' }}>Attendee list</h3>
      {!res.ok ? (
        <div className="banner warn">⚠️ {res.error}</div>
      ) : (
        <>
          <div className="grid">
            <Stat label="Attendees" value={res.rows.length} />
            {[...events].map(([e, n]) => (
              <Stat key={e} label={e} value={n} />
            ))}
            <Stat label="Companies" value={companies} />
          </div>
          {rows.length === 0 ? (
            <div className="empty">No attendees yet. When buyers send their details, paste them to the bot and tap ✅.</div>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Company</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Event</th>
                  <th>Bought by</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a, i) => (
                  <tr key={i}>
                    <td data-label="Name">{a.name}</td>
                    <td data-label="Company">{a.company || '—'}</td>
                    <td data-label="Phone">{a.phone || '—'}</td>
                    <td data-label="Email">{a.email || '—'}</td>
                    <td data-label="Event">{a.event || '—'}</td>
                    <td data-label="Bought by">{a.lead || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </>
  )
}
