import { getRecords } from '@/lib/records'
import { DATE_TEMPLATE } from '@/lib/datechg'
import ShotBadge from '@/app/_components/ShotBadge'
import { shotNotes, noteOf } from '@/lib/shots'
import Stat from '@/app/_components/Stat'
import OpenInGhl from '@/app/_components/OpenInGhl'
import { matchToGhl, noteToGhl } from '@/app/ghl-actions'
import { scanDates, checkDates, addDateChange, updateDateChange } from './actions'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const LOCATION = process.env.GHL_LOCATION_ID?.trim() || 'CPj3hFQUoD6vi8H3KFET'

const ago = (iso?: string) => {
  const d = iso ? Math.floor((Date.now() - Date.parse(iso)) / 86_400_000) : null
  return d == null ? '' : d === 0 ? 'today' : `${d}d ago`
}

// People who want to move to another date (reschedule / postpone / transfer / can't make it).
export default async function DateChanges({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams
  const everything = await getRecords()
  const notes = shotNotes(everything)
  const all = everything.filter(r => r.category === 'datechg')
  const open = all.filter(r => r.status !== 'Done')
  const done = all.filter(r => r.status === 'Done')

  return (
    <>
      <h1 className="ph">Date Changes 📅</h1>
      <p className="cap">People asking to move to another date, from paid students in your GHL chats (last 30 days) or typed in by you.</p>
      {msg ? <div className="banner">{msg}</div> : null}

      <div className="grid">
        <Stat label="To do" value={open.filter(r => r.status === 'To do').length} />
        <Stat label="Waiting for their date" value={open.filter(r => r.status === 'Asked').length} />
        <Stat label="Completed" value={done.length} />
      </div>

      <form className="btnrow" style={{ flexWrap: 'wrap', margin: '12px 0' }}>
        <button className="btn sm" formAction={scanDates} type="submit">🔎 Scan GHL chats</button>
        <button className="btn sm ghost" formAction={checkDates} type="submit">💬 Check for replies</button>
      </form>

      <details style={{ marginBottom: 12 }}>
        <summary className="cap" style={{ cursor: 'pointer' }}>Add one by hand · message template</summary>
        <form action={addDateChange} style={{ display: 'grid', gap: 8, maxWidth: 480, margin: '8px 0' }}>
          <input className="login-input" name="name" placeholder="Name *" required />
          <input className="login-input" name="phone" placeholder="Phone" />
          <input className="login-input" name="note" placeholder="What they asked" />
          <button className="btn sm" type="submit">Add request</button>
        </form>
        <pre style={{ whiteSpace: 'pre-wrap', background: 'var(--paper-2)', padding: 12, borderRadius: 10, fontSize: 13 }}>{DATE_TEMPLATE}</pre>
        <p className="cap">Open the contact in GHL, paste this message into the chat, then tap “I asked”.</p>
      </details>

      {open.length === 0 ? (
        <div className="empty">{all.length === 0 ? 'Nothing yet — tap “Scan GHL chats”.' : 'No open requests ✅'}</div>
      ) : (
        open.map(r => (
          <div key={r.id} className="card" style={{ padding: 12, marginBottom: 8 }}>
            <strong>{r.title}</strong> <span className={`pill ${r.status === 'Asked' ? 'pending' : 'new'}`}>{r.status}</span>
            <br /><small>{[r.meta?.phone, r.meta?.email].filter(Boolean).join(' · ')} · asked {ago(r.meta?.requested_at)}</small>
            <ShotBadge note={noteOf(notes, r.meta, r.title)} />
            {r.meta?.snippet ? <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0', fontSize: 13, color: 'var(--ink-soft)' }}>“{r.meta.snippet}”</p> : null}
            {r.meta?.reply_text ? (
              <div style={{ background: 'var(--paper-2)', padding: 10, borderRadius: 10, margin: '6px 0' }}>
                <small>Their reply:</small>
                <p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0', fontSize: 13 }}>{r.meta.reply_text}</p>
              </div>
            ) : null}
            <form action={updateDateChange} style={{ display: 'grid', gap: 6, marginTop: 6 }}>
              <input type="hidden" name="id" value={r.id} />
              <input className="login-input" name="new_date" defaultValue={r.meta?.new_date ?? ''} placeholder="Moved to (e.g. 14 Feb 2027)" />
              <div className="btnrow" style={{ flexWrap: 'wrap' }}>
                <button className="btn sm ghost" name="status" value={r.status} type="submit">Save</button>
                {r.status === 'To do' && <button className="btn sm ghost" name="status" value="Asked" type="submit">I asked</button>}
                <button className="btn sm" name="status" value="Done" type="submit">✓ Done</button>
              </div>
            </form>
            <div className="btnrow" style={{ flexWrap: 'wrap', marginTop: 6 }}>
              <OpenInGhl contactId={r.meta?.contact_id} message={DATE_TEMPLATE} location={LOCATION} />
            </div>
            <div className="btnrow" style={{ flexWrap: 'wrap', marginTop: 6 }}>
              {!r.meta?.contact_id && (r.meta?.phone || /\d{8}/.test(r.title.replace(/\D/g, ''))) ? (
                <form action={matchToGhl}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="path" value="/date-changes" /><button className="btn sm" type="submit">Match to GHL name</button></form>
              ) : null}
              {r.meta?.contact_id ? (
                <form action={noteToGhl}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="path" value="/date-changes" /><button className="btn sm ghost" type="submit">{r.meta?.ghl_noted_at ? '📝 Noted in GHL ✓' : '📝 Note in GHL'}</button></form>
              ) : null}
            </div>
          </div>
        ))
      )}

      <h3 style={{ margin: '22px 0 6px' }}>Completed ({done.length})</h3>
      {done.length === 0 ? (
        <div className="empty">Nothing completed yet.</div>
      ) : (
        <table className="tbl">
          <thead><tr><th>Contact</th><th>Moved to</th><th></th></tr></thead>
          <tbody>
            {done.map(r => (
              <tr key={r.id}>
                <td data-label="Contact">{r.title}</td>
                <td data-label="Moved to">{r.meta?.new_date || '—'}</td>
                <td>
                  <form action={updateDateChange}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="To do" />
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
