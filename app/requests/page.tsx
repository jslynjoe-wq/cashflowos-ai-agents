import { getRecords } from '@/lib/records'
import { BILLING_TEMPLATE } from '@/lib/docreq'
import ShotBadge from '@/app/_components/ShotBadge'
import { shotNotes, noteOf } from '@/lib/shots'
import Stat from '@/app/_components/Stat'
import OpenInGhl from '@/app/_components/OpenInGhl'
import { matchToGhl, noteToGhl } from '@/app/ghl-actions'
import { scanDocRequests, checkDocReplies, setDocStatus } from './actions'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const LOCATION = process.env.GHL_LOCATION_ID?.trim() || 'CPj3hFQUoD6vi8H3KFET'

const ago = (iso?: string) => {
  const d = iso ? Math.floor((Date.now() - Date.parse(iso)) / 86_400_000) : null
  return d == null ? '' : d === 0 ? 'today' : `${d}d ago`
}

// People asking for an invoice, receipt or quotation. Scan finds them in your GHL
// chats; "Open in GHL" takes you to the chat to ask for billing details; you issue the document,
// then tap Done.
export default async function Requests({ searchParams }: { searchParams: Promise<{ msg?: string; type?: string }> }) {
  const { msg, type } = await searchParams
  const everything = await getRecords()
  const notes = shotNotes(everything)
  const all = everything.filter(r => r.category === 'docreq')
  const open = all.filter(r => r.status !== 'Done')
  const done = all.filter(r => r.status === 'Done')
  const shown = type ? open.filter(r => r.meta?.type === type) : open
  const count = (t: string) => open.filter(r => r.meta?.type === t).length

  return (
    <>
      <h1 className="ph">Doc Requests 🧾</h1>
      <p className="cap">Invoice, receipt and quotation requests from paid students in your GHL chats (last 30 days). HRDC claims and invoices are cleared every Monday.</p>
      {msg ? <div className="banner">{msg}</div> : null}

      <div className="grid">
        <Stat label="Invoice" value={count('Invoice')} href="/requests?type=Invoice" />
        <Stat label="Receipt" value={count('Receipt')} href="/requests?type=Receipt" />
        <Stat label="Quotation" value={count('Quotation')} href="/requests?type=Quotation" />
      </div>

      <form className="btnrow" style={{ flexWrap: 'wrap', margin: '12px 0' }}>
        <button className="btn sm" formAction={scanDocRequests} type="submit">🔎 Scan GHL chats</button>
        <button className="btn sm ghost" formAction={checkDocReplies} type="submit">💬 Check for replies</button>
        {type ? <a className="btn sm ghost" href="/requests">Show all</a> : null}
      </form>

      <details style={{ marginBottom: 12 }}>
        <summary className="cap" style={{ cursor: 'pointer' }}>Message template</summary>
        <pre style={{ whiteSpace: 'pre-wrap', background: 'var(--paper-2)', padding: 12, borderRadius: 10, fontSize: 13 }}>{BILLING_TEMPLATE}</pre>
        <p className="cap">Open the contact in GHL, paste this message into the chat, then tap “I asked”.</p>
      </details>

      {shown.length === 0 ? (
        <div className="empty">{all.length === 0 ? 'Nothing yet — tap “Scan GHL chats”.' : 'No open requests ✅'}</div>
      ) : (
        shown.map(r => (
          <div key={r.id} className="card" style={{ padding: 12, marginBottom: 8 }}>
            <strong>{r.title}</strong> · <span className="pill">{r.meta?.type}</span>{' '}
            <span className={`pill ${r.status === 'Asked' ? 'pending' : 'new'}`}>{r.status}</span>
            <br /><small>{[r.meta?.phone, r.meta?.email].filter(Boolean).join(' · ')} · asked {ago(r.meta?.requested_at)}</small>
            <ShotBadge note={noteOf(notes, r.meta, r.title)} />
            {r.meta?.snippet ? <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0', fontSize: 13, color: 'var(--ink-soft)' }}>“{r.meta.snippet}”</p> : null}
            {r.meta?.reply_text ? (
              <div style={{ background: 'var(--paper-2)', padding: 10, borderRadius: 10, margin: '6px 0' }}>
                <small>Their billing details:</small>
                <p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0', fontSize: 13 }}>{r.meta.reply_text}</p>
              </div>
            ) : null}
            <div className="btnrow" style={{ flexWrap: 'wrap', marginTop: 6 }}>
              <OpenInGhl contactId={r.meta?.contact_id} message={BILLING_TEMPLATE} location={LOCATION} />
              {r.status === 'To do' && <form action={setDocStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="Asked" /><button className="btn sm ghost" type="submit">I asked</button></form>}
              <form action={setDocStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="Done" /><button className="btn sm" type="submit">✓ Done</button></form>
            </div>
            <div className="btnrow" style={{ flexWrap: 'wrap', marginTop: 6 }}>
              {!r.meta?.contact_id && (r.meta?.phone || /\d{8}/.test(r.title.replace(/\D/g, ''))) ? (
                <form action={matchToGhl}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="path" value="/requests" /><button className="btn sm" type="submit">Match to GHL name</button></form>
              ) : null}
              {r.meta?.contact_id ? (
                <form action={noteToGhl}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="path" value="/requests" /><button className="btn sm ghost" type="submit">{r.meta?.ghl_noted_at ? '📝 Noted in GHL ✓' : '📝 Note in GHL'}</button></form>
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
          <thead><tr><th>Contact</th><th>Document</th><th></th></tr></thead>
          <tbody>
            {done.map(r => (
              <tr key={r.id}>
                <td data-label="Contact">{r.title}</td>
                <td data-label="Document">{r.meta?.type}</td>
                <td>
                  <form action={setDocStatus}>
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
