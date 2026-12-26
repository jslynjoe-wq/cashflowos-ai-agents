import { getRecords } from '@/lib/records'
import { CATEGORIES, chatWindow } from '@/lib/handover'
import Stat from '@/app/_components/Stat'
import OpenInGhl from '@/app/_components/OpenInGhl'
import ShotBadge from '@/app/_components/ShotBadge'
import { shotNotes, noteOf } from '@/lib/shots'
import { scanChats, setHandoverStatus } from './actions'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const LOCATION = process.env.GHL_LOCATION_ID?.trim() || 'CPj3hFQUoD6vi8H3KFET'

const ago = (ms?: number) => {
  if (!ms) return ''
  const h = Math.floor((Date.now() - ms) / 3_600_000)
  return h < 1 ? 'just now' : h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`
}

// Chats the AI bot handed over to you in GHL: what each customer wants, and whether the chat is still open.
export default async function Handover({ searchParams }: { searchParams: Promise<{ msg?: string; cat?: string; open?: string }> }) {
  const { msg, cat, open: onlyOpen } = await searchParams
  const everything = await getRecords()
  const notes = shotNotes(everything)
  const all = everything.filter(r => r.category === 'handover')
  const todo = all.filter(r => r.status !== 'Done')
  const done = all.filter(r => r.status === 'Done')
  const isOpen = (r: (typeof all)[number]) => chatWindow(r.meta?.last_inbound_wa ?? null).open
  const shown = todo
    .filter(r => !cat || r.meta?.category === cat)
    .filter(r => !onlyOpen || isOpen(r))
    // customer wrote last first, then chats whose window is still open, then newest
    .sort((a, b) => Number(b.meta?.last_direction === 'inbound') - Number(a.meta?.last_direction === 'inbound') || Number(isOpen(b)) - Number(isOpen(a)) || (b.meta?.last_at ?? 0) - (a.meta?.last_at ?? 0))
  const byCat = CATEGORIES.map(c => [c, todo.filter(r => r.meta?.category === c).length] as const).filter(([, n]) => n)

  return (
    <>
      <h1 className="ph">Handover 🤝</h1>
      <p className="cap">Chats the AI bot handed over to you in GHL (last 30 days): what each customer wants, and whether the WhatsApp chat is still open to reply.</p>
      {msg ? <div className="banner">{msg}</div> : null}

      <div className="grid">
        <Stat label="To handle" value={todo.length} href="/handover" />
        <Stat label="Chat still open" value={todo.filter(isOpen).length} href="/handover?open=1" />
        <Stat label="Waiting on you" value={todo.filter(r => r.meta?.last_direction === 'inbound').length} href="/handover" />
      </div>

      <form className="btnrow" style={{ flexWrap: 'wrap', margin: '12px 0' }}>
        <button className="btn sm" formAction={scanChats} type="submit">🔎 Read my assigned chats</button>
        {cat || onlyOpen ? <a className="btn sm ghost" href="/handover">Show all</a> : null}
      </form>

      {byCat.length > 0 && (
        <div className="btnrow" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
          {byCat.map(([c, n]) => <a key={c} className={`btn sm ${cat === c ? '' : 'ghost'}`} href={`/handover?cat=${encodeURIComponent(c)}`}>{c} ({n})</a>)}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="empty">{todo.length ? 'Nothing matches this filter.' : 'Nothing yet — tap “Read my assigned chats”.'}</div>
      ) : (
        shown.map(r => {
          const w = chatWindow(r.meta?.last_inbound_wa ?? null)
          return (
            <div key={r.id} className="card" style={{ padding: 12, marginBottom: 8 }}>
              <strong>{r.title}</strong> <span className="pill">{r.meta?.category ?? 'Other'}</span>{' '}
              <span className={`chat ${w.open ? 'open' : 'none'}`}>{w.open ? '🟢' : '⚪'} {w.label}</span>
              <br /><small>{[r.meta?.phone, r.meta?.email].filter(Boolean).join(' · ')} · last message {ago(r.meta?.last_at)}{r.meta?.last_direction === 'inbound' ? ' · 💬 customer wrote last' : r.meta?.last_direction === 'outbound' ? ' · you/bot wrote last' : ''}</small>
              <ShotBadge note={noteOf(notes, r.meta, r.title)} />
              {r.meta?.wants ? <p style={{ margin: '6px 0 2px', fontSize: 13 }}><b>Wants:</b> {r.meta.wants}</p> : null}
              {r.meta?.needs ? <p style={{ margin: '2px 0 6px', fontSize: 13 }}><b>To do:</b> {r.meta.needs}</p> : null}
              <div className="btnrow" style={{ flexWrap: 'wrap', marginTop: 6 }}>
                <OpenInGhl contactId={r.meta?.contact_id} message="" location={LOCATION} />
                <form action={setHandoverStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="Done" /><button className="btn sm" type="submit">✓ Done</button></form>
              </div>
            </div>
          )
        })
      )}

      <h3 style={{ margin: '18px 0 6px' }}>Completed ({done.length})</h3>
      {done.length === 0 ? <div className="empty">Nothing completed yet.</div> : (
        <table className="tbl">
          <thead><tr><th>Customer</th><th>Category</th><th></th></tr></thead>
          <tbody>
            {done.slice(0, 50).map(r => (
              <tr key={r.id}>
                <td data-label="Customer">{r.title}</td>
                <td data-label="Category">{r.meta?.category ?? '—'}</td>
                <td><form action={setHandoverStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="To do" /><button className="btn sm ghost" type="submit">Reopen</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
