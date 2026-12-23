import 'server-only'
import { sendMessage, sendWithButtons, downloadTelegramFile, esc, type InlineKeyboard } from './telegram'
import { readLog } from './ghl-notes'
import { analyzeScreenshot, matchContact, isPaid, saveShot, applyShot, type Intent } from './screenshot'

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
    const b = (label: string, kind: string) => ({ text: label, callback_data: `shot:${id}:${kind}` })
    const row1 = [
      ex.intents.includes('doc_request') && b(`➕ Doc Requests`, 'doc'),
      ex.intents.includes('date_change') && b('➕ Date Changes', 'date'),
      ex.intents.includes('inhouse_training') && b('➕ In-house Training', 'train'),
      ex.intents.includes('attendee_details') && ex.people.length > 0 && b('➕ Attendees', 'att'),
    ].filter(Boolean) as { text: string; callback_data: string }[]
    const noteRow = hit ? [[b('📝 Update GHL note', 'note')], [b('📞 Add “called today” to GHL note', 'call')]] : []
    const kb: InlineKeyboard = [...row1.map(x => [x]), ...noteRow, [b('📞 I contacted them', 'touch')]]
    await sendWithButtons(chatId, text, kb)
  } catch (e: any) {
    console.error('[CFO] screenshot failed:', e?.message || e)
    await sendMessage(chatId, '⚠️ Something went wrong reading that screenshot. Check your Anthropic credit and try again.')
  }
}

export async function handleShotButton(id: number, kind: string): Promise<string> {
  try { return await applyShot(id, kind) } catch (e: any) { return `⚠️ Could not add it: ${String(e?.message || e).slice(0, 100)}` }
}
