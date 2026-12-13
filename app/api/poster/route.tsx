import { ImageResponse } from 'next/og'
import { readSpec } from '@/lib/poster'

// Renders a signed poster spec (lib/poster.ts) as a 1080×1350 PNG — the Poster
// Designer agent sends this URL to Telegram. Unsigned/unknown specs get a 403.
export const runtime = 'nodejs'

const THEMES = {
  clay: { bg: '#F6EFE6', card: '#FFFFFF', ink: '#211C16', soft: '#6B5F52', accent: '#C8643B', chip: '#F3D9CB' },
  night: { bg: '#1B1712', card: '#26211A', ink: '#F6EFE6', soft: '#CBBFAF', accent: '#E8875E', chip: '#3A2E24' },
  sage: { bg: '#EEF2EC', card: '#FFFFFF', ink: '#1E2A22', soft: '#56665B', accent: '#4B7A5A', chip: '#D6E4D9' },
}

export async function GET(req: Request) {
  const u = new URL(req.url)
  const spec = readSpec(u.searchParams.get('d'), u.searchParams.get('s'))
  if (!spec) return new Response('forbidden', { status: 403 })
  const t = THEMES[spec.theme || 'clay'] || THEMES.clay
  const bullets = (spec.bullets || []).slice(0, 4)
  const long = spec.headline.length > 42

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: t.bg, padding: 72, fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: t.accent, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 38, fontWeight: 800 }}>C</div>
          <div style={{ fontSize: 28, letterSpacing: 3, color: t.soft, fontWeight: 700 }}>{(spec.kicker || 'CLAUDE MALAYSIA').toUpperCase()}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 70, flexGrow: 1 }}>
          <div style={{ fontSize: long ? 84 : 104, lineHeight: 1.04, fontWeight: 800, color: t.ink, letterSpacing: -2 }}>{spec.headline}</div>
          {spec.sub && <div style={{ fontSize: 40, lineHeight: 1.3, color: t.soft, marginTop: 34 }}>{spec.sub}</div>}

          {bullets.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 50, background: t.card, borderRadius: 28, padding: '36px 40px' }}>
              {bullets.map((b, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 22, fontSize: 36, color: t.ink }}>
                  <div style={{ width: 18, height: 18, borderRadius: 9, background: t.accent, flexShrink: 0 }} />
                  <div style={{ display: 'flex' }}>{b}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {spec.date && (
          <div style={{ display: 'flex', alignSelf: 'flex-start', background: t.chip, color: t.ink, borderRadius: 99, padding: '16px 30px', fontSize: 34, fontWeight: 700, marginBottom: 26 }}>{spec.date}</div>
        )}
        {spec.cta && (
          <div style={{ display: 'flex', background: t.accent, color: '#fff', borderRadius: 24, padding: '30px 36px', fontSize: 38, fontWeight: 800 }}>{spec.cta}</div>
        )}
      </div>
    ),
    { width: 1080, height: 1350 },
  )
}
