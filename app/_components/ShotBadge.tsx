import { shotDate, type ShotNote } from '@/lib/shots'

// 📸 "you sent a screenshot of this person's chat" — date, topic, short summary.
export default function ShotBadge({ note }: { note?: ShotNote }) {
  if (!note) return null
  return (
    <p className="shotnote" title={note.summary}>
      📸 {shotDate(note.at)} · {note.label}{note.count > 1 ? ` (×${note.count})` : ''}
      {note.summary ? ` — ${note.summary.slice(0, 120)}` : ''}
    </p>
  )
}
