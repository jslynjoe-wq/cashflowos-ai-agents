import { getRecords, m } from '@/lib/records'
import { searchContacts, GHL_KEY, type ContactHit } from '@/lib/ghl'
import ShotBadge from '@/app/_components/ShotBadge'
import { shotNotes } from '@/lib/shots'
import Stat from '@/app/_components/Stat'
import { addInquiry, updateInquiry, removeInquiry } from './actions'

export const dynamic = 'force-dynamic'

const STATUSES = ['New', 'Offered', 'Quoted', 'Booked', 'Lost']
const COURSES = ['In-house weekday class', 'CM1D (1-day workshop)', 'CM2D', 'CashFlowOS', 'Other']
const ERR: Record<string, string> = {
  name: 'Please enter a name.',
  dup: 'That contact is already on the list.',
  db: 'Could not save — check the database connection.',
}

// In-house training inquiries (weekday class). You add them here — from a GHL
// contact search or typed in — then go through the list and offer a course.
export default async function Training({ searchParams }: { searchParams: Promise<{ q?: string; err?: string }> }) {
  const { q = '', err } = await searchParams
  const everything = await getRecords()
  const notes = shotNotes(everything)
  const rows = everything.filter(r => r.category === 'training')
  const onList = new Set(rows.map(r => r.external_id))

  let hits: ContactHit[] = []
  let searchErr = ''
  if (q.trim()) {
    if (!GHL_KEY()) searchErr = 'GHL_API_KEY is not set.'
    else {
      try { hits = await searchContacts(q) } catch (e: any) { searchErr = String(e?.message || e) }
    }
  }

  const count = (s: string) => rows.filter(r => r.status === s).length
  const open = rows.filter(r => !['Booked', 'Lost'].includes(r.status)).length

  return (
    <>
      <h1 className="ph">In-house Training 🏫</h1>
      <p className="cap">Companies asking for in-house / weekday classes. Add them here, then work down the list and offer a course.</p>

      {err && ERR[err] ? <div className="banner warn">⚠️ {ERR[err]}</div> : null}

      <div className="grid">
        <Stat label="To follow up" value={open} />
        <Stat label="Offered" value={count('Offered')} />
        <Stat label="Quoted" value={count('Quoted')} />
        <Stat label="Booked" value={count('Booked')} />
      </div>

      <h3 style={{ margin: '18px 0 6px' }}>Add an inquiry</h3>
      <form method="get" className="btnrow" style={{ marginBottom: 10 }}>
        <input className="login-input" name="q" defaultValue={q} placeholder="Search GHL contacts by name, phone, email or company" />
        <button className="btn ghost" type="submit">Search GHL</button>
      </form>
      {searchErr ? <div className="banner warn">⚠️ {searchErr}</div> : null}
      {q.trim() && !searchErr && hits.length === 0 ? <p className="cap">No GHL contacts found for “{q}”. Add them by hand below.</p> : null}
      {hits.length > 0 ? (
        <table className="tbl" style={{ marginBottom: 14 }}>
          <tbody>
            {hits.map(h => (
              <tr key={h.id}>
                <td data-label="Contact">{h.name}{h.company ? ` · ${h.company}` : ''}<br /><small>{h.phone || h.email || ''}</small></td>
                <td>
                  {onList.has(`training:${h.id}`) ? (
                    <span className="pill done">on list</span>
                  ) : (
                    <form action={addInquiry}>
                      <input type="hidden" name="contact_id" value={h.id} />
                      <input type="hidden" name="name" value={h.name} />
                      <input type="hidden" name="phone" value={h.phone ?? ''} />
                      <input type="hidden" name="email" value={h.email ?? ''} />
                      <input type="hidden" name="company" value={h.company ?? ''} />
                      <button className="btn sm" type="submit">Add to list</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <details style={{ marginBottom: 18 }}>
        <summary className="cap" style={{ cursor: 'pointer' }}>Or type one in</summary>
        <form action={addInquiry} style={{ display: 'grid', gap: 8, maxWidth: 520, marginTop: 8 }}>
          <input className="login-input" name="name" placeholder="Contact name *" required />
          <input className="login-input" name="company" placeholder="Company" />
          <input className="login-input" name="phone" placeholder="Phone" />
          <input className="login-input" name="headcount" placeholder="How many people?" />
          <input className="login-input" name="weekday" placeholder="Preferred weekday(s)" />
          <input className="login-input" name="notes" placeholder="Notes" />
          <button className="btn" type="submit">Add</button>
        </form>
      </details>

      <h3 style={{ margin: '0 0 6px' }}>The list ({rows.filter(r => !['Booked', 'Lost'].includes(r.status)).length})</h3>
      {rows.filter(r => !['Booked', 'Lost'].includes(r.status)).length === 0 ? (
        <div className="empty">No inquiries yet. Search a GHL contact above and tap “Add to list”.</div>
      ) : (
        rows.filter(r => !['Booked', 'Lost'].includes(r.status)).map(r => (
          <form key={r.id} action={updateInquiry} className="card" style={{ marginBottom: 10, padding: 12 }}>
            <input type="hidden" name="id" value={r.id} />
            <strong>{r.title}</strong>
            {m(r, 'company') !== '—' ? ` · ${m(r, 'company')}` : ''}{' '}
            <span className={`pill ${r.status.toLowerCase()}`}>{r.status}</span>
            <br />
            <small>{[m(r, 'phone'), m(r, 'email')].filter(x => x !== '—').join(' · ')}</small>
            <ShotBadge note={r.meta?.contact_id ? notes.get(r.meta.contact_id) : undefined} />
            <div style={{ display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', margin: '8px 0' }}>
              <select className="login-input" name="status" defaultValue={r.status}>
                {STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
              <input className="login-input" name="offered" list="courses" defaultValue={r.meta.offered ?? ''} placeholder="Course offered" />
              <input className="login-input" name="weekday" defaultValue={r.meta.weekday ?? ''} placeholder="Weekday(s)" />
              <input className="login-input" name="headcount" defaultValue={r.meta.headcount ?? ''} placeholder="Headcount" />
              <input className="login-input" name="notes" defaultValue={r.notes ?? ''} placeholder="Notes" />
            </div>
            <div className="btnrow">
              <button className="btn sm" type="submit">Save</button>
              <button className="btn sm danger" type="submit" formAction={removeInquiry}>Remove</button>
            </div>
          </form>
        ))
      )}
      <h3 style={{ margin: '22px 0 6px' }}>Completed ({rows.filter(r => ['Booked', 'Lost'].includes(r.status)).length})</h3>
      {rows.filter(r => ['Booked', 'Lost'].includes(r.status)).length === 0 ? (
        <div className="empty">Nothing completed yet. Set an inquiry to Booked or Lost and Save.</div>
      ) : (
        <table className="tbl">
          <thead><tr><th>Contact</th><th>Result</th><th>Course</th><th></th></tr></thead>
          <tbody>
            {rows.filter(r => ['Booked', 'Lost'].includes(r.status)).map(r => (
              <tr key={r.id}>
                <td data-label="Contact">{r.title}{m(r, 'company') !== '—' ? ` · ${m(r, 'company')}` : ''}</td>
                <td data-label="Result"><span className={`pill ${r.status === 'Booked' ? 'won' : 'lost'}`}>{r.status}</span></td>
                <td data-label="Course">{String(m(r, 'offered'))}</td>
                <td>
                  <form action={updateInquiry}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="New" />
                    <input type="hidden" name="offered" value={r.meta.offered ?? ''} /><input type="hidden" name="weekday" value={r.meta.weekday ?? ''} />
                    <input type="hidden" name="headcount" value={r.meta.headcount ?? ''} /><input type="hidden" name="notes" value={r.notes ?? ''} />
                    <button className="btn sm ghost" type="submit">Reopen</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <datalist id="courses">{COURSES.map(c => <option key={c} value={c} />)}</datalist>
    </>
  )
}
