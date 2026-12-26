'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import MoreSheet, { type MoreTab } from './MoreSheet'

// 👉 The phone bottom bar (shown ≤768px). Four thumb-size primary tabs + a
//    "More" button that opens the slide-up sheet with everything else, so all
//    sections stay reachable on a phone. Keep this in sync with Nav.tsx.
const PRIMARY = [
  { href: '/', label: 'Dashboard', ico: '🏠' },
  { href: '/leads', label: 'Leads', ico: '🧲' },
  { href: '/content', label: 'Content', ico: '📣' },
  { href: '/approvals', label: 'Approvals', ico: '🙋' },
]

// Everything not on the bottom bar lives in the More sheet.
const MORE: MoreTab[] = [
  { href: '/outreach', label: 'Contacted', ico: '📞' },
  { href: '/customers', label: 'Customers', ico: '🧑‍🤝‍🧑' },
  { href: '/training', label: 'In-house', ico: '🏫' },
  { href: '/tasks', label: 'Tasks', ico: '✅' },
  { href: '/handover', label: 'Handover', ico: '🤝' },
  { href: '/requests', label: 'Doc Requests', ico: '🧾' },
  { href: '/date-changes', label: 'Date Changes', ico: '📅' },
  { href: '/attendees', label: 'Attendees', ico: '🎟️' },
  { href: '/employees', label: 'AI Team', ico: '🤖' },
]

export default function BottomNav() {
  const path = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const moreActive = MORE.some(t => t.href === path)
  return (
    <>
      <nav className="bottomnav">
        {PRIMARY.map(t => (
          <Link
            key={t.href}
            href={t.href}
            className={path === t.href ? 'active' : ''}
            onClick={() => setMoreOpen(false)}
          >
            <span className="ico" aria-hidden="true">{t.ico}</span>
            {t.label}
          </Link>
        ))}
        <button
          type="button"
          className={`bn-more${moreActive ? ' active' : ''}`}
          onClick={() => setMoreOpen(v => !v)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
        >
          <span className="ico" aria-hidden="true">⋯</span>
          More
        </button>
      </nav>
      <MoreSheet tabs={MORE} open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  )
}
