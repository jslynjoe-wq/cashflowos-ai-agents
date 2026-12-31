import 'server-only'
import { sendMessage, sendWithButtons, downloadTelegramFile, esc, type InlineKeyboard } from './telegram'
import { supabase } from './supabase'
import { readLog } from './ghl-notes'
import { analyzeScreenshot, matchContact, isPaid, saveShot, applyShot, type Intent, type Extracted } from './screenshot'

const LABEL: Record<Intent, string> = {
  doc_request: '🧾 Doc request', date_change: '📅 Date change', inhouse_training: '🏫 In-house training',
  attendee_details: '👥 Attendee details', payment: '💳 Payment', other: '💬 Other',
}

export async function handleScreenshot(chatId: number, fileId: string, caption: string): Promise<void> {
  try {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
    if (!apiKey) { await sendMessage(chatId, '🤖 I can\'t read screenshots yet — add your ANTHROPIC_API_KEY first.'); return }
    const file = await downloadTelegramFile(fileId)
    if (!file) { await sendMessage(chatId, '⚠️ I couldn\'t download that image (it may be over 5 MB). Try a smaller screenshot.'); return }
    const ex = await analyzeScreenshot(file.base64, file.mime, apiKey, caption)
    if (!ex) { await sendMessage(chatId, '⚠️ I couldn\'t read that screenshot. Try a clearer one with the contact name at the top.'); return }

    const { hit, sure, error } = await matchContact(ex)
    const paid = hit ? await isPaid(hit.id) : false
    const id = await saveShot(ex, hit)
    let noteNow = ''
    if (hit) { try { const { last } = await readLog(hit.id); noteNow = last ? `\n\n📝 <b>GHL note now:</b> ${esc(last.slice(0, 200))}` : '\n\n📝 <i>No “Contacted on…” note in GHL yet.</i>' } catch { /* notes are optional */ } }

    const who = hit
      ? `${esc(hit.name)}${hit.company ? ` · ${esc(hit.company)}` : ''} — ${sure ? 'matched in GHL' : '<i>possible match in GHL, please check</i>'}${paid ? ' · ✅ paid student' : ''}`
      : `${esc(ex.contact_name || 'Unknown')}${ex.phone ? ` · ${esc(ex.phone)}` : ''} — <i>${error ? `GHL lookup failed: ${esc(error)}` : 'not found in GHL'}</i>`
    const tags = ex.intents.map(i => LABEL[i]).join(', ') || LABEL.other
    const people = ex.people.length ? `\n\n<b>Attendees in the chat:</b>\n${ex.people.map(p => `• ${esc(p.name)} ${esc(p.phone)} ${esc(p.email)}`).join('\n')}` : ''
    const text = `📸 <b>${who}</b>\n${tags}\n\n${esc(ex.summary)}${ex.new_date ? `\n📅 Wants: ${esc(ex.new_date)}` : ''}${people}${noteNow}`

    if (!id) { await sendMessage(chatId, text + '\n\n<i>(Could not save it — Supabase is not connected.)</i>'); return }
    await sendWithButtons(chatId, text + '\n\n<i>Tick everything you want, then tap Apply.</i>', shotKeyboard(id, ex, !!hit, []))
  } catch (e: any) {
    console.error('[CFO] screenshot failed:', e?.message || e)
    await sendMessage(chatId, '⚠️ Something went wrong reading that screenshot. Check your Anthropic credit and try again.')
  }
}

// ---- Multi-select buttons: tick any number of actions, then Apply once. ----
const OPTIONS: { kind: string; label: string; show: (ex: Extracted, hasContact: boolean) => boolean }[] = [
  { kind: 'doc', label: 'Doc Requests', show: ex => ex.intents.includes('doc_request') },
  { kind: 'date', label: 'Date Changes', show: ex => ex.intents.includes('date_change') },
  { kind: 'train', label: 'In-house Training', show: ex => ex.intents.includes('inhouse_training') },
  { kind: 'att', label: 'Attendees', show: ex => ex.intents.includes('attendee_details') && ex.people.length > 0 },
  { kind: 'note', label: 'Update GHL note', show: (_, c) => c },
  { kind: 'call', label: 'Add “called today” to GHL note', show: (_, c) => c },
  { kind: 'touch', label: 'I contacted them', show: () => true },
]
const ORDER = OPTIONS.map(o => o.kind)

export function shotKeyboard(id: number, ex: Extracted, hasContact: boolean, selected: string[]): InlineKeyboard {
  const rows: InlineKeyboard = OPTIONS.filter(o => o.show(ex, hasContact)).map(o => [{ text: `${selected.includes(o.kind) ? '☑️' : '⬜'} ${o.label}`, callback_data: `shot:${id}:t:${o.kind}` }])
  rows.push([
    { text: `✅ Apply${selected.length ? ` (${selected.length})` : ''}`, callback_data: `shot:${id}:go` },
    { text: '✖ Ignore', callback_data: `shot:${id}:x` },
  ])
  return rows
}

type CbResult = { toast: string; keyboard?: InlineKeyboard | null; reply?: string }

export async function handleShotCallback(id: number, action: string, arg?: string): Promise<CbResult> {
  try {
    const { data: row } = await supabase.from('records').select('meta').eq('id', id).eq('category', 'shot').single()
    if (!row) return { toast: 'That screenshot is no longer saved.', keyboard: null }
    const ex: Extracted = row.meta.ex
    const hasContact = !!row.meta.contact
    const selected: string[] = row.meta.selected ?? []

    if (action === 't') {   // tick / untick one option
      if (!arg || !ORDER.includes(arg)) return { toast: 'Unknown option.' }
      const next = selected.includes(arg) ? selected.filter(k => k !== arg) : [...selected, arg]
      await supabase.from('records').update({ meta: { ...row.meta, selected: next } }).eq('id', id)
      return { toast: next.includes(arg) ? 'Ticked' : 'Unticked', keyboard: shotKeyboard(id, ex, hasContact, next) }
    }
    if (action === 'x') {   // ignore
      return { toast: 'Ignored', keyboard: null, reply: '✖ Ignored — nothing was added.' }
    }
    if (action === 'go') {  // apply everything ticked, in a sensible order
      const picks = ORDER.filter(k => selected.includes(k))
      if (!picks.length) return { toast: 'Tick at least one option first.' }
      const lines: string[] = []
      for (const k of picks) lines.push(await handleShotButton(id, k))
      return { toast: `Applied ${picks.length}`, keyboard: null, reply: lines.join('\n') }
    }
    // Buttons from older screenshots (one tap = one action).
    if (ORDER.includes(action)) return { toast: 'Adding…', keyboard: null, reply: await handleShotButton(id, action) }
    return { toast: 'Unknown button.' }
  } catch (e: any) {
    return { toast: 'Something went wrong.', reply: `⚠️ ${String(e?.message || e).slice(0, 100)}` }
  }
}

export async function handleShotButton(id: number, kind: string): Promise<string> {
  try { return await applyShot(id, kind) } catch (e: any) { return `⚠️ Could not add it: ${String(e?.message || e).slice(0, 100)}` }
}
