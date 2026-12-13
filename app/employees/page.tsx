import { AGENTS } from '@/agents/registry'
import { TEAM, DEPARTMENTS, LEADER, teamAgent } from '@/agents/team-meta'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { runNow } from './actions'

export const dynamic = 'force-dynamic'

// The AI Team = the Claude Malaysia org chart, live.
//   Level 1: the leader · Level 2: four departments · Level 3: one AI agent per role.
// Each card: what it does, when it runs, how far it may go alone, its last run,
// and a Run-now button (the result arrives in Telegram). Back-office robots below.
type LastRun = { outcome: string | null; when: string }

async function getLastRuns(): Promise<Record<string, LastRun>> {
  if (!supabaseConfigured) return {}
  const { data, error } = await supabase
    .from('agent_runs')
    .select('agent_key, outcome, started_at, finished_at')
    .order('started_at', { ascending: false })
    .limit(500)
  if (error) {
    console.error('[CFO] could not read agent_runs:', error.message)
    return {}
  }
  const latest: Record<string, LastRun> = {}
  for (const r of data ?? []) {
    if (r.agent_key && !latest[r.agent_key]) latest[r.agent_key] = { outcome: r.outcome, when: r.finished_at || r.started_at }
  }
  return latest
}

function outcomeClass(outcome: string | null): string {
  const o = (outcome || '').toLowerCase()
  if (o === 'ok' || o === 'done' || o === 'executed') return 'done'
  if (o === 'failed' || o === 'error') return 'failed'
  if (o === 'escalated') return 'pending'
  return 'open'
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' })

export default async function Employees({ searchParams }: { searchParams: Promise<{ ran?: string; ok?: string }> }) {
  const [lastRuns, sp] = await Promise.all([getLastRuns(), searchParams])
  const ran = sp.ran ? teamAgent(sp.ran) : null

  return (
    <>
      <h1 className="ph">AI Team 🤖</h1>
      <p className="cap">
        {LEADER.org} — your org chart, staffed by AI. They draft what customers see (you press send) and ask before changing GoHighLevel or the attendee sheet.
      </p>

      {sp.ran && (
        <div className={`banner ${sp.ok === '1' ? 'info' : 'warn'}`}>
          {ran
            ? sp.ok === '1'
              ? `${ran.emoji} ${ran.label} ran — check Telegram for the result.`
              : `${ran.emoji} ${ran.label} hit a problem — details are in Telegram.`
            : 'Could not run that agent.'}
        </div>
      )}

      <div className="org">
        <div className="org-lead">
          <span className="org-crown" aria-hidden="true">👑</span>
          <div>
            <p className="org-name">{LEADER.name}</p>
            <p className="org-title">{LEADER.title}</p>
          </div>
        </div>

        <div className="org-depts">
          {DEPARTMENTS.map(d => (
            <section className="org-dept" key={d.key}>
              <h2 className="org-dname">{d.label}</h2>
              {TEAM.filter(a => a.dept === d.key).map(a => {
                const run = lastRuns[a.key]
                return (
                  <div className="agent-card org-agent" key={a.key}>
                    <p className="ac-name">
                      <span aria-hidden="true">{a.emoji}</span> {a.label}
                      {run ? (
                        <span className={`pill ${outcomeClass(run.outcome)}`}>{run.outcome || 'ran'}</span>
                      ) : (
                        <span className="pill open">not run yet</span>
                      )}
                    </p>
                    <p className="org-role">{a.role}</p>
                    <p className="ac-role">{a.does}</p>
                    <p className="ac-meta">⏰ {a.when}</p>
                    <p className="ac-meta">{a.autonomy}</p>
                    <div className="ac-foot">
                      <span className="ac-lastrun">{run ? `Last run: ${when(run.when)}` : 'Last run: —'}</span>
                      <form action={runNow}>
                        <input type="hidden" name="key" value={a.key} />
                        <button className="btn-sync" type="submit">▶ Run now</button>
                      </form>
                    </div>
                  </div>
                )
              })}
            </section>
          ))}
        </div>
      </div>

      <h2 className="rowlabel" style={{ marginTop: 28 }}>Back office</h2>
      {AGENTS.map(a => {
        const run = lastRuns[a.key]
        return (
          <div className="agent-card" key={a.key}>
            <p className="ac-name">
              <span aria-hidden="true">{a.emoji}</span> {a.label}
              {run ? <span className={`pill ${outcomeClass(run.outcome)}`}>{run.outcome || 'ran'}</span> : <span className="pill open">not run yet</span>}
            </p>
            <p className="ac-role">{a.autonomyNote}</p>
            <p className="ac-lastrun">{run ? `Last run: ${when(run.when)}` : 'Last run: —'}</p>
          </div>
        )
      })}
    </>
  )
}
