import { getRecords, rm } from '@/lib/records'
import { getPipeline } from '@/lib/stages'
import { getLastSync } from '@/lib/ghl-sync'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import FunnelBar from '@/app/_components/FunnelBar'
import Stat from '@/app/_components/Stat'

export const dynamic = 'force-dynamic'

// Count of proposals still waiting on a human YES — the 🙋 number. Guarded so an
// unconfigured/placeholder Supabase returns 0 instantly instead of hanging.
async function proposedCount(): Promise<number> {
  if (!supabaseConfigured) return 0
  const { count, error } = await supabase
    .from('agent_actions')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'proposed')
  if (error) return 0
  return count ?? 0
}

export default async function Dashboard() {
  const [rows, waiting, last] = await Promise.all([getRecords(), proposedCount(), getLastSync()])
  const pipeline = getPipeline(rows, last.stages)

  // ── The Money row ───────────────────────────────────────────────
  const sum = (cat: string, statuses?: string[]) =>
    rows
      .filter(r => r.category === cat && (!statuses || statuses.includes((r.status || '').toLowerCase())))
      .reduce((s, r) => s + Number(r.amount || 0), 0)

  const cashIn = sum('cash_in')
  const cashOut = sum('cash_out')
  const net = cashIn - cashOut
  // "Who owes me" = money-in that hasn't landed yet (waiting / overdue / unpaid).
  const owed = sum('cash_in', ['waiting', 'overdue', 'unpaid', 'pending'])

  return (
    <>
      <h1 className="ph">Dashboard</h1>
      <p className="cap">Your leads, the money, and what needs your YES.</p>

      {last.failed && <div className="banner warn">⚠️ {last.failed}</div>}

      {/* Row 1 — who to chase */}
      <p className="rowlabel">Your Leads</p>
      <div className="grid">
        <Stat label="Open leads" value={pipeline.open} href="/leads" />
        <Stat label="Pipeline value" value={rm(pipeline.openValue)} />
        <Stat label="🧱 Stuck (objection / no reply)" value={pipeline.stuck} yes={pipeline.stuck > 0} href="/leads" />
        <Stat label="RM stuck" value={rm(pipeline.stuckValue)} />
        <Stat label="Oldest stuck" value={pipeline.oldestStuckDays == null ? '—' : `${pipeline.oldestStuckDays} days`} />
      </div>

      {/* Row 2 — every GHL stage, in board order */}
      <FunnelBar pipeline={pipeline} syncedAt={last.at} />

      {/* Row 3 — the money + the 🙋 count */}
      <p className="rowlabel">The Money</p>
      <div className="grid">
        <Stat label="Cash In" value={rm(cashIn)} />
        <Stat label="Cash Out" value={rm(cashOut)} />
        <Stat label="Net" value={rm(net)} />
        <Stat label="Who Owes Me" value={rm(owed)} />
        <Stat label="🙋 Needs your YES" value={waiting} yes={waiting > 0} href="/approvals" />
      </div>
    </>
  )
}
