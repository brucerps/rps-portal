/* RPS Portal · Field collections (Dec 2026)
   Founder / HR / department heads upload each month's customer list (Excel or CSV from Google Sheets): who collects,
   on which date, customer, two phones, address, guarantor, amount. Each collector sees "My collections" for the day with
   call, navigate and route buttons, and records every visit; GPS is taken at that moment and checked against the
   customer's saved location. The founder's "Collections" screen shows, per person and day or month: assigned vs visited,
   ₹ due vs ₹ collected, goal %, visits made at the house, customers never visited, km travelled and the route.
   Needs crm-extra.js (location tracking, helpers). */
(function () {
  "use strict";
  var U = window.RPSX && RPSX.util; if (!U) return;
  var q = U.q, err = U.err, empty = U.empty, istDay = U.istDay, tmIST = U.tmIST, dtIST = U.dtIST;
  var NEAR = 200;   // metres: a visit within this distance of the customer's saved location counts as "at the house"
  var OUT = { collected: ["Collected", "c-mint"], partial: ["Part paid", "c-cyan"], promised: ["Promised", "c-violet"], not_home: ["Not at home", "c-amber"],
    refused: ["Refused", "c-fire"], wrong_address: ["Wrong address", "c-fire"], rescheduled: ["Rescheduled", "c-ion"], pending: ["Not visited", "c-ion"] };
  var inr = function (n) { return "₹" + Math.round(+n || 0).toLocaleString("en-IN"); };
  var roles = function () { return (window.SESS && SESS.roles) || []; };
  var isCollector = function () { return roles().indexOf("collections") >= 0; };
  var canManage = function () { return !!(window.FOUND || window.HRM || roles().indexOf("department_head") >= 0); };
  var tag = function (s) { var o = OUT[s] || [s, "c-ion"]; return "<span class='tag " + o[1] + "'>" + o[0] + "</span>"; };
  var tel = function (n) { return String(n || "").replace(/[^\d+]/g, ""); };
  var maps = function (it) { return it.home_lat != null ? it.home_lat + "," + it.home_lng : it.address || ""; };
  var dist = function (a, b, c, d) { return hav(a, b, c, d); };
  var msg = function (id, t, ok) { var m = document.getElementById(id); if (!m) return; m.style.color = ok === false ? "var(--bad)" : ok ? "var(--ok)" : "var(--soft)"; m.textContent = t || ""; };

  /* ---------- the collector's day */
  var MY = [];
  async function mine() {
    var dEl = document.getElementById("mc_day"); if (!dEl.value) dEl.value = istDay();
    var day = dEl.value; msg("mc_msg", "");
    try {
      var today = await q(SB.from("collection_items").select("*").eq("assigned_to", SESS.id).eq("due_date", day).order("customer_name"));
      var older = await q(SB.from("collection_items").select("*").eq("assigned_to", SESS.id).lt("due_date", day).not("status", "in", "(collected,wrong_address)").order("due_date").limit(200));
      MY = today.concat(older);
      var due = today.reduce(function (s, x) { return s + (+x.amount_due || 0); }, 0), got = today.reduce(function (s, x) { return s + Math.min(+x.amount_collected || 0, +x.amount_due || 0); }, 0);
      var seen = today.filter(function (x) { return x.visits > 0; }).length;
      document.getElementById("mc_stats").innerHTML =
        stat("c-ion", "₹", inr(due), "To collect today") + stat("c-mint", "✓", inr(got), "Collected so far") +
        stat("c-cyan", "◎", seen + "<small>/ " + today.length + "</small>", "Customers visited") +
        stat(due && got / due >= .8 ? "c-mint" : "c-amber", "%", (due ? Math.round(got / due * 100) : 0) + "<small>%</small>", "Of today’s goal");
      var open = today.filter(function (x) { return x.status !== "collected"; }).concat(older);
      var stops = open.map(maps).filter(Boolean).slice(0, 10);
      var r = document.getElementById("mc_route");
      if (stops.length) { var dest = stops.pop(); r.href = "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + encodeURIComponent(dest) + (stops.length ? "&waypoints=" + encodeURIComponent(stops.join("|")) : ""); r.hidden = false; }
      else r.hidden = true;
      document.getElementById("mc_list").innerHTML = (today.length ? today.map(card).join("") : empty("No customers for this day.")) +
        (older.length ? "<h3 style='margin:22px 0 8px'>Pending from earlier days (" + older.length + ")</h3>" + older.map(card).join("") : "");
    } catch (e) { msg("mc_msg", err(e), false); }
  }
  function stat(c, ic, v, l) { return "<div class='card stat " + c + "'><div class=ic>" + ic + "</div><b>" + v + "</b><span>" + l + "</span></div>"; }
  function card(it) {
    var bal = Math.max(0, it.amount_due - it.amount_collected), b = function (n, label) { return n ? "<a class='btn g s' href='tel:" + tel(n) + "'>" + label + "</a>" : ""; };
    return "<div class='card' style='margin:0 0 12px;padding:16px'><div style='display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap'>" +
      "<div><b style='font-size:17px'>" + esc(it.customer_name) + "</b>" + (it.ref ? " <span class=sm>· " + esc(it.ref) + "</span>" : "") +
      "<div class=sm style='margin-top:2px'>Due " + esc(it.due_date) + (it.promise_date ? " · promised " + esc(it.promise_date) : "") + " · " + it.visits + " visit" + (it.visits === 1 ? "" : "s") + "</div></div>" +
      "<div style='text-align:right'><b class=mono style='font-size:18px'>" + inr(bal) + "</b><div class=sm>of " + inr(it.amount_due) + "</div>" + tag(it.status) + "</div></div>" +
      (it.address ? "<p class=note style='margin:8px 0'>" + esc(it.address) + "</p>" : "") +
      (it.guarantor_name || it.guarantor_phone ? "<p class=sm style='margin:0 0 8px'>Guarantor: " + esc(it.guarantor_name || "") + (it.guarantor_phone ? " · " + esc(it.guarantor_phone) : "") + "</p>" : "") +
      "<div style='display:flex;gap:8px;flex-wrap:wrap'>" + b(it.phone1, "Call") + b(it.phone2, "Call 2") + b(it.guarantor_phone, "Guarantor") +
      (maps(it) ? "<a class='btn g s' target=_blank rel=noopener href='https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(maps(it)) + "'>Navigate</a>" : "") +
      (it.status !== "collected" ? "<button type=button class='btn s' onclick=\"RPSC.visit('" + it.id + "')\">Record visit <span class=ar>→</span></button>" : "") + "</div></div>";
  }
  function visit(id) {
    var it = MY.filter(function (x) { return x.id === id; })[0]; if (!it) return;
    var bal = Math.max(0, it.amount_due - it.amount_collected);
    ask({ k: "_ Visit", t: it.customer_name, ok: "Save visit", no: "Cancel",
      body: "<label for=cv_o>What happened?</label><select id=cv_o onchange=\"document.getElementById('cv_pay').hidden=!/^(collected|partial)$/.test(this.value);document.getElementById('cv_pr').hidden=this.value!=='promised'\">" +
        ["collected", "partial", "promised", "not_home", "refused", "wrong_address", "rescheduled"].map(function (k) { return "<option value=" + k + ">" + OUT[k][0] + "</option>"; }).join("") + "</select>" +
        "<div id=cv_pay><div class=f2><div><label for=cv_a>Amount received (₹)</label><input id=cv_a type=number inputmode=decimal min=1 value='" + bal + "'></div>" +
        "<div><label for=cv_m>Paid by</label><select id=cv_m><option value=cash>Cash</option><option value=upi>UPI</option><option value=cheque>Cheque</option><option value=bank>Bank transfer</option></select></div></div></div>" +
        "<div id=cv_pr hidden><label for=cv_d>Promised to pay on</label><input id=cv_d type=date min='" + istDay() + "'></div>" +
        "<label for=cv_n>Note</label><textarea id=cv_n rows=3 placeholder='e.g. Paid ₹2,000, rest on Friday. Spoke to his wife.'></textarea>" +
        "<p class=note>Your location is saved with this visit.</p>",
      onOk: async function () {   // the pop-up waits for this; a returned message keeps it open
        var o = document.getElementById("cv_o").value, a = +document.getElementById("cv_a").value || 0, md = document.getElementById("cv_m").value,
          pd = document.getElementById("cv_d").value || null, n = document.getElementById("cv_n").value.trim();
        if (/^(collected|partial)$/.test(o) && a <= 0) return "Enter the amount received.";
        if (o === "promised" && !pd) return "Pick the date they promised to pay.";
        if (o !== "collected" && n.split(/\s+/).filter(Boolean).length < 3) return "Add a short note (at least 3 words) on what happened.";
        document.getElementById("m_msg").textContent = "Getting your location…";
        var p = await getPos();
        if (p.err && U.lastFix()) { var f = U.lastFix(); if (Date.now() - f.t < 5 * 60e3) p = { la: f.la, ln: f.ln, ac: f.ac }; }
        try {
          var r = await q(SB.rpc("record_collection_visit", { p_item: id, p_outcome: o, p_amount: /^(collected|partial)$/.test(o) ? a : 0, p_mode: md, p_promise: pd,
            p_lat: p.err ? null : p.la, p_lng: p.err ? null : p.ln, p_accuracy: p.err ? null : p.ac, p_note: n || null }));
        } catch (e) { return err(e); }
        mine();
        toast("Visit saved", it.customer_name + " · " + OUT[r.status][0] + (r.distance_m != null ? " · " + (r.distance_m <= NEAR ? "at the house" : Math.round(r.distance_m) + " m from the house") : p.err ? " · no location" : " · location saved for next time"));
      } });
  }

  /* ---------- founder / HR report */
  var REP = { items: [], visits: [], track: [] }, CMAP = null;
  function range() {
    var d = document.getElementById("fc_day").value || istDay(), m = document.getElementById("fc_view").value === "month";
    var from = m ? d.slice(0, 8) + "01" : d, end = m ? new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).toISOString().slice(0, 10) : d;
    return { from: from, to: end, ts0: new Date(from + "T00:00:00+05:30").toISOString(), ts1: new Date(end + "T23:59:59+05:30").toISOString(), month: m };
  }
  async function report() {
    var dEl = document.getElementById("fc_day"); if (!dEl.value) dEl.value = istDay();
    var R = range(); msg("fc_msg", "Loading…");
    try {
      REP.items = await q(SB.from("collection_items").select("*,p:profiles!collection_items_assigned_to_fkey(full_name,employee_code)").gte("due_date", R.from).lte("due_date", R.to).limit(20000));
      REP.visits = await q(SB.from("collection_visits").select("*,it:collection_items(customer_name,amount_due,due_date,home_lat,home_lng,address),p:profiles!collection_visits_employee_id_fkey(full_name,employee_code)").gte("at", R.ts0).lte("at", R.ts1).order("at").limit(20000));
      REP.track = await q(SB.from("field_track").select("employee_id,kind,at,lat,lng").gte("at", R.ts0).lte("at", R.ts1).not("lat", "is", null).order("at").limit(50000));
      var by = {}, get = function (id, p) { return by[id] = by[id] || { p: p || {}, items: [], visits: [], km: 0, pts: 0 }; };
      REP.items.forEach(function (x) { get(x.assigned_to, x.p).items.push(x); });
      REP.visits.forEach(function (v) { get(v.employee_id, v.p).visits.push(v); });
      var lastPt = {}; REP.track.forEach(function (t) { if (!by[t.employee_id]) return; var l = lastPt[t.employee_id]; if (l && t.at.slice(0, 10) === l.at.slice(0, 10)) by[t.employee_id].km += dist(l.lat, l.lng, t.lat, t.lng); by[t.employee_id].pts++; lastPt[t.employee_id] = t; });
      var sel = document.getElementById("fc_emp"), keep = sel.value;
      sel.innerHTML = "<option value=''>Everyone (" + Object.keys(by).length + ")</option>" + Object.keys(by).map(function (k) { return "<option value='" + k + "'>" + esc((by[k].p.employee_code || "") + " · " + (by[k].p.full_name || "")) + "</option>"; }).join("");
      if (keep && by[keep]) sel.value = keep;
      var T = { due: 0, got: 0, n: 0, seen: 0 };
      document.getElementById("fc_tb").innerHTML = Object.keys(by).map(function (k) {
        var e = by[k], due = e.items.reduce(function (s, x) { return s + (+x.amount_due || 0); }, 0),
          got = e.visits.reduce(function (s, v) { return s + (+v.amount || 0); }, 0),
          seenIds = {}, at = 0, away = 0, unk = 0;
        e.visits.forEach(function (v) { seenIds[v.item_id] = 1; if (v.distance_m == null) unk++; else if (v.distance_m <= NEAR) at++; else away++; });
        var assigned = e.items.length, seen = e.items.filter(function (x) { return seenIds[x.id]; }).length, never = assigned - seen, pct = due ? Math.round(got / due * 100) : 0;
        T.due += due; T.got += got; T.n += assigned; T.seen += seen;
        var flags = [];
        if (assigned && seen / assigned < .6) flags.push("<span class='tag c-fire'>Low coverage</span>");
        if (away > at && away > 1) flags.push("<span class='tag c-fire'>Visits away from houses</span>");
        if (!R.month && assigned >= 5 && e.km / 1000 < 3) flags.push("<span class='tag c-amber'>Hardly moved</span>");
        if (!e.pts) flags.push("<span class='tag c-amber'>No tracking</span>");
        return "<tr><td><a href='#' onclick=\"event.preventDefault();document.getElementById('fc_emp').value='" + k + "';RPSC.detail()\"><b>" + esc(e.p.full_name || "") + "</b></a><br><span class=sm>" + esc(e.p.employee_code || "") + "</span></td>" +
          "<td class=n>" + seen + " / " + assigned + "</td><td class=n>" + inr(got) + "</td><td class=n>" + inr(due) + "</td>" +
          "<td><div class=bar style='min-width:80px'><i style='width:" + Math.min(100, pct) + "%;--c:var(" + (pct >= 80 ? "--c-mint" : pct >= 50 ? "--c-amber" : "--c-fire") + ")'></i></div><span class=sm>" + pct + "%</span></td>" +
          "<td class=n>" + at + " · <span style='color:var(--c-fire)'>" + away + "</span>" + (unk ? " · " + unk + "?" : "") + "</td><td class=n>" + never + "</td>" +
          "<td class=n>" + (e.km / 1000).toFixed(1) + " km</td><td>" + (flags.join(" ") || "<span class='tag c-mint'>On track</span>") + "</td></tr>";
      }).join("") || "<tr><td colspan=9>" + empty("Nothing assigned for this " + (R.month ? "month" : "day") + ". Upload a list above.") + "</td></tr>";
      document.getElementById("fc_stats").innerHTML = stat("c-ion", "₹", inr(T.due), "Due " + (R.month ? "this month" : "this day")) +
        stat("c-mint", "✓", inr(T.got), "Collected") + stat(T.due && T.got / T.due >= .8 ? "c-mint" : "c-amber", "%", (T.due ? Math.round(T.got / T.due * 100) : 0) + "<small>%</small>", "Goal reached") +
        stat("c-cyan", "◎", T.seen + "<small>/ " + T.n + "</small>", "Customers visited");
      msg("fc_msg", ""); detail();
    } catch (e) { msg("fc_msg", err(e), false); }
  }
  async function detail() {
    var k = document.getElementById("fc_emp").value, box = document.getElementById("fc_one"); box.hidden = !k; if (!k) return;
    var items = REP.items.filter(function (x) { return x.assigned_to === k; }), visits = REP.visits.filter(function (v) { return v.employee_id === k; });
    var vBy = {}; visits.forEach(function (v) { (vBy[v.item_id] = vBy[v.item_id] || []).push(v); });
    document.getElementById("fc_items").innerHTML = items.sort(function (a, b) { return a.due_date < b.due_date ? -1 : 1; }).map(function (it) {
      var vs = vBy[it.id] || [];
      return "<tr><td>" + esc(it.due_date) + "</td><td><b>" + esc(it.customer_name) + "</b>" + (it.ref ? "<br><span class=sm>" + esc(it.ref) + "</span>" : "") + "</td>" +
        "<td class=n>" + inr(it.amount_due) + "</td><td class=n>" + inr(it.amount_collected) + "</td><td>" + tag(it.status) + "</td>" +
        "<td>" + (vs.length ? vs.map(function (v) {
          return tmIST(v.at) + " " + (OUT[v.outcome] || [v.outcome])[0] + (v.amount ? " " + inr(v.amount) : "") + " · " +
            (v.distance_m == null ? (v.lat != null ? "<span class=sm>first visit, location saved</span>" : "<span class=sm>no GPS</span>") : v.distance_m <= NEAR ? "<span style='color:var(--c-mint)'>at house</span>" : "<b style='color:var(--c-fire)'>" + (v.distance_m >= 1000 ? (v.distance_m / 1000).toFixed(1) + " km" : v.distance_m + " m") + " away</b>") +
            (v.lat != null ? " <a class=sm target=_blank rel=noopener href='" + mapUrl(v.lat, v.lng) + "'>map</a>" : "") + (v.note ? "<br><span class=sm>" + esc(v.note) + "</span>" : "");
        }).join("<br>") : "<span class='tag c-fire'>Not visited</span>") + "</td></tr>";
    }).join("") || "<tr><td colspan=6>" + empty("No customers assigned.") + "</td></tr>";
    // map: customers (house), visits (where the visit was recorded) and the 15-minute route
    var el = document.getElementById("fc_map"), route = REP.track.filter(function (t) { return t.employee_id === k; });
    try {
      U.css("https://unpkg.com/leaflet@1.9.4/dist/leaflet.css");
      await U.load("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js", function () { return !!window.L; });
      if (CMAP) { CMAP.remove(); CMAP = null; } el.innerHTML = "";
      var all = [];
      CMAP = L.map(el, { scrollWheelZoom: false });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(CMAP);
      if (route.length) { var ll = route.map(function (t) { return [t.lat, t.lng]; }); all = all.concat(ll); L.polyline(ll, { color: "#8E95A6", weight: 2, opacity: .7, dashArray: "4 6" }).addTo(CMAP); }
      items.forEach(function (it) { if (it.home_lat == null) return; all.push([it.home_lat, it.home_lng]);
        L.circleMarker([it.home_lat, it.home_lng], { radius: 8, color: "#F2F1EC", weight: 2, fillColor: vBy[it.id] ? "#3ECF8E" : "#E10600", fillOpacity: 1 }).bindPopup("<b>" + esc(it.customer_name) + "</b><br>" + (OUT[it.status] || [it.status])[0] + " · " + inr(it.amount_collected) + " / " + inr(it.amount_due)).addTo(CMAP); });
      visits.forEach(function (v) { if (v.lat == null) return; all.push([v.lat, v.lng]);
        L.circleMarker([v.lat, v.lng], { radius: 5, color: "#E10600", weight: 2, fillColor: "#0b0d13", fillOpacity: 1 }).bindPopup(tmIST(v.at) + " · visit recorded for " + esc(v.it ? v.it.customer_name : "")).addTo(CMAP); });
      if (all.length) CMAP.fitBounds(L.latLngBounds(all).pad(0.15)); else el.innerHTML = empty("No locations yet for this person.");
    } catch (e) { el.innerHTML = empty("The map couldn’t load. Every visit in the table has a map link."); }
  }
  async function reportCsv() {
    var R = range();
    await U.saveFile("RPS-collections-" + (R.month ? R.from.slice(0, 7) : R.from) + ".csv", "text/csv;charset=utf-8", U.csvText(
      ["Due date", "Employee ID", "Employee", "Customer", "Ref", "Phone 1", "Phone 2", "Address", "Guarantor", "Guarantor phone", "Amount due", "Collected", "Status", "Visits", "Last visit", "Promised on"],
      REP.items.map(function (x) { return [x.due_date, x.p && x.p.employee_code, x.p && x.p.full_name, x.customer_name, x.ref, x.phone1, x.phone2, x.address, x.guarantor_name, x.guarantor_phone, x.amount_due, x.amount_collected, (OUT[x.status] || [x.status])[0], x.visits, x.last_visit_at ? dtIST(x.last_visit_at) : "", x.promise_date]; })));
  }

  /* ---------- upload the month's list */
  var HEAD = { employee_code: ["employeeid", "employeecode", "empid", "employee", "agentid", "agent", "collector", "staffid"],
    due_date: ["date", "duedate", "collectiondate", "visitdate", "day"], customer_name: ["customername", "customer", "name", "borrower", "borrowername"],
    ref: ["ref", "loanno", "loannumber", "accountno", "accountnumber", "account", "reference", "customerid"],
    phone1: ["phone1", "phone", "mobile", "mobile1", "phonenumber", "mobilenumber", "contact", "contact1"], phone2: ["phone2", "mobile2", "alternatephone", "altphone", "alternate", "contact2", "phonenumber2"],
    address: ["address", "houseaddress", "homeaddress", "residentialaddress"], guarantor_name: ["guarantor", "guarantorname"],
    guarantor_phone: ["guarantorphone", "guarantormobile", "guarantornumber", "guarantorcontact"], amount_due: ["amount", "amountdue", "due", "dueamount", "emi", "amounttocollect", "balance"],
    location: ["location", "maplink", "googlemaps", "googlemapslink", "latlng", "coordinates", "pin"] };
  function key(h) { h = String(h || "").toLowerCase().replace(/[^a-z0-9]/g, ""); for (var k in HEAD) if (HEAD[k].indexOf(h) >= 0) return k; return null; }
  function iso(v) {
    if (v instanceof Date && !isNaN(v)) return new Date(v.getTime() - v.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    if (typeof v === "number" && v > 30000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
    v = String(v || "").trim(); var m;
    if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[3]).slice(-2);
    if ((m = v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/))) { var y = m[3].length === 2 ? "20" + m[3] : m[3]; return y + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2); }   // Indian day/month/year
    return null;
  }
  function phone(v) { var d = String(v == null ? "" : v).replace(/[^\d+]/g, ""); if (/^\d{10}$/.test(d)) return "+91" + d; if (/^91\d{10}$/.test(d)) return "+" + d; return d || null; }
  async function upload(file) {
    if (!file) return; msg("fc_up", "Reading " + file.name + "…");
    try {
      await U.load("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js", function () { return !!(window.XLSX && XLSX.read); });
      var wb = XLSX.read(await file.arrayBuffer(), { cellDates: true }), ws = wb.Sheets[wb.SheetNames[0]];
      var raw = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
      if (!raw.length) return msg("fc_up", "The file has no rows.", false);
      var cols = {}; Object.keys(raw[0]).forEach(function (h) { var k = key(h); if (k && !cols[k]) cols[k] = h; });
      var need = ["employee_code", "due_date", "customer_name", "amount_due"].filter(function (k) { return !cols[k]; });
      if (need.length) return msg("fc_up", "Missing columns: " + need.map(function (k) { return { employee_code: "Employee ID", due_date: "Date", customer_name: "Customer name", amount_due: "Amount" }[k]; }).join(", ") + ". Download the template to see the headings.", false);
      var rows = [], bad = 0;
      raw.forEach(function (r) {
        var o = {}; Object.keys(cols).forEach(function (k) { o[k] = r[cols[k]]; });
        if (!String(o.customer_name || "").trim()) return;
        o.due_date = iso(o.due_date); o.amount_due = +String(o.amount_due).replace(/[^\d.]/g, "");
        ["phone1", "phone2", "guarantor_phone"].forEach(function (k) { o[k] = phone(o[k]); });
        ["employee_code", "customer_name", "ref", "address", "guarantor_name", "location"].forEach(function (k) { if (o[k] != null) o[k] = String(o[k]).trim(); });
        if (!o.due_date || !isFinite(o.amount_due)) { bad++; return; }
        rows.push(o);
      });
      var months = {}; rows.forEach(function (r) { months[r.due_date.slice(0, 7)] = 1; });
      var okGo = confirmUpload(rows.length, bad, Object.keys(months).join(", "), file.name);
      if (!(await okGo)) return msg("fc_up", "Upload cancelled.");
      var added = 0, errs = [];
      for (var i = 0; i < rows.length; i += 400) {
        msg("fc_up", "Uploading " + Math.min(i + 400, rows.length) + " of " + rows.length + "…");
        var r = await q(SB.rpc("import_collections", { p_rows: rows.slice(i, i + 400), p_batch: file.name + " · " + istDay() }));
        added += r.added; (r.errors || []).forEach(function (e) { errs.push("Row " + (e.row + i + 1) + ": " + e.error); });
      }
      msg("fc_up", added + " customers added." + (bad ? " " + bad + " rows skipped (bad date or amount)." : "") + (errs.length ? " " + errs.length + " problems: " + errs.slice(0, 5).join("; ") + (errs.length > 5 ? "…" : "") : ""), !errs.length);
      report();
    } catch (e) { msg("fc_up", err(e), false); }
    finally { document.getElementById("fc_file").value = ""; }
  }
  function confirmUpload(n, bad, months, name) {
    return new Promise(function (res) {
      ask({ k: "_ Upload", t: "Add " + n + " customers?", ok: "Upload", no: "Cancel",
        body: "<p>From <b>" + esc(name) + "</b>, for " + esc(months || "—") + "." + (bad ? " " + bad + " rows will be skipped because the date or amount couldn’t be read." : "") + "</p><p class=note>Uploading the same file twice adds the customers twice.</p>",
        onOk: function () { mClose(); res(true); }, onCancel: function () { res(false); } });
    });
  }
  async function template() {
    await U.saveFile("RPS-collections-template.csv", "text/csv;charset=utf-8", U.csvText(
      ["Employee ID", "Date", "Customer name", "Loan / account no", "Phone 1", "Phone 2", "Address", "Guarantor name", "Guarantor phone", "Amount", "Google Maps location (optional)"],
      [["RPS014", "01/12/2026", "Ramesh Kumar", "LN-1042", "9876543210", "9123456780", "12-3-45, Sagar Nagar, Visakhapatnam 530045", "Suresh Kumar", "9988776655", "2500", "17.7590, 83.3540"]]));
  }

  /* ---------- screens and menus */
  function sections() {
    var host = document.getElementById("ffield") || document.getElementById("sleads"); if (!host || document.getElementById("mycol")) return;
    host.insertAdjacentHTML("afterend",
      '<section class="sec" id="mycol"><div class="card"><div class="ttl-r"><div><span class="mono">_ Collections</span><h3>My collections.</h3></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><input type="date" id="mc_day" onchange="RPSC.mine()" style="margin:0;width:auto"><button type=button class="btn g s" onclick="RPSC.mine()">Refresh</button>' +
      '<a class="btn s" id="mc_route" target="_blank" rel="noopener" hidden>Today’s route in Google Maps <span class="ar">→</span></a></div></div>' +
      '<p class="note" id="mc_msg" role="status"></p><div class="g4" id="mc_stats" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:10px 0 18px"></div>' +
      '<p class="note">Record every visit at the customer’s door, even when they don’t pay. Your location is saved with it. Location is also recorded every 15 minutes while you’re punched in.</p></div>' +
      '<div id="mc_list"></div></section>' +
      '<section class="sec" id="fcol"><div class="card"><div class="ttl-r"><div><span class="mono">_ Field collections</span><h3>Collections.</h3></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><select id="fc_view" onchange="RPSC.report()" style="margin:0;width:auto"><option value="day">Day</option><option value="month">Month</option></select>' +
      '<input type="date" id="fc_day" onchange="RPSC.report()" style="margin:0;width:auto"><select id="fc_emp" onchange="RPSC.detail()" style="margin:0;width:auto;min-width:200px"></select>' +
      '<button type=button class="btn g s" onclick="RPSC.report()">Refresh</button><button type=button class="btn g s" onclick="RPSC.reportCsv()">Download CSV</button></div></div>' +
      '<p class="note" id="fc_msg" role="status"></p><div id="fc_stats" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:10px 0 18px"></div>' +
      '<div class="tw"><table><thead><tr><th>Employee</th><th class="n">Visited</th><th class="n">Collected</th><th class="n">Due</th><th>Goal</th><th class="n">At house · away</th><th class="n">Never visited</th><th class="n">Travelled</th><th>Check</th></tr></thead><tbody id="fc_tb"></tbody></table></div>' +
      '<p class="note">“At house” means the visit was recorded within ' + NEAR + ' m of the customer’s saved location. “Away” visits were recorded somewhere else: ask about them. The first visit to each customer saves the house location, unless your list has a Google Maps location.</p></div>' +
      '<div class="card" id="fc_one" hidden><div class="ttl-r"><div><span class="mono">_ One person</span><h3>Customers, visits and route.</h3></div></div>' +
      '<p class="note">On the map: big dots are customers’ houses (green = visited, red = not visited), small dots are where visits were recorded, and the dashed line is the 15-minute route.</p>' +
      '<div id="fc_map" style="height:400px;border-radius:14px;overflow:hidden;margin:10px 0 16px;background:#0b0d13"></div>' +
      '<div class="tw"><table><thead><tr><th>Due</th><th>Customer</th><th class="n">Due</th><th class="n">Collected</th><th>Status</th><th>Visits</th></tr></thead><tbody id="fc_items"></tbody></table></div></div>' +
      '<div class="card"><div class="ttl-r"><div><span class="mono">_ Upload</span><h3>Add the month’s customer list.</h3></div></div>' +
      '<p class="note">Excel or CSV (in Google Sheets: File → Download → .xlsx or .csv). Columns: Employee ID, Date, Customer name, Phone 1, Phone 2, Address, Guarantor name, Guarantor phone, Amount. Optional: Loan/account no, Google Maps location (“17.759, 83.354”). Dates as day/month/year.</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><label class="btn s" style="margin:0;cursor:pointer">Choose file<input type="file" id="fc_file" accept=".xlsx,.xls,.csv" hidden onchange="RPSC.upload(this.files[0])"></label>' +
      '<button type=button class="btn g s" onclick="RPSC.template()">Download template</button></div><p class="note" id="fc_up" role="status"></p></div></section>');
  }
  function menus() {
    if (window.FDN && !FDN.some(function (x) { return x[0] === "fcol"; })) FDN.push(["fcol", "Collections"]);
    if (window.HRN && !HRN.some(function (x) { return x[0] === "fcol"; })) HRN.push(["fcol", "Collections"]);
    if (window.S && S.nav && !S.nav.rpsc) {
      var _n = S.nav; S.nav = function () {
        var L = _n.apply(this, arguments); if (!window.SESS) return L;
        if (isCollector() && !L.some(function (x) { return x[0] === "mycol"; })) L.push(["mycol", "My collections"]);
        if (!FOUND && !HRM && roles().indexOf("department_head") >= 0 && !L.some(function (x) { return x[0] === "fcol"; })) L.push(["fcol", "Collections"]);
        return L; }; S.nav.rpsc = 1;
    }
    if (window.R && typeof R === "object") { R.mycol = mine; R.fcol = report; }
  }
  window.RPSC = { mine: mine, visit: visit, report: report, detail: detail, reportCsv: reportCsv, upload: upload, template: template, _iso: iso, _key: key };
  sections(); menus();
})();
