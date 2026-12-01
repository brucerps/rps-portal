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
    var c = function (v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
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
      var rows = await q(SB.rpc("leads_export"));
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
      m.style.color = "var(--ok)"; m.textContent = rows.length + " leads saved" + (APP ? ". Pick where to keep the file." : " to your Downloads.");
    } catch (e) { m.style.color = "var(--bad)"; m.textContent = err(e); }
  }
  function leadsButtons() {
    var g = document.getElementById("sl_imp"); if (!g || document.getElementById("sl_dl")) return;
    var box = document.createElement("span"); box.id = "sl_dl"; box.style.cssText = "display:contents";
    box.innerHTML = "<button type=button class='btn g s' onclick=\"RPSX.exportLeads('xlsx')\">Download Excel</button>" +
      "<button type=button class='btn g s' onclick=\"RPSX.exportLeads('csv')\">CSV</button>" +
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
  async function record(kind, fix, note) {
    if (!SESS || !SB) return;
    var row = { kind: kind, at: new Date().toISOString(), source: APP ? "app" : "web", battery: await battery(), note: note || null };
    if (fix && fix.la != null) { row.lat = fix.la; row.lng = fix.ln; row.accuracy = fix.ac; }
    var a = queue(); a.push(row); setQueue(a);       // saved on the phone first, so nothing is lost without signal
    try { await flush(); } catch (e) { }
    if (kind === "ping" || kind === "punch_in") FT.sent = Date.now();
    paintCard();
  }
  function onFix(la, ln, ac) { FT.fix = { la: +(+la).toFixed(6), ln: +(+ln).toFixed(6), ac: Math.round(ac || 0), t: Date.now() }; due(); }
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
        if (!isField()) return;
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
  // dashboard card for the field employee
  function paintCard() {
    var dash = document.getElementById("dash"); if (!dash || !isField()) return;
    var c = document.getElementById("ft_card");
    if (!c) { c = document.createElement("div"); c.className = "card"; c.id = "ft_card"; var first = dash.querySelector(".card"); dash.insertBefore(c, first ? first.nextSibling : null); }
    var pend = queue().length;
    c.innerHTML = "<div class=ttl-r><div><span class=mono>_ Field tracking</span><h3>" + (FT.on ? "On duty · tracking on." : "Off duty · not tracking.") + "</h3></div>" +
      "<span class='tag " + (FT.on ? "c-mint" : "c-ion") + "'>" + (FT.on ? "Every 15 min" : "Starts at punch in") + "</span></div>" +
      "<p class=note>" + (FT.on ? (FT.sent ? "Last location sent at " + tmIST(FT.sent) + ". " : "") + (APP ? "Keeps working with the phone locked. Don’t swipe the app away." : "On this browser it only works while the portal is open. Use the RPS Android app in the field.") : "Your location is recorded only between punch in and punch out.") +
      (pend ? " <b>" + pend + " waiting to upload</b> (no signal), sent automatically." : "") + "</p>";
  }

  /* ---------- 4. Field team (founder + HR) */
  var KIND = { consent: ["Agreed to tracking", "c-ion"], login: ["Logged in", "c-cyan"], logout: ["Logged out", "c-violet"], punch_in: ["Punched in", "c-mint"], punch_out: ["Punched out", "c-amber"], ping: ["Location", "c-ion"] };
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
      // summary per person
      document.getElementById("ff_sum").innerHTML = Object.keys(by).map(function (k) {
        var rows = by[k].rows, p = by[k].p || {}, f = function (kind, last) { var x = rows.filter(function (r) { return r.kind === kind; }); return x.length ? (last ? x[x.length - 1] : x[0]) : null; };
        var pts = rows.filter(function (r) { return r.lat != null; }), km = 0, gaps = 0;
        for (var i = 1; i < pts.length; i++) km += hav(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
        var duty = rows.filter(function (r) { return r.kind === "ping" || r.kind === "punch_in" || r.kind === "punch_out"; });
        for (var j = 1; j < duty.length; j++) if (duty[j - 1].kind !== "punch_out" && new Date(duty[j].at) - new Date(duty[j - 1].at) > 25 * 60e3) gaps++;
        var last = pts[pts.length - 1], cell = function (r) { return r ? tmIST(r.at) + (r.lat != null ? " <a class=sm href='" + mapUrl(r.lat, r.lng) + "' target=_blank rel=noopener>map</a>" : "") : "<span class=sm>–</span>"; };
        return "<tr><td><a href='#' onclick=\"event.preventDefault();document.getElementById('ff_emp').value='" + k + "';RPSX.field()\"><b>" + esc(p.full_name || "") + "</b></a><br><span class=sm>" + esc(p.employee_code || "") + "</span></td>" +
          "<td>" + cell(f("login")) + "</td><td>" + cell(f("punch_in")) + "</td><td>" + cell(f("punch_out", 1)) + "</td><td>" + cell(f("logout", 1)) + "</td>" +
          "<td class=n>" + rows.filter(function (r) { return r.kind === "ping"; }).length + "</td><td class=n>" + (km / 1000).toFixed(1) + " km</td>" +
          "<td>" + (gaps ? "<span class='tag c-fire'>" + gaps + " gap" + (gaps > 1 ? "s" : "") + "</span>" : "<span class='tag c-mint'>OK</span>") + "</td>" +
          "<td>" + (last ? tmIST(last.at) + " <a class=sm href='" + mapUrl(last.lat, last.lng) + "' target=_blank rel=noopener>map</a>" : "–") + "</td></tr>";
      }).join("") || "<tr><td colspan=9>" + empty("No field activity on this day. Give employees the “Field sales” role in Access, and they’ll show up here once they punch in.") + "</td></tr>";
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
      '<div class="tw"><table><thead><tr><th>Employee</th><th>Logged in</th><th>Punched in</th><th>Punched out</th><th>Logged out</th><th class="n">Pings</th><th class="n">Travelled</th><th>15-min check</th><th>Last seen</th></tr></thead><tbody id="ff_sum"></tbody></table></div>' +
      '<p class="note">“Gap” means no location for more than 25 minutes while on duty: phone off, no signal, GPS off or the app was closed. Rows upload late when there was no signal, so check again later.</p></div>' +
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
      R.ffield = function () { field(); sheetsLoad(); };
      R.senq = enquiries;
      var _d = R.dash; if (_d && !_d.rpsx) { R.dash = function () { _d.apply(this, arguments); paintCard(); }; R.dash.rpsx = 1; }
    }
    if (window.S && S.R) { var _l = S.R.sleads; if (_l && !_l.rpsx) { S.R.sleads = function () { leadsButtons(); return _l.apply(this, arguments); }; S.R.sleads.rpsx = 1; } }
  }

  window.RPSX = { exportLeads: exportLeads, enquiries: enquiries, enqSet: enqSet, enqCsv: enqCsv, field: field, fieldCsv: fieldCsv, sheetsSave: sheetsSave,
    util: { q: q, err: err, empty: empty, saveFile: saveFile, csvText: csvText, load: load, css: css, istDay: istDay, tmIST: tmIST, dtIST: dtIST, isField: isField, lastFix: function () { return FT.fix; } } };
  sections(); menus(); hook();
})();
