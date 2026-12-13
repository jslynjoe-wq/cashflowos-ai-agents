// ELLA OS — Attendees sheet web app (Google Apps Script).
// Paste into Extensions → Apps Script of the attendee Google Sheet, then
// Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone.
// Send the /exec URL to the bot:  /setsheet https://script.google.com/macros/s/…/exec
//
// GET  → { ok, rows }            every attendee as an object
// POST → { ok, added, skipped }  body {"rows":[{event,name,phone,email,company,ticket,lead,source,notes}]}
//                                 skips anyone already on the sheet for that event (same phone/email/name)

var TAB = 'Attendees'
var HEAD = ['added_at', 'event', 'name', 'phone', 'email', 'company', 'ticket', 'lead', 'source', 'notes']

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet()
  var s = ss.getSheetByName(TAB) || ss.insertSheet(TAB)
  if (s.getLastRow() === 0) {
    s.appendRow(HEAD)
    s.setFrozenRows(1)
    s.getRange(1, 1, 1, HEAD.length).setFontWeight('bold')
  }
  return s
}

function key_(event, phone, email, name) {
  var id = String(phone || '').replace(/\D/g, '') || String(email || '').toLowerCase().trim() || String(name || '').toLowerCase().replace(/\s+/g, ' ').trim()
  return String(event || '').toLowerCase().trim() + '|' + id
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON)
}

function doGet() {
  var v = sheet_().getDataRange().getValues()
  var h = v.shift()
  return out_({
    ok: true,
    rows: v.map(function (r) {
      var o = {}
      h.forEach(function (k, i) { o[k] = r[i] instanceof Date ? r[i].toISOString() : String(r[i]) })
      return o
    }),
  })
}

function doPost(e) {
  var lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    var s = sheet_()
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}')
    var have = {}
    s.getDataRange().getValues().slice(1).forEach(function (r) { have[key_(r[1], r[3], r[4], r[2])] = true })
    var added = 0, skipped = 0
    ;(body.rows || []).forEach(function (r) {
      var k = key_(r.event, r.phone, r.email, r.name)
      if (!r.name || have[k]) { skipped++; return }
      s.appendRow([new Date(), r.event || '', r.name, r.phone ? "'" + r.phone : '', r.email || '', r.company || '', r.ticket || '', r.lead || '', r.source || 'ELLA OS', r.notes || ''])
      have[k] = true
      added++
    })
    return out_({ ok: true, added: added, skipped: skipped })
  } finally {
    lock.releaseLock()
  }
}
