/* Platform tour: pinned horizontal scroll (desktop) with one small looping demo per card.
   Only the card in focus plays. Everything shown is sample data. */
(function () {
  "use strict";
  var pin = document.getElementById("tourPin"), track = document.getElementById("tourTrack");
  if (!pin || !track) return;
  var bar = document.getElementById("tourBar");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var cards = [].slice.call(track.querySelectorAll(".tour-card"));
  var C = { green: "#17402C", ink: "#152219", ink3: "#6B7A70", blue: "#2E7CD6", aqua: "#00b894", violet: "#6a4ce2", amber: "#f2a600", orange: "#EE5F27", pink: "#D13F8F" };

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function rel(node, box) { var a = node.getBoundingClientRect(), b = box.getBoundingClientRect(); return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 }; }
  function fmt(n) { return Math.round(n).toLocaleString("en-US"); }
  function money(n) { return n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : "$" + Math.round(n / 1000) + "k"; }
  function tween(ms, fn, done, timers) {
    var t0 = performance.now(), id = { raf: 0 };
    (function f(now) { var p = Math.min(1, (now - t0) / ms), e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; fn(e); if (p < 1) { id.raf = requestAnimationFrame(f); timers.push({ raf: id.raf }); } else if (done) done(); })(t0);
  }
  /* each demo gets a scheduler whose timers are all cleared on stop */
  function Demo(stage, build, script) {
    var timers = [], api = {};
    function later(ms, fn) { timers.push({ t: setTimeout(fn, reduced ? Math.min(ms, 50) : ms * (api.fast && window.innerWidth <= 880 ? 0.6 : 1)) }); }
    function every(ms, fn) { timers.push({ i: setInterval(fn, ms) }); }
    api.start = function () { if (api.on) return; api.on = true; stage.innerHTML = ""; var ctx = build(stage); script(ctx, later, every, timers); };
    api.stop = function () { api.on = false; timers.forEach(function (x) { clearTimeout(x.t); clearInterval(x.i); cancelAnimationFrame(x.raf); }); timers = []; };
    api.loop = function () { api.stop(); api.start(); };
    return api;
  }
  var demos = {};
  function chatHead(chat) { chat.appendChild(el("div", "t-chead", '<span class="t-av">A</span><span><b>Agentized AI</b><small>Your on-site AI · online</small></span>')); }

  /* ---------- 1. live: sources -> your database -> write log ---------- */
  var SRCS = [["Phone system", C.blue, "calls"], ["Web forms", C.aqua, "quotes"], ["CRM", C.violet, "contacts"], ["Lobby kiosk", C.amber, "quotes"], ["Texting", C.orange, "messages"], ["Email inbox", C.pink, "messages"]];
  demos.live = function (stage) {
    return Demo(stage, function (s) {
      var srcs = el("div", "t-col t-srcs"), log = el("div", "t-col t-log");
      SRCS.forEach(function (x) { srcs.appendChild(el("div", "tp t-src", '<i class="t-dot" style="background:' + x[1] + '"></i>' + x[0])); });
      var db = el("div", "t-db", '<svg width="128" height="140" viewBox="0 0 128 140" aria-hidden="true"><path d="M8 22v96c0 11 25 20 56 20s56-9 56-20V22" fill="#17402C"/><ellipse cx="64" cy="22" rx="56" ry="20" fill="#2c6b4b"/><path d="M8 54c0 11 25 20 56 20s56-9 56-20M8 86c0 11 25 20 56 20s56-9 56-20" fill="none" stroke="#2c6b4b" stroke-width="3"/><ellipse cx="44" cy="17" rx="16" ry="4" fill="rgba(255,255,255,.35)"/></svg><b>18,240</b><span>rows written today</span>');
      s.appendChild(srcs); s.appendChild(db); s.appendChild(log);
      return { s: s, srcs: srcs.children, db: db, svg: db.querySelector("svg"), n: db.querySelector("b"), log: log, rows: 18240 };
    }, function (c, later, every, timers) {
      function shoot() {
        var i = Math.floor(Math.random() * SRCS.length), from = rel(c.srcs[i], c.s), to = rel(c.svg, c.s);
        var tok = el("div", "t-tok"); tok.style.background = SRCS[i][1]; c.s.appendChild(tok);
        var a = tok.animate([{ transform: "translate(" + (from.x + 60) + "px," + (from.y - 9) + "px) rotate(-8deg) scale(.7)", opacity: 0 }, { transform: "translate(" + (from.x + 90) + "px," + (from.y - 9) + "px) rotate(-4deg) scale(1)", opacity: 1, offset: .15 }, { transform: "translate(" + (to.x - 13) + "px," + (to.y - 30) + "px) rotate(6deg) scale(.6)", opacity: 1 }], { duration: reduced ? 1 : 1300, easing: "cubic-bezier(.5,0,.3,1)" });
        a.onfinish = function () {
          tok.remove(); var n = 1 + Math.floor(Math.random() * 3); c.rows += n; c.n.textContent = fmt(c.rows);
          c.svg.classList.remove("t-bump"); void c.svg.offsetWidth; c.svg.classList.add("t-bump");
          var row = el("div", "tp t-pop", '<i class="t-dot" style="background:' + SRCS[i][1] + '"></i>' + SRCS[i][0] + " → " + SRCS[i][2] + "<em>+" + n + "</em>");
          c.log.insertBefore(row, c.log.firstChild); while (c.log.children.length > 7) c.log.removeChild(c.log.lastChild);
        };
      }
      shoot(); every(700, shoot);
    });
  };

  /* ---------- 1b. give it a task: outreach, calendar, reports ---------- */
  var IC = {
    text: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    cal: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    mail: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>'
  };
  demos.tasks = function (stage) {
    return Demo(stage, function (s) {
      var chat = el("div", "t-col t-chat"), list = el("div", "t-col t-tasks"); chatHead(chat);
      s.appendChild(chat); s.appendChild(list);
      return { s: s, chat: chat, list: list };
    }, function (c, later, every, timers) {
      function task(icon, title, steps) {
        var t = el("div", "tp t-task t-pop", '<div class="tt"><span class="ic">' + icon + "</span><b>" + title + '</b><span class="st">Working…</span></div>' + steps.map(function (x) { return '<div class="t-step"><i class="ck"></i><span>' + x + "</span></div>"; }).join(""));
        c.list.appendChild(t); return t;
      }
      function tick(t, i) { var s = t.querySelectorAll(".t-step")[i]; if (s) s.classList.add("done"); }
      function finish(t, word) { var st = t.querySelector(".st"); st.textContent = word || "Done"; st.classList.add("ok"); }
      later(300, function () { c.chat.appendChild(el("div", "t-b u t-pop", "Text everyone renewing next week a reminder")); });
      var A;
      later(1000, function () { A = task(IC.text, "Renewal reminders", ["Found 30 customers renewing next week", "Drafted: “Hi Maria, your policy renews on the 14th. Reply YES to keep it as is.”", "Approved by you", 'Sending <span class="t-prog"><i></i></span> <em class="n">0</em>/30']); });
      later(1500, function () { tick(A, 0); });
      later(2100, function () { tick(A, 1); c.chat.appendChild(el("div", "t-b a t-pop", "30 customers renew next week. The text is drafted. Send it?")); });
      later(2900, function () { c.chat.appendChild(el("div", "t-b u t-pop", "Yes, send")); tick(A, 2); });
      later(3300, function () {
        var bar = A.querySelector(".t-prog i"), n = A.querySelector(".n"), ic = A.querySelector(".ic");
        tween(2200, function (e) { bar.style.width = (e * 100) + "%"; n.textContent = Math.round(e * 30); }, function () { tick(A, 3); finish(A, "Sent"); }, timers);
        for (var k = 0; k < 7; k++) (function (k) {
          later(k * 300, function () {
            var a = rel(ic, c.s), b = el("div", "t-sms"); c.s.appendChild(b);
            var an = b.animate([{ transform: "translate(" + (a.x - 10) + "px," + (a.y - 8) + "px) scale(.6)", opacity: 0 }, { transform: "translate(" + (a.x + 40) + "px," + (a.y - 40) + "px) scale(1)", opacity: 1, offset: .3 }, { transform: "translate(" + (a.x + 260 + k * 12) + "px," + (a.y - 90 - k * 6) + "px) scale(.7) rotate(12deg)", opacity: 0 }], { duration: reduced ? 1 : 1100, easing: "cubic-bezier(.3,.6,.3,1)" });
            an.onfinish = function () { b.remove(); };
          });
        })(k);
      });
      later(6000, function () { c.chat.appendChild(el("div", "t-b u t-pop", "Book Dale a call Thursday, and email the owner this month's report")); });
      var B, D;
      later(6700, function () { B = task(IC.cal, "Call with Dale Hutchins", ["Found an open slot: Thursday 2:30 PM", "Added to the calendar with his bill question attached"]); });
      later(7200, function () { tick(B, 0); });
      later(7700, function () { tick(B, 1); finish(B, "Booked"); });
      later(7900, function () { D = task(IC.mail, "Monthly report to the owner", ["Built the report from this month's numbers", "Emailed it with the PDF attached"]); });
      later(8400, function () { tick(D, 0); });
      later(8900, function () { tick(D, 1); finish(D, "Sent"); c.chat.appendChild(el("div", "t-b a t-pop", "Done. Reminders sent, Dale's call is on Thursday, and the report is in the owner's inbox.")); });
      later(14500, function () { demos._tasks.loop(); });
    });
  };

  /* ---------- 2. simulator driven by one question ---------- */
  function curve(k) { var p = []; for (var i = 0; i <= 40; i++) { var x = i / 40; p.push([20 + x * 370, 170 - (30 + (95 + 45 * k) * Math.pow(x, .9))]); } return p; }
  function path(pts) { return pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(""); }
  demos.sim = function (stage) {
    return Demo(stage, function (s) {
      var chat = el("div", "t-col t-chat"), v = el("div", "t-col tp t-simv"); chatHead(chat);
      v.innerHTML = '<div class="t-sl" id="tSl"><label>Sales staff<output>12 people</output></label><div class="t-track"><i></i><span class="t-knob"></span></div></div>' +
        '<div class="t-tiles"><div class="t-tile"><span class="t-lbl">Profit, year 5</span><b id="tP">$1.85M</b><small id="tPd">today</small></div><div class="t-tile"><span class="t-lbl">Customers, year 5</span><b id="tC">7,120</b><small id="tCd">today</small></div></div>' +
        '<div class="t-chart"><svg viewBox="0 0 400 190" preserveAspectRatio="none"><path d="M20 170H390" stroke="rgba(21,34,25,.15)"/><path id="tToday" fill="none" stroke="#3E4A42" stroke-width="2" stroke-dasharray="6 5"/><path id="tScen" fill="none" stroke="' + C.blue + '" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><text x="20" y="186" font-size="11" fill="#6B7A70">Now</text><text x="390" y="186" font-size="11" fill="#6B7A70" text-anchor="end">Year 5</text></svg></div>';
      s.appendChild(chat); s.appendChild(v);
      var today = path(curve(0)); v.querySelector("#tToday").setAttribute("d", today); v.querySelector("#tScen").setAttribute("d", today);
      return { chat: chat, v: v };
    }, function (c, later, every, timers) {
      var q = function (id) { return c.v.querySelector(id); }, sl = q("#tSl"), knob = sl.querySelector(".t-knob"), fill = sl.querySelector("i"), out = sl.querySelector("output");
      var pos = function (n) { return ((n - 6) / 14 * 100) + "%"; }; knob.style.left = pos(12); fill.style.width = pos(12);
      later(300, function () { c.chat.appendChild(el("div", "t-b u t-pop", "What if we hire 4 more agents?")); });
      var typing; later(1000, function () { typing = el("div", "t-b a t-pop", '<span class="t-status"><i class="t-spin"></i>Running it in the simulator…</span>'); c.chat.appendChild(typing); sl.classList.add("on"); });
      later(1500, function () {
        tween(1800, function (e) {
          var n = 12 + 4 * e; knob.style.left = pos(n); fill.style.width = pos(n); out.textContent = Math.round(n) + " people";
          q("#tScen").setAttribute("d", path(curve(e))); q("#tP").textContent = money(1.85e6 + 5.6e5 * e); q("#tC").textContent = fmt(7120 + 2037 * e);
        }, function () {
          q("#tPd").textContent = "+$559k vs today"; q("#tPd").className = "up"; q("#tCd").textContent = "+2,037 vs today"; q("#tCd").className = "up";
          q("#tP").classList.add("t-bump"); q("#tC").classList.add("t-bump");
        }, timers);
      });
      later(3700, function () { typing.remove(); sl.classList.remove("on"); c.chat.appendChild(el("div", "t-b a t-pop", "With 16 agents, year-5 profit comes to <b>$2.41M</b>, up $559k, and you'd have about 9,160 customers.")); });
      later(9500, function () { demos._sim.loop(); });
    });
  };

  /* ---------- 3. messy question: vector space -> papers -> answer ---------- */
  var PAPERS = [
    [C.violet, "Voicemail · transcribed", "0.88", "uh hi this is dale, my home policy the uh, the <mark>bill went up like two hundred bucks and nobody told me why</mark>. call me back"],
    [C.blue, "Email · Re: your renewal", "0.84", "Got the renewal notice. Is there <mark>anything cheaper, this is a lot</mark> for what we have?"],
    [C.amber, "Text message", "0.81", "<mark>thinkin about swiching</mark>, my sister pays less w her guy lol"],
    [C.green, "Policy · Retention guide §3", "0.86", "When a customer raises price, <mark>call within 2 business days and offer a coverage review</mark>."],
    [C.green, "Case notes · last spring", "0.83", "4 customers complained about a rate increase. <mark>3 renewed after a review call</mark>; the one we only texted did not."]
  ];
  demos.search = function (stage) {
    return Demo(stage, function (s) {
      var chat = el("div", "t-col t-chat"), right = el("div", "t-right"), space = el("div", "t-space"), papers = el("div", "t-papers"); chatHead(chat);
      var dots = "", seed = 3, r = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      [[90, 80], [250, 60], [330, 210], [470, 90], [130, 250], [250, 290]].forEach(function (g, gi) {
        for (var k = 0; k < 12; k++) dots += '<circle cx="' + (g[0] + (r() - .5) * 90).toFixed(0) + '" cy="' + (g[1] + (r() - .5) * 70).toFixed(0) + '" r="5" fill="' + (gi === 3 ? C.green : [C.violet, C.blue, C.amber, C.aqua][Math.floor(r() * 4)]) + '" opacity=".35"/>';
      });
      space.innerHTML = '<svg viewBox="0 0 560 340" preserveAspectRatio="xMidYMid meet">' + dots +
        '<text x="330" y="160" font-size="12" fill="#6B7A70" text-anchor="middle">price &amp; leaving</text><text x="470" y="40" font-size="12" fill="#6B7A70" text-anchor="middle">policies &amp; past cases</text>' +
        '<g id="tHits"></g><circle id="tRing" cx="400" cy="150" r="0" fill="none" stroke="' + C.green + '" stroke-width="2"/><g id="tQ" opacity="0"><rect x="392" y="142" width="16" height="16" fill="' + C.green + '" transform="rotate(45 400 150)"/><text x="414" y="140" font-size="12" font-weight="700" fill="#152219">your question</text></g></svg>';
      right.appendChild(space); right.appendChild(papers); s.appendChild(chat); s.appendChild(right);
      return { s: s, chat: chat, space: space, papers: papers, svg: space.querySelector("svg") };
    }, function (c, later, every, timers) {
      var HITS = [[315, 200, C.violet], [355, 225, C.blue], [300, 235, C.amber], [455, 95, C.green], [495, 115, C.green]], st, say = function (t) { st.querySelector("span.tx").textContent = t; };
      later(300, function () { c.chat.appendChild(el("div", "t-b u t-pop", "Who might be about to leave us?")); });
      later(900, function () { st = el("div", "t-b a t-pop", '<span class="t-status"><i class="t-spin"></i><span class="tx">Thinking…</span></span>'); c.chat.appendChild(st); });
      later(1300, function () {
        say("Finding documents…"); c.svg.querySelector("#tQ").setAttribute("opacity", 1);
        var ring = c.svg.querySelector("#tRing");
        tween(900, function (e) { ring.setAttribute("r", (e * 140).toFixed(1)); ring.setAttribute("opacity", (1 - e).toFixed(2)); }, null, timers);
      });
      HITS.forEach(function (h, i) {
        later(2100 + i * 180, function () {
          var g = c.svg.querySelector("#tHits");
          g.insertAdjacentHTML("beforeend", '<line x1="400" y1="150" x2="' + h[0] + '" y2="' + h[1] + '" stroke="#152219" stroke-width="1.5" stroke-dasharray="4 4"/><circle cx="' + h[0] + '" cy="' + h[1] + '" r="11" fill="#fff"/><circle class="t-pop" style="transform-box:fill-box;transform-origin:center" cx="' + h[0] + '" cy="' + h[1] + '" r="8" fill="' + h[2] + '"/>');
        });
      });
      later(2400, function () { say("Found 3 customers and 2 policy documents"); });
      later(3400, function () { c.space.classList.add("gone"); });
      PAPERS.forEach(function (p, i) {
        later(3600 + i * 900, function () {
          say("Reading " + p[1].split(" · ")[0].toLowerCase() + "…");
          var pg = el("div", "t-paper", '<div class="ph"><span class="t-lbl"><i class="t-dot" style="background:' + p[0] + '"></i>' + p[1] + "</span><b>" + p[2] + '</b></div><span class="t-ln w"></span><p>' + p[3] + '</p><span class="t-ln"></span><span class="t-ln"></span><span class="t-ln s"></span><span class="t-ln g"></span><span class="t-ln"></span><span class="t-ln"></span><span class="t-ln s"></span>');
          c.papers.appendChild(pg);
          var all = c.papers.children;
          [].forEach.call(all, function (x, j) { var k = all.length - 1 - j; x.style.zIndex = 10 - k; x.classList.toggle("under", k > 0); x.style.opacity = k > 3 ? 0 : 1; x.style.transform = k ? "translate(" + (-k * 16) + "px," + (-k * 8) + "px) rotate(" + (-k * 3.5) + "deg) scale(" + (1 - k * .035) + ")" : ""; });
          later(60, function () { pg.classList.add("read"); });
        });
      });
      later(8300, function () { say("Comparing with your policy…"); });
      later(8900, function () {
        st.remove();
        c.chat.appendChild(el("div", "t-b a t-pop", "3 customers sound ready to leave, and none said “cancel”. Your retention guide says call within 2 days; last spring 3 of 4 stayed after that call. Call all three this week." +
          '<div class="src"><span>voicemail · 0.88</span><span>email · 0.84</span><span>text · 0.81</span><span>retention guide §3</span><span>case notes</span></div>'));
      });
      later(15500, function () { demos._search.loop(); });
    });
  };

  /* ---------- 4. sorting: messy in, filed out ---------- */
  var MSGS = [
    ["Text", "hey its maria - got [rear ended] on 5th st this morning. [nobody hurt] but bumper is hanging off", "Claims", "Claim · 97% sure", 0],
    ["Voicemail", "uh this is dale, my [home policy] the [bill went up] like two hundred bucks", "Billing", "Billing · 93% sure", 2],
    ["Email", "just bought a [2019 tacoma], need it [insured by friday]", "New quotes", "New quote · 95% sure", 1],
    ["Voicemail", "hey it's [me again] about [the thing we talked about], call me back", "Needs a person", "Not sure · 38%", 3, 1],
    ["Scanned PDF", "DECLARAT1ONS PAGE  Named lnsured: [R0BERT CHEN]  Pol1cy No. [88-Q-2210]", "Billing", "Policy document · 91% sure", 2]
  ];
  var BINS = ["Claims", "New quotes", "Billing", "Needs a person"];
  demos.sort = function (stage) {
    return Demo(stage, function (s) {
      var inbox = el("div", "t-col t-inbox"), reader = el("div", "t-reader"), bins = el("div", "t-col t-bins");
      BINS.forEach(function (b, i) { bins.appendChild(el("div", "tp t-bin", "<b>" + b + "</b><em>" + [14, 22, 31, 3][i] + "</em>")); });
      s.appendChild(inbox); s.appendChild(reader); s.appendChild(bins);
      return { s: s, inbox: inbox, reader: reader, bins: bins.children, i: 0 };
    }, function (c, later, every, timers) {
      function fillInbox() { c.inbox.innerHTML = ""; for (var k = 0; k < 4; k++) { var m = MSGS[(c.i + k) % MSGS.length]; c.inbox.appendChild(el("div", "tp t-msg t-pop", '<span class="t-lbl">' + m[0] + "</span>" + m[1].replace(/\[|\]/g, ""))); c.inbox.lastChild.style.animationDelay = (k * 70) + "ms"; c.inbox.lastChild.style.transform = "rotate(" + ((k % 2 ? 1 : -1) * 1.2) + "deg)"; } }
      function next() {
        var m = MSGS[c.i % MSGS.length]; fillInbox();
        later(500, function () {
          c.inbox.firstChild.style.opacity = .25;
          c.reader.innerHTML = '<div class="tp t-pop"><span class="t-lbl">' + m[0] + " · reading</span><div>" + m[1].replace(/\[([^\]]+)\]/g, "<mark>$1</mark>") + "</div></div>";
        });
        later(900, function () { c.reader.firstChild.classList.add("read"); });
        later(1700, function () { c.reader.firstChild.insertAdjacentHTML("beforeend", '<span class="t-tag t-pop' + (m[5] ? " low" : "") + '">→ ' + m[3] + "</span>"); });
        later(2600, function () {
          var tag = c.reader.querySelector(".t-tag"), bin = c.bins[m[4]], a = rel(tag, c.s), b = rel(bin, c.s), fly = el("div", "t-fly", m[2]);
          if (m[5]) fly.style.background = C.amber, fly.style.color = C.ink;
          c.s.appendChild(fly); var w = fly.offsetWidth / 2, hh = fly.offsetHeight / 2;
          var an = fly.animate([{ transform: "translate(" + (a.x - w) + "px," + (a.y - hh) + "px) scale(1)" }, { transform: "translate(" + ((a.x + b.x) / 2 - w) + "px," + (Math.min(a.y, b.y) - 70) + "px) scale(1.05) rotate(-6deg)", offset: .5 }, { transform: "translate(" + (b.x - w) + "px," + (b.y - hh) + "px) scale(.4)", opacity: .2 }], { duration: reduced ? 1 : 800, easing: "cubic-bezier(.4,0,.3,1)" });
          an.onfinish = function () { fly.remove(); var em = bin.querySelector("em"); em.textContent = +em.textContent + 1; bin.classList.remove("t-bump"); void bin.offsetWidth; bin.classList.add("t-bump"); };
          c.reader.innerHTML = "";
        });
        later(3700, function () { c.i++; next(); });
      }
      next();
    });
  };

  /* ---------- 5. database: ask in plain English, get rows ---------- */
  var TBLS = [["customers", "8,214", 8, 6], ["policies", "11,930", 52, 4], ["claims", "1,406", 10, 44], ["messages", "96,502", 56, 40], ["quotes", "4,377", 10, 80], ["payments", "62,118", 54, 78]];
  var ROWS = [["Maria Gómez", "Auto · AU-3318", "Jan 6", "Rear-end, open"], ["Dale Hutchins", "Home · HO-4412", "Jan 11", "Pipe burst, closed"], ["Kelly Reyes", "Renters · RN-0921", "Jan 19", "Theft, closed"], ["James Okafor", "Auto · AU-7740", "Jan 24", "Hail, closed"], ["Robert Chen", "Home · 88-Q-2210", "Jan 15", "Roof, closed"]];
  demos.db = function (stage) {
    return Demo(stage, function (s) {
      var bar = el("div", "tp t-q", '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span class="tx"></span><span class="cur"></span>');
      var sch = el("div", "t-schema"), res = el("div", "tp t-res", '<table><thead><tr><th>Customer</th><th>Policy</th><th>Renews</th><th>Claim</th></tr></thead><tbody></tbody></table>');
      sch.innerHTML = '<svg aria-hidden="true"></svg>';
      TBLS.forEach(function (t) { var d = el("div", "tp t-tbl", t[0] + " <small>" + t[1] + "</small>"); d.style.left = t[2] + "%"; d.style.top = t[3] + "%"; sch.appendChild(d); });
      s.appendChild(bar); s.appendChild(sch); s.appendChild(res);
      return { s: s, tx: bar.querySelector(".tx"), sch: sch, svg: sch.querySelector("svg"), tbls: sch.querySelectorAll(".t-tbl"), body: res.querySelector("tbody") };
    }, function (c, later, every, timers) {
      var Q = "Customers renewing in January who had a claim";
      function link(a, b, on) {
        var A = rel(c.tbls[a], c.sch), B = rel(c.tbls[b], c.sch);
        c.svg.insertAdjacentHTML("beforeend", '<path d="M' + A.x + " " + A.y + " C" + ((A.x + B.x) / 2) + " " + A.y + " " + ((A.x + B.x) / 2) + " " + B.y + " " + B.x + " " + B.y + '" fill="none" stroke="' + (on ? C.green : "rgba(21,34,25,.18)") + '" stroke-width="' + (on ? 3 : 1.5) + '"' + (on ? "" : ' stroke-dasharray="4 4"') + "/>");
      }
      later(60, function () { [[0, 1], [0, 3], [0, 4], [1, 2], [1, 5]].forEach(function (p) { link(p[0], p[1], false); }); });
      for (var i = 1; i <= Q.length; i++) (function (i) { later(400 + i * 45, function () { c.tx.textContent = Q.slice(0, i); }); })(i);
      later(2700, function () { [0, 1, 2].forEach(function (k) { c.tbls[k].classList.add("on"); }); link(0, 1, true); link(1, 2, true); });
      ROWS.forEach(function (r, i) { later(3300 + i * 260, function () { c.body.appendChild(el("tr", "t-pop", "<td><b>" + r[0] + "</b></td><td>" + r[1] + "</td><td>" + r[2] + "</td><td>" + r[3] + "</td>")); }); });
      later(9500, function () { demos._db.loop(); });
    });
  };

  /* ---------- 5b. costly APIs: calls cost money, then we replicate each one and traffic moves to your copy ---------- */
  var APIS = [["Texting API", "billed per message", "Your texting service"], ["Email API", "billed per send", "Your email sender"], ["Address lookup API", "billed per lookup", "Your address lookup"]];
  demos.rebuild = function (stage) {
    return Demo(stage, function (s) {
      var sys = el("div", "tp t-sys", '<span class="t-lbl">Your systems</span><b>CRM · forms · phones</b><div class="t-meter"><span class="t-lbl">Paid API calls</span><em class="pc">0</em></div><div class="t-meter"><span class="t-lbl">Vendors you rely on</span><em class="vd">3</em></div>');
      var rent = el("div", "t-col t-rent"), own = el("div", "t-col t-own");
      rent.appendChild(el("span", "t-lbl", "Paid APIs"));
      own.appendChild(el("span", "t-lbl", "Our replication, on your server"));
      APIS.forEach(function (a) {
        rent.appendChild(el("div", "tp t-rtool", "<b>" + a[0] + "</b><small>" + a[1] + '</small><span class="t-rtag">Paid</span>'));
        own.appendChild(el("div", "t-oslot"));
      });
      s.appendChild(sys); s.appendChild(rent); s.appendChild(own);
      return { s: s, sys: sys, pc: sys.querySelector(".pc"), vd: sys.querySelector(".vd"), tools: rent.querySelectorAll(".t-rtool"), slots: own.querySelectorAll(".t-oslot"), done: [false, false, false], calls: 0 };
    }, function (c, later, every) {
      function bump(n) { n.classList.remove("t-bump"); void n.offsetWidth; n.classList.add("t-bump"); }
      function send() {
        var k = Math.floor(Math.random() * APIS.length), mine = c.done[k], to = mine ? c.slots[k] : c.tools[k];
        var a = rel(c.sys, c.s), b = rel(to, c.s), d = el("div", "t-req" + (mine ? " ok" : ""));
        c.s.appendChild(d);
        var an = d.animate([{ transform: "translate(" + (a.x - 6) + "px," + (a.y - 6) + "px)" }, { transform: "translate(" + (b.x - 6) + "px," + (b.y - 6) + "px)" }], { duration: reduced ? 1 : 700, easing: "cubic-bezier(.4,0,.3,1)" });
        an.onfinish = function () {
          d.remove();
          if (mine) { bump(to.firstChild); return; }
          c.calls++; c.pc.textContent = c.calls.toLocaleString("en-US"); bump(c.pc);
          var coin = el("span", "t-coin", "$"), r = rel(to, c.s); coin.style.left = (r.x + to.offsetWidth / 2 - 22) + "px"; coin.style.top = (r.y - 22) + "px"; c.s.appendChild(coin);
          setTimeout(function () { coin.remove(); }, 900);
        };
      }
      every(380, send);
      APIS.forEach(function (x, i) {
        var t = 2600 + i * 2400;
        later(t, function () { c.tools[i].classList.add("on"); });
        later(t + 400, function () {
          var a = rel(c.tools[i], c.s), b = rel(c.slots[i], c.s), fly = el("div", "t-fly", "Replicating…");
          c.s.appendChild(fly); var w = fly.offsetWidth / 2, hh = fly.offsetHeight / 2;
          var an = fly.animate([{ transform: "translate(" + (a.x - w) + "px," + (a.y - hh) + "px)" }, { transform: "translate(" + ((a.x + b.x) / 2 - w) + "px," + (Math.min(a.y, b.y) - 40) + "px) rotate(-5deg)", offset: .5 }, { transform: "translate(" + (b.x - w) + "px," + (b.y - hh) + "px) scale(.6)", opacity: .2 }], { duration: reduced ? 1 : 750, easing: "cubic-bezier(.4,0,.3,1)" });
          an.onfinish = function () { fly.remove(); };
        });
        later(t + 1150, function () {
          c.slots[i].innerHTML = '<div class="tp t-otool t-pop"><b>' + x[2] + '</b><small>no per-call fee</small><i class="ck"></i></div>';
          c.done[i] = true;
          c.tools[i].classList.remove("on"); c.tools[i].classList.add("gone"); c.tools[i].querySelector(".t-rtag").textContent = "Cut";
          c.vd.textContent = APIS.length - 1 - i; bump(c.vd);
        });
      });
      later(2600 + APIS.length * 2400 + 2600, function () { demos._rebuild.loop(); });
    });
  };

  /* ---------- 6. security: each role gets its own AI that only opens what that role may see ---------- */
  var LOCK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  var DOC = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg>';
  var PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="4.2" fill="#fff"/><path d="M3.5 22c.6-4.6 4.1-7.4 8.5-7.4s7.9 2.8 8.5 7.4z" fill="#fff"/></svg>';
  var VAULT = ["Customers", "Calendar", "Policies", "Claims", "Payroll", "Financials"];
  var ROLES = [
    ["FD", "Front desk", "Scheduling", C.amber, [0, 1], "Show me this month's payroll", 4, false, "You don't have access to Payroll. I've let the owner know you asked."],
    ["SA", "Sales agent", "Sales & service", C.blue, [0, 1, 2, 3], "What was our profit last quarter?", 5, false, "Financials are outside your access, so I can't open them."],
    ["OW", "Owner", "Full access", C.green, [0, 1, 2, 3, 4, 5], "What did payroll cost last quarter?", 4, true, "Here's the total, read from Payroll. You have full access."]
  ];
  demos.secure = function (stage) {
    return Demo(stage, function (s) {
      var ppl = el("div", "t-col t-ppl"), mid = el("div", "t-col t-sai"), vault = el("div", "t-vault");
      ROLES.forEach(function (r) { ppl.appendChild(el("div", "tp t-person", '<span class="t-pav" style="background:' + r[3] + '">' + PERSON + '</span><span><b>' + r[1] + '</b><small>' + r[2] + "</small></span>")); });
      mid.innerHTML = '<div class="tp t-aicard"><span class="t-av">A</span><span><b>Agentized AI</b><small class="for"></small></span><span class="t-acc"></span></div><div class="t-sq"></div>';
      VAULT.forEach(function (v) { vault.appendChild(el("div", "t-vdoc", '<span class="fb"></span><span class="pp"></span><span class="ff"><b>' + v + '</b><span class="vs"></span></span>')); });
      s.appendChild(ppl); s.appendChild(mid); s.appendChild(vault);
      return { people: ppl.children, card: mid.querySelector(".t-aicard"), forEl: mid.querySelector(".for"), acc: mid.querySelector(".t-acc"), sq: mid.querySelector(".t-sq"), docs: vault.children };
    }, function (c, later) {
      function role(i) {
        var r = ROLES[i], t = i * 6000;
        later(t, function () {
          [].forEach.call(c.people, function (p, k) { p.classList.toggle("on", k === i); });
          c.forEl.textContent = "Assigned to " + r[1]; c.acc.textContent = r[4].length + " of 6 folders";
          c.card.classList.remove("t-pop"); void c.card.offsetWidth; c.card.classList.add("t-pop");
          c.sq.innerHTML = "";
          [].forEach.call(c.docs, function (d, k) {
            later(k * 90, function () {
              var ok = r[4].indexOf(k) > -1;
              d.className = "t-vdoc " + (ok ? "ok" : "no");
              d.querySelector(".vs").innerHTML = ok ? '<i class="ck"></i>' : LOCK;
            });
          });
        });
        later(t + 1300, function () { c.sq.appendChild(el("div", "t-b u t-pop", r[5])); });
        /* the AI reads the person's title, then decides whether that role may open the folder */
        var st;
        later(t + 1900, function () { st = el("div", "t-b a t-pop", '<span class="t-status"><i class="t-spin"></i><span class="tx">Reading title: <b>' + r[1] + "</b></span></span>"); c.sq.appendChild(st); });
        later(t + 2800, function () { st.querySelector(".tx").innerHTML = "Checking if <b>" + r[1] + "</b> may open <b>" + VAULT[r[6]] + "</b>…"; });
        later(t + 3700, function () {
          st.remove();
          var d = c.docs[r[6]]; d.classList.remove("hit", "deny"); void d.offsetWidth; d.classList.add(r[7] ? "hit" : "deny");
          c.sq.appendChild(el("div", "t-b a t-pop" + (r[7] ? "" : " t-denied"), (r[7] ? "" : LOCK + " ") + r[8]));
        });
      }
      ROLES.forEach(function (r, i) { role(i); });
      later(ROLES.length * 6000 + 400, function () { demos._secure.loop(); });
    });
  };

  /* ---------- wire up cards ---------- */
  cards.forEach(function (card) {
    var k = card.dataset.k, d = demos[k] ? demos[k](card.querySelector(".tour-stage")) : { start: function () {}, stop: function () {} };
    if (k === "tasks" || k === "secure") d.fast = true; /* quicker on phones */
    demos["_" + k] = d; card._demo = d;
  });
  var current = -1;
  function focus(idx) {
    if (idx === current) return; current = idx;
    cards.forEach(function (c, i) { if (i === idx) c._demo.start(); else c._demo.stop(); });
  }

  /* pinned horizontal scroll, same pattern as the homepage playbook */
  var SLOW = 1.6;
  function desk() { return window.innerWidth > 880 && !reduced; }
  function overflow() { var last = cards[cards.length - 1]; return Math.max(last.offsetLeft + last.offsetWidth / 2 - track.clientWidth / 2, 0); }
  function layout() {
    if (desk()) pin.style.height = "calc(150vh + " + (overflow() * SLOW) + "px)";
    else { pin.style.height = ""; track.style.transform = ""; cards.forEach(function (c) { c.classList.add("active"); }); }
    onScroll();
  }
  function onScroll() {
    var rect = pin.getBoundingClientRect(), inView = rect.bottom > 0 && rect.top < window.innerHeight;
    if (!desk()) {
      /* cards stack on phones: animate only the one on top */
      var top = -1;
      cards.forEach(function (c, i) { var r = c.getBoundingClientRect(); if (inView && r.top < window.innerHeight * 0.55) top = i; });
      focus(top);
      return;
    }
    if (!inView) { focus(-1); return; }
    var total = overflow() * SLOW, p = Math.min(Math.max(-rect.top / Math.max(total, 1), 0), 1);
    track.style.transform = "translateX(" + (-p * overflow()) + "px)";
    if (bar) bar.style.width = (p * 100).toFixed(1) + "%";
    var idx = Math.min(cards.length - 1, Math.round(p * (cards.length - 1)));
    cards.forEach(function (c, i) { c.classList.toggle("active", i === idx); });
    focus(idx);
  }
  var see = document.getElementById("tourSee"), sec = document.getElementById("cxSec");
  if (see && sec) see.addEventListener("click", function () {
    sec.classList.add("open"); window.dispatchEvent(new Event("resize"));
    setTimeout(function () { sec.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" }); }, 60);
  });
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  layout();
})();
