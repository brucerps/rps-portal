/* RPS Portal · extras (Dec 2026)
   1. Leads download: Excel / CSV on phone and laptop, and "Send to Google Sheet" for the founder
   2. Website enquiries: the "Talk to us" form on rockpapersscissors.in, for the founder and the sales team
   3. Field sales tracking (employees with the Field sales role): login / logout / punch in / punch out with location,
      and a location every 15 minutes while punched in. In the Android app it keeps running with the phone locked.
   4. Field team (founder + HR): each person's day, route map, gaps, CSV download; Google Sheets connection settings
   Loaded after the main portal script; it wraps a few of its functions instead of changing them. */
(function () {
  "use strict";
  var EVERY = 15 * 60e3;                     // one location every 15 minutes on duty
  // small helpers (the sales module keeps its own copies private)
  async function q(p) { var r = await p; if (r.error) throw r.error; return r.data; }
  function err(e) { return window.S && S.err ? S.err(e) : ((e && e.message) || String(e || "Something went wrong.")); }
  function empty(t) { return "<p class=note style='padding:14px 0'>" + t + "</p>"; }
  var CAP = window.Capacitor, APP = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
  function plug(n) { try { return APP ? (CAP.Plugins[n] || (CAP.registerPlugin && CAP.registerPlugin(n))) : null; } catch (e) { return null; } }
  function isField() { return !!(window.SESS && (SESS.roles || []).some(function (r) { return r === "field_sales" || r === "collections"; })); }
  function salesy() { return FOUND || (SESS && (SESS.roles || []).some(function (r) { return ["sales", "telecaller", "department_head", "lead_generation", "field_sales"].indexOf(r) >= 0; })); }
  function istDay(d) { return new Date((d ? new Date(d) : new Date()).getTime() + 330 * 6e4).toISOString().slice(0, 10); }
  function tmIST(t) { return new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }); }
  function dtIST(t) { return new Date(t).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }); }
  function load(src, test) { return new Promise(function (ok, no) { if (test()) return ok(); var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { no(new Error("Couldn’t load " + src)); }; document.head.appendChild(s); }); }
  function css(href) { if (document.querySelector("link[href='" + href + "']")) return; var l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.appendChild(l); }

  /* ---------- saving a file: browser download on laptops / phone browsers, share sheet in the Android app */
  async function saveFile(name, mime, data /* string or Uint8Array */) {
    if (APP) {
      var FS = plug("Filesystem"), SH = plug("Share");
      if (FS && SH) {
        var b64 = typeof data === "string" ? btoa(unescape(encodeURIComponent(data))) : (function (u) { var s = ""; for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); })(data);
        var w = await FS.writeFile({ path: name, data: b64, directory: "CACHE" });
        await SH.share({ title: name, url: w.uri, dialogTitle: "Save or send " + name });
        return;
      }
    }
    var blob = new Blob([data], { type: mime }), url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function csvText(head, rows) {
    var c = function (v) { v = v == null ? "" : String(v);
      if (/^(=|@|[+-][^0-9\s]|\t|\r)/.test(v)) v = "'" + v;   // stop spreadsheet formula injection
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return "﻿" + [head].concat(rows).map(function (r) { return r.map(c).join(","); }).join("\r\n");
  }

  /* ---------- 1. Leads download */
  var LH = [["lead_code", "Lead"], ["business", "Business"], ["contact_name", "Contact"], ["designation", "Designation"], ["phone", "Phone"], ["email", "Email"],
    ["city", "City"], ["state", "State"], ["industry", "Industry"], ["website", "Website"], ["instagram", "Instagram"], ["status", "Status"], ["stage", "Stage"],
    ["services", "Services"], ["why_now", "Why now"], ["estimated_value", "Est. value (₹)"], ["assigned_to", "Assigned to"], ["next_action_at", "Next action"],
    ["created_at", "Added on"], ["source", "Source"]];
  async function exportLeads(kind) {
    var m = document.getElementById("sl_dlmsg"); m.style.color = "var(--soft)"; m.textContent = kind === "sheet" ? "Sending to Google Sheets…" : "Preparing your file…";
    try {
      if (kind === "sheet") {
        var n = await q(SB.rpc("push_leads_to_sheet"));
        m.style.color = "var(--ok)"; m.textContent = n + " leads sent. They appear in the “Leads” tab of your RPS Data sheet within a minute."; return;
      }
      // only leads still in play: invalid / lost / won stay out of the file
      var rows = (await q(SB.rpc("leads_export"))).filter(function (r) { return ["invalid", "lost", "won"].indexOf(r.status) < 0; });
      var fmt = function (r, k) { var v = r[k]; return (k === "next_action_at" || k === "created_at") && v ? dtIST(v) : v; };
      var data = rows.map(function (r) { return LH.map(function (h) { return fmt(r, h[0]); }); }), head = LH.map(function (h) { return h[1]; });
      var stamp = istDay(), name = "RPS-leads-" + stamp;
      if (kind === "csv") await saveFile(name + ".csv", "text/csv;charset=utf-8", csvText(head, data));
      else {
        await load("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js", function () { return !!window.XLSX; });
        var ws = XLSX.utils.aoa_to_sheet([head].concat(data)); ws["!cols"] = head.map(function (h, i) { return { wch: [8, 26, 20, 16, 16, 26, 12, 12, 14, 24, 24, 14, 14, 22, 40, 12, 16, 18, 18, 14][i] || 14 }; });
        var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Leads");
        await saveFile(name + ".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array" })));
      }
      m.style.color = "var(--ok)"; m.textContent = rows.length + " active leads saved" + (APP ? ". Pick where to keep the file." : " to your Downloads.") +
        (kind === "csv" ? " To open it in Google Sheets: sheets.new → File → Import → Upload this file." : "");
    } catch (e) { m.style.color = "var(--bad)"; m.textContent = err(e); }
  }
  function leadsButtons() {
    var g = document.getElementById("sl_imp"); if (!g || document.getElementById("sl_dl")) return;
    var box = document.createElement("span"); box.id = "sl_dl"; box.style.cssText = "display:contents";
    box.innerHTML = "<button type=button class='btn g s' onclick=\"RPSX.exportLeads('xlsx')\">Download Excel</button>" +
      "<button type=button class='btn g s' onclick=\"RPSX.exportLeads('csv')\" title='CSV file that opens in Google Sheets'>Download for Google Sheets (CSV)</button>" +
      (FOUND ? "<button type=button class='btn g s' onclick=\"RPSX.exportLeads('sheet')\">Send to Google Sheet</button>" : "");
    g.parentNode.appendChild(box);
    var p = document.createElement("p"); p.className = "note"; p.id = "sl_dlmsg"; p.setAttribute("role", "status"); p.style.margin = "8px 0 0";
    g.closest(".ttl-r").insertAdjacentElement("afterend", p);
  }

  /* ---------- 2. Website enquiries */
  var EST = { new: ["New", "c-fire"], contacted: ["Contacted", "c-amber"], added_to_crm: ["Added to CRM", "c-mint"], spam: ["Spam", "c-ion"] };
  async function enquiries() {
    var tb = document.getElementById("we_tb"), f = document.getElementById("we_f").value, m = document.getElementById("we_msg"); m.textContent = "";
    try {
      var qy = SB.from("website_enquiries").select("*").order("created_at", { ascending: false }).limit(300);
      if (f) qy = qy.eq("status", f);
      var rows = await q(qy); ENQ = rows;
      document.getElementById("we_n").textContent = rows.filter(function (r) { return r.status === "new"; }).length;
      tb.innerHTML = rows.map(function (r) {
        var s = EST[r.status] || [r.status, "c-ion"], ph = r.phone ? String(r.phone).replace(/[^\d+]/g, "") : "";
        return "<tr><td>" + esc(dtIST(r.created_at)) + "</td><td><b>" + esc(r.name) + "</b>" + (r.company ? "<br><span class=sm>" + esc(r.company) + "</span>" : "") + "</td>" +
          "<td>" + (ph ? "<a href='tel:" + esc(ph) + "'>" + esc(r.phone) + "</a> · <a href='https://wa.me/" + esc(ph.replace(/^\+/, "")) + "' target=_blank rel=noopener>WhatsApp</a>" : "") + (r.email ? "<br><a href='mailto:" + esc(r.email) + "'>" + esc(r.email) + "</a>" : "") + "</td>" +
          "<td>" + esc(r.service || "–") + (r.budget ? "<br><span class=sm>" + esc(r.budget) + "</span>" : "") + "</td>" +
          "<td style='max-width:340px;white-space:pre-wrap'>" + esc(r.message || "") + "</td>" +
          "<td><span class='tag " + s[1] + "'>" + esc(s[0]) + "</span><br><select class=sm style='margin-top:6px;width:auto' onchange=\"RPSX.enqSet('" + r.id + "',this.value)\">" +
          Object.keys(EST).map(function (k) { return "<option value=" + k + (k === r.status ? " selected" : "") + ">" + EST[k][0] + "</option>"; }).join("") + "</select></td></tr>";
      }).join("") || "<tr><td colspan=6>" + empty("No enquiries yet. New ones from the website appear here, and you get an email.") + "</td></tr>";
    } catch (e) { m.style.color = "var(--bad)"; m.textContent = err(e); }
  }
  var ENQ = [];
  async function enqSet(id, st) {
    try { await q(SB.from("website_enquiries").update({ status: st, handled_by: SESS.id, handled_at: new Date().toISOString() }).eq("id", id)); enquiries(); }
    catch (e) { var m = document.getElementById("we_msg"); m.style.color = "var(--bad)"; m.textContent = err(e); }
  }
  async function enqCsv() {
    var head = ["Received", "Name", "Business", "Phone", "Email", "Wants", "Budget", "Message", "Page", "Status"];
    await saveFile("RPS-website-enquiries-" + istDay() + ".csv", "text/csv;charset=utf-8", csvText(head, ENQ.map(function (r) {
      return [dtIST(r.created_at), r.name, r.company, r.phone, r.email, r.service, r.budget, r.message, r.page, (EST[r.status] || [r.status])[0]];
    })));
  }

  /* ---------- 3. Field sales tracking (on the field employee's phone) */
  var FT = { on: false, watch: null, bg: null, timer: null, fix: null, sent: 0 };
  var QKEY = function () { return "rps_ftq_" + (SESS && SESS.id); }, CKEY = function () { return "rps_ft_ok_" + (SESS && SESS.id); };
  function queue() { try { return JSON.parse(localStorage.getItem(QKEY())) || []; } catch (e) { return []; } }
  function setQueue(a) { try { localStorage.setItem(QKEY(), JSON.stringify(a.slice(-500))); } catch (e) { } }
  async function battery() { try { if (navigator.getBattery) { var b = await navigator.getBattery(); return Math.round(b.level * 100); } } catch (e) { } return null; }
  async function flush() {
    var a = queue(); if (!a.length || !SB || !SESS) return;
    var r = await SB.from("field_track").insert(a); if (!r.error) setQueue([]);
  }
  async function record(kind, fix, note, extra) {
    if (!SESS || !SB) return;
    var row = { kind: kind, at: new Date().toISOString(), source: APP ? "app" : "web", battery: await battery(), note: note || null };
    if (fix && fix.la != null) { row.lat = fix.la; row.lng = fix.ln; row.accuracy = fix.ac; }
    row.trip_m = Math.min(500000, Math.round(odo())); odoReset();          // metres moved since the last saved row, added up on the phone
    if (extra) Object.keys(extra).forEach(function (k) { row[k] = extra[k]; });
    var a = queue(); a.push(row); setQueue(a);       // saved on the phone first, so nothing is lost without signal
    try { await flush(); } catch (e) { }
    if (kind === "ping" || kind === "punch_in") FT.sent = Date.now();
    paintCard();
  }
  // odometer: adds up the distance between good GPS fixes while on duty (ignores jitter, poor fixes and impossible jumps)
  var OKEY = function () { return "rps_odo_" + (SESS && SESS.id); };
  function odoGet() { try { return JSON.parse(localStorage.getItem(OKEY())) || { m: 0, last: null }; } catch (e) { return { m: 0, last: null }; } }
  function odoSet(o) { try { localStorage.setItem(OKEY(), JSON.stringify(o)); } catch (e) { } }
  function odo() { return odoGet().m || 0; }
  function odoReset() { var o = odoGet(); o.m = 0; odoSet(o); }
  function odoAdd(f) {
    if (!FT.on || f.ac > 50) return;
    var o = odoGet(), l = o.last;
    if (l) {
      var d = hav(l.la, l.ln, f.la, f.ln), s = (f.t - l.t) / 1000;
      if (d < 25) return;                                   // standing still: GPS wobble, not travel
      if (s > 0 && d / s > 42) return;   // faster than 150 km/h: a bad GPS jump; keep measuring from the last good point
      o.m += d;
    }
    o.last = { la: f.la, ln: f.ln, t: f.t }; odoSet(o);
  }
  function onFix(la, ln, ac) { FT.fix = { la: +(+la).toFixed(6), ln: +(+ln).toFixed(6), ac: Math.round(ac || 0), t: Date.now() }; odoAdd(FT.fix); due(); }
  async function due() {
    if (!FT.on || Date.now() - FT.sent < EVERY - 20e3) return;
    var f = FT.fix && Date.now() - FT.fix.t < 5 * 60e3 ? FT.fix : null;
    if (!f) { var p = await getPos(); if (!p.err) f = { la: p.la, ln: p.ln, ac: p.ac }; }
    if (Date.now() - FT.sent < EVERY - 20e3) return;     // another call already sent it
    await record("ping", f, f ? null : "Location unavailable (GPS off or no signal)");
  }
  async function start() {
    if (FT.on || !isField()) return; FT.on = true;
    var BG = plug("BackgroundGeolocation");
    if (BG) {
      try {
        FT.bg = await BG.addWatcher({ backgroundTitle: "RPS · location tracking on", backgroundMessage: "Recording your field visits every 15 minutes until you punch out.", requestPermissions: true, stale: false, distanceFilter: 0 },
          function (loc, e) { if (e) { if (e.code === "NOT_AUTHORIZED") toast("Location is off for the RPS app", "Open Settings → Apps → Rock Papers Scissors → Permissions → Location → Allow all the time / while using.", null, "warn"); return; } if (loc) onFix(loc.latitude, loc.longitude, loc.accuracy); });
      } catch (e) { FT.bg = null; }
    }
    if (!FT.bg && navigator.geolocation) {
      try { FT.watch = navigator.geolocation.watchPosition(function (p) { onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy); }, function () { }, { enableHighAccuracy: true, maximumAge: 60e3, timeout: 30e3 }); } catch (e) { }
    }
    clearInterval(FT.timer); FT.timer = setInterval(function () { due(); flush().catch(function () { }); }, 60e3);
    paintCard();
  }
  async function stop() {
    var o = odoGet(); o.last = null; odoSet(o);
    FT.on = false; clearInterval(FT.timer); FT.timer = null;
    if (FT.watch != null) { try { navigator.geolocation.clearWatch(FT.watch); } catch (e) { } FT.watch = null; }
    if (FT.bg) { try { await plug("BackgroundGeolocation").removeWatcher({ id: FT.bg }); } catch (e) { } FT.bg = null; }
    paintCard();
  }
  function consent() {
    return new Promise(function (res) {
      try { if (localStorage.getItem(CKEY())) return res(true); } catch (e) { }
      ask({ k: "_ Field tracking", t: "Location tracking while you’re on duty", ok: "I agree", no: "Not now", noCancel: false,
        body: "<p>You’re in the field sales team, so the RPS portal records your location:</p><ul style='margin:8px 0 12px 18px;line-height:1.6'>" +
          "<li>when you log in, log out, punch in and punch out</li><li>every 15 minutes <b>only between punch in and punch out</b></li>" +
          "<li>never after you punch out, on leave or on days off</li></ul><p class=note>The founder and HR can see it to plan routes, confirm client visits and keep you safe. It’s kept for 12 months under RPS’s employee privacy policy. In the Android app a “Location tracking on” notification shows whenever it’s running. You can ask HR for a copy or to correct it.</p>",
        onOk: function () { try { localStorage.setItem(CKEY(), new Date().toISOString()); } catch (e) { } record("consent", null, "Agreed to on-duty location tracking"); mClose(); res(true); },
        onCancel: function () { res(false); } });
    });
  }
  // hooks into the portal: punch in / out, sign in / out
  function hook() {
    var _dp = window.doPunch;
    if (_dp && !_dp.rpsx) {
      window.doPunch = function (rec, kind) {
        _dp(rec, kind);
        if (!isField() || (rec && rec.viaTrip)) return;   // trips record their own start / end
        var fix = rec && rec.la != null ? { la: rec.la, ln: rec.ln, ac: rec.ac } : FT.fix;
        if (kind === "in") consent().then(function (ok) { record("punch_in", fix, ok ? null : "Did not agree to tracking"); if (ok) start(); });
        else { record("punch_out", fix); stop(); }
      };
      window.doPunch.rpsx = 1;
    }
    var _ls = window.logStart, _lo = window.logStop;
    if (_ls && !_ls.rpsx) {
      window.logStart = function () {
        _ls.apply(this, arguments);
        if (!isField()) return;
        getPos().then(function (p) { record("login", p.err ? null : p, p.err || null); });
        try { if (typeof openS === "function" && openS()) consent().then(function (ok) { if (ok) start(); }); } catch (e) { }
      };
      window.logStart.rpsx = 1;
    }
    if (_lo && !_lo.rpsx) {
      window.logStop = function () { if (isField()) { record("logout", FT.fix); stop(); } _lo.apply(this, arguments); };
      window.logStop.rpsx = 1;
    }
    addEventListener("online", function () { flush().catch(function () { }); });
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") due(); });
  }
  /* ---------- the trip: Start trip (selfie) → Lunch break → Back from lunch → End trip */
  var TKEY = function () { return "rps_trip_" + (SESS && SESS.id); };
  function trip() { try { var t = JSON.parse(localStorage.getItem(TKEY())); if (t && t.day === istDay()) return t; } catch (e) { } return { day: istDay(), st: (typeof openS === "function" && openS()) ? "on" : "off" }; }
  function setTrip(t) { t.day = istDay(); try { localStorage.setItem(TKEY(), JSON.stringify(t)); } catch (e) { } paintCard(); }
  var TBUSY = false;
  async function tripAct(act) {
    if (TBUSY) return; TBUSY = true; var m = document.getElementById("tr_msg"), say = function (t, bad) { if (m) { m.style.color = bad ? "var(--bad)" : "var(--soft)"; m.textContent = t; } };
    try {
      var t = trip();
      if (act === "start") {
        if (!(await consent())) return say("Tracking needs your agreement to start the trip.", true);
        say("Take a selfie to start your trip…");
        var shot = await selfie(); if (!shot) return say("");
        say("Getting your location…"); var p = await getPos(), fix = p.err ? FT.fix : { la: p.la, ln: p.ln, ac: p.ac };
        say("Saving your selfie…");
        var path = SESS.id + "/" + istDay() + "/start-" + Date.now() + ".jpg";
        var up = await SB.storage.from("field-photos").upload(path, shot, { contentType: "image/jpeg", upsert: false });
        if (up.error) return say("Selfie didn’t upload: " + err(up.error) + " Check your internet and try again.", true);
        var sig = await SB.storage.from("field-photos").createSignedUrl(path, 365 * 86400);
        await record("trip_start", fix, p.err ? p.err : null, { photo_path: path, photo_url: sig.data && sig.data.signedUrl || null });
        await start(); setTrip({ st: "on", start: Date.now() });
        try { if (typeof openS === "function" && !openS()) window.doPunch(fix ? { la: fix.la, ln: fix.ln, ac: fix.ac, ok: true, viaTrip: true } : { ok: true, viaTrip: true }, "in"); } catch (x) { }   // attendance punch in
        paintCard(); say("Trip started at " + tmIST(Date.now()) + ". Have a good day.");
      } else if (act === "lunch") {
        var p2 = await getPos(); await record("lunch_start", p2.err ? FT.fix : { la: p2.la, ln: p2.ln, ac: p2.ac });
        t.st = "lunch"; t.lunch = Date.now(); setTrip(t); say("Lunch break started at " + tmIST(Date.now()) + ".");
      } else if (act === "back") {
        var p3 = await getPos(); await record("lunch_end", p3.err ? FT.fix : { la: p3.la, ln: p3.ln, ac: p3.ac });
        var mins = t.lunch ? Math.round((Date.now() - t.lunch) / 6e4) : null;
        t.st = "on"; t.back = Date.now(); setTrip(t); say("Back on the road. Lunch was " + (mins != null ? mins + " minutes" : "recorded") + ".");
      } else if (act === "end") {
        if (!confirm("End today’s trip? Tracking stops until you start a new trip.")) return;
        var p4 = await getPos(), f4 = p4.err ? FT.fix : { la: p4.la, ln: p4.ln, ac: p4.ac };
        await record("trip_end", f4, p4.err || null);
        t.st = "done"; t.end = Date.now(); setTrip(t); await stop();
        try { if (typeof openS === "function" && openS()) window.doPunch(f4 ? { la: f4.la, ln: f4.ln, ac: f4.ac, ok: true, viaTrip: true } : { ok: true, viaTrip: true }, "out"); } catch (x) { }   // attendance punch out
        paintCard(); say("Trip ended at " + tmIST(Date.now()) + ". Thank you.");
      }
    } catch (e) { say(err(e), true); }
    finally { TBUSY = false; }
  }
  // live front-camera selfie (no gallery photos); falls back to the phone's camera app if live video isn't available
  function selfie() {
    return new Promise(function (res) {
      var stream = null, done = function (b) { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); mClose(); res(b); };
      var toJpeg = function (src, w0, h0) { var s = Math.min(1, 720 / Math.max(w0, h0)), c = document.createElement("canvas"); c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
        var x = c.getContext("2d"); x.drawImage(src, 0, 0, c.width, c.height);
        x.font = "bold " + Math.round(c.width / 28) + "px sans-serif"; x.fillStyle = "rgba(0,0,0,.55)"; x.fillRect(0, c.height - c.width / 14, c.width, c.width / 14);
        x.fillStyle = "#fff"; x.fillText((SESS.code || "") + " · " + new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }), 10, c.height - c.width / 40);
        return new Promise(function (ok) { c.toBlob(ok, "image/jpeg", .8); }); };
      ask({ k: "_ Start trip", t: "Take a selfie", ok: "Take selfie", no: "Cancel",
        body: "<div style='position:relative;border-radius:14px;overflow:hidden;background:#000;aspect-ratio:3/4;max-height:52vh;margin:0 auto'><video id=sf_v playsinline autoplay muted style='width:100%;height:100%;object-fit:cover;transform:scaleX(-1)'></video></div>" +
          "<p class=note id=sf_n style='margin-top:8px'>Face the camera in good light. The photo is saved with today’s date, time and your ID.</p>" +
          "<input type=file id=sf_f accept='image/*' capture=user hidden>",
        onOk: async function () {
          var v = document.getElementById("sf_v");
          if (stream && v.videoWidth) { var b = await toJpeg(v, v.videoWidth, v.videoHeight); done(b); return false; }
          document.getElementById("sf_f").click(); return "Opening the camera…";
        },
        onCancel: function () { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); res(null); },
        after: function () {
          var f = document.getElementById("sf_f");
          f.onchange = function () { var file = f.files[0]; if (!file) return; var img = new Image(); img.onload = function () { toJpeg(img, img.naturalWidth, img.naturalHeight).then(done); }; img.src = URL.createObjectURL(file); };
          if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
            navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 960 } }, audio: false })
              .then(function (s) { stream = s; document.getElementById("sf_v").srcObject = s; })
              .catch(function () { document.getElementById("sf_n").textContent = "Camera preview isn’t available here. Press Take selfie to open the camera."; });
        } });
    });
  }
  // dashboard card for field staff
  function paintCard() {
    var dash = document.getElementById("dash"); if (!dash || !isField()) return;
    var c = document.getElementById("ft_card");
    if (!c) { c = document.createElement("div"); c.className = "card"; c.id = "ft_card"; var first = dash.querySelector(".card"); dash.insertBefore(c, first ? first.nextSibling : null); }
    var t = trip(), pend = queue().length, km = (odo() / 1000).toFixed(1), b = function (a, label, main) { return "<button type=button class='btn " + (main ? "" : "g ") + "s' onclick=\"RPSX.trip('" + a + "')\">" + label + (main ? " <span class=ar>→</span>" : "") + "</button>"; };
    var head = { off: "Ready to start your trip?", on: "On the road · tracking on.", lunch: "On lunch break.", done: "Trip ended for today." }[t.st] || "";
    var btns = t.st === "off" ? b("start", "Start trip · selfie", 1) : t.st === "on" ? (t.back ? "" : b("lunch", "Lunch break")) + b("end", "End trip") : t.st === "lunch" ? b("back", "Back from lunch", 1) + b("end", "End trip") : "";
    c.innerHTML = "<div class=ttl-r><div><span class=mono>_ Today’s trip</span><h3>" + head + "</h3></div>" +
      "<span class='tag " + (t.st === "on" ? "c-mint" : t.st === "lunch" ? "c-amber" : "c-ion") + "'>" + (t.st === "on" ? "Tracking every 15 min" : t.st === "lunch" ? "Lunch since " + tmIST(t.lunch) : t.st === "done" ? "Ended " + (t.end ? tmIST(t.end) : "") : "Not started") + "</span></div>" +
      "<div style='display:flex;gap:8px;flex-wrap:wrap;margin:10px 0'>" + btns + "</div>" +
      "<p class=note id=tr_msg role=status></p>" +
      "<p class=note>" + (t.start ? "Started " + tmIST(t.start) + ". " : "") + (t.lunch ? "Lunch " + tmIST(t.lunch) + (t.back ? "–" + tmIST(t.back) : "") + ". " : "") +
      (FT.on && FT.sent ? "Last location " + tmIST(FT.sent) + ". " : "") + (FT.on ? "About " + km + " km since then. " : "") +
      (t.st === "on" || t.st === "lunch" ? (APP ? "Keeps working with the phone locked. Don’t swipe the app away." : "In a browser this only works while the portal is open. Use the RPS Android app in the field.") : "Location is recorded only during your trip.") +
      (pend ? " <b>" + pend + " waiting to upload</b> (no signal), sent automatically." : "") + "</p>";
  }

  /* ---------- 4. Field team (founder + HR) */
  var KIND = { consent: ["Agreed to tracking", "c-ion"], login: ["Logged in", "c-cyan"], logout: ["Logged out", "c-violet"], punch_in: ["Punched in", "c-mint"], punch_out: ["Punched out", "c-amber"], ping: ["Location", "c-ion"],
    trip_start: ["Started trip", "c-mint"], lunch_start: ["Lunch break", "c-amber"], lunch_end: ["Back from lunch", "c-cyan"], trip_end: ["Ended trip", "c-violet"] };
  var FDAY = [], MAP = null;
  async function field() {
    var dEl = document.getElementById("ff_day"), eEl = document.getElementById("ff_emp"), m = document.getElementById("ff_msg");
    if (!dEl.value) dEl.value = istDay();
    m.textContent = ""; m.style.color = "var(--soft)";
    try {
      var day = dEl.value, from = new Date(day + "T00:00:00+05:30").toISOString(), to = new Date(day + "T23:59:59+05:30").toISOString();
      FDAY = await q(SB.from("field_track").select("id,employee_id,kind,at,lat,lng,accuracy,battery,source,note,p:profiles(full_name,employee_code)").gte("at", from).lte("at", to).order("at").limit(5000));
      var by = {}; FDAY.forEach(function (r) { (by[r.employee_id] = by[r.employee_id] || { p: r.p, rows: [] }).rows.push(r); });
      var keep = eEl.value; eEl.innerHTML = "<option value=''>Everyone (" + Object.keys(by).length + ")</option>" + Object.keys(by).map(function (k) { var p = by[k].p || {}; return "<option value='" + k + "'>" + esc((p.employee_code || "") + " · " + (p.full_name || "")) + "</option>"; }).join("");
      if (keep && by[keep]) eEl.value = keep;
      // summary per person, worked out by the database (trip, lunch, hours, km, gaps, collections)
      var days = await q(SB.rpc("field_days", { p_emp: null, p_from: day, p_to: day }));
      document.getElementById("ff_sum").innerHTML = days.map(dayRow).join("") ||
        "<tr><td colspan=10>" + empty("No field activity on this day. Give employees the “Field sales” or “Field collections” role in Access. They show up here once they start a trip.") + "</td></tr>";
      selfies(document.getElementById("ff_sum"));
      // one person's timeline and route
      var one = eEl.value && by[eEl.value], det = document.getElementById("ff_one");
      det.hidden = !one;
      if (one) {
        var rows1 = one.rows;
        document.getElementById("ff_tl").innerHTML = rows1.map(function (r) {
          var k = KIND[r.kind] || [r.kind, "c-ion"];
          return "<tr><td>" + tmIST(r.at) + "</td><td><span class='tag " + k[1] + "'>" + k[0] + "</span></td><td>" + (r.lat != null ? "<a href='" + mapUrl(r.lat, r.lng) + "' target=_blank rel=noopener>" + r.lat.toFixed(5) + ", " + r.lng.toFixed(5) + "</a>" : "<span class=sm>No location</span>") + "</td>" +
            "<td class=n>" + (r.accuracy != null ? r.accuracy + " m" : "–") + "</td><td class=n>" + (r.battery != null ? r.battery + "%" : "–") + "</td><td>" + esc(r.source || "") + "</td><td class=sm>" + esc(r.note || "") + "</td></tr>";
        }).join("");
        drawMap(rows1.filter(function (r) { return r.lat != null; }));
      }
    } catch (e) { m.style.color = "var(--bad)"; m.textContent = err(e); }
  }
  // one day of one person, as a table row (used by the day view and the history)
  function hm(m) { return m == null ? "–" : Math.floor(m / 60) + "h " + ("0" + (m % 60)).slice(-2) + "m"; }
  function dayRow(r, hist) {
    var t = function (ts, la, ln) { return ts ? tmIST(ts) + (la != null ? " <a class=sm href='" + mapUrl(la, ln) + "' target=_blank rel=noopener>map</a>" : "") : "<span class=sm>–</span>"; };
    var flags = [];
    if (r.gaps) flags.push("<span class='tag c-fire'>" + r.gaps + " gap" + (r.gaps > 1 ? "s" : "") + "</span>");
    if (r.lunch_min > 60) flags.push("<span class='tag c-amber'>Long lunch</span>");
    if (r.trip_start && !r.trip_end && r.day < istDay()) flags.push("<span class='tag c-amber'>Trip not ended</span>");
    if (r.worked_min != null && r.worked_min < 6 * 60) flags.push("<span class='tag c-amber'>Short day</span>");
    if (r.trip_start && +r.km < 3) flags.push("<span class='tag c-fire'>Hardly moved</span>");
    var who = hist ? "<b>" + esc(new Date(r.day + "T00:00:00+05:30").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })) + "</b>"
      : "<a href='#' onclick=\"event.preventDefault();document.getElementById('ff_emp').value='" + r.employee_id + "';RPSX.field()\"><b>" + esc(r.full_name || "") + "</b></a><br><span class=sm>" + esc(r.employee_code || "") + "</span>";
    return "<tr><td>" + who + "</td>" +
      "<td>" + (r.selfie_path ? "<img data-selfie='" + esc(r.selfie_path) + "' alt='Start selfie' style='width:44px;height:44px;border-radius:10px;object-fit:cover;vertical-align:middle;margin-right:6px;background:#1a1d26;cursor:zoom-in'>" : "") + t(r.trip_start, r.start_lat, r.start_lng) + "</td>" +
      "<td>" + (r.lunch_start ? tmIST(r.lunch_start) + "–" + (r.lunch_end ? tmIST(r.lunch_end) : "…") + (r.lunch_min != null ? "<br><span class=sm>" + r.lunch_min + " min</span>" : "") : "<span class=sm>–</span>") + "</td>" +
      "<td>" + t(r.trip_end, r.end_lat, r.end_lng) + "</td><td class=n>" + hm(r.worked_min) + "</td><td class=n><b>" + (+r.km).toFixed(1) + " km</b></td>" +
      "<td class=n>" + r.points + "</td><td class=n>" + (r.assigned ? r.visited + "/" + r.assigned + "<br><span class=sm>₹" + Math.round(r.collected).toLocaleString("en-IN") + " / ₹" + Math.round(r.due).toLocaleString("en-IN") + "</span>" : r.visited ? r.visited + " visits" : "–") + "</td>" +
      "<td>" + (flags.join(" ") || "<span class='tag c-mint'>OK</span>") + "</td></tr>";
  }
  // selfies are private: load each with a short-lived link, click to enlarge
  async function selfies(root) {
    var imgs = root.querySelectorAll("img[data-selfie]");
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i]; try { var r = await SB.storage.from("field-photos").createSignedUrl(im.getAttribute("data-selfie"), 3600); if (r.data) { im.src = r.data.signedUrl; im.onclick = (function (u) { return function () { window.open(u, "_blank", "noopener"); }; })(r.data.signedUrl); } } catch (e) { }
    }
  }
  // HR: one person, date to date
  var HIST = [];
  async function history() {
    var e = document.getElementById("fh_emp"), f = document.getElementById("fh_from"), t = document.getElementById("fh_to");
    if (!f.value) { var d = new Date(Date.now() + 330 * 6e4); f.value = d.toISOString().slice(0, 8) + "01"; }
    if (!t.value) t.value = istDay();
    msg2("fh_msg", "");
    try {
      if (!e.options.length) {
        var staff = []; try { staff = await q(SB.rpc("sales_staff")); } catch (x) { }
        staff = staff.filter(function (p) { return (p.roles || []).some(function (r) { return r === "field_sales" || r === "collections"; }); });
        e.innerHTML = "<option value=''>Choose a person</option>" + staff.map(function (p) { return "<option value='" + p.id + "'>" + esc((p.employee_code || "") + " · " + (p.full_name || "")) + "</option>"; }).join("");
      }
      if (!e.value) { document.getElementById("fh_tb").innerHTML = "<tr><td colspan=9>" + empty("Choose a person to see every day from the start date to the end date.") + "</td></tr>"; return; }
      HIST = await q(SB.rpc("field_days", { p_emp: e.value, p_from: f.value, p_to: t.value }));
      var T = HIST.reduce(function (a, r) { a.km += +r.km || 0; a.w += r.worked_min || 0; a.d += r.trip_start ? 1 : 0; a.g += r.gaps || 0; a.c += +r.collected || 0; a.due += +r.due || 0; a.l += r.lunch_min || 0; return a; }, { km: 0, w: 0, d: 0, g: 0, c: 0, due: 0, l: 0 });
      document.getElementById("fh_tb").innerHTML = HIST.map(function (r) { return dayRow(r, true); }).join("") +
        (HIST.length ? "<tr style='border-top:2px solid var(--line-2)'><td><b>" + T.d + " days</b></td><td colspan=3 class=sm>Average lunch " + (T.d ? Math.round(T.l / T.d) : 0) + " min · " + T.g + " gaps in total</td>" +
          "<td class=n><b>" + hm(T.w) + "</b><br><span class=sm>" + (T.d ? hm(Math.round(T.w / T.d)) + " / day" : "") + "</span></td><td class=n><b>" + T.km.toFixed(1) + " km</b><br><span class=sm>" + (T.d ? (T.km / T.d).toFixed(1) + " / day" : "") + "</span></td>" +
          "<td></td><td class=n>" + (T.due ? "₹" + Math.round(T.c).toLocaleString("en-IN") + "<br><span class=sm>of ₹" + Math.round(T.due).toLocaleString("en-IN") + "</span>" : "") + "</td><td></td></tr>" : "<tr><td colspan=9>" + empty("No trips in these dates.") + "</td></tr>");
      selfies(document.getElementById("fh_tb"));
    } catch (x) { msg2("fh_msg", err(x), true); }
  }
  function msg2(id, t, bad) { var m = document.getElementById(id); if (m) { m.style.color = bad ? "var(--bad)" : "var(--soft)"; m.textContent = t; } }
  async function historyCsv() {
    var e = document.getElementById("fh_emp"), name = e.options[e.selectedIndex] ? e.options[e.selectedIndex].text : "";
    await saveFile("RPS-field-history-" + name.split(" · ")[0] + "-" + document.getElementById("fh_from").value + "-to-" + document.getElementById("fh_to").value + ".csv", "text/csv;charset=utf-8", csvText(
      ["Date", "Employee ID", "Name", "Trip start", "Start map", "Selfie", "Lunch start", "Lunch end", "Lunch (min)", "Trip end", "End map", "Worked (h:mm)", "Km", "Location points", "Gaps", "Customers assigned", "Visited", "Due (₹)", "Collected (₹)"],
      HIST.map(function (r) { var tm = function (x) { return x ? tmIST(x) : ""; };
        return [r.day, r.employee_code, r.full_name, tm(r.trip_start), r.start_lat != null ? mapUrl(r.start_lat, r.start_lng) : "", r.selfie_url || "", tm(r.lunch_start), tm(r.lunch_end), r.lunch_min,
          tm(r.trip_end), r.end_lat != null ? mapUrl(r.end_lat, r.end_lng) : "", r.worked_min != null ? Math.floor(r.worked_min / 60) + ":" + ("0" + r.worked_min % 60).slice(-2) : "", r.km, r.points, r.gaps, r.assigned, r.visited, r.due, r.collected]; })));
  }
  async function drawMap(pts) {
    var el = document.getElementById("ff_map"); if (!pts.length) { el.innerHTML = empty("No locations recorded for this day."); return; }
    try {
      css("https://unpkg.com/leaflet@1.9.4/dist/leaflet.css");
      await load("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js", function () { return !!window.L; });
      if (MAP) { MAP.remove(); MAP = null; } el.innerHTML = "";
      MAP = L.map(el, { scrollWheelZoom: false });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(MAP);
      var ll = pts.map(function (r) { return [r.lat, r.lng]; });
      L.polyline(ll, { color: "#E10600", weight: 3, opacity: .8 }).addTo(MAP);
      pts.forEach(function (r, i) {
        var k = KIND[r.kind] || [r.kind], big = r.kind !== "ping";
        L.circleMarker([r.lat, r.lng], { radius: big ? 8 : 5, color: big ? "#F2F1EC" : "#E10600", fillColor: big ? "#E10600" : "#F2F1EC", fillOpacity: 1, weight: 2 })
          .bindPopup("<b>" + tmIST(r.at) + "</b> · " + k[0] + (r.accuracy ? "<br>±" + r.accuracy + " m" : "")).addTo(MAP);
      });
      MAP.fitBounds(L.latLngBounds(ll).pad(0.2));
    } catch (e) { el.innerHTML = empty("The map couldn’t load. The table below has every location with a map link."); }
  }
  async function fieldCsv() {
    var emp = document.getElementById("ff_emp").value, rows = FDAY.filter(function (r) { return !emp || r.employee_id === emp; });
    await saveFile("RPS-field-" + document.getElementById("ff_day").value + ".csv", "text/csv;charset=utf-8", csvText(
      ["Time (IST)", "Employee ID", "Name", "Event", "Latitude", "Longitude", "Accuracy (m)", "Map", "Battery %", "From", "Note"],
      rows.map(function (r) { var p = r.p || {}; return [dtIST(r.at), p.employee_code, p.full_name, (KIND[r.kind] || [r.kind])[0], r.lat, r.lng, r.accuracy, r.lat != null ? mapUrl(r.lat, r.lng) : "", r.battery, r.source, r.note]; })));
  }
  // Google Sheets connection (founder)
  async function sheetsLoad() {
    var box = document.getElementById("gs_box"); if (!box) return; box.hidden = !FOUND; if (!FOUND) return;
    try {
      var s = (await q(SB.from("integration_settings").select("sheets_url,sheets_secret,notify_email").eq("id", 1)))[0] || {};
      document.getElementById("gs_url").value = s.sheets_url || ""; document.getElementById("gs_sec").textContent = s.sheets_secret || "";
      document.getElementById("gs_mail").value = s.notify_email || "";
      document.getElementById("gs_st").innerHTML = s.sheets_url ? "<span class='tag c-mint'>Connected</span>" : "<span class='tag c-amber'>Not connected yet</span>";
    } catch (e) { document.getElementById("gs_msg").textContent = err(e); }
  }
  async function sheetsSave(test) {
    var m = document.getElementById("gs_msg"), u = document.getElementById("gs_url").value.trim(), mail = document.getElementById("gs_mail").value.trim();
    m.style.color = "var(--soft)"; m.textContent = "Saving…";
    if (u && !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(u)) { m.style.color = "var(--bad)"; m.textContent = "Paste the Web app URL from Apps Script. It starts with https://script.google.com/macros/s/ and ends with /exec."; return; }
    try {
      await q(SB.from("integration_settings").update({ sheets_url: u || null, notify_email: mail || "info@rockpapersscissors.in", updated_at: new Date().toISOString() }).eq("id", 1));
      if (test) await q(SB.rpc("sheets_test"));
      m.style.color = "var(--ok)"; m.textContent = test ? "Saved. A test row is on its way to the “Connection test” tab of your sheet. Check it in a minute." : "Saved."; sheetsLoad();
    } catch (e) { m.style.color = "var(--bad)"; m.textContent = err(e); }
  }

  /* ---------- screens and menu entries */
  function sections() {
    var host = document.getElementById("sleads"); if (!host || document.getElementById("senq")) return;
    host.insertAdjacentHTML("afterend",
      '<section class="sec" id="senq"><div class="card"><div class="ttl-r"><div><span class="mono">_ From rockpapersscissors.in · <span id="we_n">0</span> new</span><h3>Website enquiries.</h3></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><select id="we_f" onchange="RPSX.enquiries()" style="margin:0;width:auto"><option value="">All</option><option value="new">New</option><option value="contacted">Contacted</option><option value="added_to_crm">Added to CRM</option><option value="spam">Spam</option></select>' +
      '<button type=button class="btn g s" onclick="RPSX.enqCsv()">Download CSV</button></div></div>' +
      '<p class="note" id="we_msg" role="status"></p><p class="note">Every enquiry is also emailed to you and copied to the “Website enquiries” tab of the RPS Data Google Sheet. Call within an hour: speed wins these.</p>' +
      '<div class="tw"><table><thead><tr><th>Received</th><th>Who</th><th>Reach</th><th>Wants</th><th>Message</th><th>Status</th></tr></thead><tbody id="we_tb"></tbody></table></div></div></section>' +
      '<section class="sec" id="ffield">' +
      '<div class="card"><div class="ttl-r"><div><span class="mono">_ Field sales · location every 15 min on duty</span><h3>Field team.</h3></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><input type="date" id="ff_day" onchange="RPSX.field()" style="margin:0;width:auto"><select id="ff_emp" onchange="RPSX.field()" style="margin:0;width:auto;min-width:200px"></select>' +
      '<button type=button class="btn g s" onclick="RPSX.field()">Refresh</button><button type=button class="btn g s" onclick="RPSX.fieldCsv()">Download CSV</button></div></div>' +
      '<p class="note" id="ff_msg" role="status"></p>' +
      '<div class="tw"><table><thead><tr><th>Employee</th><th>Start · selfie</th><th>Lunch</th><th>End</th><th class="n">Worked</th><th class="n">Travelled</th><th class="n">Points</th><th class="n">Collections</th><th>Check</th></tr></thead><tbody id="ff_sum"></tbody></table></div>' +
      '<p class="note">“Gap” means no location for more than 25 minutes during the trip (lunch doesn’t count): phone off, no signal, GPS off or the app was closed. Rows upload late when there was no signal, so check again later.</p></div>' +
      '<div class="card" id="fh_box"><div class="ttl-r"><div><span class="mono">_ History · date to date</span><h3>One person, every day.</h3></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><select id="fh_emp" onchange="RPSX.history()" style="margin:0;width:auto;min-width:200px"></select>' +
      '<input type="date" id="fh_from" onchange="RPSX.history()" style="margin:0;width:auto" aria-label="From"><input type="date" id="fh_to" onchange="RPSX.history()" style="margin:0;width:auto" aria-label="To">' +
      '<button type=button class="btn g s" onclick="RPSX.historyCsv()">Download CSV</button></div></div><p class="note" id="fh_msg" role="status"></p>' +
      '<div class="tw"><table><thead><tr><th>Day</th><th>Start · selfie</th><th>Lunch</th><th>End</th><th class="n">Worked</th><th class="n">Travelled</th><th class="n">Points</th><th class="n">Collections</th><th>Check</th></tr></thead><tbody id="fh_tb"></tbody></table></div>' +
      '<p class="note">Worked = trip start to trip end, minus lunch. Km is added up on the phone as they move, so it is close to the real road distance. Each finished day is also copied to the “Daily summary” tab of the Google Sheet.</p></div>' +
      '<div class="card" id="ff_one" hidden><div class="ttl-r"><div><span class="mono">_ Route</span><h3>The day on the map.</h3></div></div>' +
      '<div id="ff_map" style="height:380px;border-radius:14px;overflow:hidden;margin:10px 0 16px;background:#0b0d13"></div>' +
      '<div class="tw"><table><thead><tr><th>Time</th><th>Event</th><th>Location</th><th class="n">Accuracy</th><th class="n">Battery</th><th>From</th><th>Note</th></tr></thead><tbody id="ff_tl"></tbody></table></div></div>' +
      '<div class="card" id="gs_box" hidden><div class="ttl-r"><div><span class="mono">_ Founder · settings</span><h3>Google Sheets &amp; alerts.</h3></div><span id="gs_st"></span></div>' +
      '<p class="note">Website enquiries, field tracking (one tab per employee) and the Leads export go to one Google Sheet, “RPS Data”. Setup steps are in the portal repo: google-sheets/SETUP.md.</p>' +
      '<div class="f2" style="grid-template-columns:2fr 1fr"><div><label for="gs_url">Apps Script web app URL</label><input id="gs_url" placeholder="https://script.google.com/macros/s/…/exec"></div>' +
      '<div><label for="gs_mail">Enquiry alerts go to</label><input id="gs_mail" type="email"></div></div>' +
      '<p class="note">Secret code to paste into the script: <b class="mono" id="gs_sec" style="user-select:all"></b></p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type=button class="btn s" onclick="RPSX.sheetsSave(false)">Save</button><button type=button class="btn g s" onclick="RPSX.sheetsSave(true)">Save &amp; send a test row</button></div>' +
      '<p class="note" id="gs_msg" role="status"></p></div></section>');
  }
  function menus() {
    if (window.FDN && !FDN.some(function (x) { return x[0] === "ffield"; })) FDN.push(["ffield", "Field team"]);
    if (window.HRN && !HRN.some(function (x) { return x[0] === "ffield"; })) HRN.push(["ffield", "Field team"]);
    if (window.S && S.nav && !S.nav.rpsx) {
      var _n = S.nav; S.nav = function () { var L = _n.apply(this, arguments); if (window.SESS && salesy() && !L.some(function (x) { return x[0] === "senq"; })) L.push(["senq", "Website enquiries"]); return L; }; S.nav.rpsx = 1;
    }
    if (window.R && typeof R === "object") {
      R.ffield = function () { field(); history(); sheetsLoad(); };
      R.senq = enquiries;
      var _d = R.dash; if (_d && !_d.rpsx) { R.dash = function () { try { return _d.apply(this, arguments); } finally { paintCard(); } }; R.dash.rpsx = 1; }
    }
    if (window.S && S.R) { var _l = S.R.sleads; if (_l && !_l.rpsx) { S.R.sleads = function () { leadsButtons(); return _l.apply(this, arguments); }; S.R.sleads.rpsx = 1; } }
  }

  window.RPSX = { exportLeads: exportLeads, enquiries: enquiries, enqSet: enqSet, enqCsv: enqCsv, field: field, fieldCsv: fieldCsv, sheetsSave: sheetsSave, trip: tripAct, history: history, historyCsv: historyCsv,
    util: { q: q, err: err, empty: empty, saveFile: saveFile, csvText: csvText, load: load, css: css, istDay: istDay, tmIST: tmIST, dtIST: dtIST, isField: isField, lastFix: function () { return FT.fix; }, _fix: onFix, _odo: odo } };
  sections(); menus(); hook();
})();
