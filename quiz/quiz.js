// Agentized rung quiz. Plain JavaScript, no build step. Settings live in config.js.
{
const C = Object.assign({leadEndpoint:"",qualifyEndpoint:"",bookingUrl:"",notAFitRevenue:["Under $5M","$5M to $10M"],bookUrl:"https://www.agentized.com/book",privacyUrl:"",analytics:true}, window.QUIZ_CONFIG || {});

// ---------- Content (rung names and descriptions checked against Agent Shock, Dec 10, 2026) ----------
const RUNGS = ["Tasks","Workflows","Fleets","Direction","Purpose & Trust"];
const RUNG_TXT = [
  "People use AI one task at a time: a prompt, an answer, a person does the rest.",
  "An agent runs one repeating process from start to finish, unsupervised.",
  "Fleets of agents hand work to each other, and a person checks the result.",
  "You give agents a goal and they decide what to do.",
  "Agents work to the company's purpose inside limits you've written down, and they've earned trust with logged proof they get it right."];
const BLOCKERS = {
  own:{name:"Nobody owns the agents",cost:"When an agent sends the wrong thing or spends money it shouldn't, there's no named person who catches it, fixes it or answers for it. That's how one mistake turns into a customer problem.",week:"Make a list of every agent or AI tool your team runs. Next to each, write one person's name: the one who answers when it gets something wrong.",fix:"a named owner for every agent, with what each one may and may not do"},
  ok:{name:"No line between acting alone and asking first",cost:"Either every step waits on a person, so the agent saves little time, or agents act with nobody having decided they're allowed to. One is slow and the other is risky.",week:"Pick your busiest agent and write two short lists: what it may do on its own, and what needs a person's yes first.",fix:"written approval rules for each agent, so it can act alone where that's safe"},
  pay:{name:"Spending on AI with no measured payoff",cost:"Subscriptions pile up and nobody can say which ones earn their keep. When budgets tighten, the good tools get cut along with the bad ones.",week:"Choose one workflow an agent handles. Write down how long it took and what it cost before the agent, and check the same numbers this Friday.",fix:"a before-and-after measure for each workflow, so you keep what pays and cut what doesn't"},
  focus:{name:"No clear first job for an agent",cost:"Pilots start, stall and get replaced by the next new tool. Months go by and no process actually runs on its own.",week:"Name the one repeating job that eats the most hours each week. That's the candidate for your first agent. Write down its steps from start to finish.",fix:"the one workflow to hand an agent first, mapped step by step"},
  access:{name:"Agents reach your systems the wrong way",cost:"Agents working through shared logins or someone's personal account can see and change far more than their job needs, and you can't tell later which actions were theirs.",week:"List every place an agent logs in. Mark the ones that use a shared or personal login.",fix:"a separate, limited login for each agent, so you can see and cap what it touches"}
};
const BK = Object.keys(BLOCKERS); // also the tie-break order
const Q = [
  {q:"How does your team use AI today?",o:[
    ["Mostly people asking ChatGPT, Claude or similar tools one question at a time",{r:1}],
    ["An agent runs at least one repeating process end to end",{r:2}],
    ["Several agents pass work to each other",{r:3}],
    ["We give agents goals and they choose their own steps",{r:4}],
    ["Agents act for us inside written limits, without a person checking each step",{r:5}],
    ["We haven't really started",{r:0,focus:2}]]},
  {q:"When an agent gets something wrong, who's accountable?",o:[
    ["A named person for each agent",{}],["Whoever happened to set it up",{own:2}],["IT, or the vendor",{own:2}],["Honestly, nobody has been named",{own:3}]]},
  {q:"What can your agents do without a person approving it?",o:[
    ["Nothing. Everything waits for a person",{ok:2}],["We have a written list of what they can do alone",{}],["It depends on who set the agent up",{ok:3}],["We haven't decided",{ok:3}]]},
  {q:"How do you know your AI spending pays off?",o:[
    ["We compare time or cost before and after, workflow by workflow",{}],["People say it helps",{pay:2}],["We look at the monthly bill",{pay:2}],["We don't really know",{pay:3}]]},
  {q:"How many AI tools or subscriptions does your company pay for?",o:[
    ["One or two",{}],["Three to five",{pay:1}],["Six or more",{pay:2}],["Not sure",{pay:2,own:1}]]},
  {q:"Have you picked the first job you'd hand fully to an agent?",o:[
    ["Yes, and it's running",{}],["Yes, but it hasn't started",{focus:1}],["We have several pilots and none is finished",{focus:3}],["Not yet",{focus:3}]]},
  {q:"How do your agents get into your systems, like email, CRM or billing?",o:[
    ["Each agent has its own login with limited access",{}],["Through a shared team login",{access:3}],["Through someone's personal account",{access:3}],["They're not connected to anything yet",{focus:1}]]},
  {q:"Who decides what your company does with AI?",o:[
    ["An owner or executive with a budget for it",{}],["One person who's keen on it, on the side",{own:1,focus:1}],["Each team decides on its own",{own:2,pay:1}],["Nobody, really",{own:2,focus:2}]]}
];
const QUAL = [
  {id:"revenue",l:"Yearly revenue",o:["Under $5M","$5M to $10M","$10M to $25M","$25M to $100M","Over $100M"]},
  {id:"team",l:"People on your team",o:["1 to 10","11 to 50","51 to 200","201 to 1,000","Over 1,000"]},
  {id:"role",l:"Your role",o:["Owner or founder","CEO or other executive","Head of marketing, sales or operations","Manager","Other"]},
  {id:"funded",l:"Have you raised outside funding?",o:["Yes","No"]},
  {id:"first_job",l:"The first job you'd hand an agent",t:1}
];

// ---------- Tracking: UTM tags and events ----------
const UTM_KEYS = ["utm_source","utm_medium","utm_campaign","utm_content","utm_term"];
function readUtm(){
  let saved = {};
  try { saved = JSON.parse(sessionStorage.getItem("quiz_utm") || "{}"); } catch(e) {}
  const p = new URLSearchParams(location.search), now = {};
  UTM_KEYS.forEach(k => { if (p.get(k)) now[k] = p.get(k).slice(0,100); });
  const utm = Object.keys(now).length ? now : saved;
  try { sessionStorage.setItem("quiz_utm", JSON.stringify(utm)); } catch(e) {}
  return utm;
}
const UTM = readUtm();
// One id per visit, so each step can be tied to the same quiz session in the report.
const SESSION = (() => {
  let id = ""; try { id = sessionStorage.getItem("quiz_session") || ""; } catch(e) {}
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)); try { sessionStorage.setItem("quiz_session", id); } catch(e) {} }
  return id;
})();
// Vercel Web Analytics custom events (same as the old scorecard).
window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
function step(name){
  const url = C.stepEndpoint || C.leadEndpoint; if (!url) return;
  try { fetch(url, {method:"POST", keepalive:true, headers:{"Content-Type":"application/json"}, body: JSON.stringify({type:"quiz_step", session:SESSION, step:name})}).catch(() => {}); } catch(e) {}
}
function track(event, props){
  if (!C.analytics) return;
  const data = Object.assign({}, props || {}, UTM);
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(Object.assign({event: "quiz_" + event}, data));
  if (typeof window.plausible === "function") window.plausible("quiz_" + event, {props: data});
  try { const flat = {}; Object.keys(data).forEach(k => { const v = data[k]; if (v != null && typeof v !== "object") flat[k] = v; }); window.va("event", {name: "quiz_" + event, data: flat}); } catch(e) {}
}
function send(url, body){
  if (!url) return Promise.resolve(false);
  // NOTE for whoever wires the endpoint: if it is a Google Apps Script web
  // app, change the Content-Type below to "text/plain;charset=UTF-8".
  // Apps Script rejects the preflight that application/json triggers; the
  // body stays JSON either way and the script parses e.postData.contents.
  return fetch(url, {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(body)})
    .then(r => r.ok).catch(() => false);
}

// ---------- Scoring ----------
const MAXB = {}; BK.forEach(k => MAXB[k] = 0);
Q.forEach(x => BK.forEach(k => { MAXB[k] += Math.max(...x.o.map(o => o[1][k] || 0)); }));
let S = {i:0, a:[], name:"", email:"", company:"", view:"intro", qual:{}, started:false};
function score(){
  const b = {}; BK.forEach(k => b[k] = 0); let r = 1;
  S.a.forEach((ai, qi) => { if (ai == null) return; const v = Q[qi].o[ai][1]; if (qi === 0) r = Math.max(1, v.r); BK.forEach(k => b[k] += v[k] || 0); });
  const pct = {}; BK.forEach(k => pct[k] = Math.round(100 * b[k] / MAXB[k]));
  const order = BK.slice().sort((x, y) => pct[y] - pct[x]);
  return {rung:r, rungName:RUNGS[r-1], pct, top:order[0], order, none:pct[order[0]] === 0};
}
function answers(){ return Q.map((x, qi) => ({question:x.q, answer:S.a[qi] == null ? "" : x.o[S.a[qi]][0]})); }
function cur(){ return S.a[0] == null ? null : Math.max(1, Q[0].o[S.a[0]][1].r); }

// ---------- Views ----------
const app = document.getElementById("app");
const esc = t => String(t).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $ = id => document.getElementById(id);
function start(){ if (!S.started) { S.started = true; track("start"); step("start"); } S.i = 0; S.view = "q"; render(); }

function intro(){
  app.innerHTML = `<h2>Which rung are you on?</h2>
  <p class="lead">Eight questions. Pick the answer closest to how things really work in your business today.</p>
  <button class="btn go" id="go">Start the quiz</button>
  <div class="meta"><span>About 2 minutes</span><span>8 questions</span><span>No sales call unless you ask for one</span></div>`;
  $("go").onclick = start;
}
function quest(){
  const x = Q[S.i], sel = S.a[S.i];
  app.innerHTML = `<div class="prog"><i style="width:${(S.i / Q.length) * 100}%"></i></div>
  <div class="step">Question ${S.i + 1} of ${Q.length}</div>
  <h2>${esc(x.q)}</h2>
  <div class="opts">${x.o.map((o, j) => `<button class="opt" data-j="${j}" aria-pressed="${sel === j}">${esc(o[0])}</button>`).join("")}</div>
  <div class="row"><button class="btn" id="back">Back</button></div>`;
  app.querySelectorAll(".opt").forEach(b => b.onclick = () => {
    S.a[S.i] = +b.dataset.j; draw();
    track("answer", {question: S.i + 1}); step("q" + (S.i + 1));
    setTimeout(() => { if (S.i < Q.length - 1) S.i++; else S.view = "gate"; render(); }, 180);
  });
  $("back").onclick = () => { if (S.i > 0) S.i--; else S.view = "intro"; render(); };
}
function gate(){
  const priv = C.privacyUrl ? ` <a href="${esc(C.privacyUrl)}">Privacy policy</a>.` : "";
  app.innerHTML = `<div class="prog"><i style="width:100%"></i></div>
  <h2>Your result is ready</h2>
  <p class="lead">Where should we send a copy?</p>
  <form id="f" novalidate>
    <label for="q-name">First name</label><input id="q-name" name="name" autocomplete="given-name" value="${esc(S.name)}">
    <label for="q-email">Work email</label><input id="q-email" name="email" type="email" autocomplete="email" value="${esc(S.email)}">
    <label for="q-company">Company</label><input id="q-company" name="company" autocomplete="organization" value="${esc(S.company)}">
    <div class="err" id="er"></div>
    <div class="row"><button class="btn go" type="submit">Show my result</button><button class="btn" type="button" id="back">Back</button></div>
    <p class="note">We'll email your result and a few short follow-ups. Unsubscribe any time.${priv}</p>
  </form>`;
  $("back").onclick = () => { S.view = "q"; S.i = Q.length - 1; render(); };
  if (!S.gateSeen) { S.gateSeen = true; step("gate"); }
  $("f").onsubmit = e => {
    e.preventDefault();
    S.name = $("q-name").value.trim(); S.email = $("q-email").value.trim(); S.company = $("q-company").value.trim();
    if (!S.name || !/^\S+@\S+\.\S+$/.test(S.email)) { $("er").textContent = "Add your first name and a valid email."; return; }
    const s = score();
    send(C.leadEndpoint, {type:"quiz_lead", session:SESSION, name:S.name, email:S.email, company:S.company, rung:s.rung, rung_name:s.rungName,
      top_blocker:s.none ? "" : s.top, top_blocker_name:s.none ? "" : BLOCKERS[s.top].name, blocker_scores:s.pct,
      answers:answers(), utm:UTM, page:location.href.split("?")[0], submitted_at:new Date().toISOString()});
    track("lead", {rung:s.rung, blocker:s.none ? "none" : s.top}); step("lead");
    S.view = "result"; render();
    document.getElementById("quiz").scrollIntoView({behavior:"smooth"});
  };
}
function result(){
  const s = score(), B = BLOCKERS[s.top], nx = Math.min(s.rung, 4);
  const nextLine = s.rung < 5 ? `Next rung: <b>${RUNGS[nx]}</b>. ${esc(RUNG_TXT[nx])}` : `You're on the top rung. The work now is staying there as the water keeps rising.`;
  const blk = s.none
    ? `<div class="block"><h3>No single blocker stood out</h3><p>Your answers show owners, approval rules and measures in place. The question is where agents pay off next.</p></div>`
    : `<div class="block"><div class="step">Your biggest blocker</div><h3>${esc(B.name)}</h3><p>${esc(B.cost)}</p></div>`;
  app.innerHTML = `<div class="rung">${esc(S.name)}, you're on rung ${s.rung} of 5</div>
  <h2>${esc(s.rungName)}</h2>
  <p>${esc(RUNG_TXT[s.rung - 1])} ${nextLine}</p>
  ${blk}
  <div class="bars">${s.order.map((k, n) => `<div class="bar${n === 0 && !s.none ? " top" : ""}"><span>${esc(BLOCKERS[k].name)}</span><b><i style="width:${s.pct[k]}%"></i></b><span>${s.pct[k]}%</span></div>`).join("")}</div>
  <p class="note">How strongly your answers point to each blocker.</p>
  ${s.none ? "" : `<div class="week"><b>One thing to do this week</b><br>${esc(B.week)}</div>`}
  <div class="pitch"><h3>Want the full map?</h3>
  <p>The Agentic Value Assessment looks at your whole business: where agents pay off, ${s.none ? "which workflow to hand over next" : esc(B.fix)}, and who owns each agent. You leave with a written plan for what to build first.</p>
  <div class="row"><button class="btn go" id="fit">See if you're a fit</button><button class="btn" id="redo">Retake the quiz</button></div></div>`;
  track("result", {rung:s.rung, blocker:s.none ? "none" : s.top}); if (!S.resultSeen) { S.resultSeen = true; step("result"); }
  $("fit").onclick = () => { S.view = "qual"; render(); track("fit_open"); step("fit_open"); };
  $("redo").onclick = () => { S.a = []; S.gateSeen = false; S.resultSeen = false; start(); };
}
function qual(){
  app.innerHTML = `<h2>See if you're a fit</h2><p class="lead">Five quick questions so the call starts with your business.</p>
  <form id="g" novalidate>${QUAL.map(f => `<label for="q-${f.id}">${f.l}</label>` + (f.t
    ? `<input id="q-${f.id}" placeholder="For example: answering quote requests" value="${esc(S.qual[f.id] || "")}">`
    : `<select id="q-${f.id}"><option value="">Choose one</option>${f.o.map(o => `<option${S.qual[f.id] === o ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`)).join("")}
  <div class="err" id="er"></div><div class="row"><button class="btn go" type="submit">Check my fit</button><button class="btn" type="button" id="back">Back to my result</button></div></form>`;
  $("back").onclick = () => { S.view = "result"; render(); };
  $("g").onsubmit = e => {
    e.preventDefault();
    QUAL.forEach(f => S.qual[f.id] = $("q-" + f.id).value.trim().slice(0, 300));
    if (QUAL.some(f => !S.qual[f.id])) { $("er").textContent = "Answer all five so we can check."; return; }
    // Mark's rule: below the revenue cutoff goes to the book, unless funded.
    const fit = !(C.notAFitRevenue.includes(S.qual.revenue) && S.qual.funded !== "Yes"), s = score();
    send(C.qualifyEndpoint, {type:"quiz_qualify", session:SESSION, email:S.email, name:S.name, company:S.company, fit, rung:s.rung,
      top_blocker:s.none ? "" : s.top, ...S.qual, utm:UTM, submitted_at:new Date().toISOString()});
    track("qualify", {fit, revenue:S.qual.revenue}); step("qualify");
    S.view = fit ? "fit" : "nofit"; render();
  };
}
function bookingLink(){
  if (!C.bookingUrl) return "";
  try {
    const u = new URL(C.bookingUrl), s = score();
    u.searchParams.set("name", S.name); u.searchParams.set("email", S.email);
    u.searchParams.set("a1", s.none ? "" : BLOCKERS[s.top].name);
    UTM_KEYS.forEach(k => { if (UTM[k]) u.searchParams.set(k, UTM[k]); });
    return u.toString();
  } catch(e) { return C.bookingUrl; }
}
function fitView(){
  const link = bookingLink();
  app.innerHTML = `<h2>You look like a fit</h2>
  <p class="lead">Pick a time for a short call about ${esc(S.qual.first_job)} and the blocker your result named.</p>
  ${link ? `<a class="btn go" id="book" href="${esc(link)}" target="_blank" rel="noopener">Book a call</a>` : `<button class="btn go" id="book">Book a call</button><p class="note" id="bn"></p>`}`;
  $("book").onclick = () => { track("book_click"); step("book_click"); if (!link) $("bn").textContent = "Preview only: the booking link goes here."; };
}
function noFit(){
  app.innerHTML = `<h2>Start with the book</h2>
  <p class="lead">The Assessment is built for companies a bit further along. <a href="${esc(C.bookUrl)}">Agent Shock</a> covers the same ladder, and you can take the quiz again any time.</p>`;
}
function render(){ ({intro, q:quest, gate, result, qual, fit:fitView, nofit:noFit})[S.view](); draw(); }

// ---------- Ladder picture ----------
const svgs = [...document.querySelectorAll("svg[data-ladder]")];
function drawOne(svg){
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const narrow = H < 300, top = narrow ? 20 : 46, bot = narrow ? 18 : 40, gap = (H - top - bot) / 5;
  const lx = W * (narrow ? .3 : .3), rx = W * (narrow ? .52 : .56);
  const r = svg.dataset.ladder === "hero" ? null : cur();
  const lvl = r == null ? 2.2 : r - .5, wy = H - bot - gap * lvl;
  const gid = "wg-" + svg.dataset.ladder;
  let o = `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--water)" stop-opacity=".55"/><stop offset="1" stop-color="var(--water)" stop-opacity=".9"/></linearGradient></defs>`;
  o += `<rect x="${lx - 6}" y="${top - 12}" width="8" height="${H - top}" rx="3" fill="var(--ink)"/><rect x="${rx - 2}" y="${top - 12}" width="8" height="${H - top}" rx="3" fill="var(--ink)"/>`;
  for (let k = 0; k < 5; k++) {
    const y = H - bot - gap * (k + .5), me = r === k + 1;
    o += `<rect x="${lx}" y="${y - 4}" width="${rx - lx}" height="8" rx="3" fill="${me ? "var(--orange)" : "var(--ink)"}"/>`;
    o += `<text x="${rx + 16}" y="${y + 5}" fill="${me ? "var(--orange)" : "var(--ink)"}">${RUNGS[k]}</text>`;
  }
  o += `<path d="M0 ${wy} Q ${W * .25} ${wy - 8} ${W * .5} ${wy} T ${W} ${wy} V ${H} H 0 Z" fill="url(#${gid})"/>`;
  if (!narrow) o += `<text x="16" y="${wy - 12}" fill="var(--water)">AI water line</text>`;
  if (r != null) { const y = H - bot - gap * (r - .5) - 22; o += `<circle cx="${(lx + rx) / 2}" cy="${y}" r="13" fill="var(--orange)"/><circle cx="${(lx + rx) / 2}" cy="${y}" r="5" fill="#fff"/>`; }
  svg.innerHTML = o;
}
function draw(){ svgs.forEach(drawOne); }
const ro = new ResizeObserver(draw); svgs.forEach(s => ro.observe(s));
document.querySelectorAll("[data-start]").forEach(a => a.addEventListener("click", () => { if (S.view === "intro") start(); }));
render();
}
