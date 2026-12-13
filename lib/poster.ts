import { createHmac, timingSafeEqual } from 'node:crypto'

// A poster is described by a small JSON spec; the URL carries it base64url-encoded
// plus an HMAC so only ELLA OS can mint poster links (no open image generator).
export type PosterSpec = {
  kicker?: string   // small line on top, e.g. "CLAUDE BEGINNER 101 · WEBINAR"
  headline: string  // the big line
  sub?: string      // one supporting sentence
  bullets?: string[] // up to 4 short points
  date?: string     // e.g. "Sun 17 Jan 2027 · 9AM–6PM"
  cta?: string      // e.g. "Save your seat → claudechallenge.com/cm1d"
  theme?: 'clay' | 'night' | 'sage'
}

const key = () => process.env.CRON_SECRET?.trim() || 'dev-only'
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url')

export function sign(d: string): string {
  return createHmac('sha256', key()).update('poster:' + d).digest('base64url').slice(0, 22)
}

export function posterPath(spec: PosterSpec): string {
  const d = b64(JSON.stringify(spec))
  return `/api/poster?d=${d}&s=${sign(d)}`
}

export function readSpec(d: string | null, s: string | null): PosterSpec | null {
  if (!d || !s) return null
  const want = Buffer.from(sign(d))
  const got = Buffer.from(s)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  try {
    const spec = JSON.parse(Buffer.from(d, 'base64url').toString('utf8'))
    return spec && typeof spec.headline === 'string' ? spec : null
  } catch {
    return null
  }
}

// The public base URL of the live app (for links Telegram must fetch).
export const appUrl = () =>
  (process.env.APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '') ||
    'https://ellaos.vercel.app').replace(/\/$/, '')
