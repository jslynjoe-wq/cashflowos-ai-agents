import { getRecords } from '@/lib/records'
import { getPipeline } from '@/lib/stages'
import { getLastSync } from '@/lib/ghl-sync'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import FunnelBar from '@/app/_components/FunnelBar'
import Stat from '@/app/_components/Stat'
import PriorityList from '@/app/_components/PriorityList'
import { getMyConversations, GHL_KEY, type Convo } from '@/lib/ghl'
import { scoreLeads } from '@/lib/priority'
import { getTouches, touchMap } from '@/lib/touches'
import { shotNotes } from '@/lib/shots'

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

  // Chat state for every lead in one GHL call; if GHL is slow or down the list still shows (without chat signs).
  let convos = new Map<string, Convo>()
  let convoErr = ''
  if (GHL_KEY()) {
    try { convos = await getMyConversations() } catch (e: any) { convoErr = 'Chat status unavailable right now.' }
  }
  const touches = await getTouches(30)
  const top = scoreLeads(rows.filter(r => r.category === 'lead'), convos, touchMap(touches), 10)

  return (
    <>
      <h1 className="ph">Dashboard</h1>
      <p className="cap">Your leads and what needs your YES.</p>

      {last.failed && <div className="banner warn">⚠️ {last.failed}</div>}

      {/* Row 1 — who to chase */}
      <p className="rowlabel">Your Leads</p>
      <div className="grid">
        <Stat label="Open leads" value={pipeline.open} href="/leads" />
        <Stat label="🧱 Stuck (objection / no reply)" value={pipeline.stuck} yes={pipeline.stuck > 0} href="/leads" />
        <Stat label="Contacted by you (7d)" value={new Set(touches.filter(t => Date.now() - Date.parse(t.at) < 7 * 86_400_000).map(t => t.name)).size} href="/outreach" />
        <Stat label="Oldest stuck" value={pipeline.oldestStuckDays == null ? '—' : `${pipeline.oldestStuckDays} days`} />
      </div>

      {/* Priority 10 */}
      <p className="rowlabel">Priority 10 — message these first</p>
      {convoErr && <div className="banner warn">⚠️ {convoErr}</div>}
      <PriorityList items={top} notes={shotNotes(rows)} />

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
