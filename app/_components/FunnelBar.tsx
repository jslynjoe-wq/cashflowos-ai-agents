import Link from 'next/link'
import { rm } from '@/lib/records'
import type { Pipeline } from '@/lib/stages'

// The Dashboard pipeline: every GoHighLevel stage in board order, with how many
// of your leads sit there and their RM value. The bar length is relative to the
// busiest stage. Numbers come from getPipeline() (lib/stages.ts).
export default function FunnelBar({ pipeline, syncedAt }: { pipeline: Pipeline; syncedAt: string | null }) {
  const max = Math.max(1, ...pipeline.stages.map(s => s.count))
  return (
    <div className="funnel">
      <h2>Your CM1D pipeline — straight from GoHighLevel</h2>
      {pipeline.stages.length === 0 ? (
        <p className="cap" style={{ margin: 0 }}>No leads synced yet — tap “Sync from GHL now” on the Leads tab.</p>
      ) : (
        <div className="stagelist">
          {pipeline.stages.map(s => (
            <Link
              key={s.name}
              href={`/leads#${encodeURIComponent(s.name)}`}
              className={`stagerow${s.count === 0 ? ' zero' : ''}${/^objection|no reply/i.test(s.name) ? ' stuck' : ''}`}
            >
              <span className="sn">{s.name}</span>
              <span className="sb">
                <span className="sbf" style={{ width: `${Math.round((s.count / max) * 100)}%` }} />
              </span>
              <span className="sc">{s.count}</span>
              <span className="sv">{s.value ? rm(s.value) : ''}</span>
            </Link>
          ))}
        </div>
      )}
      {syncedAt && (
        <p className="synced">Last synced {new Date(syncedAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' })}</p>
      )}
    </div>
  )
}
