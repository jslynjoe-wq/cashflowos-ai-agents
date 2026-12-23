// The content calendar (week or month) + a list of what's in view. Add a post,
// pick its channel (WhatsApp Community, Instagram…), and for WhatsApp posts get
// a one-tap "Open in WhatsApp" with the caption already typed.
import Link from 'next/link'
import { getRecords, m } from '@/lib/records'
import Stat from '@/app/_components/Stat'
import PostShare from '@/app/_components/PostShare'
import { getPostLibrary, fillPost, workshopDate, type Post } from '@/lib/workshop'
import { addPost, setPostStatus, removePost } from './actions'

export const dynamic = 'force-dynamic'

const PLATFORMS = ['WhatsApp Community', 'Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'Other']
const cls = (p: string) => {
  const x = p.toLowerCase()
  return x.includes('whatsapp') ? 'wa' : x.includes('insta') ? 'ig' : x.includes('face') ? 'fb' : x.includes('linked') ? 'li' : x.includes('tik') ? 'tt' : ''
}
const iso = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)
const monday = (d: Date) => addDays(d, -((d.getUTCDay() + 6) % 7))
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default async function Content({ searchParams }: { searchParams: Promise<{ view?: string; d?: string; err?: string }> }) {
  const sp = await searchParams
  const todayStr = iso(new Date(Date.now() + 8 * 3_600_000)) // Malaysia date
  const view = sp.view === 'month' ? 'month' : 'week'
  const anchor = new Date((/^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? '') ? sp.d! : todayStr) + 'T00:00:00Z')

  let start: Date, days: number, title: string, prev: Date, next: Date
  if (view === 'week') {
    start = monday(anchor); days = 7
    prev = addDays(start, -7); next = addDays(start, 7)
    title = `${start.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', timeZone: 'UTC' })} – ${addDays(start, 6).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`
  } else {
    const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1))
    start = monday(first)
    const last = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0))
    days = Math.ceil(((monday(last).getTime() - start.getTime()) / 86_400_000 + 7) / 7) * 7
    prev = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - 1, 1))
    next = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 1))
    title = anchor.toLocaleDateString('en-MY', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  }
  const href = (d: Date, v = view) => `/content?view=${v}&d=${iso(d)}`

  const rows = (await getRecords()).filter(r => r.category === 'content')
  const byDay = new Map<string, typeof rows>()
  for (const r of rows) if (r.due_date) byDay.set(r.due_date, [...(byDay.get(r.due_date) ?? []), r])
  const cells = Array.from({ length: days }, (_, i) => addDays(start, i))
  const inView = rows
    .filter(r => r.status !== 'posted' && r.due_date && r.due_date >= iso(cells[0]) && r.due_date <= iso(cells[cells.length - 1]))
    .sort((a, b) => ((a.due_date ?? '') + (a.meta?.time ?? '') < (b.due_date ?? '') + (b.meta?.time ?? '') ? -1 : 1))
  // Post-library posts (titles start with "#15 …"): the caption is the library template with the
  // [PLACEHOLDERS] filled in, plus the video link. Falls back to the note if the sheet can't be read.
  let lib: { posts: Post[]; fields: Record<string, string> } | null = null
  let libErr = false
  if (inView.some(r => /^#\d+/.test(r.title) || r.meta?.post_no)) {
    try { lib = await getPostLibrary() } catch { libErr = true }
  }
  const wDate = lib ? await workshopDate() : ''
  const postOf = (r: (typeof rows)[number]) => {
    const no = Number(r.meta?.post_no) || Number(r.title.match(/^#(\d+)/)?.[1])
    return lib && no ? lib.posts.find(p => p.no === no) : undefined
  }
  const count = (s: string) => rows.filter(r => (r.status || '').toLowerCase() === s).length

  return (
    <>
      <h1 className="ph">Content 📣</h1>
      <p className="cap">Your posting calendar. WhatsApp community posts get a one-tap “Open in WhatsApp” with the caption ready to send.</p>

      <div className="grid">
        <Stat label="Drafts" value={count('draft')} />
        <Stat label="Scheduled" value={count('scheduled')} />
        <Stat label="Posted" value={count('posted')} />
      </div>

      <div className="calnav">
        <Link className="btn sm ghost" href={href(prev)}>‹</Link>
        <Link className="btn sm ghost" href={href(new Date(todayStr + 'T00:00:00Z'))}>Today</Link>
        <Link className="btn sm ghost" href={href(next)}>›</Link>
        <h3>{title}</h3>
        <Link className={`btn sm ${view === 'week' ? '' : 'ghost'}`} href={href(anchor, 'week')}>Week</Link>
        <Link className={`btn sm ${view === 'month' ? '' : 'ghost'}`} href={href(anchor, 'month')}>Month</Link>
      </div>

      <div className={`cal ${view}`}>
        {DOW.map(d => <div className="dh" key={d}>{d}</div>)}
        {cells.map(d => {
          const k = iso(d)
          const out = view === 'month' && d.getUTCMonth() !== anchor.getUTCMonth()
          return (
            <div key={k} className={`dc${out ? ' out' : ''}${k === todayStr ? ' today' : ''}`}>
              <span className="dn">{d.getUTCDate()}</span>
              {(byDay.get(k) ?? []).map(r => (
                <span key={r.id} className={`ev ${cls(String(m(r, 'platform')))}${r.status === 'posted' ? ' done' : ''}`} title={r.title}>
                  {r.meta?.time ? `${r.meta.time} ` : ''}{r.title}
                </span>
              ))}
            </div>
          )
        })}
      </div>

      <h3 style={{ margin: '0 0 6px' }}>In this {view} ({inView.length})</h3>
      {inView.length === 0 ? (
        <div className="empty">Nothing planned in this {view}. Add a post below.</div>
      ) : (
        inView.map(r => {
          const platform = String(m(r, 'platform'))
          const post = postOf(r)
          const filled = post ? fillPost(post.template, lib!.fields, todayStr, wDate) : null
          const caption = filled?.text || r.notes || ''
          return (
            <div key={r.id} className="card" style={{ padding: 12, marginBottom: 8 }}>
              <strong>{r.title}</strong> <span className={`pill ${(r.status || '').toLowerCase()}`}>{r.status}</span>{' '}
              <small>{r.due_date}{r.meta?.time ? ` ${r.meta.time}` : ''} · {platform}</small>
              {caption ? <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0', fontSize: 13 }}>{caption}</p> : null}
              {post?.videoUrl ? <p style={{ margin: '4px 0', fontSize: 13 }}>🎬 <a href={post.videoUrl} target="_blank" rel="noreferrer">{post.video || 'Video'}</a></p> : post?.video ? <p style={{ margin: '4px 0', fontSize: 13 }}>🎬 {post.video} <small>(no link in the Post Library)</small></p> : null}
              {filled?.missing.length ? <p style={{ margin: '4px 0', fontSize: 12, color: 'var(--clay-deep)' }}>⚠️ Still to fill in the sheet: {filled.missing.join(', ')}</p> : null}
              {libErr && /^#\d+/.test(r.title) ? <p style={{ margin: '4px 0', fontSize: 12, color: 'var(--clay-deep)' }}>⚠️ Couldn’t read the Post Library sheet — showing the saved note only.</p> : null}
              <div className="btnrow" style={{ flexWrap: 'wrap' }}>
                {caption && cls(platform) === 'wa' && <PostShare caption={caption} videoUrl={post?.videoUrl} />}
                {r.status !== 'posted' && (
                  <form action={setPostStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="posted" /><button className="btn sm ghost" type="submit">Mark posted</button></form>
                )}
                <form action={removePost}><input type="hidden" name="id" value={r.id} /><button className="btn sm danger" type="submit">Delete</button></form>
              </div>
            </div>
          )
        })
      )}

      <h3 style={{ margin: '18px 0 6px' }}>Completed ({rows.filter(r => r.status === 'posted').length})</h3>
      {rows.filter(r => r.status === 'posted').length === 0 ? (
        <div className="empty">Nothing posted yet.</div>
      ) : (
        <table className="tbl">
          <thead><tr><th>Post</th><th>Channel</th><th>Date</th><th></th></tr></thead>
          <tbody>
            {rows.filter(r => r.status === 'posted').sort((a, b) => ((a.due_date ?? '') < (b.due_date ?? '') ? 1 : -1)).slice(0, 50).map(r => (
              <tr key={r.id}>
                <td data-label="Post">{r.title}</td>
                <td data-label="Channel">{String(m(r, 'platform'))}</td>
                <td data-label="Date">{r.due_date ?? '—'}</td>
                <td>
                  <form action={setPostStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="scheduled" /><button className="btn sm ghost" type="submit">Reopen</button></form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 style={{ margin: '18px 0 6px' }}>Add a post</h3>
      {sp.err ? <div className="banner warn">⚠️ Add a title and a date.</div> : null}
      <form action={addPost} style={{ display: 'grid', gap: 8, maxWidth: 560, marginBottom: 24 }}>
        <input className="login-input" name="title" placeholder="Title *" required />
        <textarea className="login-input" name="caption" rows={4} placeholder="Caption / message to post" />
        <div className="btnrow" style={{ flexWrap: 'wrap' }}>
          <input className="login-input" type="date" name="date" defaultValue={todayStr} required style={{ flex: 1 }} />
          <input className="login-input" type="time" name="time" defaultValue="13:00" style={{ flex: 1 }} />
        </div>
        <select className="login-input" name="platform" defaultValue="WhatsApp Community">
          {PLATFORMS.map(p => <option key={p}>{p}</option>)}
        </select>
        <button className="btn" type="submit">Add to calendar</button>
      </form>
    </>
  )
}
