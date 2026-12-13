import { listAttendees } from '@/lib/attendees'
import Stat from '@/app/_components/Stat'

export const dynamic = 'force-dynamic'

// Attendees = the Google Sheet (the database), read live through its Apps Script
// web app. EventOps Entry (Telegram) adds rows; Attendee Collector chases the
// paid leads who aren't on it yet.
export default async function Attendees() {
  const res = await listAttendees()
  const rows = [...res.rows].reverse()
  const events = new Map<string, number>()
  for (const a of res.rows) events.set(a.event || '—', (events.get(a.event || '—') || 0) + 1)
  const companies = new Set(res.rows.map(a => (a.company || '').trim().toLowerCase()).filter(Boolean)).size

  return (
    <>
      <h1 className="ph">Attendees 🎟️</h1>
      <p className="cap">Who&apos;s coming — live from your attendee Google Sheet. Paste details to the bot (or /eventops_entry) to add people.</p>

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
