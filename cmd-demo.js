/* Agentized Command, interactive sample console for /solutions.
   Everything here is made up and labelled as a sample. One simulated "fountain" of
   sources feeds the Live charts, the database counts, the performance data and the AI. */
(function () {
  "use strict";
  var root = document.getElementById("cx");
  if (!root) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var css = getComputedStyle(root);
  var C = {};
  var CDEF = { paper: "#EFEFE6", panel: "#F8F7F1", ink: "#152219", ink2: "#3E4A42", ink3: "#6B7A70", line: "rgba(21,34,25,.12)", line2: "rgba(21,34,25,.22)", s1: "#2E7CD6", s2: "#00b894", s3: "#6a4ce2", s4: "#f2a600", good: "#0aac23", warn: "#fbb315", crit: "#dc3c3d", brand: "#17402C" };
  ["paper", "panel", "ink", "ink2", "ink3", "line", "line2", "s1", "s2", "s3", "s4", "good", "warn", "crit", "brand"].forEach(function (k) {
    /* Safari can return empty values while the console is hidden, and a canvas keeps its last colour when given "" */
    C[k] = css.getPropertyValue("--" + k).trim() || CDEF[k];
  });
  var SRC4 = [["Voicemail", C.s3], ["Email", C.s1], ["Text", C.s4], ["CRM note", C.s2], ["Policy & cases", C.brand]];
  var MONO = '"Archivo", system-ui, sans-serif';

  /* ---------- helpers ---------- */
  function h(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function q(sel, r) { return (r || root).querySelector(sel); }
  function esc(s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML; }
  function fit(cv) {
    var r = cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width)), hh = Math.max(1, Math.round(r.height));
    if (cv.width !== w * d || cv.height !== hh * d) { cv.width = w * d; cv.height = hh * d; }
    var ctx = cv.getContext("2d"); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, hh);
    return { ctx: ctx, w: w, h: hh };
  }
  function nice(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
  function fmtInt(n) { return Math.round(n).toLocaleString("en-US"); }
  function fmtMoney(n) { var a = Math.abs(n), s = n < 0 ? "-" : ""; return a >= 1e6 ? s + "$" + (a / 1e6).toFixed(2) + "M" : a >= 1e3 ? s + "$" + Math.round(a / 1e3) + "k" : s + "$" + Math.round(a); }
  function clockStr(d) { return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  var seed = 7; function srand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

  /* ---------- line chart (canvas, crosshair + tooltip) ---------- */
  function LineChart(box, o) {
    var self = this; this.o = o; this.hi = -1;
    box.classList.add("cx-chart"); box.style.height = o.height + "px"; box.style.minHeight = o.height + "px";
    this.cv = h("canvas"); this.tip = h("div", "cx-tip"); box.appendChild(this.cv); box.appendChild(this.tip);
    this.cv.setAttribute("role", "img"); this.cv.setAttribute("aria-label", o.aria || "Chart");
    this.cv.addEventListener("pointermove", function (e) { var r = self.cv.getBoundingClientRect(); self.mx = e.clientX - r.left; self.draw(); });
    this.cv.addEventListener("pointerleave", function () { self.mx = null; self.draw(); });
  }
  LineChart.prototype.draw = function () {
    var o = this.o, f = fit(this.cv), ctx = f.ctx, w = f.w, H = f.h;
    var n = o.labels.length; if (n < 2) return;
    var P = { l: 46, r: o.endLabels === false ? 12 : (w < 480 ? 12 : 104), t: o.markers && o.markers.length ? 22 : 10, b: 22 };
    var mx = -Infinity, mn = Infinity;
    o.series.forEach(function (s) { s.data.forEach(function (v) { if (v > mx) mx = v; if (v < mn) mn = v; }); });
    var y0 = o.yMin != null ? o.yMin : Math.min(0, mn), step = nice((mx - y0) / 4), y1 = y0 + step * Math.ceil((mx - y0) / step || 1);
    if (y1 <= y0) y1 = y0 + 1;
    var X = function (i) { return P.l + (w - P.l - P.r) * i / (n - 1); };
    var Y = function (v) { return P.t + (H - P.t - P.b) * (1 - (v - y0) / (y1 - y0)); };
    ctx.font = "10px " + MONO; ctx.textBaseline = "middle";
    for (var g = y0; g <= y1 + 1e-9; g += step) {
      var gy = Math.round(Y(g)) + .5;
      ctx.strokeStyle = g === 0 ? C.line2 : C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(P.l, gy); ctx.lineTo(w - P.r, gy); ctx.stroke();
      ctx.fillStyle = C.ink3; ctx.textAlign = "right"; ctx.fillText((o.yFmt || fmtInt)(g), P.l - 8, gy);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    var every = Math.max(1, Math.round(n / (w < 480 ? 3 : 6)));
    for (var i = 0; i < n; i += every) { ctx.fillStyle = C.ink3; ctx.fillText(o.labels[i], Math.min(Math.max(X(i), P.l + 18), w - P.r - 18), H - 6); }
    (o.markers || []).forEach(function (m) {
      if (m.i < 0 || m.i >= n) return;
      var x = Math.round(X(m.i)) + .5; ctx.strokeStyle = C.ink2; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x, P.t - 6); ctx.lineTo(x, H - P.b); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = C.ink; ctx.textAlign = x > w * .7 ? "right" : "left"; ctx.font = "600 10px " + MONO; ctx.fillText(m.label, x + (x > w * .7 ? -5 : 5), P.t - 8); ctx.font = "10px " + MONO;
    });
    o.series.forEach(function (s) {
      ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.setLineDash(s.dash ? [5, 4] : []);
      ctx.beginPath(); s.data.forEach(function (v, i) { i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)); }); ctx.stroke(); ctx.setLineDash([]);
    });
    if (o.endLabels !== false && w >= 480) {
      var ends = o.series.map(function (s) { return { s: s, y: Y(s.data[n - 1]) }; }).sort(function (a, b) { return a.y - b.y; });
      for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
      ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = "11px " + MONO;
      ends.forEach(function (e) { var x = X(n - 1) + 10; ctx.fillStyle = e.s.color; ctx.fillRect(x, e.y - 4, 8, 8); ctx.fillStyle = C.ink2; ctx.fillText(e.s.name, x + 13, e.y); });
    }
    if (this.mx != null && this.mx >= P.l - 10 && this.mx <= w - P.r + 10) {
      var hi = Math.max(0, Math.min(n - 1, Math.round((this.mx - P.l) / (w - P.l - P.r) * (n - 1)))), hx = Math.round(X(hi)) + .5;
      ctx.strokeStyle = C.ink; ctx.globalAlpha = .3; ctx.beginPath(); ctx.moveTo(hx, P.t); ctx.lineTo(hx, H - P.b); ctx.stroke(); ctx.globalAlpha = 1;
      var rows = "";
      o.series.forEach(function (s) {
        var yy = Y(s.data[hi]); ctx.fillStyle = C.panel; ctx.beginPath(); ctx.arc(hx, yy, 6, 0, 7); ctx.fill(); ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(hx, yy, 4, 0, 7); ctx.fill();
        rows += '<div><i style="background:' + s.color + '"></i>' + esc(s.name) + " <b>" + (o.tipFmt || o.yFmt || fmtInt)(s.data[hi]) + "</b></div>";
      });
      this.tip.innerHTML = "<div>" + esc(o.labels[hi]) + "</div>" + rows; this.tip.style.opacity = 1;
      var tw = this.tip.offsetWidth; this.tip.style.left = (hx + 12 + tw > w ? hx - 12 - tw : hx + 12) + "px"; this.tip.style.top = P.t + "px";
    } else this.tip.style.opacity = 0;
  };

  function spark(cv, data, color) {
    var f = fit(cv), ctx = f.ctx, w = f.w, H = f.h, mx = Math.max.apply(null, data) || 1, mn = Math.min.apply(null, data);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.beginPath();
    data.forEach(function (v, i) { var x = 1 + (w - 2) * i / (data.length - 1), y = H - 2 - (H - 4) * (v - mn) / ((mx - mn) || 1); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
  }

  /* ---------- shell ---------- */
  var TABS = [["live", "Live"], ["agents", "Agents"], ["ai", "On-site AI"], ["route", "Sorting"], ["db", "Database"], ["apis", "APIs"], ["access", "Access"], ["save", "Savings"], ["perf", "Performance"]];
  root.innerHTML =
    '<div class="cx-top"><span class="cx-brand"><img src="/agentized-logo.webp" alt="Agentized" width="1138" height="168">Command</span>' +
    '<span class="cx-clock" id="cxClock"></span></div>' +
    '<div class="cx-tabs" role="tablist" aria-label="Command views">' + TABS.map(function (t, i) {
      return '<button class="cx-tab" role="tab" id="cxt-' + t[0] + '" aria-controls="cxp-' + t[0] + '" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '">' + t[1] + "</button>";
    }).join("") + "</div>" +
    '<div class="cx-body">' + TABS.map(function (t, i) { return '<section class="cx-pane' + (i === 0 ? " on" : "") + '" role="tabpanel" id="cxp-' + t[0] + '" aria-labelledby="cxt-' + t[0] + '"></section>'; }).join("") + "</div>" +
    '<div class="cx-toasts" id="cxToasts" aria-live="polite"></div>' +
    '<div class="cx-foot"><span>Sample workspace. Every number here is made up.</span><span>Data flows from the Live sources into every other tab.</span></div>';

  var active = "live";
  var tabs = [].slice.call(root.querySelectorAll(".cx-tab"));
  function show(id) {
    active = id;
    tabs.forEach(function (b) { var on = b.id === "cxt-" + id; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
    [].slice.call(root.querySelectorAll(".cx-pane")).forEach(function (p) { p.classList.toggle("on", p.id === "cxp-" + id); });
    redraw();
  }
  tabs.forEach(function (b, i) {
    b.addEventListener("click", function () { show(b.id.slice(4)); });
    b.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return;
      var nb = tabs[(i + d + tabs.length) % tabs.length]; nb.focus(); show(nb.id.slice(4));
    });
  });

  /* ===================================================================
     LIVE: sources -> your database -> everything else
     =================================================================== */
  var TYPES = { quotes: { nm: "Quotes", c: C.s1, table: "quotes" }, msgs: { nm: "Messages", c: C.s2, table: "messages" }, calls: { nm: "Calls logged", c: C.s3, table: "activity_log" } };
  var SOURCES = [
    { nm: "Phone system", t: ["calls", "calls", "quotes"], rate: 1.1 },
    { nm: "Web forms", t: ["quotes"], rate: .7 },
    { nm: "CRM", t: ["quotes", "msgs"], rate: .6 },
    { nm: "Lobby kiosk", t: ["quotes"], rate: .4 },
    { nm: "Texting", t: ["msgs"], rate: .9 },
    { nm: "Email inbox", t: ["msgs", "msgs", "quotes"], rate: .8 }
  ];
  var OUTS = ["Dashboards", "On-site AI", "Reports", "Texting"];
  var outCount = [0, 0, 0, 0];
  var N = 40, bucket = { quotes: 0, msgs: 0, calls: 0 };
  var hist = { quotes: [], msgs: [], calls: [] }, labels = [];
  var tNow = new Date(); tNow.setSeconds(0, 0);
  for (var i0 = N - 1; i0 >= 0; i0--) {
    var d0 = new Date(tNow.getTime() - i0 * 60000); labels.push(clockStr(d0));
    hist.quotes.push(Math.round(rand(14, 24))); hist.msgs.push(Math.round(rand(20, 34))); hist.calls.push(Math.round(rand(9, 17)));
  }
  var today = { rows: 18240, quotes: 412, msgs: 655, calls: 287 };

  var live = q("#cxp-live");
  live.innerHTML =
    '<div class="cx-g cx-kpis">' +
    [["rows", "Rows today", C.ink], ["quotes", "Quotes", C.s1], ["msgs", "Messages", C.s2], ["calls", "Calls logged", C.s3]].map(function (k) {
      return '<div class="cx-card cx-kpi"><span class="lbl">' + k[1] + '</span><div class="v" id="kv-' + k[0] + '">0</div><div class="d" id="kd-' + k[0] + '"></div><canvas id="ks-' + k[0] + '"></canvas></div>';
    }).join("") + "</div>" +
    '<div class="cx-g cx-live-top" style="margin-top:12px">' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Where the data comes from, and where it goes</h5><span class="lbl">live</span></div><canvas class="cx-flow cx-grow" id="cxFlow" role="img" aria-label="Animated flow: six sources send records into your database, which feeds dashboards, on-site AI, reports and texting."></canvas></div>' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Write log</h5><span class="lbl">newest first</span></div><ol class="cx-log cx-grow" id="cxLog"></ol></div></div>';

  var logEl = q("#cxLog");
  function logWrite(src, type, n) {
    var li = h("li", null, '<time>' + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }) + "</time><span><i class=\"sw\" style=\"background:" + srcColor(src) + '"></i>' + esc(src) + " &rarr; " + TYPES[type].table + '</span><span class="r">+' + n + "</span>");
    logEl.insertBefore(li, logEl.firstChild); while (logEl.children.length > 14) logEl.removeChild(logEl.lastChild);
  }

  /* particles */
  var parts = [], hubPulse = 0, SRC_C = [C.s1, C.s2, C.s3, C.s4, "#EE5F27", "#D13F8F"];
  function srcColor(nm) { for (var i = 0; i < SOURCES.length; i++) if (SOURCES[i].nm === nm) return SRC_C[i]; return C.ink; }
  function flowGeo(w, H) {
    var sx = Math.min(140, w * .29), hx = w * .55, ox = w - Math.min(118, w * .27), top = 26, gap = (H - top * 2) / (SOURCES.length - 1);
    var ogap = (H - top * 2 - 40) / (OUTS.length - 1);
    return { sx: sx, hx: hx, hy: H / 2, ox: ox, sy: function (i) { return top + gap * i; }, oy: function (i) { return top + 20 + ogap * i; } };
  }
  function bez(p0, p1, p2, p3, t) { var u = 1 - t; return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3; }
  function arrive(p) {
    var n = 1 + Math.floor(Math.random() * 4);
    bucket[p.type] += n; today[p.type] += n; today.rows += n; hubPulse = 1;
    DB.write(TYPES[p.type].table, n, p.src === "Email inbox");
    if (active === "live") logWrite(p.src, p.type, n);
    parts.push({ dir: 1, o: Math.floor(Math.random() * OUTS.length), t: 0, sp: rand(.005, .009), type: p.type, s: p.s });
  }
  function stepParticles(dt) {
    var f = dt * 60;
    SOURCES.forEach(function (s, i) { if (Math.random() < s.rate * .46 * dt) parts.push({ dir: 0, s: i, src: s.nm, t: 0, sp: rand(.0045, .008), type: pick(s.t) }); });
    for (var k = parts.length - 1; k >= 0; k--) {
      var p = parts[k]; p.t += p.sp * f;
      if (p.t >= 1) { parts.splice(k, 1); if (p.dir === 0) arrive(p); else outCount[p.o]++; }
    }
    hubPulse *= Math.pow(.965, f);
  }
  function cylinder(ctx, x, y, w, hh, fill, stroke) {
    ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(x, y + hh / 2, w / 2, w / 6, 0, 0, Math.PI); ctx.lineTo(x - w / 2, y - hh / 2); ctx.ellipse(x, y - hh / 2, w / 2, w / 6, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x, y - hh / 2, w / 2, w / 6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  function drawFlow() {
    var cv = q("#cxFlow"), f = fit(cv), ctx = f.ctx, w = f.w, H = f.h, G = flowGeo(w, H);
    ctx.font = (w < 420 ? "9.5px " : "11px ") + MONO; ctx.textBaseline = "middle"; ctx.lineWidth = 1;
    SOURCES.forEach(function (s, i) {
      var y = G.sy(i); ctx.strokeStyle = SRC_C[i]; ctx.globalAlpha = .35; ctx.beginPath(); ctx.moveTo(G.sx, y); ctx.bezierCurveTo((G.sx + G.hx) / 2, y, (G.sx + G.hx) / 2, G.hy, G.hx - 30, G.hy); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = SRC_C[i]; ctx.beginPath(); ctx.arc(G.sx, y, 4, 0, 7); ctx.fill();
      ctx.fillStyle = C.ink2; ctx.textAlign = "right"; ctx.fillText(s.nm, G.sx - 9, y);
    });
    OUTS.forEach(function (o, i) {
      var y = G.oy(i); ctx.strokeStyle = C.line2; ctx.beginPath(); ctx.moveTo(G.hx + 30, G.hy); ctx.bezierCurveTo((G.hx + G.ox) / 2, G.hy, (G.hx + G.ox) / 2, y, G.ox, y); ctx.stroke();
      ctx.fillStyle = C.ink; ctx.fillRect(G.ox - 3, y - 3, 7, 7);
      ctx.fillStyle = C.ink2; ctx.textAlign = "left"; ctx.fillText(o, G.ox + 9, y - 6); ctx.fillStyle = C.ink3; ctx.fillText(fmtInt(outCount[i]) + " reads", G.ox + 9, y + 7);
    });
    parts.forEach(function (p) {
      var x, y;
      if (p.dir === 0) { var sy = G.sy(p.s), mx = (G.sx + G.hx) / 2; x = bez(G.sx, mx, mx, G.hx - 30, p.t); y = bez(sy, sy, G.hy, G.hy, p.t); }
      else { var oy = G.oy(p.o), m2 = (G.hx + G.ox) / 2; x = bez(G.hx + 30, m2, m2, G.ox, p.t); y = bez(G.hy, G.hy, oy, oy, p.t); }
      ctx.fillStyle = C.panel; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
      ctx.fillStyle = SRC_C[p.s]; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
    });
    var cw = 58 + hubPulse * 6;
    cylinder(ctx, G.hx, G.hy, cw, 54, C.panel, C.ink);
    ctx.fillStyle = C.ink; ctx.textAlign = "center"; ctx.font = "600 11px " + MONO; ctx.fillText("your db", G.hx, G.hy + 4);
    ctx.font = "10px " + MONO; ctx.fillStyle = C.ink3; ctx.fillText(fmtInt(DB.total()) + " rows", G.hx, G.hy + 50);
  }
  function drawLiveKpis() {
    [["rows", C.ink, null], ["quotes", C.s1, hist.quotes], ["msgs", C.s2, hist.msgs], ["calls", C.s3, hist.calls]].forEach(function (k) {
      q("#kv-" + k[0]).textContent = fmtInt(today[k[0]]);
      var series = k[2] || hist.quotes.map(function (v, i) { return v + hist.msgs[i] + hist.calls[i]; });
      q("#kd-" + k[0]).textContent = series[series.length - 1] + " in the last minute";
      spark(q("#ks-" + k[0]), series, k[1]);
    });
  }
  function rollMinute() {
    ["quotes", "msgs", "calls"].forEach(function (k) { hist[k].push(Math.max(1, Math.round(hist[k][hist[k].length - 1] * .6 + bucket[k] * .8 + rand(-1.5, 1.5)))); hist[k].shift(); bucket[k] = 0; });
    tNow = new Date(tNow.getTime() + 60000); labels.push(clockStr(tNow)); labels.shift();
  }

  /* ===================================================================
     DATABASE
     =================================================================== */
  var DB = {
    tables: [
      { nm: "clients", rows: 4812, x: 0, y: .25 }, { nm: "policies", rows: 7340, x: 0, y: .72 },
      { nm: "quotes", rows: 22918, x: .5, y: .16 }, { nm: "activity_log", rows: 161204, x: .5, y: .5 },
      { nm: "messages", rows: 58770, x: .5, y: .84 }, { nm: "referrals", rows: 1206, x: 1, y: .25 },
      { nm: "embeddings", rows: 39552, x: 1, y: .72 }
    ],
    edges: [["clients", "policies"], ["clients", "quotes"], ["clients", "activity_log"], ["clients", "messages"], ["clients", "referrals"], ["messages", "embeddings"], ["policies", "embeddings"], ["quotes", "activity_log"]],
    by: {}, writes: {},
    write: function (t, n, toVec) {
      var tb = this.by[t]; tb.rows += n; tb.flash = 1; this.writes[t] = (this.writes[t] || 0) + n;
      if (Math.random() < .12) { this.by.clients.rows++; this.by.clients.flash = 1; }
      if (toVec) { var e = this.by.embeddings; e.rows += n * 3; e.flash = 1; this.writes.embeddings = (this.writes.embeddings || 0) + n * 3; }
    },
    total: function () { return this.tables.reduce(function (s, t) { return s + t.rows; }, 0); }
  };
  DB.tables.forEach(function (t) { DB.by[t.nm] = t; t.flash = 0; });
  var TCOL = { quotes: C.s1, messages: C.s2, activity_log: C.s3, embeddings: C.s4 };

  var dbp = q("#cxp-db");
  dbp.innerHTML =
    '<div class="cx-g cx-db"><div class="cx-card cx-fill"><div class="cx-h"><h5>Your database, mapped</h5><span class="lbl">tables light up on write</span></div><canvas class="cx-dbmap cx-grow" id="cxDbMap" role="img" aria-label="Diagram of seven linked tables: clients, policies, quotes, activity log, messages, referrals and embeddings."></canvas></div>' +
    '<div class="cx-card"><div class="cx-h"><h5>Tables</h5><span class="lbl">writes / min</span></div><table class="cx-tbl"><thead><tr><th>table</th><th>rows</th><th>rate</th></tr></thead><tbody id="cxTbl"></tbody></table>' +
    '<div class="cx-facts"><div class="cx-fact"><span class="lbl">Lives</span><div class="v">On-site</div></div><div class="cx-fact"><span class="lbl">Backups</span><div class="v">Nightly, 2:00</div></div><div class="cx-fact"><span class="lbl">Vendor lock-in</span><div class="v">None</div></div></div></div></div>';
  var rate = {};
  function drawDb() {
    var cv = q("#cxDbMap"), f = fit(cv), ctx = f.ctx, w = f.w, H = f.h, bw = Math.min(124, w * .3), bh = 46;
    var P = function (t) { return { x: bw / 2 + 6 + t.x * (w - bw - 12), y: 14 + t.y * (H - 28) }; };
    ctx.lineWidth = 1;
    DB.edges.forEach(function (e) {
      var a = P(DB.by[e[0]]), b = P(DB.by[e[1]]); ctx.strokeStyle = C.line2; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.bezierCurveTo((a.x + b.x) / 2, a.y, (a.x + b.x) / 2, b.y, b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    });
    DB.tables.forEach(function (t) {
      var p = P(t), x = p.x - bw / 2, y = p.y - bh / 2, col = TCOL[t.nm] || C.ink;
      ctx.fillStyle = C.panel; ctx.strokeStyle = t.flash > .05 ? col : C.line2; ctx.lineWidth = t.flash > .05 ? 2 : 1;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, bw, bh, 7) : ctx.rect(x, y, bw, bh); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(x, y + 8, 3, bh - 16);
      ctx.fillStyle = C.ink; ctx.font = "600 11px " + MONO; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillText(t.nm, x + 10, y + 19);
      ctx.fillStyle = C.ink3; ctx.font = "10px " + MONO; ctx.fillText(fmtInt(t.rows) + " rows", x + 10, y + 35);
      t.flash *= .97;
    });
  }
  function drawTbl() {
    var mx = 1; DB.tables.forEach(function (t) { mx = Math.max(mx, rate[t.nm] || 0); });
    q("#cxTbl").innerHTML = DB.tables.map(function (t) {
      var r = rate[t.nm] || 0;
      return "<tr><td" + (t.flash > .3 ? ' class="hot"' : "") + ">" + t.nm + "</td><td>" + fmtInt(t.rows) + '</td><td><span class="bar" style="width:' + Math.round(4 + 40 * r / mx) + 'px"></span>' + r + "</td></tr>";
    }).join("");
  }

  /* ===================================================================
     PERFORMANCE
     =================================================================== */
  var PEOPLE = ["Ana", "Marcus", "Priya", "Dev", "Lena", "Tom", "Rosa", "Kai"];
  var perf = (function () {
    /* Business days only (no weekend sawtooth). The model is a smooth expectation;
       actual sales wander around it with carry-over, busy streaks and the odd slow day. */
    var days = 90, out = { labels: [], actual: [], model: [] }, d = new Date(), drift = 0, lift = 1;
    for (var n = 0; n < days; d.setDate(d.getDate() - 1)) if (d.getDay() % 6) n++;
    d.setDate(d.getDate() + 1);
    for (var i = 0; i < days; ) {
      var dow = d.getDay();
      if (dow % 6) {
        var season = 36 + 3.2 * Math.sin(i / 11) + 1.6 * Math.sin(i / 4.3 + 1) + i * .03 + (dow === 5 ? 2.5 : dow === 1 ? -1.5 : 0);
        var target = i >= 52 ? 1.13 : i >= 30 ? 1.07 : 1; lift += (target - lift) * .18;
        drift = drift * .72 + (srand() - .5) * 5.2;
        var shock = srand() < .06 ? -(6 + srand() * 9) : srand() < .05 ? 5 + srand() * 7 : 0;
        out.labels.push(d.toLocaleDateString([], { month: "short", day: "numeric" }));
        out.model.push(Math.round(season * 10) / 10);
        out.actual.push(Math.max(8, Math.round(season * lift + drift + shock + (srand() - .5) * 4)));
        i++;
      }
      d.setDate(d.getDate() + 1);
    }
    out.people = PEOPLE.map(function (nm, i) { var exp = 2.4 + srand() * 3.6; return { nm: nm, exp: exp, act: exp * (0.74 + srand() * .56) }; });
    return out;
  })();
  var range = 60;
  var pp = q("#cxp-perf");
  pp.innerHTML =
    '<div class="cx-g cx-perf"><div class="cx-card cx-fill"><div class="cx-h"><h5>Office sales per day</h5><span class="cx-seg" id="cxRange"><button aria-pressed="false">30d</button><button aria-pressed="true">60d</button><button aria-pressed="false">90d</button></span></div>' +
    '<div id="cxPerfChart" class="cx-grow"></div><p class="cx-note" id="cxPerfNote"></p></div>' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Sales per day, by person</h5><span class="lbl">bar = actual · tick = expected</span></div><canvas id="cxPeople" class="cx-grow" style="width:100%;height:232px;min-height:232px;display:block" role="img" aria-label="Bar chart of each person\'s sales per day against what the model expected."></canvas><div class="cx-tip" id="cxPeopleTip"></div><p class="cx-note">Every motivator is tested against the model. It stays only if the numbers move.</p></div></div>';
  var perfChart = new LineChart(q("#cxPerfChart"), { height: 200, labels: [], series: [], endLabels: false, aria: "Line chart of daily sales, with markers where the scoreboard and automated texts started." });
  function setPerf() {
    var s = 90 - range;
    perfChart.o.labels = perf.labels.slice(s);
    perfChart.o.series = [{ name: "Actual", color: C.s1, data: perf.actual.slice(s) }];
    perfChart.o.markers = [{ i: 30 - s, label: "Scoreboard on TV" }, { i: 52 - s, label: "Automated texts" }];
    var a = 0, m = 0; for (var i = 0; i < 90; i++) { if (i < 30) m += perf.actual[i]; else a += perf.actual[i]; }
    q("#cxPerfNote").innerHTML = "Since the scoreboard went up, sales average <b>" + Math.round((a / 60) / (m / 30) * 100 - 100) + "% higher</b> than the month before.";
  }
  q("#cxRange").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return; range = parseInt(b.textContent, 10);
    [].forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", x === b); }); setPerf(); perfChart.draw();
  });
  setPerf();
  var peopleHover = -1;
  function drawPeople() {
    var cv = q("#cxPeople"), f = fit(cv), ctx = f.ctx, w = f.w, H = f.h, L = 64, R = 40, rows = perf.people.slice().sort(function (a, b) { return (b.act / b.exp) - (a.act / a.exp); });
    var mx = nice(Math.max.apply(null, rows.map(function (p) { return Math.max(p.act, p.exp); }))), rh = (H - 20) / rows.length;
    ctx.font = "11px " + MONO; ctx.textBaseline = "middle";
    for (var g = 0; g <= mx; g += mx / 4) { var gx = L + (w - L - R) * g / mx; ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H - 18); ctx.stroke(); ctx.fillStyle = C.ink3; ctx.textAlign = "center"; ctx.fillText(g.toFixed(1), gx, H - 6); }
    rows.forEach(function (p, i) {
      var y = 4 + rh * i + rh / 2, bw = (w - L - R) * p.act / mx, ex = L + (w - L - R) * p.exp / mx;
      ctx.fillStyle = C.ink2; ctx.textAlign = "right"; ctx.fillText(p.nm, L - 10, y);
      ctx.fillStyle = C.s1; ctx.globalAlpha = peopleHover < 0 || peopleHover === i ? 1 : .35;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(L, y - 7, bw, 14, [0, 4, 4, 0]) : ctx.rect(L, y - 7, bw, 14); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = C.ink; ctx.fillRect(ex - 1, y - 11, 2, 22);
      var dlt = Math.round((p.act / p.exp - 1) * 100); ctx.fillStyle = C.ink2; ctx.textAlign = "left"; ctx.fillText((dlt >= 0 ? "+" : "") + dlt + "%", Math.max(L + bw, ex) + 6, y);
      p._y = y; p._rh = rh;
    });
    perf._rows = rows;
  }
  q("#cxPeople").addEventListener("pointermove", function (e) {
    var r = this.getBoundingClientRect(), y = e.clientY - r.top, rows = perf._rows || [], tip = q("#cxPeopleTip"), hit = -1;
    rows.forEach(function (p, i) { if (Math.abs(y - p._y) < p._rh / 2) hit = i; });
    peopleHover = hit; drawPeople();
    if (hit < 0) { tip.style.opacity = 0; return; }
    var p = rows[hit]; tip.innerHTML = "<div>" + p.nm + '</div><div><i style="background:' + C.s1 + '"></i>Actual <b>' + p.act.toFixed(1) + '</b></div><div><i style="background:' + C.ink + '"></i>Expected <b>' + p.exp.toFixed(1) + "</b></div>";
    tip.style.opacity = 1; tip.style.left = (e.clientX - r.left + 14 + this.offsetLeft) + "px"; tip.style.top = (y + this.offsetTop - 10) + "px";
  });
  q("#cxPeople").addEventListener("pointerleave", function () { peopleHover = -1; q("#cxPeopleTip").style.opacity = 0; drawPeople(); });

  /* ===================================================================
     SIMULATOR
     =================================================================== */
  var SIM0 = { lapse: 11, salary: 48000, staff: 12 }, sim = { lapse: 11, salary: 48000, staff: 12 };
  function model(p) {
    var R = 420, c = 3800, m = .9 + .25 * (p.salary - 36000) / 36000, add = p.staff * 8.5 * m, l = 1 - Math.pow(1 - p.lapse / 100, 1 / 12);
    var out = { profit: [], book: [] };
    for (var k = 0; k < 60; k++) {
      c = c * (1 - l) + add;
      var rev = c * R / 12, cost = p.staff * p.salary * 1.22 / 12 + 15000;
      out.profit.push(Math.round(rev - cost)); out.book.push(Math.round(c));
    }
    var y5 = out.profit.slice(48).reduce(function (s, v) { return s + v; }, 0);
    return { profit: out.profit, book: out.book, ltv: R / (p.lapse / 100), book5: out.book[59], profit5: y5, payroll: p.staff * p.salary };
  }
  var SL = [
    ["lapse", "Customer lapse rate", 4, 20, .5, function (v) { return v.toFixed(1) + "%/yr"; }],
    ["salary", "Average salary", 36000, 72000, 1000, function (v) { return "$" + Math.round(v / 1000) + "k"; }],
    ["staff", "Sales staff", 6, 20, 1, function (v) { return Math.round(v) + " people"; }]
  ];

  /* ===================================================================
     ON-SITE AI: chat, plus a stage that shows the voice node or the simulator
     =================================================================== */
  var legend = function (c) { return '<div class="cx-legend"><span><i class="dash"></i>Today</span><span><i style="background:' + c + '"></i>Scenario</span></div>'; };
  var BOX = [["model", "Model"], ["gpu", "GPU load", 1], ["mem", "Memory", 1], ["speed", "Speed"], ["queue", "Queue"], ["up", "Uptime"], ["out", "Sent outside"]];
  var boxS = { gpu: 12, mem: 13.8 }, upStart = Date.now() - (41 * 86400 + 6 * 3600) * 1000;
  function drawBox() {
    var busyNow = busy || callOn || simAnim, tg = busyNow ? rand(68, 92) : rand(6, 18);
    boxS.gpu += (tg - boxS.gpu) * .5; boxS.mem += ((busyNow ? 19.5 : 13.8) + rand(-.3, .3) - boxS.mem) * .5;
    var s = Math.floor((Date.now() - upStart) / 1000);
    var v = { model: "Local 8B", gpu: Math.round(boxS.gpu) + "%", mem: boxS.mem.toFixed(1) + " / 24 GB", speed: (busyNow ? Math.round(rand(34, 41)) : 0) + " tok/s", queue: (busyNow ? 1 : 0) + " jobs", up: Math.floor(s / 86400) + "d " + Math.floor(s % 86400 / 3600) + "h", out: "0 bytes" };
    for (var k in v) q("#bx-" + k).textContent = v[k];
    q("#bxb-gpu").style.width = boxS.gpu + "%"; q("#bxb-mem").style.width = (boxS.mem / 24 * 100) + "%";
  }
  var ap = q("#cxp-ai");
  ap.innerHTML =
    '<div class="cx-card cx-box"><div class="cx-box-t"><b>The box</b><span class="lbl">in your office</span></div>' +
    BOX.map(function (b) { return '<div class="bx"><span class="lbl">' + b[1] + '</span><b id="bx-' + b[0] + '"></b>' + (b[2] ? '<span class="bar"><i id="bxb-' + b[0] + '"></i></span>' : "") + "</div>"; }).join("") + "</div>" +
    '<div class="cx-g cx-ai"><div class="cx-card cx-chat"><div class="cx-h"><h5><span class="cx-av">A</span>Agentized AI</h5><span class="lbl">runs in your office</span></div>' +
    '<div class="cx-msgs" id="cxMsgs" aria-live="polite"></div>' +
    '<div class="cx-chips" id="cxChips"><button>What if lapse drops to 8%?</button><button>What if we hire 4 more agents?</button><button>Raise pay to $56k and cut lapse to 9%</button><button>Is water damage covered?</button><button>Who might be about to leave us?</button><button>Who is furthest above the model?</button></div>' +
    '<form class="cx-in" id="cxForm"><input id="cxQ" placeholder="Ask about policies, numbers or what-ifs" autocomplete="off" aria-label="Ask the on-site model"><button type="submit">Ask</button></form></div>' +
    '<div class="cx-card cx-st"><div class="cx-h"><h5 id="cxStTitle">Voice: help on a live call</h5><span class="cx-seg" id="cxStSeg"><button aria-pressed="true" data-v="voice">Voice</button><button aria-pressed="false" data-v="sim">Simulator</button><button aria-pressed="false" data-v="search">Search</button></span></div>' +
    '<div class="cx-stv on" id="cxStVoice"><div class="cx-orb"><canvas id="cxOrb"></canvas><button id="cxCall" aria-pressed="false" aria-label="Play a sample call"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button></div>' +
    '<div class="cx-trans" id="cxTrans"><p class="hint">Press the mic to play a sample call. The model listens, finds the answer in your documents, and whispers it to your staff, never to the customer.</p></div>' +
    '<div class="cx-vrow"><label><input type="checkbox" id="cxSpeak"> Read suggestions aloud</label><span><span id="cxVState">idle</span> · 0 bytes leave the office</span></div></div>' +
    '<div class="cx-stv" id="cxStSearch"><canvas id="cxVs" class="cx-grow" role="img" aria-label="Map of stored records placed by meaning; the question lands near the closest ones."></canvas><div class="cx-legend cx-vs-lg">' + SRC4.map(function (s) { return '<span><i style="background:' + s[1] + ';height:8px;width:8px;border-radius:50%"></i>' + s[0] + '</span>'; }).join("") + '</div><div class="cx-vdocs" id="cxVsDocs"></div></div>' +
    '<div class="cx-stv" id="cxStSim"><div class="cx-sim-sl">' +
    SL.map(function (s) { return '<div class="cx-slider" id="cxsl-' + s[0] + '"><label for="cxs-' + s[0] + '">' + s[1] + '<output id="cxo-' + s[0] + '"></output></label><input type="range" id="cxs-' + s[0] + '" min="' + s[2] + '" max="' + s[3] + '" step="' + s[4] + '" value="' + sim[s[0]] + '"></div>'; }).join("") +
    '</div><div class="cx-outs">' +
    [["ltv", "Lifetime value"], ["book5", "Book, yr 5"], ["profit5", "Profit, yr 5"], ["payroll", "Payroll / yr"]].map(function (o) { return '<div class="cx-out"><span class="lbl">' + o[1] + '</span><div class="v" id="cxv-' + o[0] + '"></div><div class="d" id="cxd-' + o[0] + '"></div></div>'; }).join("") +
    '</div><div class="cx-sh"><b>Profit per month</b>' + legend(C.s1) + '</div><div id="cxSimProfit" class="cx-grow"></div>' +
    '<div class="cx-sh"><b>Customers on the books</b>' + legend(C.s2) + '</div><div id="cxSimBook"></div>' +
    '<div class="cx-vrow"><span>A made-up model for illustration. A real one is fitted to your own data.</span><button class="cx-reset" id="cxReset">Reset to today</button></div></div></div></div>';
  var stage = "voice";
  function setStage(v) {
    stage = v;
    q("#cxStVoice").classList.toggle("on", v === "voice"); q("#cxStSim").classList.toggle("on", v === "sim"); q("#cxStSearch").classList.toggle("on", v === "search"); q(".cx-st").classList.toggle("dk", v === "search");
    [].forEach.call(q("#cxStSeg").children, function (b) { b.setAttribute("aria-pressed", b.dataset.v === v); });
    q("#cxStTitle").textContent = v === "sim" ? "Simulator: the next 5 years" : v === "search" ? "Search: finding records by meaning" : "Voice: help on a live call";
    redraw();
  }
  q("#cxStSeg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setStage(b.dataset.v); });

  var mLabels = []; for (var mi = 1; mi <= 60; mi++) mLabels.push("Month " + mi);
  var base = model(SIM0);
  var simProfit = new LineChart(q("#cxSimProfit"), { height: 120, labels: mLabels, yFmt: fmtMoney, endLabels: false, aria: "Line chart of monthly profit over five years, today's settings against the scenario.", series: [] });
  var simBook = new LineChart(q("#cxSimBook"), { height: 100, labels: mLabels, endLabels: false, aria: "Line chart of customers on the books over five years, today's settings against the scenario.", series: [] });
  function delta(id, v, b, f) {
    var el = q("#cxd-" + id), d = v - b;
    if (Math.abs(d) < 1e-6 * Math.max(1, Math.abs(b))) { el.className = "d"; el.textContent = "same as today"; return; }
    el.className = "d " + (d > 0 ? "up" : "dn"); el.textContent = (d > 0 ? "+" : "") + f(d) + " vs today";
  }
  function runSim() {
    var r = model(sim);
    SL.forEach(function (s) { var inp = q("#cxs-" + s[0]); q("#cxo-" + s[0]).textContent = s[5](sim[s[0]]); inp.style.setProperty("--p", ((sim[s[0]] - s[2]) / (s[3] - s[2]) * 100) + "%"); });
    q("#cxv-ltv").textContent = fmtMoney(r.ltv); delta("ltv", r.ltv, base.ltv, fmtMoney);
    q("#cxv-book5").textContent = fmtInt(r.book5); delta("book5", r.book5, base.book5, fmtInt);
    q("#cxv-profit5").textContent = fmtMoney(r.profit5); delta("profit5", r.profit5, base.profit5, fmtMoney);
    q("#cxv-payroll").textContent = fmtMoney(r.payroll); delta("payroll", -r.payroll, -base.payroll, function (d) { return fmtMoney(-d); });
    simProfit.o.series = [{ name: "Today", color: C.ink2, dash: 1, data: base.profit }, { name: "Scenario", color: C.s1, data: r.profit }];
    simBook.o.series = [{ name: "Today", color: C.ink2, dash: 1, data: base.book }, { name: "Scenario", color: C.s2, data: r.book }];
    if (active === "ai" && stage === "sim") { simProfit.draw(); simBook.draw(); }
    return r;
  }
  /* the assistant drives the sliders: tween every input to its target, redrawing as it goes */
  var simAnim = 0;
  function simTo(tgt, done) {
    cancelAnimationFrame(simAnim);
    var from = { lapse: sim.lapse, salary: sim.salary, staff: sim.staff }, keys = Object.keys(tgt), dur = reduced ? 0 : 1700, t0 = performance.now();
    keys.forEach(function (k) { q("#cxsl-" + k).classList.add("ai"); });
    (function stepSim(now) {
      var p = dur ? Math.min(1, (now - t0) / dur) : 1, e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      keys.forEach(function (k) { sim[k] = from[k] + (tgt[k] - from[k]) * e; q("#cxs-" + k).value = sim[k]; });
      runSim();
      if (p < 1) { simAnim = requestAnimationFrame(stepSim); return; }
      keys.forEach(function (k) { sim[k] = tgt[k]; });
      runSim();
      setTimeout(function () { keys.forEach(function (k) { q("#cxsl-" + k).classList.remove("ai"); }); }, 1400);
      done();
    })(t0);
  }
  function simIntent(t) {
    var tgt = {}, m, clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
    if (/reset|back to today|undo/.test(t)) return { lapse: SIM0.lapse, salary: SIM0.salary, staff: SIM0.staff };
    if ((m = t.match(/(lapse|churn|retention|leave)[^0-9%]*?(\d+(\.\d+)?)\s*%/))) tgt.lapse = clamp(Math.round(+m[2] * 2) / 2, 4, 20);
    if ((m = t.match(/\$\s*(\d{2,3})\s*k/) || t.match(/\$\s*(\d{2,3}),?000/))) tgt.salary = clamp(+m[1] * 1000, 36000, 72000);
    if ((m = t.match(/(hire|add)\s+(\d+)/))) tgt.staff = clamp(Math.round(sim.staff) + +m[2], 6, 20);
    else if ((m = t.match(/(cut|lose|let go of|drop)\s+(\d+)\s+(more\s+)?(sales\s+)?(staff|people|agents|reps)/))) tgt.staff = clamp(Math.round(sim.staff) - +m[2], 6, 20);
    else if ((m = t.match(/(\d+)\s+(sales\s+)?(staff|people|agents|reps)/))) tgt.staff = clamp(+m[1], 6, 20);
    return Object.keys(tgt).length ? tgt : null;
  }
  SL.forEach(function (s) { q("#cxs-" + s[0]).addEventListener("input", function () { sim[s[0]] = parseFloat(this.value); runSim(); }); });
  q("#cxReset").addEventListener("click", function () { sim = { lapse: SIM0.lapse, salary: SIM0.salary, staff: SIM0.staff }; SL.forEach(function (s) { q("#cxs-" + s[0]).value = sim[s[0]]; }); runSim(); });
  runSim();

  /* chat */
  var msgs = q("#cxMsgs"), busy = false;
  function addMsg(cls, html) { var m = h("div", "cx-m " + cls, html); msgs.appendChild(m); msgs.scrollTop = msgs.scrollHeight; return m; }
  function answer(text) {
    var t = text.toLowerCase(), r;
    if (/leave|leaving|switch|cancel|another company|shop around|competitor/.test(t)) r = { a: "3 customers, found across a voicemail, an email and a text. None of them used the word “cancel”, so a keyword search would miss all three. Dale Hutchins said his bill “went up like two hundred bucks and nobody told me why” (voicemail, transcribed). Ana Lind replied to her renewal notice asking if there's “anything cheaper, this is a lot” (email). Lena Ortiz texted “thinkin about swiching, my sister pays less” (typo and all). Your retention guide (§3) says to call within 2 business days and offer a coverage review, and last spring 3 of 4 similar customers renewed after that call. The one who only got a text left. So: call all three this week, not a text. Call notes are drafted for your OK.", src: ["voicemail (555) 0148 · 0.88", "email “Re: your renewal” · 0.84", "text (555) 0161 · 0.81", "retention guide §3 · 0.86", "case notes, last spring · 0.83"] };
    else if (/water|flood|pipe|cover/.test(t)) r = { a: "Sudden, accidental water damage, like a burst pipe, is covered under the home policy, minus the deductible. Slow leaks and flooding are not; flood needs its own policy.", src: ["policy-guide.pdf §4.2 · 0.92", "email J. Park · 0.81"] };
    else if (/above|model|goal|top|best|leader|who/.test(t)) {
      var rows = perf.people.slice().sort(function (a, b) { return (b.act / b.exp) - (a.act / a.exp); }), p = rows[0];
      r = { a: p.nm + " is furthest above the model: " + p.act.toFixed(1) + " sales a day against " + p.exp.toFixed(1) + " expected (" + Math.round((p.act / p.exp - 1) * 100) + "% above). " + rows[rows.length - 1].nm + " is furthest below.", src: ["performance table · live", "baseline model"] };
    }
    else if (/renewal|draft|text|remind/.test(t)) r = { a: "Draft: “Hi Jordan, your home policy renews on the 14th. Reply YES to keep everything the same, or call us if anything has changed. Thanks!” It is queued for a person to approve before it sends.", src: ["sales-playbook.md · renewals", "texting rules · consent on file"] };
    else r = { a: "This sample can only see the demo workspace. Try a suggestion, or ask a what-if like “what if we hire 2 more agents?” and I'll run it in the simulator.", src: ["sample workspace"] };
    return r;
  }
  function simAnswer(tgt) {
    var r = model(sim), d = r.profit5 - base.profit5, names = { lapse: "lapse to " + sim.lapse.toFixed(1) + "%", salary: "average salary to " + fmtMoney(sim.salary), staff: "sales staff to " + Math.round(sim.staff) };
    var reset = sim.lapse === SIM0.lapse && sim.salary === SIM0.salary && sim.staff === SIM0.staff;
    var a = (reset ? "Back to today's settings. " : "I set " + Object.keys(tgt).map(function (k) { return names[k]; }).join(" and ") + ". ") +
      "Year-5 profit: " + fmtMoney(r.profit5) + (Math.abs(d) < 1 ? "" : " (" + (d > 0 ? "up " : "down ") + fmtMoney(Math.abs(d)) + " vs today)") + ". Customers in year 5: " + fmtInt(r.book5) + ". Lifetime value per customer: " + fmtMoney(r.ltv) + ".";
    return { a: a, src: ["simulator model", "client book · live"] };
  }
  function ask(text) {
    if (busy || !text.trim()) return; busy = true;
    addMsg("u", esc(text));
    var tgt = simIntent(text.toLowerCase());
    if (tgt) {
      setStage("sim");
      var wait = addMsg("a", '<span class="t">Running it in the simulator…</span><span class="cx-caret"></span>');
      setTimeout(function () { simTo(tgt, function () { wait.remove(); typeOut(simAnswer(tgt)); }); }, reduced ? 0 : 450);
      return;
    }
    if (LEAVE_RE.test(text.toLowerCase())) { runSearch(text); return; }
    typeOut(answer(text));
  }

  /* vector search: question -> vector -> nearest records -> read -> answer */
  var LEAVE_RE = /leave|leaving|switch|cancel|another company|shop around|competitor/;
  var VS = (function () {
    var topics = [["claims", .13, .3], ["coverage", .4, .18], ["price & leaving", .62, .58], ["policies & precedent", .87, .26], ["new quotes", .2, .76], ["renewals", .44, .84]], pts = [];
    topics.forEach(function (g, gi) { for (var k = 0; k < 15; k++) pts.push({ x: g[1] + (srand() - .5) * .22, y: g[2] + (srand() - .5) * .22, t: gi === 3 ? 4 : Math.floor(srand() * 4) }); });
    return { topics: topics, pts: pts, hits: [{ x: .62, y: .5, t: 0, at: 1500 }, { x: .7, y: .6, t: 1, at: 1500 }, { x: .6, y: .62, t: 2, at: 1500 }, { x: .83, y: .31, t: 4, at: 1900 }, { x: .9, y: .37, t: 4, at: 1900 }], q: { x: .74, y: .44 } };
  })();
  var VDOCS = [
    [0, "Voicemail · (555) 0148 · transcribed", "uh hi this is dale hutchins, my home policy the uh, the <mark>bill went up like two hundred bucks and nobody told me why</mark>. call me back", "0.88"],
    [1, "Email · Re: your renewal · Ana Lind", "Got the renewal notice. Is there <mark>anything cheaper, this is a lot</mark> for what we have?", "0.84"],
    [2, "Text · (555) 0161 · Lena Ortiz", "<mark>thinkin about swiching</mark>, my sister pays less w her guy lol", "0.81"],
    [4, "Policy doc · Retention guide §3", "When a customer raises price, <mark>call within 2 business days and offer a coverage review</mark>. Check bundle and paid-in-full discounts before quoting elsewhere.", "0.86"],
    [4, "Case notes · last spring's renewals", "4 customers complained about a rate increase. <mark>3 renewed after a review call</mark>; the one we texted instead did not.", "0.83"]
  ];
  var vs0 = 0, vsState = "idle";
  function drawVec() {
    var cv = q("#cxVs"); if (!cv) return;
    var f = fit(cv), ctx = f.ctx, w = f.w, H = f.h, X = function (v) { return 14 + v * (w - 28); }, Y = function (v) { return 14 + v * (H - 28); };
    var e = vsState === "run" ? performance.now() - vs0 : vsState === "done" ? 1e9 : -1;
    var qx = X(VS.q.x), qy = Y(VS.q.y), R = Math.max(0, Math.min(1, (e - 700) / 800)) * w * .2;
    ctx.font = "10px " + MONO; ctx.textAlign = "center"; ctx.fillStyle = C.ink3;
    VS.topics.forEach(function (g) { ctx.fillText(g[0], X(g[1]), Y(g[2]) - Math.min(42, H * .14)); });
    VS.pts.forEach(function (p) {
      var x = X(p.x), y = Y(p.y), inR = e > 700 && Math.hypot(x - qx, y - qy) < R;
      ctx.globalAlpha = inR ? 1 : .3; ctx.fillStyle = SRC4[p.t][1]; ctx.beginPath(); ctx.arc(x, y, inR ? 3.5 : 3, 0, 7); ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (e > 700 && e < 1700) { ctx.strokeStyle = C.brand; ctx.globalAlpha = .5 * (1 - (e - 700) / 1000); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(qx, qy, R, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
    if (e > 1500) {
      VS.hits.forEach(function (p) {
        if (e < p.at) return;
        var x = X(p.x), y = Y(p.y), t = Math.min(1, (e - p.at) / 300);
        ctx.strokeStyle = C.ink; ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(qx + (x - qx) * t, qy + (y - qy) * t); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = C.panel; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); ctx.fillStyle = SRC4[p.t][1]; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
      });
    }
    if (e > 300) {
      ctx.save(); ctx.translate(qx, qy); ctx.rotate(Math.PI / 4); ctx.fillStyle = C.brand; ctx.fillRect(-6, -6, 12, 12); ctx.restore();
      ctx.fillStyle = C.ink; ctx.textAlign = "left"; ctx.font = "700 10px " + MONO; ctx.fillText("your question", qx + 11, qy - 10);
    }
  }
  function runSearch(text) {
    setStage("search"); vsState = "run"; vs0 = performance.now(); q("#cxVsDocs").innerHTML = ""; q("#cxStSearch").classList.remove("reading");
    var st = addMsg("a cx-stt", '<i class="sp"></i><span class="t">Thinking…</span>'), say = function (s) { st.querySelector(".t").textContent = s; };
    var k = reduced ? 0 : 1, steps = [
      [700, function () { say("Finding documents…"); }],
      [1500, function () { say("Found 3 customer records"); }],
      [1900, function () { say("Found 2 policy documents with precedent"); }]
    ];
    VDOCS.forEach(function (d, i) {
      steps.push([2300 + i * 500, function () {
        say("Reading " + d[1].split(" · ").slice(0, 2).join(" ") + "…");
        var el = h("div", "cx-paper", '<div class="ph"><span class="lbl"><i style="background:' + SRC4[d[0]][1] + '"></i>' + esc(d[1]) + '</span><span class="sc">' + d[3] + '</span></div><span class="ln w"></span><p>' + d[2] + '</p><span class="ln"></span><span class="ln"></span><span class="ln s"></span><span class="ln x gap"></span><span class="ln x"></span><span class="ln x"></span><span class="ln x"></span><span class="ln x s"></span><span class="ln x gap"></span><span class="ln x"></span><span class="ln x"></span><span class="ln x s"></span>');
        q("#cxStSearch").classList.add("reading"); var box = q("#cxVsDocs"); box.appendChild(el);
        [].forEach.call(box.children, function (p, j) { var k = box.children.length - 1 - j; p.style.zIndex = 10 - k; p.classList.toggle("under", k > 0); p.style.opacity = k > 3 ? 0 : 1; if (k) p.style.transform = "translate(" + (-k * 16) + "px," + (-k * 7) + "px) rotate(" + (-k * 3.5) + "deg) scale(" + (1 - k * .035) + ")"; });
        requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add("read"); }); });
      }]);
    });
    steps.push([4900, function () { say("Comparing with policy and past cases…"); }]);
    steps.push([5400, function () { say("Writing the answer…"); }]);
    steps.push([5800, function () { st.remove(); vsState = "done"; typeOut(answer(text)); }]);
    steps.forEach(function (s) { setTimeout(s[1], s[0] * k); });
  }
  function typeOut(r) {
    var m = addMsg("a", '<span class="t"></span><span class="cx-caret"></span>'), span = m.querySelector(".t"), i = 0, t0 = performance.now();
    (function type() {
      i = Math.min(r.a.length, i + (reduced ? r.a.length : 2)); span.textContent = r.a.slice(0, i); msgs.scrollTop = msgs.scrollHeight;
      if (i < r.a.length) return setTimeout(type, 22);
      m.querySelector(".cx-caret").remove();
      var secs = Math.max(.4, (performance.now() - t0) / 1000);
      m.insertAdjacentHTML("beforeend", '<div class="src">' + r.src.map(function (s) { return "<span>" + esc(s) + "</span>"; }).join("") + '</div><div class="meta">on-site model · ' + Math.round(r.a.split(/\s+/).length * 1.3 / secs) + " tok/s · nothing sent outside</div>");
      msgs.scrollTop = msgs.scrollHeight; busy = false;
    })();
  }
  addMsg("a", "I run on a computer in your office and read your own database and documents. Ask me something.");
  q("#cxChips").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) ask(b.textContent); });
  q("#cxForm").addEventListener("submit", function (e) { e.preventDefault(); var v = q("#cxQ").value; q("#cxQ").value = ""; ask(v); });

  /* voice node */
  var CALL = [
    ["cu", "Customer", "Hi, a pipe burst under my kitchen sink last night. Am I covered?"],
    ["ai", "AI to staff", "Likely covered: sudden pipe bursts fall under the home policy. Policy guide §4.2. Ask when it started and whether it leaked before."],
    ["st", "Staff", "I'm sorry to hear that. When did you first notice the water?"],
    ["cu", "Customer", "This morning. It wasn't leaking before."],
    ["ai", "AI to staff", "Sudden and accidental, so covered minus the $1,000 deductible on file. Offer to open the claim now."],
    ["st", "Staff", "Good news, that should be covered after your $1,000 deductible. Want me to start the claim with you now?"]
  ];
  var callOn = false, callI = 0, callTimer = null, speaker = null, amp = 0, ampTarget = 0;
  function callStep() {
    if (!callOn) return;
    if (callI >= CALL.length) { stopCall(true); return; }
    var l = CALL[callI++], tr = q("#cxTrans");
    var p = h("p", l[0] === "st" ? "" : l[0], "<b>" + l[1] + "</b>" + esc(l[2])); tr.appendChild(p); tr.scrollTop = tr.scrollHeight;
    speaker = l[0]; ampTarget = 1; q("#cxVState").textContent = l[0] === "ai" ? "suggesting" : l[0] === "cu" ? "listening" : "staff speaking";
    if (l[0] === "ai" && q("#cxSpeak").checked && window.speechSynthesis) { var u = new SpeechSynthesisUtterance(l[2]); u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); }
    callTimer = setTimeout(function () { ampTarget = .15; callTimer = setTimeout(callStep, 1400); }, Math.max(2600, l[2].length * 55));
  }
  function stopCall(done) {
    callOn = false; clearTimeout(callTimer); ampTarget = 0; speaker = null; q("#cxCall").setAttribute("aria-pressed", "false"); q("#cxVState").textContent = done ? "call ended" : "idle";
    if (window.speechSynthesis) speechSynthesis.cancel();
  }
  q("#cxCall").addEventListener("click", function () {
    if (callOn) { stopCall(false); return; }
    callOn = true; callI = 0; q("#cxTrans").innerHTML = ""; this.setAttribute("aria-pressed", "true"); callStep();
  });
  var orbT = 0;
  function drawOrb() {
    var f = fit(q("#cxOrb")), ctx = f.ctx, w = f.w, H = f.h, cx = w / 2, cy = H / 2;
    amp += (ampTarget - amp) * .05; orbT += .025;
    var col = speaker === "ai" ? C.s3 : speaker === "cu" ? C.s1 : C.ink2;
    for (var ring = 0; ring < 3; ring++) {
      ctx.beginPath();
      for (var a = 0; a <= 64; a++) {
        var th = a / 64 * Math.PI * 2, wob = amp * (6 + ring * 3) * Math.sin(th * (5 + ring) + orbT * (2 + ring)) * (0.6 + 0.4 * Math.sin(orbT * 3 + ring));
        var r = (50 + ring * 14 + wob) * H / 170, x = cx + Math.cos(th) * r, y = cy + Math.sin(th) * r * .82;
        a ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath(); ctx.strokeStyle = col; ctx.globalAlpha = .55 - ring * .15; ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = C.ink3; ctx.font = "10px " + MONO; ctx.textAlign = "left";
    ctx.fillText(speaker === "ai" ? "● AI to staff" : speaker === "cu" ? "● customer" : "", 8, H - 8);
  }

  /* ===================================================================
     SORTING: messy messages in, organized buckets out
     =================================================================== */
  var RT_B = [["claims", "Claims"], ["quotes", "New quotes"], ["changes", "Policy changes"], ["billing", "Billing & renewals"], ["docs", "Documents"], ["person", "Needs a person"]];
  var RT_N = { claims: 14, quotes: 22, changes: 9, billing: 31, docs: 18, person: 3 };
  var RT_RECENT = { claims: ["Ken Abara · hail damage", "Lisa Moy · cracked windshield"], quotes: ["Sam Ortiz · renters", "Bea Lin · condo"], changes: ["Dana Fox · new address", "Raj Mehta · remove vehicle"], billing: ["Ari Patel · autopay set up", "Cole Hart · late notice"], docs: ["Joe Lund · ID cards", "Mia Ross · signed form"], person: ["Unknown · hang-up", "Spanish voicemail"] };
  var RT = [
    { src: "Text", from: "(555) 0193", raw: "hey its [0|maria g] - got [1|rear ended] on 5th st [2|this morning]. [3|nobody hurt] but my bumper is hanging off. what do i do??", f: [["Customer", "Maria Gómez", "matched by phone number"], ["Incident", "Rear-end collision"], ["When", "Today, morning"], ["Injuries", "None reported"]], b: "claims", c: 97, t: "Maria Gómez · rear-end", nx: "Claim draft opened. Texted her the photo checklist." },
    { src: "Voicemail", from: "(555) 0148 · 0:41", raw: "uh hi this is [0|dale hutchins], my [1|home policy] the uh, the [2|bill went up] like [3|two hundred bucks] and nobody told me why. call me back", f: [["Customer", "Dale Hutchins"], ["Policy", "Home, HO-4412", "looked up from his name"], ["Issue", "Premium went up"], ["Amount", "About $200"]], b: "billing", c: 93, t: "Dale Hutchins · bill went up", nx: "Pulled his last two invoices. Call-back added to the list." },
    { src: "Email", from: "Subject: quote??", raw: "Hi! just bought a [0|2019 tacoma] and need it insured [1|by friday]. [2|currently with another company] but their price went up. - [3|Priya N.]", f: [["Vehicle", "2019 Toyota Tacoma"], ["Deadline", "This Friday"], ["Now insured", "Another carrier"], ["Prospect", "Priya N.", "not in the system yet"]], b: "quotes", c: 95, t: "Priya N. · 2019 Tacoma", nx: "Quote started with the vehicle filled in. Assigned to an agent." },
    { src: "Scanned PDF", from: "scan_0412.pdf", raw: "DECLARAT1ONS PAGE  Named lnsured: [0|R0BERT CHEN]  Pol1cy No. [1|88-Q-2210]  [2|Eff. 01/15/27]  Coverage A [3|Dwelling]  $412,000", f: [["Insured", "Robert Chen", "fixed scan errors"], ["Policy", "88-Q-2210"], ["Effective", "Jan 15, 2027"], ["Type", "Home, dwelling"]], b: "docs", c: 91, t: "Robert Chen · declarations page", nx: "Filed to Robert Chen's record, with the text cleaned up." },
    { src: "Web form", from: "Contact us", raw: "name: [0|j okafor] | phone: 555-0142 | msg: need to [1|add my son] to the car policy, hes [2|16] and [3|just got his license]", f: [["Customer", "James Okafor", "matched by phone number"], ["Change", "Add a driver"], ["Driver age", "16"], ["Note", "New license"]], b: "changes", c: 96, t: "James Okafor · add teen driver", nx: "Change request drafted. Good-student discount check queued." },
    { src: "Text", from: "(555) 0177", raw: "can u send [0|proof of insurance] to my [1|landlord]? [2|his email is in my last text]. thx - [3|kelly]", f: [["Request", "Proof of insurance"], ["Send to", "Landlord"], ["Address", "Found in her earlier text"], ["Customer", "Kelly Reyes", "matched by phone number"]], b: "docs", c: 94, t: "Kelly Reyes · proof for landlord", nx: "Certificate made. Waiting on your OK to send." },
    { src: "Email", from: "Re: Re: FW: renewal", raw: "[0|yes go ahead] and [1|renew it] [2|same as last year]. - [3|tom]\n\nSent from my iPhone\n> On Dec 2 you wrote: your policy renews Jan 1…", f: [["Customer", "Tom Bryant", "from the email thread"], ["Action", "Renew"], ["Terms", "No changes"], ["Approval", "Yes, in writing"]], b: "billing", c: 98, t: "Tom Bryant · renew as is", nx: "Renewal marked approved. Confirmation text queued." },
    { src: "Voicemail", from: "Unknown · 0:09", raw: "hey it's [0|me again] about [1|the thing we talked about]. [2|call me back] when you can", f: [["Caller", "Unknown number"], ["Topic", "Not clear"], ["Ask", "Call back"], ["Match", "None found"]], b: "person", c: 38, t: "Unknown · “the thing we talked about”", nx: "Not sure enough to route. Sent to the front desk with the recording." },
    { src: "Email", from: "office@ a landscaping company", raw: "We're adding [0|3 new trucks] to our [1|business auto] policy starting [2|Jan 4]. [3|VINs attached].", f: [["Account", "Business customer"], ["Change", "Add 3 vehicles"], ["Starts", "Jan 4"], ["Attachment", "3 VINs read"]], b: "changes", c: 92, t: "Landscaping co. · add 3 trucks", nx: "VINs read from the attachment. Change request drafted." },
    { src: "Web chat", from: "Visitor · 11:52 PM", raw: "a [0|tree fell] on our [1|garage] in the [2|storm last night], the roof is [3|caved in]. is this covered", f: [["Incident", "Tree on garage"], ["Property", "Detached garage"], ["When", "Last night, storm"], ["Damage", "Roof collapsed"]], b: "claims", c: 96, t: "Storm · tree on garage", nx: "Claim draft opened. Flagged for a same-day call." }
  ];
  var rp = q("#cxp-route");
  rp.innerHTML =
    '<div class="cx-g cx-rt">' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Coming in, unsorted</h5><span class="lbl">6 channels</span></div><ul class="cx-rt-in cx-grow" id="cxRtIn"></ul><p class="cx-note">Click any message to sort it next.</p></div>' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Reading</h5><span class="lbl" id="cxRtSrc"></span></div><div class="cx-rt-raw" id="cxRtRaw"></div>' +
    '<div class="lbl" style="margin:14px 0 4px">What it pulled out</div><dl class="cx-rt-f" id="cxRtF"></dl>' +
    '<div class="cx-rt-dest" id="cxRtDest"></div><div class="cx-rt-conf" id="cxRtConf"><i></i></div><p class="cx-rt-next" id="cxRtNext"></p></div>' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Sorted</h5><span class="lbl">today</span></div><div class="cx-rt-bks cx-grow">' +
    RT_B.map(function (b) { return '<div class="cx-rt-bk" id="rb-' + b[0] + '"><div class="tp"><b>' + esc(b[1]) + (b[0] === "person" ? ' <span class="cx-rv"><i></i>review</span>' : "") + '</b><span class="n">' + RT_N[b[0]] + "</span></div><ul></ul></div>"; }).join("") +
    '</div><p class="cx-note">Under 60% sure, it goes to a person. Nothing is sent without your OK.</p></div></div>';
  function rtPlain(s) { return s.replace(/\[\d\|([^\]]+)\]/g, "$1"); }
  function rtBuckets() { RT_B.forEach(function (b) { q("#rb-" + b[0] + " ul").innerHTML = RT_RECENT[b[0]].map(function (t) { return "<li>" + esc(t) + "</li>"; }).join(""); }); }
  rtBuckets();
  var rtOrder = RT.map(function (x, i) { return i; }), rtQ = [], rtT = 0, rtCur = null, rtBusy = false;
  function rtInbox() {
    q("#cxRtIn").innerHTML = rtOrder.slice(0, 7).map(function (k, i) {
      var m = RT[k];
      return '<li><button data-k="' + k + '"' + (i === 0 && rtBusy ? ' class="on"' : "") + '><span class="src">' + esc(m.src) + '</span><span class="fr">' + esc(m.from) + '</span><span class="tm">' + (i === 0 ? "now" : i * 2 + "m") + '</span><span class="tx">' + esc(rtPlain(m.raw)) + "</span></button></li>";
    }).join("");
  }
  q("#cxRtIn").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-k]"); if (!b) return;
    var k = +b.dataset.k; rtOrder.splice(rtOrder.indexOf(k), 1); rtOrder.unshift(k);
    [].forEach.call(root.querySelectorAll(".cx-fly"), function (x) { x.remove(); }); rtStart();
  });
  function rtReveal(k) {
    var mk = q('#cxRtRaw mark[data-k="' + k + '"]'), row = q('#cxRtF div[data-k="' + k + '"]'), fv = rtCur.f[k];
    if (mk) mk.classList.add("on");
    if (row) { row.classList.remove("wait"); row.querySelector("dd").innerHTML = esc(fv[1]) + (fv[2] ? "<small>" + esc(fv[2]) + "</small>" : ""); }
  }
  function rtDest() {
    var name = RT_B.filter(function (b) { return b[0] === rtCur.b; })[0][1], low = rtCur.c < 60, d = q("#cxRtDest");
    d.innerHTML = "<span>" + (low ? "Send to <b>a person</b>" : "Route to <b>" + esc(name) + "</b>") + "</span><span>" + rtCur.c + "% sure</span>"; d.classList.add("on");
    q("#cxRtConf").classList.toggle("low", low); q("#cxRtConf i").style.width = rtCur.c + "%";
    q("#cxRtNext").textContent = rtCur.nx;
  }
  function rtFly() {
    var a = q("#cxRtDest"), b = q("#rb-" + rtCur.b), R = root.getBoundingClientRect(), ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    if (!rb.width || reduced) return;
    var el = h("div", "cx-fly", esc(rtCur.t)); el.style.left = (ra.left - R.left + 12) + "px"; el.style.top = (ra.top - R.top + 6) + "px"; root.appendChild(el);
    var dx = rb.left - ra.left, dy = rb.top - ra.top + 28;
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.style.transform = "translate(" + dx + "px," + dy + "px) scale(.85)"; el.style.opacity = "0"; }); });
    setTimeout(function () { el.remove(); }, 1000);
  }
  function rtLand() {
    var b = q("#rb-" + rtCur.b); RT_N[rtCur.b]++; b.querySelector(".n").textContent = RT_N[rtCur.b];
    RT_RECENT[rtCur.b].unshift(rtCur.t); RT_RECENT[rtCur.b].length = Math.min(RT_RECENT[rtCur.b].length, 3); rtBuckets();
    b.classList.add("hit"); setTimeout(function () { b.classList.remove("hit"); }, 800);
    rtOrder.push(rtOrder.shift()); rtBusy = false; rtInbox();
  }
  function rtStart() {
    rtT = 0; rtBusy = true; rtCur = RT[rtOrder[0]]; rtInbox();
    q("#cxRtSrc").textContent = rtCur.src;
    q("#cxRtRaw").innerHTML = esc(rtCur.raw).replace(/\[(\d)\|([^\]]+)\]/g, '<mark data-k="$1">$2</mark>').replace(/\n/g, "<br>");
    q("#cxRtF").innerHTML = rtCur.f.map(function (f, k) { return '<div class="wait" data-k="' + k + '"><dt>' + esc(f[0]) + "</dt><dd>reading…</dd></div>"; }).join("");
    var d = q("#cxRtDest"); d.classList.remove("on"); d.innerHTML = "<span>Deciding where it goes…</span>";
    q("#cxRtConf i").style.width = "0"; q("#cxRtNext").textContent = "";
    rtQ = [[500, function () { rtReveal(0); }], [950, function () { rtReveal(1); }], [1400, function () { rtReveal(2); }], [1850, function () { rtReveal(3); }], [2500, rtDest], [3500, rtFly], [4300, rtLand], [5600, rtStart]];
  }
  function rtTick(dt) { rtT += dt * 1000; while (rtQ.length && rtQ[0][0] <= rtT) rtQ.shift()[1](); }
  rtStart();

  /* ===================================================================
     SAVINGS: what each tool would cost in the cloud vs on the box,
     drafts waiting for a person, and the bottleneck list
     =================================================================== */
  var TOOLS = [
    ["Inbox sorting", "1,240 messages", 62, 3],
    ["On-site assistant", "860 questions", 96, 4],
    ["Live-call help", "310 calls", 140, 5],
    ["Outbound texting", "900 texts", 120, 18],
    ["Policy search", "4,200 pages indexed", 38, 1],
    ["Weekly reports", "4 reports", 55, 0]
  ];
  var BOX_COST = 3200, monthly = TOOLS.reduce(function (s, t) { return s + t[2] - t[3]; }, 0);
  var payLabels = [], cum = [], boxLine = [], run = 0, paidAt = -1;
  for (var pm = 0; pm < 12; pm++) {
    var dd = new Date(); dd.setMonth(dd.getMonth() - 11 + pm); payLabels.push(dd.toLocaleDateString([], { month: "short" }));
    run += monthly * Math.min(1, .35 + pm * .13) * (1 + (srand() - .5) * .12); cum.push(Math.round(run)); boxLine.push(BOX_COST);
    if (paidAt < 0 && run >= BOX_COST) paidAt = pm;
  }
  var APPROVE = [
    ["Outreach", "Renewal reminder to 30 customers", "Text · sends 4:00 PM"],
    ["Claims", "Photo checklist to Maria Gómez", "Text"],
    ["Documents", "Proof of insurance for Kelly Reyes's landlord", "Email + PDF"],
    ["Win-back", "4 texts to customers who lapsed", "Text"],
    ["Quotes", "Follow-up on Priya N.'s Tacoma quote", "Email"],
    ["Billing", "Explain Dale Hutchins's new premium", "Email"]
  ];
  var BOTTLE = [
    ["done", "Fixed", "Quote turnaround", "2 days → 3 hours"],
    ["done", "Fixed", "Inbox sorting", "45 min a day → 5"],
    ["now", "Working on it", "Renewal follow-up", "Half called → all texted", 62],
    ["next", "Next", "Claims intake", "Starts after renewals"]
  ];
  var svp = q("#cxp-save");
  svp.innerHTML =
    '<div class="cx-g cx-save"><div class="cx-card cx-fill"><div class="cx-h"><h5>What the AI costs to run</h5><span class="lbl">this month</span></div>' +
    '<div class="cx-sv-top"><div><span class="lbl">Saved per month</span><div class="cx-big">' + fmtMoney(monthly) + '</div></div><div><span class="lbl">Saved this year</span><div class="cx-big">' + fmtMoney(cum[11]) + '</div></div><div><span class="lbl">Box paid for itself</span><div class="cx-big">' + (paidAt >= 0 ? payLabels[paidAt] : "soon") + "</div></div></div>" +
    '<table class="cx-tbl cx-sv-tbl"><thead><tr><th>Tool</th><th>Used</th><th>Cloud or vendor</th><th>On the box</th><th>Saved</th></tr></thead><tbody>' +
    TOOLS.map(function (t) { return "<tr><td>" + esc(t[0]) + "</td><td>" + esc(t[1]) + "</td><td>$" + t[2] + "</td><td>$" + t[3] + '</td><td class="sv">$' + (t[2] - t[3]) + "</td></tr>"; }).join("") +
    '</tbody></table><div class="cx-sh"><b>Savings so far vs what the box cost</b><div class="cx-legend"><span><i style="background:' + C.s2 + '"></i>Saved</span><span><i class="dash"></i>Box cost</span></div></div><div id="cxPay" class="cx-grow"></div></div>' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Waiting for your OK</h5><span class="lbl" id="cxApN"></span></div><ul class="cx-ap cx-grow" id="cxAp"></ul>' +
    '<div class="cx-sh"><b>Drafts edited before sending</b><span class="cx-trust" id="cxTrustV"></span></div><canvas id="cxTrust" style="height:44px"></canvas><p class="cx-note">Falling over 12 weeks: staff change less of what it writes.</p></div>' +
    '<div class="cx-card cx-bn"><div class="cx-h"><h5>Bottleneck roadmap</h5><span class="lbl">ranked by cost</span></div><ol class="cx-bn-l">' +
    BOTTLE.map(function (b) { return '<li class="' + b[0] + '"><span class="st"><i></i>' + b[1] + "</span><b>" + esc(b[2]) + "</b><span>" + esc(b[3]) + "</span>" + (b[4] ? '<span class="pg"><i style="width:' + b[4] + '%"></i></span>' : "") + "</li>"; }).join("") +
    "</ol></div></div>";
  var payChart = new LineChart(q("#cxPay"), { height: 110, labels: payLabels, yFmt: fmtMoney, endLabels: false, aria: "Line chart of total savings by month against the one-time cost of the office computer.", series: [{ name: "Box cost", color: C.ink2, dash: 1, data: boxLine }, { name: "Saved", color: C.s2, data: cum }], markers: paidAt >= 0 ? [{ i: paidAt, label: "Paid for itself" }] : [] });
  var trust = [31, 29, 26, 24, 21, 19, 16, 14, 12, 10, 8, 7];
  q("#cxTrustV").innerHTML = trust[0] + "% → <b>" + trust[11] + "%</b>";
  var apQ = [0, 1, 2, 3], apNext = 4, apDone = 23;
  function apRender() {
    q("#cxAp").innerHTML = apQ.map(function (k) { var a = APPROVE[k]; return '<li data-k="' + k + '"><div><span class="lbl">' + esc(a[0]) + "</span><b>" + esc(a[1]) + "</b><small>" + esc(a[2]) + '</small></div><span class="bt"><button class="ok">Approve</button><button>Edit</button></span></li>'; }).join("");
    q("#cxApN").textContent = apQ.length + " waiting · " + apDone + " approved today";
  }
  q("#cxAp").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var li = b.closest("li"), k = +li.dataset.k;
    li.classList.add(b.classList.contains("ok") ? "gone" : "edit");
    setTimeout(function () {
      apQ.splice(apQ.indexOf(k), 1); apDone++; apRender();
      setTimeout(function () { var n = 0; while (apQ.indexOf(apNext % APPROVE.length) >= 0 && n++ < 6) apNext++; apQ.push(apNext++ % APPROVE.length); apRender(); }, 2200);
    }, 350);
  });
  apRender();

  /* ===================================================================
     AGENTS: tasks the agents are carrying out, and who does what
     =================================================================== */
  var TASKS = [
    ["Renewal reminders", ["Found 30 customers renewing next week", "Drafted the text", "Approved by you", "Sent 30 of 30"], "Sent"],
    ["Call with Dale Hutchins", ["Found an open slot: Thursday 2:30 PM", "Added to the calendar with his bill question"], "Booked"],
    ["Monthly report to the owner", ["Built the report from this month's numbers", "Emailed it with the PDF attached"], "Sent"],
    ["Win-back texts", ["Found 4 customers who lapsed", "Drafted 4 texts", "Waiting on your OK"], "Waiting"],
    ["Proof of insurance", ["Pulled Kelly Reyes's policy", "Filled the landlord's form", "Emailed the PDF"], "Sent"],
    ["Duplicate contacts", ["Found 14 duplicates in the CRM", "Merged them, kept the newest details"], "Done"]
  ];
  var AGENTS = [["Outreach", "Reminders and win-back texts", "46 texts"], ["Scheduler", "Books calls and appointments", "7 booked"], ["Reporting", "Weekly and monthly reports", "2 sent"], ["Intake", "Cleans and merges contacts", "14 merged"], ["Live-call reference", "Answers while staff are on calls", "31 answers"], ["Documents", "Fills forms and proofs of insurance", "5 sent"]];
  q("#cxp-agents").innerHTML =
    '<div class="cx-g cx-two"><div class="cx-card cx-fill"><div class="cx-h"><h5>Tasks the agents are doing</h5><span class="lbl">newest first</span></div><ul class="cx-tk cx-grow" id="cxTk"></ul></div>' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Your agents</h5><span class="lbl">today</span></div><table class="cx-tbl cx-ag"><thead><tr><th>Agent</th><th>Does</th><th>Today</th></tr></thead><tbody>' +
    AGENTS.map(function (a) { return "<tr><td><b>" + esc(a[0]) + "</b></td><td>" + esc(a[1]) + "</td><td>" + esc(a[2]) + "</td></tr>"; }).join("") + "</tbody></table></div></div>";
  var tkI = 0, tkBox = q("#cxTk");
  function tkTick() {
    var t = TASKS[tkI++ % TASKS.length];
    var li = h("li", "", '<div class="tt"><b>' + esc(t[0]) + '</b><span class="st">Working…</span></div>' + t[1].map(function (x) { return '<div class="sp"><i></i>' + esc(x) + "</div>"; }).join(""));
    tkBox.insertBefore(li, tkBox.firstChild); while (tkBox.children.length > 4) tkBox.removeChild(tkBox.lastChild);
    var sp = li.querySelectorAll(".sp");
    [].forEach.call(sp, function (x, k) { setTimeout(function () { x.classList.add("done"); if (k === sp.length - 1) { var st = li.querySelector(".st"); st.textContent = t[2]; st.classList.add(t[2] === "Waiting" ? "wait" : "ok"); } }, 450 + k * 450); });
  }
  for (var tk0 = 0; tk0 < 3; tk0++) tkTick();

  /* ===================================================================
     APIS: paid APIs replicated on your own server
     =================================================================== */
  var APIS = [["Texting API", "per message", "done", 4812], ["Email API", "per send", "done", 2140], ["Address lookup API", "per lookup", "now", 0, 64], ["Maps API", "per map load", "next", 0]];
  q("#cxp-apis").innerHTML =
    '<div class="cx-g cx-two"><div class="cx-card cx-fill"><div class="cx-h"><h5>Paid APIs, replicated on your server</h5><span class="lbl">this month</span></div><table class="cx-tbl cx-api"><thead><tr><th>API</th><th>Billed</th><th>Status</th><th>Calls moved off</th></tr></thead><tbody>' +
    APIS.map(function (a) { return "<tr><td><b>" + esc(a[0]) + "</b></td><td>" + esc(a[1]) + '</td><td><span class="cx-pill ' + a[2] + '">' + (a[2] === "done" ? "Replicated" : a[2] === "now" ? "Replicating" : "Next") + "</span>" + (a[4] ? '<span class="pg"><i style="width:' + a[4] + '%"></i></span>' : "") + "</td><td>" + (a[3] ? fmtInt(a[3]) : "–") + "</td></tr>"; }).join("") +
    '</tbody></table><p class="cx-note">Each copy runs on your own server, so those calls carry no per-call fee and keep working if the vendor changes its terms.</p></div>' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Calls right now</h5><span class="lbl">live</span></div><div class="cx-calls"><div><span class="lbl">To your copies</span><div class="cx-big" id="cxCOwn">0</div></div><div><span class="lbl">Still to paid APIs</span><div class="cx-big pd" id="cxCPaid">0</div></div></div>' +
    '<div class="cx-split"><i id="cxSplit"></i></div><div class="cx-sh"><b>Vendors you rely on</b><span><b>2</b> of 4</span></div></div></div>';
  var cOwn = 0, cPaid = 0;
  function apiTick() { cOwn += 3 + Math.round(Math.random() * 4); cPaid += Math.random() < .5 ? 1 : 0; q("#cxCOwn").textContent = fmtInt(cOwn); q("#cxCPaid").textContent = fmtInt(cPaid); q("#cxSplit").style.width = (cOwn / Math.max(1, cOwn + cPaid) * 100).toFixed(1) + "%"; }

  /* ===================================================================
     ACCESS: each role's AI opens only that role's folders
     =================================================================== */
  var FOLDERS = ["Customers", "Calendar", "Policies", "Claims", "Payroll", "Financials"];
  var ROLES = [["Owner", [0, 1, 2, 3, 4, 5]], ["Office manager", [0, 1, 2, 3, 4]], ["Sales agent", [0, 1, 2, 3]], ["Front desk", [0, 1]]];
  var ALOG = [["Front desk", "Payroll", 0], ["Sales agent", "Claims", 1], ["Sales agent", "Financials", 0], ["Owner", "Financials", 1], ["Office manager", "Payroll", 1], ["Front desk", "Calendar", 1], ["Front desk", "Policies", 0]];
  q("#cxp-access").innerHTML =
    '<div class="cx-g cx-two"><div class="cx-card cx-fill"><div class="cx-h"><h5>What each role\'s AI can open</h5><span class="lbl">set once per role</span></div><table class="cx-tbl cx-acc"><thead><tr><th>Role</th>' + FOLDERS.map(function (f) { return "<th>" + f + "</th>"; }).join("") + "</tr></thead><tbody>" +
    ROLES.map(function (r) { return "<tr><td><b>" + r[0] + "</b></td>" + FOLDERS.map(function (f, k) { return r[1].indexOf(k) > -1 ? '<td><span class="cx-ok" aria-label="can open">✓</span></td>' : '<td><span class="cx-no" aria-label="locked"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span></td>'; }).join("") + "</tr>"; }).join("") +
    '</tbody></table><p class="cx-note">The AI checks the person\'s role before it opens anything, and tells them when a folder is outside their access.</p></div>' +
    '<div class="cx-card cx-fill"><div class="cx-h"><h5>Access log</h5><span class="lbl">newest first</span></div><ul class="cx-alog cx-grow" id="cxAlog"></ul></div></div>';
  var alI = 0, alBox = q("#cxAlog");
  function alTick() {
    var a = ALOG[alI++ % ALOG.length];
    var li = h("li", a[2] ? "ok" : "no", '<span class="t">' + clockStr(new Date()) + "</span><span><b>" + a[0] + "</b> asked for <b>" + a[1] + '</b></span><span class="r">' + (a[2] ? "Allowed" : "Refused") + "</span>");
    alBox.insertBefore(li, alBox.firstChild); while (alBox.children.length > 8) alBox.removeChild(alBox.lastChild);
  }
  for (var al0 = 0; al0 < 4; al0++) alTick();

  /* ===================================================================
     agent notifications
     =================================================================== */
  var NOTES = [
    ["Outreach", "Queued “Renewal reminders”: 30 texts, sending at 4:00 PM."],
    ["Live-call reference", "Answered a coverage question in 1.2s, citing the policy guide."],
    ["Referral check", "Flagged 1 sign-up: same device used twice.", 1],
    ["Reporting", "Today is running 6% above the baseline model."],
    ["Intake", "Merged 14 duplicate contacts in the CRM."],
    ["Outreach", "Drafted 4 win-back texts. Waiting on your OK."],
    ["Embeddings", "Indexed 12 new emails for the on-site AI."]
  ];
  var nI = 0, toasts = q("#cxToasts");
  function note() {
    var n = NOTES[nI++ % NOTES.length], el = h("div", "cx-toast", '<span class="ic">' + (n[2] ? "!" : "✓") + "</span><span><b>" + esc(n[0]) + "</b>" + esc(n[1]) + "</span>");
    toasts.appendChild(el); while (toasts.children.length > 2) toasts.removeChild(toasts.firstChild);
    setTimeout(function () { el.classList.add("out"); setTimeout(function () { el.remove(); }, 400); }, 7000);
  }

  /* ===================================================================
     loop
     =================================================================== */
  function redraw() {
    if (active === "live") { drawLiveKpis(); drawFlow(); }
    if (active === "perf") { perfChart.draw(); drawPeople(); }
    if (active === "db") { drawDb(); drawTbl(); }
    if (active === "ai") { drawBox(); if (stage === "sim") { simProfit.draw(); simBook.draw(); } else if (stage === "search") drawVec(); else drawOrb(); }
    if (active === "save") { payChart.draw(); spark(q("#cxTrust"), trust, C.s2); }
  }
  var visible = false, raf = 0, lastTs = 0, lastMin = 0, lastRate = 0, lastNote = 0, lastKpi = 0, lastBox = 0, lastTk = 0, lastApi = 0, lastAl = 0;
  function frame(ts) {
    raf = 0; if (!visible || document.hidden) { lastTs = 0; return; }
    var dt = lastTs ? Math.min(.05, (ts - lastTs) / 1000) : 1 / 60; lastTs = ts;
    if (!lastMin) lastMin = ts + 3000;
    stepParticles(dt);
    if (ts - lastMin > 6000) { lastMin = ts; rollMinute(); }
    if (ts - lastRate > 4000) { lastRate = ts; DB.tables.forEach(function (t) { rate[t.nm] = Math.round((DB.writes[t.nm] || 0) * 15); DB.writes[t.nm] = 0; }); if (active === "db") drawTbl(); }
    if (ts - lastNote > 14000) { lastNote = ts; note(); }
    if (active === "agents" && ts - lastTk > 3200) { lastTk = ts; tkTick(); }
    if (active === "apis" && ts - lastApi > 500) { lastApi = ts; apiTick(); }
    if (active === "access" && ts - lastAl > 2600) { lastAl = ts; alTick(); }
    q("#cxClock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
    if (active === "live") { drawFlow(); if (ts - lastKpi > 1500) { lastKpi = ts; drawLiveKpis(); } }
    if (active === "db") drawDb();
    if (active === "route") rtTick(dt);
    if (active === "ai" && stage === "voice") drawOrb();
    if (active === "ai" && stage === "search") drawVec();
    if (active === "ai" && ts - lastBox > 1000) { lastBox = ts; drawBox(); }
    raf = requestAnimationFrame(frame);
  }
  function start() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); }
  new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) { redraw(); start(); } }, { threshold: 0 }).observe(root);
  document.addEventListener("visibilitychange", start);
  var rz; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(redraw, 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
  redraw();
})();
