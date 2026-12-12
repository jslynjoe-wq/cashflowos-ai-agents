// Generates the ELLA OS logo: public/icons/logo.svg plus the PNG app icons
// (192, 512, 180 apple-touch, 32 favicon). Pure Node + zlib, no image libraries.
// Run: node scripts/make-ella-icons.mjs
//
// Design (on a 512 grid): clay rounded square, bold white geometric "E",
// cream dot beside the middle bar.

import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLAY = [217, 119, 87]   // #D97757
const WHITE = [255, 255, 255]
const CREAM = [250, 231, 214] // #FAE7D6

// Shapes in 512-unit coordinates, painted in order.
const shapes = [
  { kind: 'rrect', x: 0, y: 0, w: 512, h: 512, r: 112, color: CLAY },
  { kind: 'rrect', x: 150, y: 136, w: 56, h: 240, r: 10, color: WHITE },  // stem
  { kind: 'rrect', x: 150, y: 136, w: 212, h: 56, r: 10, color: WHITE },  // top bar
  { kind: 'rrect', x: 150, y: 228, w: 150, h: 56, r: 10, color: WHITE },  // middle bar
  { kind: 'rrect', x: 150, y: 320, w: 212, h: 56, r: 10, color: WHITE },  // bottom bar
  { kind: 'circle', cx: 344, cy: 256, r: 28, color: CREAM },              // dot
]

function inside(s, x, y) {
  if (s.kind === 'circle') return (x - s.cx) ** 2 + (y - s.cy) ** 2 <= s.r ** 2
  if (x < s.x || y < s.y || x > s.x + s.w || y > s.y + s.h) return false
  const cx = Math.min(Math.max(x, s.x + s.r), s.x + s.w - s.r)
  const cy = Math.min(Math.max(y, s.y + s.r), s.y + s.h - s.r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= s.r ** 2
}

// RGBA pixel with 4x4 supersampling; outside the rounded square is transparent.
function pixel(px, py, size) {
  const SS = 4
  let r = 0, g = 0, b = 0, a = 0
  for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
    const x = ((px + (sx + 0.5) / SS) / size) * 512
    const y = ((py + (sy + 0.5) / SS) / size) * 512
    let col = null
    for (const s of shapes) if (inside(s, x, y)) col = s.color
    if (col) { r += col[0]; g += col[1]; b += col[2]; a += 1 }
  }
  const n = SS * SS
  return a ? [Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round((a / n) * 255)] : [0, 0, 0, 0]
}

function crc32(buf) {
  let c = ~0 >>> 0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (~c) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}
// opaque=true fills the transparent corners with clay (iOS/maskable icons want no transparency).
function png(size, opaque) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 6 // 8-bit RGBA
  const raw = Buffer.alloc(size * (1 + size * 4))
  for (let y = 0; y < size; y++) {
    const o = y * (1 + size * 4)
    for (let x = 0; x < size; x++) {
      let [r, g, b, a] = pixel(x, y, size)
      if (opaque && a < 255) {
        const t = a / 255
        r = Math.round(r * t + CLAY[0] * (1 - t)); g = Math.round(g * t + CLAY[1] * (1 - t)); b = Math.round(b * t + CLAY[2] * (1 - t)); a = 255
      }
      raw.set([r, g, b, a], o + 1 + x * 4)
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}

const hex = ([r, g, b]) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="ELLA OS">\n` +
  shapes.map(s => s.kind === 'circle'
    ? `  <circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="${hex(s.color)}"/>`
    : `  <rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.r}" fill="${hex(s.color)}"/>`).join('\n') +
  `\n</svg>\n`

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'logo.svg'), svg)
writeFileSync(join(out, 'icon-192.png'), png(192, true))
writeFileSync(join(out, 'icon-512.png'), png(512, true))
writeFileSync(join(out, 'apple-touch-icon.png'), png(180, true))
writeFileSync(join(out, 'favicon-32.png'), png(32, false))
console.log('ELLA OS icons written to public/icons')
