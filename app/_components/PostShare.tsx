'use client'
import { useState } from 'react'

// WhatsApp community posts: copy the caption (no video link in it), open WhatsApp with it typed in,
// and a one-tap video download so you can attach the file.
export default function PostShare({ caption, videoUrl }: { caption: string; videoUrl?: string }) {
  const [copied, setCopied] = useState(false)
  const full = caption // caption only: the video is downloaded and attached by hand
  // Google Drive "view" links → a direct download link (saves the file instead of opening the player).
  const id = videoUrl?.match(/\/d\/([\w-]+)/)?.[1] || videoUrl?.match(/[?&]id=([\w-]+)/)?.[1]
  const download = id && /drive\.google\.com/.test(videoUrl || '') ? `https://drive.google.com/uc?export=download&id=${id}` : videoUrl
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
      {download && <a className="btn sm ghost" href={download} target="_blank" rel="noreferrer">⬇️ Download video</a>}
    </>
  )
}
