'use client'

// Stage picker + Move button for one lead on the Sales Admin tab.
import { useState, useTransition } from 'react'
import { moveLead } from '@/app/admin/actions'

export default function MoveLead({
  id,
  current,
  stages,
}: {
  id: string
  current: string
  stages: { id: string; name: string }[]
}) {
  const [stage, setStage] = useState(current)
  const [msg, setMsg] = useState<string | null>(null)
  const [pending, start] = useTransition()

  return (
    <div className="move">
      <select value={stage} onChange={e => { setStage(e.target.value); setMsg(null) }} disabled={pending} aria-label="Move to stage">
        {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <button
        className="btn ghost sm"
        disabled={pending || stage === current}
        onClick={() => start(async () => {
          try { setMsg((await moveLead(id, stage)).message) } catch { setMsg('Something went wrong — refresh and try again.') }
        })}
      >
        {pending ? '…' : 'Move'}
      </button>
      {msg ? <span className="move-msg">{msg}</span> : null}
    </div>
  )
}
