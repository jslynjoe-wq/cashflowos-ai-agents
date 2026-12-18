// 👉 This is a normal tab — safe to tweak. It reads the ONE `records` table,
// filters to category==='task', and lists your ops to-dos with overdue ones
// flagged red. Copy this file's shape (see docs/add-a-tab-prompt.md) for new tabs.
import { getRecords, todayISO } from '@/lib/records'
import Empty from '@/app/_components/Empty'
import Stat from '@/app/_components/Stat'
import { setTaskDone } from './actions'

export const dynamic = 'force-dynamic'

// Your ops to-dos. category==='task'. Anything past its due_date and not done is
// flagged as overdue (red). Sorted soonest-due first; undated tasks sink last.
export default async function Tasks() {
  const today = todayISO()
  const all = await getRecords()
  const rows = all
    .filter(r => r.category === 'task')
    .sort((a, b) => ((a.due_date ?? '9999') < (b.due_date ?? '9999') ? -1 : 1))

  const isOverdue = (r: (typeof rows)[number]) =>
    !!r.due_date && r.due_date < today && (r.status || '').toLowerCase() !== 'done'

  const isDone = (r: (typeof rows)[number]) => (r.status || '').toLowerCase() === 'done'
  const openRows = rows.filter(r => !isDone(r))
  const doneRows = rows.filter(isDone)
  const overdue = rows.filter(isOverdue).length
  const open = rows.filter(r => (r.status || '').toLowerCase() !== 'done').length
  const done = rows.filter(r => (r.status || '').toLowerCase() === 'done').length

  return (
    <>
      <h1 className="ph">Tasks ✅</h1>
      <p className="cap">Your ops to-dos, with overdue ones flagged.</p>

      <div className="grid">
        <Stat label="Open" value={open} />
        <Stat label="Overdue" value={overdue} yes={overdue > 0} />
        <Stat label="Done" value={done} />
      </div>

      {openRows.length === 0 ? (
        rows.length === 0 ? <Empty label="tasks" /> : <div className="empty">All tasks done ✅</div>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Task</th>
              <th>Due</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {openRows.map(r => {
              const od = isOverdue(r)
              const status = (r.status || '').toLowerCase()
              return (
                <tr key={r.id}>
                  <td data-label="Task">{r.title}</td>
                  <td data-label="Due" style={od ? { color: 'var(--rust)' } : undefined}>
                    {r.due_date ?? '—'}
                  </td>
                  <td data-label="Status">
                    <span className={`pill ${od ? 'overdue' : status}`}>
                      {od ? 'overdue' : r.status || '—'}
                    </span>
                  </td>
                  <td>
                    <form action={setTaskDone}>
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="done" value="1" />
                      <button className="btn sm" type="submit">✓ Done</button>
                    </form>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      <h3 style={{ margin: '22px 0 6px' }}>Completed ({doneRows.length})</h3>
      {doneRows.length === 0 ? (
        <div className="empty">Nothing completed yet.</div>
      ) : (
        <table className="tbl">
          <thead><tr><th>Task</th><th>Completed</th><th></th></tr></thead>
          <tbody>
            {doneRows.map(r => (
              <tr key={r.id}>
                <td data-label="Task" style={{ textDecoration: 'line-through', opacity: 0.7 }}>{r.title}</td>
                <td data-label="Completed">{r.meta?.completed_at ? String(r.meta.completed_at).slice(0, 10) : r.due_date ?? '—'}</td>
                <td>
                  <form action={setTaskDone}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="done" value="0" />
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
