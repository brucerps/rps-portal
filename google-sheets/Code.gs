/**
 * RPS Data — Google Sheets bridge for Rock Papers Scissors
 *
 * Paste this whole file into the Google Sheet's Extensions → Apps Script editor, then Deploy → New deployment →
 * Web app (Execute as: Me, Who has access: Anyone) and paste the web-app URL into the portal
 * (Field team → Google Sheets & alerts → Save & send a test row).
 *
 * Tabs it keeps up to date (created automatically the first time):
 *   Website enquiries   — every "Talk to us" form from rockpapersscissors.in
 *   Leads               — rewritten in full each time the founder presses "Send to Google Sheet"
 *   Field activity      — every field-sales event from every employee (summary)
 *   <ID · Name>         — one tab per field-sales employee: login, logout, punch in/out and a ping every 15 min
 *   Collection visits   — every customer visit recorded by the collections team, with amount and where it was recorded
 *   Daily summary       — one row per person per day: trip start + selfie, lunch, trip end, hours worked, km, gaps, collections
 */
var TZ = 'Asia/Kolkata';

// The secret code is learnt from the first message the portal sends ("Save & send a test row"), then every later
// message must carry the same code. To reset it: Project Settings → Script properties → delete RPS_SECRET.
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var msg = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties(), known = props.getProperty('RPS_SECRET');
    if (!msg.secret || String(msg.secret).length < 20) return out({ ok: false, error: 'no secret' });
    if (!known) props.setProperty('RPS_SECRET', String(msg.secret));
    else if (msg.secret !== known) return out({ ok: false, error: 'wrong secret' });
    var d = msg.data || {};
    if (msg.type === 'enquiry') enquiry(d);
    else if (msg.type === 'track') track(d);
    else if (msg.type === 'leads') leads(d);
    else if (msg.type === 'visit') collectionVisit(d);
    else if (msg.type === 'day') daySummary(d);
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
    .appendRow(safeRow([d.at, d.name, txt(d.phone), d.email, d.company, d.service, d.budget, d.message, d.page, 'New', d.id]));
}

var KIND = { consent: 'Agreed to tracking', login: 'Logged in', logout: 'Logged out', punch_in: 'Punched in', punch_out: 'Punched out', ping: 'Location (15 min)',
  trip_start: 'Started trip (selfie)', lunch_start: 'Lunch break', lunch_end: 'Back from lunch', trip_end: 'Ended trip' };

function track(d) {
  var map = (d.lat != null && d.lng != null) ? 'https://www.google.com/maps?q=' + d.lat + ',' + d.lng : '';
  var row = [d.at, d.code, d.name, KIND[d.kind] || d.kind, d.lat, d.lng, d.accuracy, map, d.km || 0, d.battery, d.source, d.photo || '', d.note];
  var head = ['Time (IST)', 'Employee ID', 'Name', 'Event', 'Latitude', 'Longitude', 'Accuracy (m)', 'Map', 'Km since last', 'Battery %', 'From', 'Selfie', 'Note'];
  row = safeRow(row);
  tab('Field activity', head).appendRow(row);
  var name = (String(d.code || 'Unknown') + ' · ' + String(d.name || '')).slice(0, 90).replace(/[\[\]*?:\/\\]/g, '');
  tab(name, head).appendRow(row);
}

var OUTCOME = { collected: 'Collected', partial: 'Part paid', promised: 'Promised', not_home: 'Not at home', refused: 'Refused', wrong_address: 'Wrong address', rescheduled: 'Rescheduled' };
function collectionVisit(d) {
  var map = (d.lat != null && d.lng != null) ? 'https://www.google.com/maps?q=' + d.lat + ',' + d.lng : '';
  var where = d.distance_m == null ? (map ? 'Location saved' : 'No GPS') : (d.distance_m <= 200 ? 'At house' : d.distance_m + ' m away');
  tab('Collection visits', ['Time (IST)', 'Employee ID', 'Employee', 'Customer', 'Loan / account', 'Due date', 'Amount due', 'Outcome', 'Amount received', 'Paid by', 'Promised on', 'Where', 'Map', 'Note'])
    .appendRow(safeRow([d.at, d.code, d.name, d.customer, d.ref, d.due_date, d.amount_due, OUTCOME[d.outcome] || d.outcome, d.amount || 0, d.mode, d.promise, where, map, d.note]));
}

// one row per person per finished day: HR filters this tab by name to see date-to-date history
function daySummary(d) {
  var head = ['Date', 'Employee ID', 'Name', 'Trip start', 'Start map', 'Selfie', 'Lunch start', 'Lunch end', 'Lunch (min)', 'Trip end', 'End map',
    'Worked', 'Km travelled', 'Location points', 'Gaps (>25 min)', 'Customers assigned', 'Visited', 'Due (₹)', 'Collected (₹)'];
  var row = [txt(d.day), d.code, d.name, d.trip_start, d.start_map, d.selfie, d.lunch_start, d.lunch_end, d.lunch_min, d.trip_end, d.end_map,
    d.worked, d.km, d.points, d.gaps, d.assigned, d.visited, d.due, d.collected];
  row = safeRow(row);
  var sh = tab('Daily summary', head), last = sh.getLastRow();
  // a second "end trip" on the same day replaces that day's row instead of adding another
  if (last > 1) {
    var keys = sh.getRange(2, 1, last - 1, 2).getDisplayValues();
    for (var i = keys.length - 1; i >= 0; i--) if (keys[i][0] === String(d.day) && keys[i][1] === String(d.code)) { sh.getRange(i + 2, 1, 1, head.length).setValues([row]); return; }
  }
  sh.appendRow(row);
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
        return safe(v);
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

// text that starts like a formula (=, @, or +/- followed by a non-digit) is stored as plain text, never run
function safe(v) { return typeof v === 'string' && /^(=|@|[+-][^0-9\s]|\t|\r)/.test(v) ? "'" + v : v; }
function safeRow(r) { return r.map(safe); }

function txt(v) { return v == null || v === '' ? '' : "'" + v; }  // keep +91 numbers as text
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
