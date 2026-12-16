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

  return (
    <>
      <h1 className="ph">Dashboard</h1>
      <p className="cap">Your leads and what needs your YES.</p>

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

      {/* Row 3 — the 🙋 count */}
      <p className="rowlabel">Your YES</p>
      <div className="grid">
        <Stat label="🙋 Needs your YES" value={waiting} yes={waiting > 0} href="/approvals" />
      </div>
    </>
  )
}
