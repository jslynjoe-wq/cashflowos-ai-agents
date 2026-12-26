'use client'
import { useState } from 'react'

// "Open in GHL" (the contact's page) + "Copy message" so you can paste it into the chat yourself.
export default function OpenInGhl({ contactId, message, location }: { contactId?: string | null; message: string; location: string }) {
  const [copied, setCopied] = useState(false)
  const url = contactId ? `https://app.gohighlevel.com/v2/location/${location}/contacts/detail/${contactId}` : null
  return (
    <>
      {url && <a className="btn sm" href={url} target="_blank" rel="noreferrer">Open in GHL</a>}
      {message && <button
        className="btn sm ghost"
        type="button"
        onClick={async () => {
          try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard blocked */ }
        }}
      >
        {copied ? 'Copied ✓' : 'Copy message'}
      </button>}
    </>
  )
}
