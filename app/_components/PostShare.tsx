'use client'
import { useState } from 'react'

// WhatsApp community posts: copy the full caption (with the video link on the end)
// and open WhatsApp with the same text typed in.
export default function PostShare({ caption, videoUrl }: { caption: string; videoUrl?: string }) {
  const [copied, setCopied] = useState(false)
  const full = videoUrl ? `${caption}\n\n🎬 ${videoUrl}` : caption
  return (
    <>
      <a className="btn sm" href={`https://wa.me/?text=${encodeURIComponent(full)}`} target="_blank" rel="noreferrer">Open in WhatsApp</a>
      <button
        className="btn sm ghost"
        type="button"
        onClick={async () => {
          try { await navigator.clipboard.writeText(full); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard blocked */ }
        }}
      >
        {copied ? 'Copied ✓' : 'Copy caption'}
      </button>
      {videoUrl && <a className="btn sm ghost" href={videoUrl} target="_blank" rel="noreferrer">🎬 Video</a>}
    </>
  )
}
