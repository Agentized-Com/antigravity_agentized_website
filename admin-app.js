// Agentized admin dashboard (front end). Talks to /api/admin/<op>; see api/admin.js.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => (n == null || n === "" ? "" : "$" + Math.round(Number(n)).toLocaleString("en-US"));
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dateLabel = (iso) => { if (!iso) return ""; const d = new Date(String(iso).length === 10 ? iso + "T12:00:00" : iso); return isNaN(d) ? esc(iso) : `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
  const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = (k) => `${MON[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}`;
  function lastMonths(n) { const out = [], d = new Date(); d.setDate(1); for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(monthKey(x)); } return out; }

  // ---------- API ----------
  async function api(op, body, method) {
    const res = await fetch(`/api/admin/${op}${method === "GET" && body ? "?" + new URLSearchParams(body) : ""}`, {
      method: method || (body ? "POST" : "GET"), credentials: "same-origin",
      headers: body && method !== "GET" ? { "Content-Type": "application/json" } : {},
      body: body && method !== "GET" ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !["start", "code", "verify", "passkey-login-options", "passkey-login-verify"].includes(op)) { showSignin(); throw new Error("Sign in first."); }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
    return data;
  }

  // ---------- passkeys (WebAuthn) ----------
  const b2u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const u2b = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(s + "===".slice((s.length + 3) % 4)); return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer; };
  async function passkeyCreate(o) {
    const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: u2b(o.challenge), user: { ...o.user, id: u2b(o.user.id) },
      excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: u2b(c.id) })) } });
    return { id: cred.id, rawId: b2u(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment,
      clientExtensionResults: cred.getClientExtensionResults(),
      response: { clientDataJSON: b2u(cred.response.clientDataJSON), attestationObject: b2u(cred.response.attestationObject),
        transports: cred.response.getTransports ? cred.response.getTransports() : [] } };
  }
  async function passkeyGet(o) {
    const cred = await navigator.credentials.get({ publicKey: { ...o, challenge: u2b(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: u2b(c.id) })) } });
    return { id: cred.id, rawId: b2u(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment,
      clientExtensionResults: cred.getClientExtensionResults(),
      response: { clientDataJSON: b2u(cred.response.clientDataJSON), authenticatorData: b2u(cred.response.authenticatorData),
        signature: b2u(cred.response.signature), userHandle: cred.response.userHandle ? b2u(cred.response.userHandle) : undefined } };
  }
  const canPasskey = () => !!(window.PublicKeyCredential && navigator.credentials);

  // ---------- sign-in ----------
  let signinEmail = "";
  function step(name) { ["stepEmail", "stepPasskey", "stepTotp", "stepNone", "stepEnroll", "stepCode"].forEach((s) => ($(s).hidden = s !== name)); document.querySelectorAll(".ident-email").forEach((e) => (e.textContent = signinEmail)); }
  function err(id, m) { $(id).textContent = m || ""; $(id).hidden = !m; }
  function showSignin() { $("app").hidden = true; $("signin").hidden = false; step("stepEmail"); setTimeout(() => $("email").focus(), 50); }
  async function sendCode() {
    err("errCode"); await api("code", { email: signinEmail });
    $("codeTo").textContent = signinEmail; step("stepCode"); $("code").value = ""; $("code").focus();
  }
  $("formEmail").addEventListener("submit", async (e) => {
    e.preventDefault(); err("errEmail");
    const btn = e.submitter; btn.disabled = true;
    try {
      signinEmail = $("email").value.trim().toLowerCase();
      const r = await api("start", { email: signinEmail });
      // A passkey comes first when this address has one; the authenticator code is the alternative.
      if (r.passkey && canPasskey()) { step("stepPasskey"); err("errPasskey"); $("pkTotp").hidden = !r.authenticator; }
      else if (r.authenticator) { step("stepTotp"); err("errTotp"); $("totpPasskey").hidden = true; $("totp").value = ""; $("totp").focus(); }
      else if (r.self_setup) showEnroll("self", signinEmail);
      else { step("stepNone"); err("errNone"); }
    } catch (x) { err("errEmail", x.message); } finally { btn.disabled = false; }
  });
  $("usePasskey").addEventListener("click", async () => {
    err("errPasskey");
    try {
      const { options, challenge_id } = await api("passkey-login-options", { email: signinEmail });
      const response = await passkeyGet(options);
      await api("passkey-login-verify", { challenge_id, response });
      boot();
    } catch (x) { err("errPasskey", x.name === "NotAllowedError" ? "The passkey prompt was closed. Try again, or use an emailed code." : x.message); }
  });
  $("useCode").addEventListener("click", () => sendCode().catch((x) => err("errPasskey", x.message)));
  $("formTotp").addEventListener("submit", async (e) => {
    e.preventDefault(); err("errTotp"); const btn = e.submitter; btn.disabled = true;
    try { await api("totp-login", { email: signinEmail, code: $("totp").value }); boot(); }
    catch (x) { err("errTotp", x.message); $("totp").select(); } finally { btn.disabled = false; }
  });
  $("pkTotp").addEventListener("click", () => { step("stepTotp"); err("errTotp"); $("totpPasskey").hidden = false; $("totp").value = ""; $("totp").focus(); });
  $("totpPasskey").addEventListener("click", () => { step("stepPasskey"); err("errPasskey"); });
  $("totpEmail").addEventListener("click", () => sendCode().catch((x) => err("errTotp", x.message)));
  $("noneCode").addEventListener("click", () => sendCode().catch((x) => err("errNone", x.message)));

  // One-time setup link: /admin#setup=<token> adds this device's passkey and signs in.
  // Authenticator setup: QR code to scan, a button to open the app on phones, and the key to type in by hand.
  function enrollHtml(d) {
    const key = d.secret.replace(/(.{4})/g, "$1 ").trim();
    return `<ol class="enroll-steps"><li>Open your authenticator app: Apple Passwords, Google Authenticator, Microsoft Authenticator or 1Password.</li>
      <li>Scan this code${"ontouchstart" in window ? ", or tap the button if the app is on this phone" : ""}.</li><li>Type the 6-digit code it shows.</li></ol>
      <div class="enroll-qr">${d.qr_svg}</div>
      <a class="btn btn-green btn-sm enroll-open" href="${esc(d.otpauth)}">Open in authenticator app</a>
      <p class="enroll-small">Can't scan? Add it by hand with this setup key (time-based):</p><div class="enroll-key">${esc(key)}</div>
      <form class="enroll-form"><input class="line-input code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}" placeholder="Code" aria-label="Code" required>
      <div class="signin-actions"><button class="btn btn-primary" type="submit">Verify</button></div></form>`;
  }
  function wireEnroll(root, finish, showErr) {
    const f = root.querySelector(".enroll-form"), input = f.querySelector("input");
    f.onsubmit = async (e) => {
      e.preventDefault(); showErr(""); const b = f.querySelector("button"); b.disabled = true;
      try { await finish(input.value); } catch (x) { showErr(x.message); input.select(); } finally { b.disabled = false; }
    };
    setTimeout(() => input.focus(), 50);
  }
  // Sign-in page setup: from a one-time link (mode "link") or, on staging, for an address with no authenticator yet ("self").
  async function showEnroll(mode, arg) {
    $("app").hidden = true; $("signin").hidden = false; step("stepEnroll"); err("errEnroll"); $("enrollBody").innerHTML = "";
    let d;
    try { d = await api(mode === "link" ? "setup-totp-start" : "self-totp-start", mode === "link" ? { token: arg } : { email: arg }); }
    catch (x) { err("errEnroll", x.message); return; }
    $("enrollBody").innerHTML = `<p class="signin-note">For <b>${esc(d.email)}</b>.</p>`
      + (canPasskey() ? `<div class="enroll-choice"><button class="btn btn-green" type="button" id="enrollPk">Use a passkey instead</button><span>Face ID, Touch ID, Windows Hello or your phone. No app needed.</span></div><p class="enroll-or">Or use an authenticator app</p>` : "")
      + enrollHtml(d);
    if ($("enrollPk")) $("enrollPk").onclick = async () => {
      err("errEnroll"); $("enrollPk").disabled = true;
      try {
        const { options, challenge_id } = await api(mode === "link" ? "setup-options" : "self-passkey-options", mode === "link" ? { token: arg } : { email: arg });
        const response = await passkeyCreate(options);
        await api(mode === "link" ? "setup-verify" : "self-passkey-verify", mode === "link" ? { token: arg, challenge_id, response, name: deviceName() } : { email: arg, challenge_id, response, name: deviceName() });
        if (mode === "link") history.replaceState(null, "", "/admin");
        boot();
      } catch (x) { err("errEnroll", x.name === "NotAllowedError" ? "The passkey prompt was closed. Try again." : x.message); }
      finally { $("enrollPk").disabled = false; }
    };
    wireEnroll($("enrollBody"), async (code) => {
      await api(mode === "link" ? "setup-totp-finish" : "self-totp-finish", mode === "link" ? { token: arg, code } : { email: arg, code });
      if (mode === "link") history.replaceState(null, "", "/admin");
      boot();
    }, (m) => err("errEnroll", m));
  }
  const showSetup = (token) => showEnroll("link", token);
  function deviceName() {
    const u = navigator.userAgent;
    return /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Passkey";
  }
  $("resend").addEventListener("click", () => sendCode().catch((x) => err("errCode", x.message)));
  document.querySelectorAll(".js-back").forEach((b) => b.addEventListener("click", () => { step("stepEmail"); $("email").focus(); }));
  $("formCode").addEventListener("submit", async (e) => {
    e.preventDefault(); err("errCode");
    const btn = e.submitter; btn.disabled = true;
    try { await api("verify", { email: signinEmail, code: $("code").value }); boot(); }
    catch (x) { err("errCode", x.message); } finally { btn.disabled = false; }
  });
  $("signout").addEventListener("click", async () => { await api("signout", {}).catch(() => {}); showSignin(); });
  $("menuBtn").addEventListener("click", () => $("side").classList.toggle("open"));

  // ---------- data cache ----------
  const cache = {};
  async function col(name, fresh) { if (fresh || !cache[name]) cache[name] = (await api("list", { col: name }, "GET")).items; return cache[name]; }
  async function leadsData(fresh) { if (fresh || !cache._leads) cache._leads = (await api("leads")).leads; return cache._leads; }
  async function articlesData() { if (!cache._articles) cache._articles = (await api("articles")).articles; return cache._articles; }

  // ---------- charts (SVG bars, hover tooltips) ----------
  const tip = $("tip");
  function bars(series, labels, { fmt = (v) => v, height = 200 } = {}) {
    const W = 560, H = height, L = 46, B = 22, T = 8, n = labels.length, g = series.length;
    const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => v || 0)));
    const step = (W - L) / n, bw = Math.min(26, (step * 0.7) / g), nice = Math.max(niceMax(max), series.every((s) => s.values.every((v) => Number.isInteger(v || 0))) ? 4 : 0);
    let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i <= 4; i++) {
      const y = T + (H - T - B) * (1 - i / 4);
      svg += `<line class="grid-line" x1="${L}" x2="${W}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${esc(fmt((nice * i) / 4, true))}</text>`;
    }
    labels.forEach((lab, i) => {
      const x0 = L + i * step + (step - bw * g - 2 * (g - 1)) / 2;
      series.forEach((s, j) => {
        const v = s.values[i] || 0, h = ((H - T - B) * v) / nice, x = x0 + j * (bw + 2), y = H - B - h;
        if (h > 0) svg += `<path d="M${x},${H - B} V${y + Math.min(4, h)} q0,-${Math.min(4, h)} ${Math.min(4, bw / 2)},-${Math.min(4, h)} H${x + bw - Math.min(4, bw / 2)} q${Math.min(4, bw / 2)},0 ${Math.min(4, bw / 2)},${Math.min(4, h)} V${H - B} Z" fill="${s.color}"/>`;
        svg += `<rect x="${x - 1}" y="${T}" width="${bw + 2}" height="${H - T - B}" fill="transparent" data-tip="${esc(`${lab} · ${s.name}: ${fmt(v)}`)}"/>`;
      });
      svg += `<text x="${L + i * step + step / 2}" y="${H - 6}" text-anchor="middle">${esc(lab)}</text>`;
    });
    return svg + "</svg>";
  }
  function niceMax(m) { const p = Math.pow(10, Math.floor(Math.log10(m))); for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= m) return k * p; return 10 * p; }
  const legend = (series) => series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
  const shortMoney = (v, axis) => (axis && v >= 1000 ? "$" + (v / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 }) + "K" : money(v));
  document.addEventListener("mousemove", (e) => {
    const t = e.target.closest && e.target.closest("[data-tip]");
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t.getAttribute("data-tip"); tip.hidden = false;
    tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + "px"; tip.style.top = e.clientY - 34 + "px";
  });

  // ---------- generic list editing ----------
  let schema = {};
  function modal(html) {
    const bg = document.createElement("div"); bg.className = "modal-bg"; bg.innerHTML = `<div class="modal">${html}</div>`;
    bg.addEventListener("click", (e) => { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg); return bg;
  }
  function editForm(name, item, onSaved) {
    const def = schema[name];
    const fields = def.fields.map((f) => {
      const v = item ? item[f.name] ?? "" : "";
      const input = f.type === "textarea" ? `<textarea name="${f.name}">${esc(v)}</textarea>`
        : f.type === "select" ? `<select name="${f.name}">${f.required ? "" : '<option value=""></option>'}${f.options.map((o) => `<option${o === v ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`
        : `<input name="${f.name}" type="${f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}"${f.type === "number" ? ' step="any"' : ""} value="${esc(v)}"${f.required ? " required" : ""}>`;
      return `<label class="field"><span>${esc(f.label)}${f.required ? " *" : ""}</span>${input}</label>`;
    }).join("");
    const bg = modal(`<h2>${item ? "Edit" : "Add"}: ${esc(def.title)}</h2><div class="msg msg-err" hidden></div><form>${fields}
      <div class="actions">${item ? '<button type="button" class="btn btn-ghost" data-del>Delete</button>' : "<span></span>"}
      <span style="display:flex;gap:8px"><button type="button" class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary">Save</button></span></div></form>`);
    const form = bg.querySelector("form"), box = bg.querySelector(".msg");
    bg.querySelector("[data-cancel]").onclick = () => bg.remove();
    const del = bg.querySelector("[data-del]");
    if (del) del.onclick = async () => { if (!confirm("Delete this entry?")) return; await api("delete", { col: name, id: item.id }); bg.remove(); cache[name] = null; onSaved(); };
    form.onsubmit = async (e) => {
      e.preventDefault(); box.hidden = true;
      const data = {}; def.fields.forEach((f) => { const v = form.elements[f.name].value; if (v !== "") data[f.name] = f.type === "number" ? Number(v) : v; });
      try { await api("save", { col: name, id: item && item.id, item: data }); bg.remove(); cache[name] = null; onSaved(); }
      catch (x) { box.textContent = x.message; box.hidden = false; }
    };
  }
  const addBtn = (name, label) => `<button class="btn btn-primary btn-sm" data-add="${name}">${esc(label || "Add")}</button>`;
  function wire(root, rerender) {
    root.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => editForm(b.dataset.add, null, rerender)));
    root.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = async () => {
      const [name, id] = b.dataset.edit.split("|"); const item = (await col(name)).find((x) => String(x.id) === id); editForm(name, item, rerender);
    }));
  }
  const editBtn = (name, id) => `<button class="btn btn-ghost btn-sm" data-edit="${name}|${esc(id)}">Edit</button>`;
  const empty = (m) => `<div class="empty">${m}</div>`;

  // ---------- derived numbers ----------
  const activeIn = (c, k) => { const s = (c.start || "").slice(0, 7), e = (c.end || "9999-12").slice(0, 7); return s && s <= k && e >= k; };
  const isRetainer = (c) => c.status === "On retainer" || ((c.offer === "Managed Ops retainer" || c.offer === "Core Defense") && c.monthly);
  function financeByMonth(entries, months) {
    return months.map((k) => {
      const m = entries.filter((x) => (x.date || "").slice(0, 7) === k), sum = (kind) => m.filter((x) => x.kind === kind).reduce((a, x) => a + Number(x.amount || 0), 0);
      const income = sum("Income"), fixed = sum("Fixed cost"), variable = sum("Variable cost");
      return { k, income, fixed, variable, costs: fixed + variable, margin: income - fixed - variable };
    });
  }

  // ---------- pages ----------
  const PAGES = {
    overview: { title: "Overview", sub: "Real records only. Sections without a data source say so.", async render(el) {
      const [leads, customers, finance, articles, meetings] = await Promise.all([leadsData(), col("customers"), col("finance"), articlesData(), col("meetings")]);
      const now = Date.now(), d30 = leads.filter((l) => now - new Date(l.at) < 30 * 864e5).length;
      const active = customers.filter((c) => c.status === "In delivery" || c.status === "On retainer");
      const mrr = customers.filter((c) => c.status === "On retainer").reduce((a, c) => a + Number(c.monthly || 0), 0);
      const months = lastMonths(6), fm = financeByMonth(finance, months), thisMonth = fm[fm.length - 1];
      const weeks = []; for (let i = 11; i >= 0; i--) { const end = now - i * 7 * 864e5; weeks.push({ end, label: (() => { const d = new Date(end - 6 * 864e5); return `${MON[d.getMonth()]} ${d.getDate()}`; })() }); }
      const perWeek = weeks.map((w) => leads.filter((l) => { const t = new Date(l.at).getTime(); return t <= w.end && t > w.end - 7 * 864e5; }).length);
      const fin = [{ name: "Income", color: "#2F5D45", values: fm.map((x) => x.income) }, { name: "Costs", color: "#EE5F27", values: fm.map((x) => x.costs) }];
      const upcoming = meetings.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
      el.innerHTML = `<div class="grid tiles">
          ${tile("Leads, last 30 days", d30, "All website forms")}
          ${tile("Active customers", active.length, `${customers.filter((c) => c.status === "In delivery").length} in delivery · ${customers.filter((c) => c.status === "On retainer").length} on retainer`)}
          ${tile("Retainer revenue a month", money(mrr) || "$0", "Customers on retainer")}
          ${tile(`Income, ${monthLabel(thisMonth.k)}`, money(thisMonth.income) || "$0", `Margin ${money(thisMonth.margin) || "$0"}`)}
          ${tile("Articles live", articles.length, "agentized.com/articles")}
        </div>
        <div class="grid two">
          <div class="card"><h2>Leads by week</h2><p class="hint">Last 12 weeks, all sources.</p>${bars([{ name: "Leads", color: "#2F5D45", values: perWeek }], weeks.map((w) => w.label))}</div>
          <div class="card"><h2>Income and costs</h2><p class="hint">Last 6 months, from Income &amp; costs.</p>${legend(fin)}${finance.length ? bars(fin, months.map(monthLabel), { fmt: shortMoney }) : empty('No entries yet. <a href="#money">Add income and costs</a>.')}</div>
        </div>
        <div class="grid two">
          <div class="card"><div class="card-head"><div><h2>Newest leads</h2></div><a class="btn btn-ghost btn-sm" href="#leads">All leads</a></div><div class="table-wrap">${leadTable(leads.slice(0, 6))}</div></div>
          <div class="card"><div class="card-head"><div><h2>Latest meetings</h2></div><a class="btn btn-ghost btn-sm" href="#meetings">Calendar</a></div>
            ${upcoming.length ? `<table><tbody>${upcoming.map((m) => `<tr><td class="muted" style="white-space:nowrap">${dateLabel(m.date)}</td><td><b>${esc(m.with)}</b><div class="muted pre">${esc((m.goals || "").split("\n")[0])}</div></td></tr>`).join("")}</tbody></table>` : empty("No meetings logged yet.")}</div>
        </div>`;
    } },

    leads: { title: "Leads", sub: "Everyone who filled in a form on the site.", async render(el) {
      const leads = await leadsData(true), sources = [...new Set(leads.map((l) => l.source))].sort();
      el.innerHTML = `<div class="card"><div class="toolbar"><select id="lf"><option value="">All sources (${leads.length})</option>${sources.map((s) => `<option>${esc(s)}</option>`).join("")}</select>
        <input id="lq" placeholder="Search name, email or detail"><span class="muted" id="lc"></span></div><div class="table-wrap" id="lt"></div></div>
        <p class="muted" style="font-size:.82rem;margin-top:12px">Contact, assessment and other site forms, the newsletter and quiz leads are saved from now on; before this they were only emailed. Agent Readiness requests are saved from the start.</p>`;
      const draw = () => { const f = $("lf").value, q = $("lq").value.toLowerCase();
        const rows = leads.filter((l) => (!f || l.source === f) && (!q || `${l.name} ${l.email} ${l.detail}`.toLowerCase().includes(q)));
        $("lc").textContent = `${rows.length} shown`; $("lt").innerHTML = leadTable(rows); };
      $("lf").onchange = draw; $("lq").oninput = draw; draw();
    } },

    customers: { title: "Customers", sub: "Current and past customers, jobs by month and retention.", actions: () => addBtn("customers", "Add customer"), async render(el, rerender) {
      const cs = await col("customers"), months = lastMonths(6);
      const order = { "In delivery": 0, "On retainer": 1, Finished: 2, Left: 3 };
      const rows = cs.slice().sort((a, b) => (order[a.status] - order[b.status]) || String(b.start).localeCompare(String(a.start)));
      const offers = [...new Set(cs.map((c) => c.offer))];
      const ret = cs.filter(isRetainer), sixAgo = months[0];
      const base = ret.filter((c) => activeIn(c, sixAgo)), kept = base.filter((c) => c.status === "On retainer");
      const stayed = (c) => { const s = new Date(c.start + "T12:00:00"), e = c.end ? new Date(c.end + "T12:00:00") : new Date(); return Math.max(1, (e.getFullYear() - s.getFullYear()) * 12 + e.getMonth() - s.getMonth() + 1); };
      el.innerHTML = `<div class="card"><div class="table-wrap">${rows.length ? `<table><thead><tr><th>Customer</th><th>Offer</th><th>Status</th><th>Start</th><th>End</th><th class="num">Value</th><th class="num">Monthly</th><th></th></tr></thead><tbody>
          ${rows.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.offer)}</td><td>${statusBadge(c.status)}</td><td>${dateLabel(c.start)}</td><td>${c.end ? dateLabel(c.end) : '<span class="muted">Ongoing</span>'}</td>
            <td class="num">${money(c.value)}</td><td class="num">${money(c.monthly)}</td><td class="row-actions">${c.timeline ? `<button class="btn btn-ghost btn-sm" data-tl="${esc(c.id)}">Timeline</button> ` : ""}${editBtn("customers", c.id)}</td></tr>`).join("")}
          </tbody></table>` : empty("No customers yet. Add each one with its offer, dates and fee; jobs and retention are worked out from these.")}</div></div>
        <div class="grid two" style="margin-top:18px">
          <div class="card"><h2>Jobs by month</h2><p class="hint">Engagements running each month, by offer.</p>${cs.length ? `<div class="table-wrap"><table class="keep"><thead><tr><th>Offer</th>${months.map((k) => `<th class="num">${monthLabel(k)}</th>`).join("")}</tr></thead><tbody>
            ${offers.map((o) => `<tr><td>${esc(o)}</td>${months.map((k) => `<td class="num">${cs.filter((c) => c.offer === o && activeIn(c, k)).length || ""}</td>`).join("")}</tr>`).join("")}
            <tr><td><b>Total</b></td>${months.map((k) => `<td class="num"><b>${cs.filter((c) => activeIn(c, k)).length}</b></td>`).join("")}</tr></tbody></table></div>` : empty("Add customers to see jobs by month.")}</div>
          <div class="card"><h2>Retention</h2><p class="hint">Retainer customers and how long they stayed.${base.length ? ` Of ${base.length} on retainer in ${monthLabel(sixAgo)}, ${kept.length} still are (${Math.round((100 * kept.length) / base.length)}%).` : ""}</p>
            ${ret.length ? `<table><thead><tr><th>Customer</th><th>Since</th><th>Status</th><th class="num">Months</th><th class="num">Monthly</th></tr></thead><tbody>${ret.map((c) => `<tr><td>${esc(c.name)}</td><td>${dateLabel(c.start)}</td><td>${statusBadge(c.status)}</td><td class="num">${stayed(c)}</td><td class="num">${money(c.monthly)}</td></tr>`).join("")}</tbody></table>` : empty("No retainer customers yet.")}</div>
        </div>`;
      el.querySelectorAll("[data-tl]").forEach((b) => (b.onclick = () => {
        const c = cs.find((x) => x.id === b.dataset.tl);
        const steps = String(c.timeline).split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(\d{4}-\d{2}-\d{2})\s*[:\-–]?\s*(.*)$/); return m ? { d: m[1], t: m[2] } : { d: "", t: l }; });
        const bg = modal(`<h2>${esc(c.name)}: timeline</h2><ol class="tl">${steps.map((s) => `<li><b>${esc(s.t)}</b><span>${s.d ? dateLabel(s.d) : ""}</span></li>`).join("")}</ol><div class="actions"><span></span><button class="btn btn-ghost" data-x>Close</button></div>`);
        bg.querySelector("[data-x]").onclick = () => bg.remove();
      }));
      wire(el, rerender);
    } },

    outreach: { title: "Outreach", sub: "Campaigns and how they convert.", actions: () => addBtn("outreach", "Add campaign"), async render(el, rerender) {
      const cs = (await col("outreach")).slice().sort((a, b) => String(b.month).localeCompare(String(a.month)));
      const pct = (a, b) => (b ? `${((100 * (a || 0)) / b).toFixed(1)}%` : "");
      const tot = (k) => cs.reduce((a, c) => a + Number(c[k] || 0), 0);
      el.innerHTML = `<div class="card"><div class="table-wrap">${cs.length ? `<table><thead><tr><th>Campaign</th><th>Started</th><th class="num">Sent</th><th class="num">Replies</th><th class="num">Meetings</th><th class="num">Proposals</th><th class="num">Won</th><th class="num">Reply rate</th><th class="num">Win rate</th><th>Sent by</th><th></th></tr></thead><tbody>
        ${cs.map((c) => `<tr><td><b>${esc(c.campaign)}</b></td><td>${dateLabel(c.month)}</td>${["sent", "replies", "meetings", "proposals", "won"].map((k) => `<td class="num">${c[k] ?? ""}</td>`).join("")}<td class="num">${pct(c.replies, c.sent)}</td><td class="num">${pct(c.won, c.sent)}</td><td>${esc(c.sender)}</td><td class="row-actions">${editBtn("outreach", c.id)}</td></tr>`).join("")}
        <tr><td><b>Total</b></td><td></td>${["sent", "replies", "meetings", "proposals", "won"].map((k) => `<td class="num"><b>${tot(k)}</b></td>`).join("")}<td class="num"><b>${pct(tot("replies"), tot("sent"))}</b></td><td class="num"><b>${pct(tot("won"), tot("sent"))}</b></td><td></td><td></td></tr></tbody></table>`
        : empty("No campaigns yet. Add each campaign's numbers here.")}</div></div>
        <div class="card" style="margin-top:18px"><h2>Each outreach email</h2><p class="hint">Not connected yet. When the outreach bot writes every send to a log (date, campaign, recipient, result), it can show here email by email.</p></div>`;
      wire(el, rerender);
    } },

    money: { title: "Income & costs", sub: "Cash in and out by month, with margin.", actions: () => addBtn("finance", "Add entry"), async render(el, rerender) {
      const es = (await col("finance")).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const months = lastMonths(12), fm = financeByMonth(es, months).filter((x, i, a) => x.income || x.costs || i >= a.length - 6);
      const series = [{ name: "Income", color: "#2F5D45", values: fm.map((x) => x.income) }, { name: "Fixed costs", color: "#8A9A8F", values: fm.map((x) => x.fixed) }, { name: "Variable costs", color: "#EE5F27", values: fm.map((x) => x.variable) }];
      el.innerHTML = `<div class="card"><h2>By month</h2>${legend(series)}${es.length ? bars(series, fm.map((x) => monthLabel(x.k)), { fmt: shortMoney, height: 220 }) : ""}
          <div class="table-wrap" style="margin-top:10px">${es.length ? `<table class="keep"><thead><tr><th>Month</th><th class="num">Income</th><th class="num">Fixed</th><th class="num">Variable</th><th class="num">Total costs</th><th class="num">Margin</th></tr></thead><tbody>
          ${fm.map((x) => `<tr><td>${monthLabel(x.k)}</td><td class="num">${money(x.income)}</td><td class="num">${money(x.fixed)}</td><td class="num">${money(x.variable)}</td><td class="num">${money(x.costs)}</td><td class="num"><b style="color:${x.margin < 0 ? "var(--red)" : "inherit"}">${money(x.margin)}</b></td></tr>`).join("")}</tbody></table>` : empty("No entries yet. Add each payment received and each cost; fixed costs are the ones that repeat every month.")}</div></div>
        <div class="card" style="margin-top:18px"><h2>Entries</h2><div class="table-wrap">${es.length ? `<table><thead><tr><th>Date</th><th>Type</th><th class="num">Amount</th><th>Category</th><th>Customer</th><th>Note</th><th></th></tr></thead><tbody>
          ${es.map((x) => `<tr><td>${dateLabel(x.date)}</td><td>${x.kind === "Income" ? '<span class="badge good">Income</span>' : `<span class="badge">${esc(x.kind)}</span>`}</td><td class="num">${money(x.amount)}</td><td>${esc(x.category)}</td><td>${esc(x.customer)}</td><td class="muted">${esc(x.note)}</td><td class="row-actions">${editBtn("finance", x.id)}</td></tr>`).join("")}</tbody></table>` : empty("Nothing yet.")}</div></div>`;
      wire(el, rerender);
    } },

    articles: { title: "Articles", sub: "Published on agentized.com/articles.", async render(el) {
      const as = await articlesData(), months = lastMonths(6);
      const per = months.map((k) => as.filter((a) => (a.published_at || "").slice(0, 7) === k).length);
      el.innerHTML = `<div class="grid two"><div class="card"><h2>Published by month</h2><p class="hint">Last 6 months.</p>${bars([{ name: "Articles", color: "#2F5D45", values: per }], months.map(monthLabel))}</div>
        <div class="card">${tile("Articles live", as.length, `${[...new Set(as.map((a) => a.author && a.author.name))].filter(Boolean).join(", ")}`)}</div></div>
        <div class="card"><div class="table-wrap">${as.length ? `<table><thead><tr><th>Title</th><th>Author</th><th>Published</th><th>Updated</th></tr></thead><tbody>
        ${as.map((a) => `<tr><td><a href="/articles/${esc(a.slug)}" target="_blank" rel="noopener">${esc(a.title)}</a></td><td>${esc(a.author && a.author.name)}</td><td>${dateLabel(a.published_at)}</td><td class="muted">${a.updated_at ? dateLabel(a.updated_at) : ""}</td></tr>`).join("")}</tbody></table>` : empty("No articles yet.")}</div></div>`;
    } },

    social: { title: "Social media", sub: "Instagram and X engagement and post conversion.", async render(el) {
      el.innerHTML = notConnected([
        ["Instagram", "Needs an Instagram Business or Creator account linked to a Facebook Page, and a Meta developer app with the Instagram Graph API (Meta may review it). Then likes, reach and link clicks per post can be pulled each day."],
        ["X", "Reading your own post metrics needs a paid X API tier. With a key, likes, views and link clicks per post can be pulled each day."],
        ["Post conversion", "Tag every link in a post with UTM tags (for example ?utm_source=x&utm_campaign=post-id). The site already saves UTM tags with Agent Readiness requests, so signups can be matched to the post that sent them."],
      ]);
    } },

    website: { title: "Website & AI visitors", sub: "Page views, button clicks, known visitors and AI readers.", async render(el) {
      el.innerHTML = notConnected([
        ["Page views and button clicks", "The site doesn't record visits yet. A small first-party script can count page loads and button clicks; the privacy page has to say so."],
        ["Knowing who a visitor is", "Matching an IP address to an email is unreliable (offices, phones and VPNs share and change IPs). The dependable way is a first-party cookie set when someone submits a form, so later visits from that browser show who it is. This is personal data: the privacy page must cover it, and visitors in California and the EU may need a consent choice."],
        ["Pages opened by AI", "Most pages are static files, so no code runs when GPTBot, ClaudeBot or PerplexityBot opens one. It needs Vercel Log Drains (paid plans) or a request logger that records the user agent; both are decisions to make before building."],
      ]);
    } },

    meetings: { title: "Meetings", sub: "Calendar, what was discussed and the goals that came out of it.", actions: () => addBtn("meetings", "Add meeting"), async render(el, rerender) {
      const ms = await col("meetings");
      const now = new Date(); let y = PAGES.meetings._y ?? now.getFullYear(), m = PAGES.meetings._m ?? now.getMonth();
      const first = new Date(y, m, 1), startDow = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
      let cal = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="dow">${d}</div>`).join("");
      for (let i = 0; i < startDow; i++) cal += `<div class="out"></div>`;
      for (let d = 1; d <= days; d++) {
        const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, today = y === now.getFullYear() && m === now.getMonth() && d === now.getDate();
        cal += `<div class="${today ? "today" : ""}"><b>${d}</b>${ms.filter((x) => x.date === iso).map((x) => `<span class="ev" data-edit="meetings|${esc(x.id)}" title="${esc(x.with)}">${esc(x.with)}</span>`).join("")}</div>`;
      }
      const list = ms.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      el.innerHTML = `<div class="card"><div class="card-head"><h2>${MON[m]} ${y}</h2><span style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" id="prevM">‹</button><button class="btn btn-ghost btn-sm" id="todayM">Today</button><button class="btn btn-ghost btn-sm" id="nextM">›</button></span></div><div class="cal">${cal}</div></div>
        <div class="card" style="margin-top:18px"><h2>Notes and goals</h2><p class="hint">Calendar and transcript connections aren't set up yet, so meetings are added here. Summaries can be generated from transcripts once one is connected.</p>
        <div class="table-wrap">${list.length ? `<table><thead><tr><th>Date</th><th>Meeting</th><th>What was discussed</th><th>Potential goals</th><th></th></tr></thead><tbody>
        ${list.map((x) => `<tr><td style="white-space:nowrap">${dateLabel(x.date)}</td><td><b>${esc(x.with)}</b></td><td class="pre">${esc(x.discussed)}</td><td class="pre">${esc(x.goals)}</td><td class="row-actions">${editBtn("meetings", x.id)}</td></tr>`).join("")}</tbody></table>` : empty("No meetings yet.")}</div></div>`;
      const go = (dm) => { const d = new Date(y, m + dm, 1); PAGES.meetings._y = d.getFullYear(); PAGES.meetings._m = d.getMonth(); rerender(); };
      $("prevM").onclick = () => go(-1); $("nextM").onclick = () => go(1); $("todayM").onclick = () => { PAGES.meetings._y = PAGES.meetings._m = undefined; rerender(); };
      wire(el, rerender);
    } },

    agents: { title: "Agent KPIs", sub: "What each bot is measured on, this week and the target.", actions: () => addBtn("agents", "Add KPI"), async render(el, rerender) {
      const ks = await col("agents"), bots = [...new Set(ks.map((k) => k.bot))];
      const seeded = ks.some((k) => k.seed);
      el.innerHTML = (seeded ? `<div class="banner"><span>These are from the Grok Bot KPI report for the week of Dec 14, 2026. Change a figure or approve a target with Edit; the first change saves the list.</span></div>` : "")
        + bots.map((b) => `<div class="card" style="margin-bottom:14px"><h2>${esc(b)}</h2><div class="table-wrap"><table><thead><tr><th style="width:44%">KPI</th><th>This week</th><th>Target</th><th>Status</th><th></th></tr></thead><tbody>
          ${ks.filter((k) => k.bot === b).map((k) => `<tr><td>${esc(k.kpi)}</td><td>${esc(k.current) || '<span class="muted">—</span>'}</td><td>${esc(k.target)}</td><td>${k.status === "Approved" ? '<span class="badge good">Approved</span>' : '<span class="badge warn">Proposed</span>'}</td><td class="row-actions">${editBtn("agents", k.id)}</td></tr>`).join("")}
          </tbody></table></div></div>`).join("");
      wire(el, rerender);
    } },

    product: { title: "Product tracker", sub: "Everything decided to be done, and where it stands.", actions: () => addBtn("product", "Add item"), async render(el, rerender) {
      const ps = await col("product"), order = ["In progress", "Decided", "On staging", "Live", "Dropped"];
      el.innerHTML = `<div class="card"><div class="toolbar"><select id="pf"><option value="">All (${ps.length})</option>${order.map((s) => `<option>${s}</option>`).join("")}</select></div><div class="table-wrap" id="pt"></div></div>`;
      const draw = () => { const f = $("pf").value, rows = ps.filter((p) => !f || p.status === f).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || String(b.decided).localeCompare(String(a.decided)));
        $("pt").innerHTML = rows.length ? `<table><thead><tr><th>Item</th><th>Status</th><th>Owner</th><th>Decided</th><th>Notes</th><th></th></tr></thead><tbody>${rows.map((p) => `<tr><td><b>${esc(p.item)}</b></td><td>${statusBadge(p.status)}</td><td>${esc(p.owner)}</td><td>${dateLabel(p.decided)}</td><td class="muted pre">${esc(p.notes)}</td><td class="row-actions">${editBtn("product", p.id)}</td></tr>`).join("")}</tbody></table>` : empty("Nothing here yet.");
        wire($("pt"), rerender); };
      $("pf").onchange = draw; draw(); wire(el, rerender);
    } },

    developer: { title: "Developer", sub: "Notes, the staging site and storage.", actions: () => addBtn("devnotes", "Add note"), async render(el, rerender) {
      const [notes, me] = await Promise.all([col("devnotes"), api("me")]);
      const list = notes.slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      el.innerHTML = `<div class="grid two">
          <div class="card"><h2>Sites</h2><p class="hint">Changes go to staging first and reach the live site only on "push live".</p>
            <p><a class="btn btn-green btn-sm" href="${esc(me.staging_url)}" target="_blank" rel="noopener">Open staging</a> <a class="btn btn-ghost btn-sm" href="${esc(me.live_url)}" target="_blank" rel="noopener">Open live site</a></p>
            <p class="muted" style="font-size:.8rem;margin:0">Staging asks for a Vercel login.</p></div>
          <div class="card"><h2>Storage</h2><p class="hint">This site is using <b>${me.storage === "dynamodb" ? `Amazon DynamoDB (${esc(me.table)})` : "Vercel Blob"}</b>.</p>
            ${me.storage === "dynamodb" ? `<p style="font-size:.88rem;margin:0 0 10px">Copy articles, images, leads and records from Vercel Blob into DynamoDB. Safe to run again: anything already copied is skipped.</p>
            <button class="btn btn-primary btn-sm" id="copyBtn">Copy from Vercel Blob</button><div class="progress" hidden id="copyBar"><i></i></div><div class="muted" id="copyMsg" style="font-size:.82rem"></div>` : `<p class="muted" style="font-size:.85rem">DynamoDB isn't connected to this deployment.</p>`}</div>
        </div>
        <div class="card"><h2>Developer notes</h2><div class="table-wrap">${list.length ? `<table><thead><tr><th>Note</th><th>Link</th><th>By</th><th>Updated</th><th></th></tr></thead><tbody>
          ${list.map((n) => `<tr><td><b>${esc(n.title)}</b><div class="muted pre">${esc(n.body)}</div></td><td>${n.link ? `<a href="${esc(/^https?:\/\//.test(n.link) ? n.link : "#")}" target="_blank" rel="noopener">${esc(n.link)}</a>` : ""}</td><td class="muted">${esc(n.updated_by)}</td><td class="muted">${dateLabel(n.updated_at)}</td><td class="row-actions">${editBtn("devnotes", n.id)}</td></tr>`).join("")}</tbody></table>` : empty("No notes yet.")}</div></div>`;
      const btn = $("copyBtn");
      if (btn) btn.onclick = async () => {
        if (!confirm("Copy everything from Vercel Blob into DynamoDB now?")) return;
        btn.disabled = true; $("copyBar").hidden = false;
        let cursor = null, copied = 0, skipped = 0, failed = [], pages = 0;
        try {
          do { const r = await api("copy", { cursor }); copied += r.copied; skipped += r.skipped; failed = failed.concat(r.failed); cursor = r.next; pages++;
            $("copyBar").firstChild.style.width = Math.min(95, pages * 12) + "%"; $("copyMsg").textContent = `Copied ${copied}, already there ${skipped}${failed.length ? `, failed ${failed.length}` : ""}…`;
          } while (cursor);
          $("copyBar").firstChild.style.width = "100%";
          $("copyMsg").innerHTML = `Done. Copied ${copied}, already there ${skipped}.${failed.length ? `<br><b>Failed ${failed.length}:</b> ${esc(failed.slice(0, 5).join("; "))}` : ""}`;
          Object.keys(cache).forEach((k) => (cache[k] = null));
        } catch (x) { $("copyMsg").textContent = `Stopped: ${x.message}. Run it again to continue.`; } finally { btn.disabled = false; }
      };
      wire(el, rerender);
    } },

    account: { title: "Sign-in & security", sub: "Your authenticator app, passkeys, and setup links for teammates.", async render(el, rerender) {
      const me = await api("me"), how = { authenticator: "your authenticator app", passkey: "a passkey", code: "an emailed code" }[me.method] || "a code";
      const a = me.authenticator;
      el.innerHTML = `<div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Authenticator app</h2><p class="hint">Signed in as ${esc(me.email)} with ${how}. ${a ? `Set up ${dateLabel(a.created)}${a.last_used ? `, last used ${dateLabel(a.last_used)}` : ""}. It works on staging and the live site.` : "Not set up yet. Add it so you can sign in with a 6-digit code from Apple Passwords, Google Authenticator or Microsoft Authenticator."}</p></div>
        <span style="display:flex;gap:8px">${a ? '<button class="btn btn-ghost btn-sm" id="totpRm">Remove</button>' : ""}<button class="btn btn-primary btn-sm" id="totpSet">${a ? "Replace" : "Set up"}</button></span></div></div>
        <div class="card"><div class="card-head"><div><h2>Your passkeys</h2><p class="hint">Signed in as ${esc(me.email)} with ${me.method === "passkey" ? "a passkey" : "an emailed code"}. Passkeys work only on the site where they were added, so staging and the live site each need their own.</p></div>
        ${canPasskey() ? '<button class="btn btn-primary btn-sm" id="addPk">Add a passkey</button>' : ""}</div><div class="msg" id="pkMsg" hidden></div>
        ${me.passkeys.length ? `<table><thead><tr><th>Name</th><th>Added</th><th>Last used</th><th></th></tr></thead><tbody>${me.passkeys.map((p) => `<tr><td>${esc(p.name)} <span class="muted">${p.device === "multiDevice" ? "(synced)" : ""}</span></td><td>${dateLabel(p.created)}</td><td class="muted">${p.last_used ? dateLabel(p.last_used) : "Never"}</td><td class="row-actions"><button class="btn btn-ghost btn-sm" data-rm="${esc(p.id)}">Remove</button></td></tr>`).join("")}</tbody></table>`
        : empty("No passkeys yet. Add one so you can sign in without waiting for a code.")}</div>`;
      $("totpSet").onclick = async () => {
        let d; try { d = await api("totp-start", {}); } catch (x) { alert(x.message); return; }
        const bg = modal(`<h2>${a ? "Replace" : "Set up"} your authenticator</h2><div class="msg msg-err" hidden></div>${enrollHtml(d)}<div class="actions"><span></span><button class="btn btn-ghost" data-x>Cancel</button></div>`);
        bg.querySelector("[data-x]").onclick = () => bg.remove();
        const box = bg.querySelector(".msg");
        wireEnroll(bg, async (code) => { await api("totp-confirm", { code }); bg.remove(); rerender(); }, (m) => { box.textContent = m; box.hidden = !m; });
      };
      if ($("totpRm")) $("totpRm").onclick = async () => { if (!confirm("Remove your authenticator? You'll need a passkey or an emailed code to sign in.")) return; await api("totp-remove", {}); rerender(); };
      const btn = $("addPk");
      if (btn) btn.onclick = () => addPasskey().then(rerender).catch((x) => { const m = $("pkMsg"); m.className = "msg msg-err"; m.textContent = x.name === "NotAllowedError" ? "The passkey prompt was closed." : x.message; m.hidden = false; });
      el.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = async () => { if (!confirm("Remove this passkey?")) return; await api("passkey-remove", { id: b.dataset.rm }); rerender(); }));
      el.insertAdjacentHTML("beforeend", `<div class="card" style="margin-top:18px"><h2>Set up a teammate</h2>
        <p class="hint">Makes a one-time link for an @agentized.com address. Opening it lets them set up their authenticator app and signs them in. It works once and expires in 24 hours. Send it to them directly.</p>
        <form id="inviteForm" class="toolbar"><input id="inviteEmail" type="email" placeholder="name@agentized.com" required style="min-width:260px"><button class="btn btn-primary btn-sm">Make setup link</button></form>
        <div class="msg" id="inviteMsg" hidden></div></div>`);
      $("inviteForm").onsubmit = async (e) => {
        e.preventDefault(); const m = $("inviteMsg");
        try {
          const r = await api("setup-link", { email: $("inviteEmail").value });
          m.className = "msg msg-ok"; m.hidden = false;
          m.innerHTML = `Setup link for <b>${esc(r.email)}</b> (expires ${dateLabel(r.expires)}):<br><input readonly value="${esc(r.url)}" style="width:100%;margin:8px 0;padding:6px 8px;font-size:.8rem"><button type="button" class="btn btn-ghost btn-sm" id="copyLink">Copy link</button>`;
          $("copyLink").onclick = () => navigator.clipboard.writeText(r.url).then(() => ($("copyLink").textContent = "Copied"));
        } catch (x) { m.className = "msg msg-err"; m.textContent = x.message; m.hidden = false; }
      };
    } },
  };

  async function addPasskey() {
    const name = (prompt("Name this passkey (for example: Cole's laptop)", "") || "Passkey").slice(0, 60);
    const { options, challenge_id } = await api("passkey-register-options", {});
    const response = await passkeyCreate(options);
    await api("passkey-register-verify", { challenge_id, response, name });
  }

  const tile = (label, value, note) => `<div class="card tile"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="note">${esc(note || "")}</div></div>`;
  function statusBadge(s) { const c = { "In delivery": "good", "On retainer": "good", Live: "good", "In progress": "warn", "On staging": "warn", Left: "bad", Dropped: "bad" }[s] || ""; return `<span class="badge ${c}">${esc(s)}</span>`; }
  function leadTable(rows) {
    return rows.length ? `<table><thead><tr><th>Date</th><th>Source</th><th>Name</th><th>Email</th><th>Detail</th></tr></thead><tbody>${rows.map((l) => `<tr><td style="white-space:nowrap">${dateLabel(l.at)}</td><td><span class="badge">${esc(l.source)}</span></td><td>${esc(l.name)}</td><td>${l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : ""}</td><td class="muted">${esc(l.detail)}</td></tr>`).join("")}</tbody></table>` : empty("No leads yet.");
  }
  const notConnected = (items) => `<div class="grid two">${items.map(([h, p]) => `<div class="card"><div class="card-head"><h2>${esc(h)}</h2><span class="badge warn">Not connected</span></div><p style="margin:0;color:var(--soft);font-size:.92rem">${esc(p)}</p></div>`).join("")}</div>`;

  // ---------- navigation ----------
  const NAV = [["OVERVIEW", ["overview"]], ["SALES", ["leads", "customers", "outreach"]], ["MONEY", ["money"]], ["MARKETING", ["articles", "social", "website"]],
    ["OPERATIONS", ["meetings", "agents"]], ["BUILD", ["product", "developer"]], ["ACCOUNT", ["account"]]];
  function drawNav(current) {
    $("nav").innerHTML = NAV.map(([g, ids]) => `<div class="nav-group">${g}</div>` + ids.map((id) => `<a href="#${id}" class="${id === current ? "on" : ""}">${esc(PAGES[id].title)}${["social", "website"].includes(id) ? '<span class="pill">soon</span>' : ""}</a>`).join("")).join("");
  }
  async function route() {
    const id = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : "overview", page = PAGES[id];
    drawNav(id); $("side").classList.remove("open");
    $("pageTitle").textContent = page.title; $("pageSub").textContent = page.sub || "";
    $("pageActions").innerHTML = page.actions ? page.actions() : "";
    const rerender = () => route();
    $("pageActions").querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => editForm(b.dataset.add, null, rerender)));
    const el = $("content"); el.innerHTML = `<div class="muted">Loading…</div>`;
    try { await page.render(el, rerender); labelCells(el); } catch (x) { if (x.message !== "Sign in first.") el.innerHTML = `<div class="msg msg-err">${esc(x.message)}</div>`; }
  }
  // Copy each column heading onto its cells so phone layouts can show "Label  value" per row.
  function labelCells(root) {
    root.querySelectorAll("table").forEach((t) => {
      const heads = [...t.querySelectorAll("thead th")].map((th) => th.textContent.trim());
      if (heads.length) t.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (heads[i]) td.dataset.label = heads[i]; }));
    });
  }
  new MutationObserver(() => labelCells($("content"))).observe($("content"), { childList: true, subtree: true });
  // Phone menu: a dimmed backdrop; tapping it closes the menu.
  const scrim = document.createElement("div"); scrim.className = "scrim"; scrim.hidden = true; document.body.appendChild(scrim);
  scrim.onclick = () => $("side").classList.remove("open");
  new MutationObserver(() => (scrim.hidden = !$("side").classList.contains("open"))).observe($("side"), { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("hashchange", () => { const t = (location.hash.match(/^#setup=([A-Za-z0-9_-]+)$/) || [])[1]; if (t) showSetup(t); else route(); });

  async function boot() {
    try {
      const me = await api("me");
      schema = (await api("schema")).collections;
      $("signin").hidden = true; $("app").hidden = false;
      $("who").textContent = me.email;
      route();
      if (!me.authenticator && !me.passkeys.length && !sessionStorage.getItem("totpAsked")) { sessionStorage.setItem("totpAsked", "1"); location.hash = "#account"; }
    } catch (x) { if (x.message !== "Sign in first.") showSignin(); }
  }
  const setupToken = (location.hash.match(/^#setup=([A-Za-z0-9_-]+)$/) || [])[1];
  if (setupToken) showSetup(setupToken); else boot();
})();
