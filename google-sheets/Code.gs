/**
 * RPS Data — Google Sheets bridge for Rock Papers Scissors
 *
 * Paste this whole file into the Google Sheet's Extensions → Apps Script editor, set SECRET below to the
 * code the portal shows (Founder → Google Sheets), then Deploy → New deployment → Web app
 * (Execute as: Me, Who has access: Anyone) and paste the web-app URL back into the portal.
 *
 * Tabs it keeps up to date (created automatically the first time):
 *   Website enquiries   — every "Talk to us" form from rockpapersscissors.in
 *   Leads               — rewritten in full each time the founder presses "Send to Google Sheet"
 *   Field activity      — every field-sales event from every employee (summary)
 *   <ID · Name>         — one tab per field-sales employee: login, logout, punch in/out and a ping every 15 min
 */
var SECRET = 'PASTE_THE_CODE_FROM_THE_PORTAL_HERE';
var TZ = 'Asia/Kolkata';

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var msg = JSON.parse(e.postData.contents);
    if (msg.secret !== SECRET) return out({ ok: false, error: 'wrong secret' });
    var d = msg.data || {};
    if (msg.type === 'enquiry') enquiry(d);
    else if (msg.type === 'track') track(d);
    else if (msg.type === 'leads') leads(d);
    else if (msg.type === 'test') tab('Connection test', ['Received at', 'Sent at (IST)']).appendRow([new Date(), d.at]);
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() { return out({ ok: true, app: 'RPS Data bridge' }); }

function enquiry(d) {
  tab('Website enquiries', ['Received (IST)', 'Name', 'Phone', 'Email', 'Business', 'Wants', 'Budget', 'Message', 'Page', 'Status', 'ID'])
    .appendRow([d.at, d.name, txt(d.phone), d.email, d.company, d.service, d.budget, d.message, d.page, 'New', d.id]);
}

var KIND = { consent: 'Agreed to tracking', login: 'Logged in', logout: 'Logged out', punch_in: 'Punched in', punch_out: 'Punched out', ping: 'Location (15 min)' };

function track(d) {
  var map = (d.lat != null && d.lng != null) ? 'https://www.google.com/maps?q=' + d.lat + ',' + d.lng : '';
  var row = [d.at, d.code, d.name, KIND[d.kind] || d.kind, d.lat, d.lng, d.accuracy, map, d.battery, d.source, d.note];
  var head = ['Time (IST)', 'Employee ID', 'Name', 'Event', 'Latitude', 'Longitude', 'Accuracy (m)', 'Map', 'Battery %', 'From', 'Note'];
  tab('Field activity', head).appendRow(row);
  var name = (String(d.code || 'Unknown') + ' · ' + String(d.name || '')).slice(0, 90).replace(/[\[\]*?:\/\\]/g, '');
  tab(name, head).appendRow(row);
}

function leads(rows) {
  var head = ['Lead', 'Business', 'Contact', 'Designation', 'Phone', 'Email', 'City', 'State', 'Industry', 'Website', 'Instagram',
    'Status', 'Stage', 'Services', 'Why now', 'Est. value (₹)', 'Assigned to', 'Next action', 'Added on', 'Source'];
  var keys = ['lead_code', 'business', 'contact_name', 'designation', 'phone', 'email', 'city', 'state', 'industry', 'website', 'instagram',
    'status', 'stage', 'services', 'why_now', 'estimated_value', 'assigned_to', 'next_action_at', 'created_at', 'source'];
  var sh = tab('Leads', head);
  sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), head.length).clearContent();
  if (rows.length) {
    var values = rows.map(function (r) {
      return keys.map(function (k) {
        var v = r[k];
        if (v == null) return '';
        if (k === 'next_action_at' || k === 'created_at') return Utilities.formatDate(new Date(v), TZ, 'yyyy-MM-dd HH:mm');
        if (k === 'phone') return txt(v);
        return v;
      });
    });
    sh.getRange(2, 1, values.length, head.length).setValues(values);
  }
  sh.getRange(1, head.length + 2).setValue('Updated ' + Utilities.formatDate(new Date(), TZ, 'd MMM yyyy, h:mm a') + ' · ' + rows.length + ' leads');
}

// a tab with a bold, frozen header row; created the first time it is needed
function tab(name, head) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#111318').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function txt(v) { return v == null || v === '' ? '' : "'" + v; }  // keep +91 numbers as text
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
