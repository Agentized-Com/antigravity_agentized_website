// Agentized admin dashboard (front end). Talks to /api/admin/<op>; see api/admin.js.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  // ---------- Agent keys: let an AI agent use the MCP tools as you (Sign-in & security), or everyone's (MCP monitor) ----------
  async function agentKeysCard(box, everyone) {
    let keys = [];
    try { keys = (await api(`agent-keys${everyone ? "?all=1" : ""}`)).keys; } catch (x) { box.innerHTML = `<div class="msg msg-err">${esc(x.message)}</div>`; return; }
    box.innerHTML = `<div class="card-head"><div><h2>${everyone ? "Everyone's agent keys" : "Agent keys"}</h2><p class="hint" style="margin:0">${everyone
        ? "Keys people made so an AI agent can use the MCP tools as them. Removing one stops it at once."
        : "Give an AI agent (Claude, ChatGPT, your own script) a key so it can use the MCP tools as you, for example to add to the Product tracker. It can do exactly what your role allows, nothing more, and everything it does shows as you in the master log."}</p></div>
      ${everyone ? "" : '<button class="btn btn-primary btn-sm" id="akNew">Make a key</button>'}</div>
      ${keys.length ? `<table><thead><tr>${everyone ? "<th>Whose</th>" : ""}<th>Name</th><th>Made</th><th>Last used</th><th></th></tr></thead><tbody>${keys.map((k) => `<tr>${everyone ? `<td>${who(k.owner)}</td>` : ""}<td><b>${esc(k.name)}</b>${k.read_only ? ' <span class="badge">Read only</span>' : ""}${k.expires_at ? (Date.parse(k.expires_at) <= Date.now() ? ' <span class="badge bad">Expired</span>' : ` <span class="badge">Expires ${dateLabel(k.expires_at)}</span>`) : ""}</td><td>${dateLabel(k.created_at)}</td>
        <td class="muted">${k.last_used ? `${dateLabel(k.last_used)}${k.last_tool ? `<span class="sub2"><code>${esc(k.last_tool)}</code></span>` : ""}` : "Never"}</td><td class="row-actions"><button class="btn btn-ghost btn-sm" data-akrm="${esc(k.id)}">Remove</button></td></tr>`).join("")}</tbody></table>`
        : empty(everyone ? "Nobody has made an agent key yet." : "No keys yet.")}`;
    box.querySelectorAll("[data-akrm]").forEach((b) => (b.onclick = async () => {
      if (!confirm("Remove this key? Any agent using it stops working at once.")) return;
      try { await api("agent-key-remove", { id: b.dataset.akrm }); agentKeysCard(box, everyone); } catch (x) { alert(x.message); }
    }));
    if ($("akNew")) $("akNew").onclick = () => {
      const bg = modal(`<h2>Make an agent key</h2><div class="msg msg-err" hidden></div><form><label class="field"><span>Name it after where you'll use it</span><input name="name" maxlength="60" required placeholder="Claude on my laptop"></label>
        <label class="field"><span>Stops working after</span><select name="expires"><option value="7">7 days</option><option value="30">30 days</option><option value="90" selected>90 days</option><option value="365">1 year</option><option value="">Never (until you remove it)</option></select></label>
        <label style="display:flex;gap:8px;align-items:flex-start;margin:4px 0 12px"><input type="checkbox" name="ro" style="margin-top:3px"><span><b>Read only</b><br><span class="muted">The agent can look at what you can see, but can't add, change or submit anything.</span></span></label>
        <div class="actions"><span></span><span style="display:flex;gap:8px"><button type="button" class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary">Make key</button></span></div></form>`);
      const f = bg.querySelector("form"), err = bg.querySelector(".msg-err");
      bg.querySelector("[data-x]").onclick = () => bg.remove();
      f.onsubmit = async (e) => {
        e.preventDefault(); err.hidden = true;
        try {
          const r = await api("agent-key-create", { name: f.elements.namedItem("name").value, expires_days: f.elements.namedItem("expires").value ? Number(f.elements.namedItem("expires").value) : null, read_only: f.elements.namedItem("ro").checked });
          bg.querySelector(".modal").innerHTML = `<h2>Your new key</h2><p>Copy it now. It won't be shown again.</p>
            <div class="ak-key"><code id="akVal">${esc(r.key)}</code><button type="button" class="btn btn-ghost btn-sm" id="akCopy">Copy</button></div>
            <p class="hint" style="margin-top:14px">Give it to your agent with the Agentized MCP server (<code>https://www.agentized.com/api/mcp</code>). The agent sends it as <code>account_key</code>, or as an <code>Authorization: Bearer</code> header. Treat it like a password.</p>
            <div class="actions"><span></span><button class="btn btn-primary" data-x>Done</button></div>`;
          bg.querySelector("#akCopy").onclick = (ev) => navigator.clipboard.writeText(r.key).then(() => (ev.target.textContent = "Copied"));
          bg.querySelector("[data-x]").onclick = () => { bg.remove(); agentKeysCard(box, everyone); };
        } catch (x) { err.textContent = x.message; err.hidden = false; }
      };
    };
  }

  // ---------- password fields: a show/hide eye on each, and a live checklist of the rules for new passwords ----------
  const EYE = (shown) => `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10z"/><circle cx="10" cy="10" r="2.6"/>${shown ? "" : '<path d="M3 17L17 3"/>'}</svg>`;
  function addEyes(root) {
    root.querySelectorAll('input[type="password"]:not([data-eye])').forEach((inp) => {
      inp.dataset.eye = "1";
      const w = document.createElement("span"); w.className = "pw-wrap"; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      const b = document.createElement("button"); b.type = "button"; b.className = "pw-eye"; b.tabIndex = 0;
      const set = (shown) => { inp.type = shown ? "text" : "password"; b.innerHTML = EYE(shown); b.setAttribute("aria-label", shown ? "Hide password" : "Show password"); b.setAttribute("aria-pressed", String(shown)); b.title = shown ? "Hide password" : "Show password"; };
      b.onclick = () => { set(inp.type === "password"); inp.focus(); }; set(false); w.appendChild(b);
    });
  }
  // The same rules the server checks (lib/admin.js checkNewPassword). Returns ok() for the form's submit.
  function pwChecklist(p1, p2, email, min = 10) {
    const local = String(email || "").split("@")[0].toLowerCase(), ul = document.createElement("ul"); ul.className = "pw-rules";
    const rules = [
      [`At least ${min} characters`, (v) => v.length >= min && v.length <= 200],
      ["Doesn't include your email name", (v) => !!v && (local.length < 3 || !v.toLowerCase().includes(local))],
      ["Not an easy pattern like 1234567890, password or one letter repeated", (v) => !!v && !/^(.)\1+$/.test(v) && !/^(?:0123456789|1234567890|password|qwertyuiop)/i.test(v)],
      ["Both passwords match", (v) => !!v && v === p2.value],
    ];
    const draw = () => { const v = p1.value; ul.innerHTML = rules.map(([t, f]) => { const ok = f(v); return `<li class="${ok ? "ok" : ""}"><span aria-hidden="true">${ok ? "✓" : "○"}</span>${esc(t)}<span class="sr-only">${ok ? " (done)" : " (not yet)"}</span></li>`; }).join("") + (p1.value.length > 200 ? '<li class="bad"><span aria-hidden="true">×</span>200 characters at most</li>' : ""); };
    (p2.closest(".pw-wrap") || p2).after(ul); p1.addEventListener("input", draw); p2.addEventListener("input", draw); draw();
    return () => rules.every(([, f]) => f(p1.value));
  }

  // Light / dark mode: remembered on this device so the page doesn't flash, and saved on your profile.
  document.documentElement.dataset.theme = localStorage.getItem("theme") === "dark" ? "dark" : "light";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => (n == null || n === "" ? "" : Math.abs(n) < 100 && !Number.isInteger(Number(n)) ? "$" + Number(n).toFixed(2) : "$" + Math.round(Number(n)).toLocaleString("en-US"));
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
    // Signed out while using the dashboard: back to sign-in. (On the sign-in and setup screens a 401 is just a wrong code.)
    if (res.status === 401 && !$("app").hidden) { showSignin(); throw new Error("Sign in first."); }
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
  // Safari (iPhone, iPad, Mac) only opens the passkey prompt straight from a tap; waiting on the server first cancels it.
  // So the options are fetched as soon as the button shows, and the tap uses them right away. A challenge lasts
  // 5 minutes, so options older than 4 are fetched again (rare; Safari may then need a second tap).
  function prefetched(load) {
    let p, at = 0;
    const fresh = () => { at = Date.now(); p = load(); p.catch(() => {}); };
    fresh();
    return { take() { if (Date.now() - at > 240e3) fresh(); const out = p; fresh(); return out; } };
  }
  const hasFaceId = async () => { try { return canPasskey() && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };

  // ---------- sign-in ----------
  // Password first, then always a passkey (Windows Hello, Face ID, Touch ID). No passkey on this site: the
  // authenticator code, then an emailed code. "Try another way" lists every way this account has.
  let signinEmail = "", opts = {}, pwDone = false;
  const STEPS = ["stepEmail", "stepPassword", "stepOther", "stepPasskey", "stepTotp", "stepNone", "stepEnroll", "stepCode"];
  function step(name) { STEPS.forEach((s) => ($(s).hidden = s !== name)); document.querySelectorAll(".ident-email").forEach((e) => (e.textContent = signinEmail)); }
  function err(id, m) { $(id).textContent = m || ""; $(id).hidden = !m; }
  function showSignin() { $("app").hidden = true; $("signin").hidden = false; step("stepEmail"); setTimeout(() => $("email").focus(), 50); }
  async function sendCode() {
    err("errCode"); await api("code", { email: signinEmail });
    $("codeTo").textContent = signinEmail; step("stepCode"); $("code").value = ""; $("code").focus();
  }
  const showPassword = () => { step("stepPassword"); err("errPassword"); $("pwUser").value = signinEmail; $("password").value = ""; setTimeout(() => $("password").focus(), 50); };
  let loginOpts = null;
  const showPasskey = () => { step("stepPasskey"); err("errPasskey"); $("pkTitle").textContent = pwDone ? "Confirm it's you" : "Use your passkey";
    loginOpts = prefetched(() => api("passkey-login-options", { email: signinEmail })); };
  const showTotp = () => { step("stepTotp"); err("errTotp"); $("totp").value = ""; setTimeout(() => $("totp").focus(), 50); };
  function showOther() {
    step("stepOther"); err("errOther");
    const ways = [
      opts.password && !pwDone && ["pw", "Use my password", "Then confirm with your passkey."],
      opts.passkey && canPasskey() && ["pk", "Use a passkey", "Windows Hello, Face ID, Touch ID or a security key."],
      ["code", "Email me a code", `Sent to ${signinEmail}.`],
    ].filter(Boolean);
    $("ways").innerHTML = ways.map(([k, t, d]) => `<button type="button" class="way" data-way="${k}"><b>${esc(t)}</b><span>${esc(d)}</span></button>`).join("");
    $("ways").querySelectorAll("[data-way]").forEach((b) => (b.onclick = () => {
      const k = b.dataset.way;
      if (k === "pw") showPassword(); else if (k === "pk") showPasskey(); else if (k === "totp") showTotp();
      else sendCode().catch((x) => err("errOther", x.message));
    }));
  }
  document.querySelectorAll(".js-other").forEach((b) => b.addEventListener("click", showOther));
  $("formEmail").addEventListener("submit", async (e) => {
    e.preventDefault(); err("errEmail");
    const btn = e.submitter; btn.disabled = true;
    try {
      signinEmail = $("email").value.trim().toLowerCase(); pwDone = false;
      opts = await api("start", { email: signinEmail });
      if (opts.password) showPassword();
      else if (opts.passkey && canPasskey()) showPasskey();
      else if (opts.self_setup) { const { token } = await api("self-setup-begin", { email: signinEmail }); location.hash = `#setup=${token}`; }
      else { step("stepNone"); err("errNone"); }
    } catch (x) { err("errEmail", x.message); } finally { btn.disabled = false; }
  });
  addEyes($("formPassword"));
  $("formPassword").addEventListener("submit", async (e) => {
    e.preventDefault(); err("errPassword"); const btn = e.submitter; btn.disabled = true;
    try {
      const n = await api("password-login", { email: signinEmail, password: $("password").value });
      pwDone = true;
      if (n.passkey && canPasskey()) showPasskey(); else await sendCode();
    } catch (x) { err("errPassword", x.message); $("password").select(); } finally { btn.disabled = false; }
  });
  $("usePasskey").addEventListener("click", async () => {
    err("errPasskey");
    try {
      const { options, challenge_id } = await (loginOpts || prefetched(() => api("passkey-login-options", { email: signinEmail }))).take();
      const response = await passkeyGet(options);
      await api("passkey-login-verify", { challenge_id, response });
      // Signed in with a passkey from another device (the QR code): offer to add one on this device.
      if (response.authenticatorAttachment === "cross-platform") offerDevicePasskey(); else boot();
    } catch (x) {
      if (x.name !== "NotAllowedError") return err("errPasskey", x.message);
      err("errPasskey", "No passkey on this device yet? Get an emailed code instead. After you sign in, you can add Windows Hello, Face ID or Touch ID here.");
      if (!$("pkCode")) { $("errPasskey").insertAdjacentHTML("afterend", '<p class="signin-links"><button class="link" id="pkCode" type="button">Email me a code</button></p>'); $("pkCode").onclick = () => sendCode().catch((y) => err("errPasskey", y.message)); }
    }
  });
  $("formTotp").addEventListener("submit", async (e) => {
    e.preventDefault(); err("errTotp"); const btn = e.submitter; btn.disabled = true;
    try { await api("totp-login", { email: signinEmail, code: $("totp").value }); offerDevicePasskey(); }
    catch (x) { err("errTotp", x.message); $("totp").select(); } finally { btn.disabled = false; }
  });

  // ---------- setup from a one-time link: /admin#setup=<token> ----------
  // In order: 1) a code emailed to the address, 2) a password, 3) a passkey (or the authenticator app), 4) a short welcome.
  function enrollHtml(d, left = "") {
    const key = d.secret.replace(/(.{4})/g, "$1 ").trim();
    return `<ol class="enroll-steps"><li>Open your authenticator app: Apple Passwords, Google Authenticator, Microsoft Authenticator or 1Password.</li>
      <li>Scan this code${"ontouchstart" in window ? ", or tap the button if the app is on this phone" : ""}.</li><li>Type the 6-digit code it shows.</li></ol>
      <div class="enroll-qr">${d.qr_svg}</div>
      <a class="btn btn-green btn-sm enroll-open" href="${esc(d.otpauth)}">Open in authenticator app</a>
      <p class="enroll-small">Can't scan? Add it by hand with this setup key (time-based):</p><div class="enroll-key">${esc(key)}</div>
      <form class="enroll-form"><input class="line-input code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}" placeholder="Code" aria-label="Code" required>
      <div class="signin-actions${left ? " split" : ""}">${left}<button class="btn btn-primary" type="submit">Verify</button></div></form>`;
  }
  function wireEnroll(root, finish, showErr) {
    const f = root.querySelector(".enroll-form"), input = f.querySelector("input");
    f.onsubmit = async (e) => {
      e.preventDefault(); showErr(""); const b = f.querySelector("button[type=submit]"); b.disabled = true;
      try { await finish(input.value); } catch (x) { showErr(x.message); input.select(); } finally { b.disabled = false; }
    };
    setTimeout(() => input.focus(), 50);
  }
  function setupScreen(n, title, html) {
    $("app").hidden = true; $("signin").hidden = false; step("stepEnroll"); err("errEnroll");
    $("enrollStep").textContent = n ? `Step ${n} of 3` : ""; $("enrollTitle").textContent = title; $("enrollBody").innerHTML = html;
  }
  const done = () => { history.replaceState(null, "", "/admin#welcome"); boot(); };
  async function showSetup(token) {
    let info;
    try { info = await api("setup-info", { token }); } catch (x) { setupScreen(0, "Set up sign-in", ""); err("errEnroll", x.message); return; }
    signinEmail = info.email;
    if (!info.verified) return setupCode(token, info);
    if (!info.password) return setupPassword(token, info);
    return setupKey(token, info);
  }
  async function setupCode(token, info) {
    setupScreen(1, "Check your email", `<p class="signin-note">We emailed a 6-digit code to <b>${esc(info.email)}</b>. Enter it to confirm the address is yours. It expires in 10 minutes.</p>
      <form id="suCode"><input class="line-input code-input" id="suCodeIn" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}" placeholder="Code" aria-label="Code" required>
      <p class="signin-links"><button class="link" id="suResend" type="button">Send a new code</button></p>
      <div class="signin-actions"><button class="btn btn-primary" type="submit">Next</button></div></form>`);
    const send = () => api("setup-code", { token }).then(() => sessionStorage.setItem(`setupSent:${token}`, "1"), (x) => err("errEnroll", x.message));
    if (!sessionStorage.getItem(`setupSent:${token}`)) send();
    $("suResend").onclick = () => { err("errEnroll"); send(); };
    $("suCode").onsubmit = async (e) => {
      e.preventDefault(); err("errEnroll"); const b = e.submitter; b.disabled = true;
      try { await api("setup-code-verify", { token, code: $("suCodeIn").value }); showSetup(token); } catch (x) { err("errEnroll", x.message); $("suCodeIn").select(); } finally { b.disabled = false; }
    };
    setTimeout(() => $("suCodeIn").focus(), 50);
  }
  function setupPassword(token, info) {
    setupScreen(2, "Create a password", `<p class="signin-note">At least ${info.min_password} characters. When you sign in you'll type it first, then confirm with your passkey.</p>
      <form id="suPw"><input type="email" class="sr-only" autocomplete="username" value="${esc(info.email)}" tabindex="-1" aria-hidden="true">
      <input class="line-input" type="password" id="suPw1" autocomplete="new-password" placeholder="New password" aria-label="New password" minlength="${info.min_password}" required>
      <input class="line-input" type="password" id="suPw2" autocomplete="new-password" placeholder="Type it again" aria-label="Type the password again" required>
      <div class="signin-actions"><button class="btn btn-primary" type="submit">Next</button></div></form>`);
    addEyes($("suPw")); const rulesOk = pwChecklist($("suPw1"), $("suPw2"), info.email, info.min_password);
    $("suPw").onsubmit = async (e) => {
      e.preventDefault(); err("errEnroll");
      if (!rulesOk()) { err("errEnroll", "Your password doesn't meet every rule in the list yet."); return; }
      const b = e.submitter; b.disabled = true;
      try { await api("setup-password", { token, password: $("suPw1").value }); showSetup(token); } catch (x) { err("errEnroll", x.message); } finally { b.disabled = false; }
    };
    setTimeout(() => $("suPw1").focus(), 50);
  }
  async function setupKey(token, info) {
    if (canPasskey()) {
      setupScreen(3, "Add a passkey", `<p class="signin-note">Use Windows Hello, Face ID, Touch ID or a security key on this device. After your password, this is how you confirm it's you.</p>
        <div class="signin-actions split"><button class="pk-link" type="button" id="suApp">Skip: I'll use emailed codes</button><button class="btn btn-primary" type="button" id="suPk">Add passkey</button></div>`);
      $("suApp").onclick = async () => { try { await api("setup-finish-nokey", { token }); done(); } catch (x) { err("errEnroll", x.message); } };
      const setupOpts = prefetched(() => api("setup-options", { token }));
      $("suPk").onclick = async () => {
        err("errEnroll"); $("suPk").disabled = true;
        try {
          const { options, challenge_id } = await setupOpts.take();
          const response = await passkeyCreate(options);
          await api("setup-verify", { token, challenge_id, response, name: deviceName() });
          done();
        } catch (x) { err("errEnroll", x.name === "NotAllowedError" ? "The passkey prompt was closed. Try again." : x.message); }
        finally { $("suPk").disabled = false; }
      };
      return;
    }
    setupScreen(3, "Finish setup", `<p class="signin-note">This browser can't make passkeys. You'll sign in with your password and an emailed code. To use Windows Hello, Face ID or Touch ID, add a passkey later in My profile from a device that has it.</p>
      <div class="signin-actions"><button class="btn btn-primary" type="button" id="suDone">Finish</button></div>`);
    $("suDone").onclick = async () => { try { await api("setup-finish-nokey", { token }); done(); } catch (x) { err("errEnroll", x.message); } };
  }
  function deviceName() {
    const u = navigator.userAgent;
    return /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Passkey";
  }
  // After signing in on a device without its own passkey: offer Face ID, Touch ID or Windows Hello here.
  // "Not now" is remembered on this device.
  async function offerDevicePasskey() {
    if (localStorage.getItem("agz-pk-offer") === "no" || !(await hasFaceId())) return boot();
    const name = deviceName(), what = /iPhone|iPad|Mac/.test(name) ? "Face ID or Touch ID" : name === "Windows" ? "Windows Hello" : "your fingerprint or face";
    setupScreen(0, `Add a passkey for this ${name === "Passkey" ? "device" : name}`, `<p class="signin-note">Next time, sign in here with ${what} instead of a code or another device.</p>
      <div class="signin-actions split"><button class="pk-link" type="button" id="pkNo">Not now</button><button class="btn btn-primary" type="button" id="pkYes">Add passkey</button></div>`);
    const regOpts = prefetched(() => api("passkey-register-options", {}));
    $("pkNo").onclick = () => { localStorage.setItem("agz-pk-offer", "no"); boot(); };
    $("pkYes").onclick = async () => {
      err("errEnroll"); $("pkYes").disabled = true;
      try {
        const { options, challenge_id } = await regOpts.take();
        const response = await passkeyCreate(options);
        await api("passkey-register-verify", { challenge_id, response, name });
        boot();
      } catch (x) { err("errEnroll", x.name === "NotAllowedError" ? "The passkey prompt was closed. Try again, or pick Not now." : x.name === "InvalidStateError" ? "This device already has a passkey for your account." : x.message); }
      finally { $("pkYes").disabled = false; }
    };
  }
  $("resend").addEventListener("click", () => sendCode().catch((x) => err("errCode", x.message)));
  document.querySelectorAll(".js-back").forEach((b) => b.addEventListener("click", () => { step("stepEmail"); $("email").focus(); }));
  $("formCode").addEventListener("submit", async (e) => {
    e.preventDefault(); err("errCode");
    const btn = e.submitter; btn.disabled = true;
    try { await api("verify", { email: signinEmail, code: $("code").value }); offerDevicePasskey(); }
    catch (x) { err("errCode", x.message); } finally { btn.disabled = false; }
  });
  $("signout").addEventListener("click", async () => { await api("signout", {}).catch(() => {}); showSignin(); });
  $("menuBtn").addEventListener("click", () => $("side").classList.toggle("open"));
  function closeMe() { $("meMenu").hidden = true; $("meBtn").setAttribute("aria-expanded", "false"); }
  $("meBtn").addEventListener("click", (e) => { e.stopPropagation(); const open = $("meMenu").hidden; $("meMenu").hidden = !open; $("meBtn").setAttribute("aria-expanded", String(open)); });
  document.addEventListener("click", (e) => { if (!e.target.closest("#meMenu")) closeMe(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMe(); });

  // ---------- who's who and what they may do ----------
  // PERMS comes from the server (lib/permissions.js). The server checks every request too; this only hides what won't work.
  let PERMS = new Set(), PEOPLE = {};
  const can = (p) => PERMS.has(p);
  async function loadPeople() { try { PEOPLE = Object.fromEntries((await api("profiles")).profiles.map((p) => [p.email, p])); } catch { PEOPLE = {}; } }
  const nameOf = (email) => (PEOPLE[email] && PEOPLE[email].name) || (email ? String(email).split("@")[0] : "");
  function initialsOf(email) {
    const parts = ((PEOPLE[email] && PEOPLE[email].name) || "").trim().split(/\s+/).filter(Boolean);
    return (parts.length >= 2 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] || email || "?").slice(0, 2)).toUpperCase();
  }
  function avatar(email, size = 24) {
    const p = PEOPLE[email], st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px`;
    return p && p.photo ? `<img class="av" src="${esc(p.photo)}" alt="" style="${st}">` : `<span class="av" style="${st}">${esc(initialsOf(email))}</span>`;
  }
  const who = (email) => (email ? `<span class="who">${avatar(email)}<span>${esc(nameOf(email))}</span></span>` : '<span class="muted">—</span>');
  // "Added by" for a saved record, with the last editor underneath when it's someone else.
  function whoCell(item) {
    const a = item.created_by || item.updated_by;
    if (!a) return '<span class="muted">—</span>';
    const other = item.updated_by && item.updated_by !== a;
    const t = `Added by ${nameOf(a)}${item.created_at ? ` on ${dateLabel(item.created_at)}` : ""}${other ? ` · last edited by ${nameOf(item.updated_by)}${item.updated_at ? ` on ${dateLabel(item.updated_at)}` : ""}` : ""}`;
    return `<span title="${esc(t)}">${who(a)}${other ? `<span class="muted edited">edited by ${esc(nameOf(item.updated_by))}</span>` : ""}</span>`;
  }
  function byLine(item) {
    const a = item.created_by || item.updated_by;
    if (!a) return "";
    return `<p class="by">Added by ${who(a)}${item.created_at ? ` on ${dateLabel(item.created_at)}` : ""}${item.updated_by && item.updated_at && (item.updated_by !== a || item.updated_at !== item.created_at) ? ` · Last edited by ${who(item.updated_by)} on ${dateLabel(item.updated_at)}` : ""}</p>`;
  }
  // Square-crops a picked image to 192px and returns a JPEG data URL (small enough to store with the profile).
  // Snapshots: at most 1600px wide, as JPEG (PNG kept as PNG when small, so screenshots of text stay sharp).
  function readImage(file, max = 1600) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / img.width), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
        const png = file.type === "image/png" ? c.toDataURL("image/png") : null;
        res(png && png.length < 1.5e6 ? png : c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => rej(new Error("That file isn't a picture this browser can open."));
      img.src = URL.createObjectURL(file);
    });
  }
  const imgCache = {};
  const itemImg = (name, item, field) => {
    const k = `${name}|${item.id}|${field}|${item[field]?.at}`;
    return imgCache[k] || (imgCache[k] = api(`item-image?col=${name}&id=${encodeURIComponent(item.id)}&field=${field}`).then((r) => r.data_url).catch(() => null));
  };
  function readPhoto(file) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const S = 192, c = document.createElement("canvas"); c.width = c.height = S;
        const k = Math.max(S / img.width, S / img.height), w = img.width * k, h = img.height * k;
        c.getContext("2d").drawImage(img, (S - w) / 2, (S - h) / 2, w, h); URL.revokeObjectURL(img.src);
        res(c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => rej(new Error("That file isn't a picture this browser can open."));
      img.src = URL.createObjectURL(file);
    });
  }
  let MY_EMAIL = "", MY_ROLE = "";
  function drawMe(me) {
    MY_EMAIL = me.email; MY_ROLE = me.role ? me.role.id : "";
    $("meBtn").innerHTML = avatar(me.email, 32);
    $("who").innerHTML = `${avatar(me.email, 40)}<span><b>${esc(nameOf(me.email))}</b><span class="muted">${esc(me.email)}</span>${me.role ? `<span class="muted">${esc(me.role.name)}</span>` : ""}</span>`;
  }

  // ---------- data cache ----------
  const cache = {};
  async function col(name, fresh) { if (fresh || !cache[name]) cache[name] = (await api("list", { col: name }, "GET")).items; return cache[name]; }
  async function leadsData(fresh) { if (fresh || !cache._leads) cache._leads = (await api("leads")).leads; return cache._leads; }
  async function articlesData() { if (!cache._articles) cache._articles = (await api("articles")).articles; return cache._articles; }

  // ---------- charts (SVG bars, hover tooltips) ----------
  const tip = $("tip");
  // Line chart: 2px lines with point markers; hovering a column shows a guide line and every series' value.
  // Horizontal bars, longest first: a label and value over a thin bar. Hover shows the full numbers.
  function barList(rows, { fmt = (v) => v.toLocaleString("en-US") } = {}) {
    const max = Math.max(1, ...rows.map((r) => r.value));
    return `<div class="hbars">${rows.map((r) => `<div class="hbar" data-tip="${esc(r.tip || `${r.label}: ${fmt(r.value)}`)}">
      <div class="hbar-top">${r.href ? `<a href="${esc(r.href)}" target="_blank" rel="noopener">${esc(r.label)}</a>` : `<span>${esc(r.label)}</span>`}<b>${fmt(r.value)}</b></div>
      <div class="hbar-track"><i style="width:${Math.max(1.5, (r.value / max) * 100).toFixed(1)}%"></i></div></div>`).join("")}</div>`;
  }
  // Articles page, right side: views of article pages over the chosen range, and the 5 most-read (Vercel Web Analytics).
  // Calendar date picker. Click a day (or a month or year) for just that; right-click one, then right-click another, for
  // a range. Saved per key in localStorage as { from, to (exclusive), unit }.
  function calGet(key) { try { const v = JSON.parse(localStorage.getItem(`agz-cal-${key}`) || "null"); return v && v.from < v.to ? v : null; } catch { return null; } }
  function calLabel(v) {
    const F = { day: { month: "short", day: "numeric", year: "numeric" }, month: { month: "short", year: "numeric" }, year: { year: "numeric" } }[v.unit || "day"];
    const a = new Date(v.from).toLocaleDateString("en-US", F), b = new Date(v.to - 1).toLocaleDateString("en-US", F);
    return a === b ? a : `${a} – ${b}`;
  }
  const CAL_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  function calButton(key) {
    const v = calGet(key);
    return `<span class="calw" data-cal="${key}"><button type="button" class="btn btn-ghost btn-sm cal-btn" aria-haspopup="dialog">${CAL_ICON}<span>${esc(v ? calLabel(v) : "All time")}</span></button></span>`;
  }
  function bindCal(key, onChange) {
    const w = document.querySelector(`[data-cal="${key}"]`); if (!w) return;
    const btn = w.querySelector(".cal-btn"), v0 = calGet(key);
    let pop = null, view = v0?.unit || "day", cur = new Date(v0 ? v0.from : Date.now()), anchor = null, hover = null;
    const outside = (e) => { if (!w.contains(e.target)) close(); }, onKey = (e) => { if (e.key === "Escape") close(); };
    function close() { if (pop) pop.remove(); pop = null; anchor = hover = null; document.removeEventListener("mousedown", outside, true); document.removeEventListener("keydown", onKey); }
    const apply = (v) => {
      if (v) localStorage.setItem(`agz-cal-${key}`, JSON.stringify(v)); else localStorage.removeItem(`agz-cal-${key}`);
      close(); onChange(v);
    };
    const cells = () => {
      const y = cur.getFullYear(), m = cur.getMonth(), out = [];
      if (view === "day") {
        const lead = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
        for (let i = 0; i < lead; i++) out.push(null);
        for (let d = 1; d <= n; d++) out.push({ s: new Date(y, m, d).getTime(), e: new Date(y, m, d + 1).getTime(), t: d });
        return { title: cur.toLocaleDateString("en-US", { month: "long", year: "numeric" }), out };
      }
      if (view === "month") {
        for (let i = 0; i < 12; i++) out.push({ s: new Date(y, i, 1).getTime(), e: new Date(y, i + 1, 1).getTime(), t: new Date(y, i, 1).toLocaleDateString("en-US", { month: "short" }) });
        return { title: String(y), out };
      }
      const y0 = y - (y % 12);
      for (let i = 0; i < 12; i++) out.push({ s: new Date(y0 + i, 0, 1).getTime(), e: new Date(y0 + i + 1, 0, 1).getTime(), t: y0 + i });
      return { title: `${y0}–${y0 + 11}`, out };
    };
    const draw = () => {
      const { title, out } = cells(), sel = anchor ? { from: Math.min(anchor.s, (hover || anchor).s), to: Math.max(anchor.e, (hover || anchor).e) } : calGet(key);
      const today = Date.now();
      pop.innerHTML = `<div class="cal-views">${[["day", "Days"], ["month", "Months"], ["year", "Years"]].map(([k, l]) => `<button type="button" data-cv="${k}"${k === view ? ' class="on"' : ""}>${l}</button>`).join("")}</div>
        <div class="cal-head"><button type="button" data-cn="-1" aria-label="Previous">‹</button><b>${esc(title)}</b><button type="button" data-cn="1" aria-label="Next">›</button></div>
        <div class="cal-grid cal-${view}">${view === "day" ? ["S", "M", "T", "W", "T", "F", "S"].map((d) => `<span class="cal-dow">${d}</span>`).join("") : ""}
        ${out.map((c) => !c ? "<span></span>" : `<button type="button" data-s="${c.s}" data-e="${c.e}" class="${[sel && c.s >= sel.from && c.e <= sel.to ? "in" : "", sel && (c.s === sel.from || c.e === sel.to) ? "end" : "", anchor && c.s === anchor.s ? "anchor" : "", today >= c.s && today < c.e ? "today" : ""].filter(Boolean).join(" ")}">${c.t}</button>`).join("")}</div>
        <div class="cal-foot"><span>${anchor ? `Right-click the other end of the range.` : `Click: one ${view}. Right-click two: a range.`}</span><button type="button" class="btn btn-ghost btn-sm" data-call>All time</button></div>`;
    };
    btn.onclick = () => {
      if (pop) return close();
      pop = document.createElement("div"); pop.className = "cal-pop"; pop.setAttribute("role", "dialog"); w.append(pop); draw();
      document.addEventListener("mousedown", outside, true); document.addEventListener("keydown", onKey);
      pop.onclick = (e) => {
        const b = e.target.closest("button"); if (!b) return;
        if (b.dataset.cv) { view = b.dataset.cv; anchor = hover = null; return draw(); }
        if (b.dataset.cn) { const n = Number(b.dataset.cn); cur = view === "day" ? new Date(cur.getFullYear(), cur.getMonth() + n, 1) : new Date(cur.getFullYear() + n * (view === "month" ? 1 : 12), 0, 1); return draw(); }
        if (b.dataset.call != null) return apply(null);
        if (b.dataset.s) apply({ from: Number(b.dataset.s), to: Number(b.dataset.e), unit: view });
      };
      pop.oncontextmenu = (e) => {
        const b = e.target.closest("button[data-s]"); e.preventDefault(); if (!b) return;
        const c = { s: Number(b.dataset.s), e: Number(b.dataset.e) };
        if (!anchor) { anchor = c; hover = null; return draw(); }
        apply({ from: Math.min(anchor.s, c.s), to: Math.max(anchor.e, c.e), unit: view });
      };
      pop.onmouseover = (e) => {
        if (!anchor) return; const b = e.target.closest("button[data-s]"); if (!b || Number(b.dataset.s) === hover?.s) return;
        hover = { s: Number(b.dataset.s), e: Number(b.dataset.e) }; draw();
      };
    };
  }
  async function articleViewsCards(articles) {
    const box = $("artViews"), topBox = $("artTop"); if (!box) return;
    const rg = getRange("art-views"), b = rangeBuckets(rg, firstOf(articles, (a) => Date.parse(a.published_at || "")));
    const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const daily = byWhat(b) === "by day";
    let d;
    try { d = await api(`article-views?since=${ymd(b[0].from)}&until=${ymd(b[b.length - 1].to - 1)}&step=${daily ? "day" : "month"}`); }
    catch (e) { d = { connected: true, error: e.message }; }
    if (!$("artViews")) return;
    if (!d.connected) { const m = `Needs Vercel Web Analytics. Save a Vercel access token and the project ID under ${can("integrations.view") ? '<a href="#settings">Settings → Integrations → Vercel</a>' : "Settings → Integrations → Vercel"}.`; box.innerHTML = `<p class="hint" style="margin:0">${m}</p>`; topBox.innerHTML = ""; return; }
    if (d.error) { box.innerHTML = `<p class="hint" style="margin:0">Vercel didn't answer: ${esc(d.error)}</p>`; topBox.innerHTML = ""; return; }
    const per = new Map(); for (const r of d.over_time) { const k = String(r.at).slice(0, daily ? 10 : 7); per.set(k, (per.get(k) || 0) + r.pageviews); }
    const values = b.map((x) => per.get(x.k) || 0), total = values.reduce((s, v) => s + v, 0);
    box.innerHTML = `<p class="hint">${total.toLocaleString("en-US")} views of article pages, ${byWhat(b)}. Live site only.</p>${lineChart([{ name: "Views", color: "#2F5D45", values }], b.map((x) => x.label), { every: everyOf(b) })}`;
    const title = new Map(articles.map((a) => [a.slug, a.title]));
    const top = d.top.filter((r) => r.pageviews > 0).slice(0, 5);
    $("artTopHint").textContent = `The 5 most-viewed articles, ${rangeName(rg).toLowerCase()}.`;
    topBox.innerHTML = top.length ? barList(top.map((r) => ({ label: title.get(r.slug) || r.slug, value: r.pageviews, href: `/articles/${r.slug}`,
      tip: `${title.get(r.slug) || r.slug}: ${r.pageviews.toLocaleString("en-US")} views, ${r.visitors.toLocaleString("en-US")} visitors` }))) : empty("No article views in this range.");
  }
  // fit: the axis starts near the lowest value (for big slow-moving numbers like followers); missing values (null) leave a gap.
  function lineChart(series, labels, { fmt = (v) => v, height = 200, every = 1, fit = false } = {}) {
    const W = 560, H = height, L = 46, B = 22, T = 16, R = 8, n = labels.length;
    const ints = series.every((s) => s.values.every((v) => Number.isInteger(v || 0)));
    const vals = series.flatMap((s) => s.values.filter((v) => v != null));
    let base = 0, ax, nice;
    if (fit && vals.length) {
      const lo = Math.min(...vals), hi = Math.max(...vals);
      ax = axisTicks(Math.max(ints ? 4 : 1, hi - lo), ints); base = Math.floor(lo / ax.step) * ax.step;
      while (base + ax.step * ax.n < hi) ax.n++;
      nice = ax.step * ax.n;
    } else { ax = axisTicks(Math.max(0, ...series.flatMap((s) => s.values.map((v) => v || 0))), ints); nice = ax.top; }
    const step = (W - L - R) / n, x = (i) => L + i * step + step / 2, y = (v) => T + (H - T - B) * (1 - ((v || 0) - base) / nice);
    let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i <= ax.n; i++) {
      const gy = T + (H - T - B) * (1 - i / ax.n);
      svg += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${gy}" y2="${gy}"/><text x="${L - 6}" y="${gy + 4}" text-anchor="end">${esc(fmt(base + ax.step * i, true))}</text>`;
    }
    labels.forEach((lab, i) => { if (i % every === 0) svg += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(lab)}</text>`; });
    series.forEach((s) => {
      const gaps = fit;
      const runs = []; let cur = [];
      s.values.forEach((v, i) => { if (gaps && v == null) { if (cur.length) runs.push(cur); cur = []; } else cur.push(`${x(i)},${y(v)}`); });
      if (cur.length) runs.push(cur);
      runs.forEach((r) => (svg += `<polyline points="${r.join(" ")}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`));
      s.values.forEach((v, i) => { if (!(gaps && v == null)) svg += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${s.color}" stroke="#fff" stroke-width="2"/>`; });
    });
    labels.forEach((lab, i) => {
      const t = `${lab} · ` + series.map((s) => `${s.name}: ${s.values[i] == null && fit ? "–" : fmt(s.values[i] || 0)}`).join(" · ");
      svg += `<g class="col"><line class="cross" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}"/><rect x="${L + i * step}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" data-tip="${esc(t)}"/></g>`;
    });
    return svg + "</svg>";
  }
  // Income vs costs: two lines, with the space between them green where income is ahead and translucent red where
  // costs are ahead (split exactly where the lines cross).
  const VS_GOOD = "rgba(47,158,98,.22)", VS_BAD = "rgba(179,38,30,.2)";
  function vsChart(inc, cost, labels, { fmt = (v) => v, height = 220, every = 1 } = {}) {
    const W = 560, H = height, L = 46, B = 22, T = 16, R = 8, n = labels.length;
    const ax = axisTicks(Math.max(0, ...inc, ...cost), false), nice = ax.top;
    const step = (W - L - R) / n, x = (i) => L + i * step + step / 2, y = (v) => T + (H - T - B) * (1 - (v || 0) / nice);
    let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i <= ax.n; i++) {
      const gy = T + (H - T - B) * (1 - i / ax.n);
      svg += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${gy}" y2="${gy}"/><text x="${L - 6}" y="${gy + 4}" text-anchor="end">${esc(fmt(ax.step * i, true))}</text>`;
    }
    labels.forEach((lab, i) => { if (i % every === 0) svg += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(lab)}</text>`; });
    const poly = (pts, d) => `<polygon points="${pts.map((p) => p.join(",")).join(" ")}" fill="${d < 0 ? VS_BAD : VS_GOOD}"/>`;
    for (let i = 0; i < n - 1; i++) {
      const d0 = inc[i] - cost[i], d1 = inc[i + 1] - cost[i + 1];
      if (!d0 && !d1) continue;
      if (d0 * d1 < 0) {
        const t = d0 / (d0 - d1), m = [x(i) + t * step, y(inc[i] + t * (inc[i + 1] - inc[i]))];
        svg += poly([[x(i), y(inc[i])], m, [x(i), y(cost[i])]], d0) + poly([m, [x(i + 1), y(inc[i + 1])], [x(i + 1), y(cost[i + 1])]], d1);
      } else svg += poly([[x(i), y(inc[i])], [x(i + 1), y(inc[i + 1])], [x(i + 1), y(cost[i + 1])], [x(i), y(cost[i])]], d0 || d1);
    }
    [[cost, "#EE5F27"], [inc, "#2F5D45"]].forEach(([vals, color]) => {
      svg += `<polyline points="${vals.map((v, i) => `${x(i)},${y(v)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (n <= 24) vals.forEach((v, i) => (svg += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${color}" stroke="#fff" stroke-width="2"/>`));
    });
    labels.forEach((lab, i) => {
      const t = `${lab} · Income: ${fmt(inc[i])} · Costs: ${fmt(cost[i])} · ${inc[i] >= cost[i] ? "Ahead" : "Behind"}: ${fmt(Math.abs(inc[i] - cost[i]))}`;
      svg += `<g class="col"><line class="cross" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}"/><rect x="${L + i * step}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" data-tip="${esc(t)}"/></g>`;
    });
    return svg + "</svg>";
  }
  // Round axis steps (1, 2, 2.5 or 5 times a power of ten; whole numbers for counts) with at most 5 of them.
  function axisTicks(max, ints) {
    if (!(max > 0)) return { step: 1, n: 4, top: 4 };
    for (let p = Math.pow(10, Math.floor(Math.log10(max / 5))); ; p *= 10) for (const k of [1, 2, 2.5, 5]) {
      const step = k * p; if (ints && (step < 1 || !Number.isInteger(step))) continue;
      const n = Math.max(2, Math.ceil(max / step)); if (n <= 5) return { step, n, top: step * n };
    }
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
  // Submit article: the fields for each article type. The server (lib/article-types.js) checks them; these only lay out
  // the form. Kinds: text, area (Markdown), date, int, yesno, select, lines (one per line), rows (add/remove rows of
  // sub-fields), group (an object), figure / figures (image upload + caption, alt, credit…), table, data (raw data upload).
  const SRC = [{ n: "title", l: "Title" }, { n: "url", l: "Link (https)" }];
  const FIG = (news) => [{ n: "caption", l: "Caption", k: "text", req: 1 }, { n: "alt", l: "Alt text (what it shows)", k: "text", req: 1 }, { n: "label", l: "Short label", k: "text" },
    { n: "usage_basis", l: "Where it comes from", k: "select", o: [["own_work", "We made it (own work)"], ["own_screenshot", "Our screenshot"], ["press_kit", "Press kit"], ["licensed", "Licensed"], ["creative_commons", "Creative Commons"], ["public_domain", "Public domain"], ["permission", "With permission"]], req: 1 },
    { n: "made_from", l: "Made from (own work: source links or our raw data file, one per line)", k: "lines" },
    { n: "credit", l: "Credit (not own work)", k: "text" }, { n: "source_url", l: "Source link (not own work)", k: "text" },
    ...(news ? [{ n: "kind", l: "If we made it: chart, diagram, map or screenshot", k: "select", o: [["", ""], ["chart", "Chart"], ["diagram", "Diagram"], ["map", "Map"], ["screenshot", "Screenshot"]] }, { n: "reason", l: "If we made it: why", k: "text" }] : [])];
  const FAQ = { n: "faq", l: "FAQ", k: "rows", add: "Add a question", sub: [{ n: "q", l: "Question", k: "text" }, { n: "a", l: "Answer", k: "area" }] };
  const SOURCES = (n = "sources", l = "Sources", req) => ({ n, l, k: "rows", add: "Add a source", sub: SRC.map((x) => ({ ...x, k: "text" })), req });
  const TYPE_FORM = {
    blog: [{ n: "main_point", l: "Main point (the page opens with it)", k: "area", req: 1 }, { n: "is_opinion", l: "Opinion? (shows an \"Opinion\" label)", k: "yesno", req: 1 }, { n: "takeaway", l: "Takeaway", k: "text", req: 1 }],
    sponsored: [{ n: "sponsor_name", l: "Sponsor", k: "text", req: 1 }, { n: "sponsor_url", l: "Sponsor's website (https)", k: "text", req: 1 }, { n: "was_paid", l: "Did they pay?", k: "yesno", req: 1 },
      { n: "guest_author", l: "Guest author", k: "group", req: 1, sub: [{ n: "name", l: "Name", k: "text" }, { n: "company", l: "Company", k: "text" }] },
      { n: "reviewed_by", l: "Reviewed by (someone on our team)", k: "text", req: 1 }, { n: "main_point", l: "Main point", k: "area", req: 1 }, { n: "takeaway", l: "Takeaway", k: "text" }],
    news: [{ n: "event_date", l: "When it happened", k: "date", req: 1 }, { n: "event_time", l: "Time, with time zone (e.g. 9:00 a.m. ET)", k: "text" },
      { n: "lead_paragraph", l: "First paragraph: who, what, when and where", k: "area", req: 1 },
      { n: "confirmed_facts", l: "What we know (one fact per line, each with a source link)", k: "lines", req: 1 }, { n: "unconfirmed", l: "What isn't confirmed yet (one per line, or None)", k: "lines", req: 1 },
      { n: "details", l: "Details", k: "area" }, { n: "quotes", l: "Quotes", k: "rows", add: "Add a quote", sub: [{ n: "text", l: "Quote", k: "area" }, { n: "speaker", l: "Who said it", k: "text" }, { n: "source_url", l: "Where it was said (link)", k: "text" }] },
      { n: "background", l: "Background", k: "area" }, { n: "why_it_matters", l: "Why it matters for businesses", k: "area" },
      SOURCES("primary_sources", "Original sources (the announcement, filing, paper or official page)", 1), { n: "no_primary_reason", l: "Only if no original source exists: why", k: "text" },
      SOURCES("secondary_sources", "Secondary sources (at least 2 independent news outlets)", 1),
      { n: "images", l: "Images (at least 2, 1 from a source; the first is the lead image)", k: "figures", news: 1, req: 1 }, { n: "no_source_image_reason", l: "Only if no image from a source exists: why", k: "text" }],
    ranking: [{ n: "entries", l: "Entries, in ranked order (at least 3)", k: "rows", add: "Add an entry", req: 1, sub: [{ n: "name", l: "Name", k: "text" }, { n: "url", l: "Website (https)", k: "text" }, { n: "what_it_is", l: "What it is", k: "text" },
        { n: "best_for", l: "Best for", k: "text" }, { n: "price", l: "Price (or Not published)", k: "text" }, { n: "pro", l: "Pro", k: "text" }, { n: "con", l: "Con", k: "text" }, { n: "source_url", l: "Source link", k: "text" }, { n: "is_paid", l: "Paid entry?", k: "yesno" }] },
      { n: "best_overall", l: "Best overall (an entry's name; defaults to the first unpaid one)", k: "text" }, { n: "selection_method", l: "How we picked", k: "area", req: 1 },
      { n: "prices_checked_date", l: "Prices checked on", k: "date", req: 1 }, { n: "agentized_included", l: "Is Agentized on the list?", k: "yesno", req: 1 },
      { n: "linked_study", l: "Linked study (if the picks came from a test or survey)", k: "text" }, { n: "raw_data_url", l: "Raw data (if the picks came from a test or survey)", k: "data" },
      { n: "how_to_choose", l: "How to choose", k: "area" }, FAQ, { n: "disclosure", l: "Disclosure: how we make money from this list, if at all", k: "area", req: 1 }, SOURCES()],
    guide: [{ n: "short_answer", l: "The short answer (2 or 3 sentences)", k: "area", req: 1 }, { n: "audience", l: "Who it's for", k: "text", req: 1 }, { n: "you_need", l: "What you need (one per line)", k: "lines" },
      { n: "_mode", l: "Steps or parts", k: "select", o: [["steps", "Numbered steps (a how-to)"], ["key_parts", "Explained parts (an explainer)"]] },
      { n: "steps", l: "Steps or parts (at least 2)", k: "rows", add: "Add one", req: 1, sub: [{ n: "title", l: "Title", k: "text" }, { n: "text", l: "Text", k: "area" }] },
      { n: "diagram", l: "Diagram", k: "figure", req: 1 }, { n: "last_checked_date", l: "Last checked on", k: "date", req: 1 },
      { n: "example", l: "Example", k: "area" }, { n: "common_mistakes", l: "Common mistakes (one per line)", k: "lines" }, FAQ, SOURCES()],
    study: [{ n: "research_question", l: "Research question", k: "text", req: 1 }, { n: "questions_asked", l: "Every question asked, exactly (one per line)", k: "lines", req: 1 },
      { n: "services_tested", l: "AI services tested", k: "rows", add: "Add a service", req: 1, sub: [{ n: "name", l: "Service", k: "text" }, { n: "model", l: "Model", k: "text" },
        { n: "access", l: "Access", k: "select", o: [["api", "API"], ["app", "App"]] }, { n: "web_search", l: "Web search", k: "select", o: [["on", "On"], ["off", "Off"], ["unknown", "Unknown"]] }] },
      { n: "date_started", l: "Collection started", k: "date", req: 1 }, { n: "date_ended", l: "Collection ended", k: "date", req: 1 },
      { n: "runs_per_question", l: "Runs per question", k: "int", req: 1 }, { n: "total_answers", l: "Answers counted", k: "int", req: 1 }, { n: "failed_answers", l: "Failed or empty answers", k: "int", req: 1 },
      { n: "figures", l: "Figures (at least 2; Fig. 1 is the main figure)", k: "figures", req: 1 },
      { n: "findings", l: "Findings, in order", k: "rows", add: "Add a finding", req: 1, sub: [{ n: "label", l: "Small label (2-4 words)", k: "text" }, { n: "headline", l: "Headline", k: "text" }, { n: "text", l: "Text", k: "area" }, { n: "figure", l: "Figure number it shows", k: "int" }] },
      { n: "repeat_finding", l: "What changed when the same question was repeated", k: "group", sub: [{ n: "label", l: "Small label", k: "text" }, { n: "headline", l: "Headline", k: "text" }, { n: "text", l: "Text", k: "area" }, { n: "figure", l: "Figure number", k: "int" }] },
      { n: "what_this_means", l: "What this means", k: "area" }, { n: "scope_note", l: "Scope note", k: "area" },
      { n: "results_table", l: "Appendix A: full results table", k: "table" }, { n: "counting_method", l: "Appendix B: how the numbers were calculated", k: "area", req: 1 },
      { n: "collection", l: "Appendix C: how the data was collected, errors and missing answers", k: "area" },
      { n: "method", l: "Method", k: "area", req: 1 }, { n: "limitations", l: "Limits", k: "area", req: 1 }, { n: "run_by", l: "Who ran it", k: "text", req: 1 }, { n: "funded_by", l: "Who paid for it", k: "text", req: 1 },
      { n: "conflicts", l: "Conflicts of interest (or None)", k: "text", req: 1 }, { n: "suggested_citation", l: "Suggested citation", k: "text", req: 1 }, { n: "raw_data_url", l: "Raw data", k: "data", req: 1 }, SOURCES()],
  };
  const FREE_BODY = new Set(["blog", "sponsored"]);
  let rowSeq = 0;
  const lbl = (f) => `${esc(f.l)}${f.req ? " *" : ""}`;
  function tfField(f, p) {
    const key = p + f.n, k = f.k;
    if (k === "rows") return `<div class="field tf-rows" data-rows="${key}"><span>${lbl(f)}</span><div class="tf-list" data-list="${key}"></div><button type="button" class="btn btn-ghost btn-sm" data-addrow="${key}">${esc(f.add || "Add")}</button></div>`;
    if (k === "figures") return `<div class="field tf-rows" data-rows="${key}"><span>${lbl(f)}</span><div class="tf-list" data-list="${key}"></div><button type="button" class="btn btn-ghost btn-sm" data-addrow="${key}">Add an image</button></div>`;
    if (k === "group") return `<fieldset class="tf-group"><legend>${lbl(f)}</legend>${f.sub.map((x) => tfField(x, `${key}.`)).join("")}</fieldset>`;
    if (k === "figure") return `<fieldset class="tf-group"><legend>${lbl(f)}</legend>${tfFigure(`${key}.`, f.news)}</fieldset>`;
    if (k === "table") return `<fieldset class="tf-group"><legend>${lbl(f)}</legend><label class="field"><span>Table title</span><input data-key="${key}.title"></label>
      <label class="field"><span>Columns (separated by commas)</span><input data-key="${key}.columns"></label><label class="field"><span>Rows (one per line, cells separated by |)</span><textarea rows="4" class="mono" data-key="${key}.rows"></textarea></label>
      <label class="field"><span>Note</span><input data-key="${key}.note"></label></fieldset>`;
    if (k === "data") return `<label class="field"><span>${lbl(f)}</span><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input data-key="${key}" placeholder="Upload a file, or paste a public https link" style="flex:1;min-width:220px"><label class="btn btn-ghost btn-sm">Upload data file<input type="file" accept=".csv,.tsv,.json,.jsonl,.txt,.xlsx" data-dataup="${key}" hidden></label></span></label>`;
    const input = k === "area" ? `<textarea rows="3" data-key="${key}"></textarea>`
      : k === "yesno" ? `<select data-key="${key}"><option value=""></option><option value="no">No</option><option value="yes">Yes</option></select>`
      : k === "select" ? `<select data-key="${key}">${f.o.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select>`
      : k === "lines" ? `<textarea rows="3" data-key="${key}"></textarea>`
      : `<input data-key="${key}" type="${k === "date" ? "date" : k === "int" ? "number" : "text"}"${k === "int" ? ' min="0" step="1"' : ""}>`;
    return `<label class="field"><span>${lbl(f)}</span>${input}</label>`;
  }
  const tfFigure = (p, news) => `<div class="img-field"><div class="img-prev" data-figprev="${p}"><span class="muted">No image yet</span></div><input type="hidden" data-key="${p}image_url"><label class="btn btn-ghost btn-sm">Choose image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-figup="${p}" hidden></label></div>
    <div class="grid two">${FIG(news).map((x) => tfField(x, p)).join("")}</div>`;
  function tfAddRow(root, key, spec) {
    const list = root.querySelector(`[data-list="${key}"]`), id = `${key}.${++rowSeq}.`;
    const inner = spec.k === "figures" ? tfFigure(id, spec.news) : `<div class="grid two">${spec.sub.map((x) => tfField(x, id)).join("")}</div>`;
    list.insertAdjacentHTML("beforeend", `<div class="tf-row" data-row="${key}" data-id="${id}">${inner}<button type="button" class="btn btn-ghost btn-sm tf-rm" data-rmrow>Remove</button></div>`);
  }
  // Reads one field's value from the form (blank values are left out, so the server names what's missing).
  function tfRead(root, f, p) {
    const key = p + f.n, v = (k) => root.querySelector(`[data-key="${CSS.escape(k)}"]`)?.value.trim() ?? "";
    if (f.k === "rows" || f.k === "figures") {
      return [...root.querySelectorAll(`[data-row="${CSS.escape(key)}"]`)].map((row) => {
        const id = row.dataset.id, sub = f.k === "figures" ? [{ n: "image_url", k: "text" }, ...FIG(f.news)] : f.sub;
        return Object.fromEntries(sub.map((x) => [x.n, tfRead(root, x, id)]).filter(([, x]) => x !== "" && x != null && !(Array.isArray(x) && !x.length)));
      }).filter((o) => Object.keys(o).length);
    }
    if (f.k === "group" || f.k === "figure") {
      const sub = f.k === "figure" ? [{ n: "image_url", k: "text" }, ...FIG(f.news)] : f.sub;
      const o = Object.fromEntries(sub.map((x) => [x.n, tfRead(root, x, `${key}.`)]).filter(([, x]) => x !== "" && x != null && !(Array.isArray(x) && !x.length)));
      return Object.keys(o).length ? o : null;
    }
    if (f.k === "table") {
      const cols = v(`${key}.columns`), rows = v(`${key}.rows`);
      return cols || rows ? { title: v(`${key}.title`), columns: cols.split(",").map((x) => x.trim()).filter(Boolean), rows: rows.split("\n").filter((x) => x.trim()).map((r) => r.split("|").map((x) => x.trim())), note: v(`${key}.note`) } : null;
    }
    if (f.k === "lines") return v(key).split("\n").map((x) => x.trim()).filter(Boolean);
    if (f.k === "int") return v(key) === "" ? "" : Number(v(key));
    return v(key);
  }
  function tfCollect(root, type) {
    const out = {};
    for (const f of TYPE_FORM[type] || []) {
      if (f.n === "_mode") continue;
      const x = tfRead(root, f, "tf.");
      if (x === "" || x == null || (Array.isArray(x) && !x.length)) continue;
      out[f.n] = x;
    }
    if (type === "guide" && out.steps && root.querySelector('[data-key="tf._mode"]')?.value === "key_parts") { out.key_parts = out.steps; delete out.steps; }
    return out;
  }
  // Article types, for the Samples menu, the Type column and the type picker.
  const SAMPLE_TYPES = [["blog", "Blog post"], ["study", "Study"], ["news", "News report"], ["ranking", "Ranking"], ["guide", "Guide"], ["sponsored", "Sponsored"]];
  const TYPE_NAMES = Object.fromEntries(SAMPLE_TYPES);
  // Submit article: the same checks (lib/guidelines.js reviewArticle) and author approval email as the MCP tool submit_article.
  async function submitArticleForm(onDone) {
    const { authors } = await api("article-authors");
    if (!authors.length) return modal('<h2>Submit article</h2><p>No authors are set up yet. Add AUTHOR_<i>FIRSTNAME</i>_EMAIL in Vercel first.</p><div class="actions"><span></span><button class="btn btn-ghost" data-x>Close</button></div>').querySelector("[data-x]").onclick = (e) => e.target.closest(".modal-bg").remove();
    const mine = authors.find((a) => a.mine) || authors[0];
    let cover = null, confirmed = false;
    const bg = modal(`<h2>Submit article</h2><p class="hint">It gets the same checks as articles sent by AI agents. Then the author gets an email with a Review and publish button. Nothing goes live until they click Publish.</p>
      <div class="msg msg-err" hidden></div><form class="art-form">
      <div class="grid two"><label class="field"><span>Author *</span><select name="author">${authors.map((a) => `<option value="${esc(a.first_name)}"${a === mine ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>
      <label class="field"><span>Tags</span><input name="tags" placeholder="AI agents, small business"></label></div>
      <label class="field"><span>Title * <i class="muted" data-count="title"></i></span><input name="title" maxlength="160" required placeholder="Under 70 characters. Say exactly what the reader gets."></label>
      <label class="field"><span>Summary * <i class="muted" data-count="summary"></i></span><textarea name="summary" maxlength="300" rows="2" required placeholder="One or two sentences that answer the title."></textarea></label>
      <label class="field"><span>Type *</span><select name="article_type">${SAMPLE_TYPES.map(([t, l]) => `<option value="${t}">${l}</option>`).join("")}</select><i class="muted" style="font-size:12px" id="artTypeUse"></i></label>
      <div id="artTypeFields"></div>
      <div class="field"><span id="artCoverLbl">Cover image *</span><div class="img-field"><div class="img-prev" id="artCoverPrev"><span class="muted">No image yet</span></div>
        <span style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input name="alt" placeholder="Describe the image" style="min-width:220px"><label class="btn btn-ghost btn-sm">Choose image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" id="artCover" hidden></label></span></div></div>
      <div id="artFreeBody"><label class="field"><span>Article, in Markdown * <i class="muted" data-count="body"></i></span><textarea name="body" rows="16" class="mono" required placeholder="Start with a paragraph that answers the title. Use ## headings, link every number to its source, and end with ## Sources."></textarea></label>
      <span style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><label class="btn btn-ghost btn-sm">Load a .md file<input type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" id="artMd" hidden></label>
        <label class="btn btn-ghost btn-sm">Load presentation<input type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" id="artPptx" hidden></label><span class="muted" id="artPptxMsg" style="font-size:13px"></span></span></div>
      <div class="field" id="artSkipBox"><span>Sections left out <i class="muted">(only if nothing at all can fill them; the approver sees the reason)</i></span><div class="tf-list" id="artSkips"></div><button type="button" class="btn btn-ghost btn-sm" id="artAddSkip">Leave out a section</button></div>
      <div id="artGrade"></div>
      <div class="actions"><button type="button" class="btn btn-ghost" data-check>Check</button><span style="display:flex;gap:8px"><button type="button" class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" data-go>Submit for approval</button></span></div></form>`);
    bg.querySelector(".modal").classList.add("modal-wide");
    const f = bg.querySelector("form"), err = bg.querySelector(".msg-err"), grade = bg.querySelector("#artGrade"), go = bg.querySelector("[data-go]");
    const count = () => {
      bg.querySelector('[data-count="title"]').textContent = `${f.elements.namedItem("title").value.length}/70`;
      bg.querySelector('[data-count="summary"]').textContent = `${f.elements.namedItem("summary").value.length}/300`;
      if (bg.querySelector('[data-count="body"]')) bg.querySelector('[data-count="body"]').textContent = `${f.elements.namedItem("body").value.split(/\s+/).filter(Boolean).length.toLocaleString("en-US")} words`;
    };
    const reset = () => { confirmed = false; go.textContent = "Submit for approval"; };
    f.addEventListener("input", () => { count(); reset(); }); count();
    // The type picks the fields. Blog and sponsored keep the Markdown box; the others are built from their fields.
    const curType = () => f.elements.namedItem("article_type").value;
    let sections = {};
    api("article-types").then((d) => { sections = d.types; showType(); }).catch(() => {});
    const showType = () => {
      const t = curType(), free = FREE_BODY.has(t), box = bg.querySelector("#artTypeFields");
      box.innerHTML = (TYPE_FORM[t] || []).map((x) => tfField(x, "tf.")).join("");
      for (const x of TYPE_FORM[t] || []) if ((x.k === "rows" || x.k === "figures") && x.req) tfAddRow(f, `tf.${x.n}`, x);
      if (t === "study") tfAddRow(f, "tf.figures", TYPE_FORM.study.find((x) => x.n === "figures"));
      if (t === "news") tfAddRow(f, "tf.images", TYPE_FORM.news.find((x) => x.n === "images"));
      if (t === "news" || t === "ranking") { const k = t === "news" ? "secondary_sources" : "entries"; tfAddRow(f, `tf.${k}`, TYPE_FORM[t].find((x) => x.n === k)); if (t === "ranking") tfAddRow(f, "tf.entries", TYPE_FORM.ranking.find((x) => x.n === "entries")); }
      bg.querySelector("#artFreeBody").hidden = !free;
      f.elements.namedItem("body").required = free;
      bg.querySelector("#artCoverLbl").textContent = free ? "Cover image *" : "Cover image (optional: the first figure or image is used)";
      bg.querySelector("#artTypeUse").textContent = sections[t]?.use || "";
      bg.querySelector("#artSkips").innerHTML = "";
      bg.querySelector("#artSkipBox").hidden = !(sections[t]?.sections || []).some((x) => x.can_skip);
      count(); reset();
    };
    f.elements.namedItem("article_type").onchange = showType; showType();
    bg.querySelector("#artAddSkip").onclick = () => {
      const opts = (sections[curType()]?.sections || []).filter((x) => x.can_skip);
      bg.querySelector("#artSkips").insertAdjacentHTML("beforeend", `<div class="tf-row" data-skip><div class="grid two"><label class="field"><span>Section</span><select>${opts.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select></label>
        <label class="field"><span>Why nothing could fill it</span><input></label></div><button type="button" class="btn btn-ghost btn-sm tf-rm" data-rmrow>Remove</button></div>`);
    };
    f.addEventListener("click", (e) => {
      const add = e.target.closest("[data-addrow]");
      if (add) { const key = add.dataset.addrow; tfAddRow(f, key, TYPE_FORM[curType()].find((x) => `tf.${x.n}` === key)); reset(); }
      if (e.target.closest("[data-rmrow]")) { e.target.closest(".tf-row").remove(); reset(); }
    });
    f.addEventListener("change", async (e) => {
      const fig = e.target.closest("[data-figup]"), dat = e.target.closest("[data-dataup]");
      if (!fig && !dat) return;
      const file = e.target.files[0]; e.target.value = ""; if (!file) return; err.hidden = true;
      try {
        if (fig) {
          const p = fig.dataset.figup, prev = f.querySelector(`[data-figprev="${CSS.escape(p)}"]`); prev.innerHTML = '<span class="muted">Uploading…</span>';
          const data = await readImage(file, 1600);
          const r = await api("article-image", { author_first_name: f.elements.namedItem("author").value, data_base64: data, alt: f.querySelector(`[data-key="${CSS.escape(p + "alt")}"]`)?.value || "" });
          f.querySelector(`[data-key="${CSS.escape(p + "image_url")}"]`).value = r.url; prev.innerHTML = `<img src="${esc(data)}" alt="">`;
        } else {
          if (file.size > 3 * 1024 * 1024) throw new Error("Raw data files must be 3 MB or smaller.");
          const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error("Couldn't read that file.")); r.readAsDataURL(file); });
          const r = await api("article-data", { author_first_name: f.elements.namedItem("author").value, filename: file.name, data_base64: data });
          f.querySelector(`[data-key="${CSS.escape(dat.dataset.dataup)}"]`).value = r.url;
          if (r.warnings?.length) alert(r.warnings.join("\n"));
        }
        reset();
      } catch (x) { fail(x); }
    });
    const input = () => ({ author_first_name: f.elements.namedItem("author").value, title: f.elements.namedItem("title").value, summary: f.elements.namedItem("summary").value,
      body_markdown: FREE_BODY.has(curType()) ? f.elements.namedItem("body").value : undefined, cover_image_url: cover?.url || null, tags: f.elements.namedItem("tags").value.split(",").map((t) => t.trim()).filter(Boolean),
      article_type: curType(), type_fields: tfCollect(f, curType()),
      skipped_sections: [...bg.querySelectorAll("[data-skip]")].map((r) => ({ section: r.querySelector("select").value, reason: r.querySelector("input").value.trim() })).filter((x) => x.section) });
    const fail = (x) => { err.textContent = x.message; err.hidden = false; };
    const showGrade = (r) => {
      const w = r.warnings.slice(); if (!cover && FREE_BODY.has(curType())) w.unshift("There is no cover image. Every article needs one.");
      grade.innerHTML = w.length ? `<div class="grade bad"><b>${w.length} ${w.length === 1 ? "thing" : "things"} to fix</b> (the same checks AI agents get)<ul>${w.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`
        : '<div class="grade ok"><b>Passes every check.</b> Ready to send for approval.</div>';
      return w.length;
    };
    const check = async () => { err.hidden = true; const r = await api("article-check", input()); return showGrade(r); };
    bg.querySelector("[data-check]").onclick = () => check().catch(fail);
    bg.querySelector("[data-cancel]").onclick = () => bg.remove();
    bg.querySelector("#artMd").onchange = async (e) => { const file = e.target.files[0]; if (!file) return; const t = await file.text();
      const h = t.match(/^#\s+(.+)$/m); f.elements.namedItem("body").value = h ? t.replace(h[0], "").trim() : t;
      if (h && !f.elements.namedItem("title").value) f.elements.namedItem("title").value = h[1].trim(); count(); reset(); };
    // A PowerPoint deck: each slide becomes a section (slide title as the heading), pictures are uploaded,
    // the title slide fills the title and the first picture the cover, if those are still empty.
    bg.querySelector("#artPptx").onchange = async (e) => {
      const file = e.target.files[0], note = bg.querySelector("#artPptxMsg"); e.target.value = ""; if (!file) return; err.hidden = true;
      if (file.size > 3.2e6) return fail(new Error("That deck is over about 3 MB. Shrink its pictures (PowerPoint: File → Compress Pictures) and try again."));
      note.textContent = "Reading the slides…";
      try {
        const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error("Couldn't read that file.")); r.readAsDataURL(file); });
        const d = await api("article-pptx", { author_first_name: f.elements.namedItem("author").value, data_base64: data });
        f.elements.namedItem("body").value = d.body_markdown;
        if (d.title && !f.elements.namedItem("title").value) f.elements.namedItem("title").value = d.title;
        if (d.cover_image_url && !cover) { cover = { url: d.cover_image_url }; bg.querySelector("#artCoverPrev").innerHTML = `<img src="${esc(d.cover_image_url)}" alt="">`; }
        note.textContent = `Loaded ${d.slides_used} slides and ${d.pictures} ${d.pictures === 1 ? "picture" : "pictures"}.${d.picture_warnings?.length ? " " + d.picture_warnings.join(" ") : ""}`;
        count(); reset();
      } catch (x) { note.textContent = ""; fail(x); }
    };
    bg.querySelector("#artCover").onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return; const prev = bg.querySelector("#artCoverPrev"); err.hidden = true;
      prev.innerHTML = '<span class="muted">Uploading…</span>';
      try {
        const data = await readImage(file, 1600);
        cover = await api("article-image", { author_first_name: f.elements.namedItem("author").value, data_base64: data, alt: f.elements.namedItem("alt").value });
        prev.innerHTML = `<img src="${esc(data)}" alt="">`; reset();
      } catch (x) { prev.innerHTML = '<span class="muted">No image yet</span>'; fail(x); }
    };
    f.onsubmit = async (e) => {
      e.preventDefault(); err.hidden = true; go.disabled = true;
      try {
        if (!confirmed) { const n = await check(); if (n) { confirmed = true; go.textContent = "Submit anyway"; return; } }
        const r = await api("article-submit", input());
        bg.querySelector(".modal").innerHTML = `<h2>Sent for approval</h2><p>${esc(f.elements.namedItem("author").selectedOptions[0].textContent)} got an email (${esc(r.sent_to)}) with a Review and publish button. The link expires ${dateLabel(r.expires_at)}.</p>
          <p class="hint">It shows in Submissions below as Pending until they click it.</p><div class="actions"><span></span><button class="btn btn-primary" data-x>Done</button></div>`;
        bg.querySelector("[data-x]").onclick = () => { bg.remove(); onDone(); };
      } catch (x) { fail(x); } finally { go.disabled = false; }
    };
  }

  // opts.op / opts.body: save through another op (e.g. customer-from-lead) instead of "save"; opts.title: the heading.
  function editForm(name, item, onSaved, preset = {}, opts = {}) {
    const def = schema[name], canEdit = item ? can(`${name}.edit`) : can(`${name}.add`), canDel = item && can(`${name}.delete`);
    const fields = def.fields.map((f) => {
      const v = item ? item[f.name] ?? "" : preset[f.name] ?? "";
      if (f.type === "image") return `<div class="field"><span>${esc(f.label)}</span><div class="img-field"><div class="img-prev" data-prev="${f.name}">${item && item[f.name] ? '<span class="muted">Loading…</span>' : '<span class="muted">No image yet</span>'}</div>
        ${canEdit ? `<span style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn btn-ghost btn-sm">Choose image<input type="file" accept="image/*" data-img="${f.name}" hidden></label>${item && item[f.name] ? `<button type="button" class="btn btn-ghost btn-sm" data-imgrm="${f.name}">Remove</button>` : ""}</span>` : ""}</div></div>`;
      const input = f.type === "textarea" ? `<textarea name="${f.name}">${esc(v)}</textarea>`
        : f.type === "select" ? `<select name="${f.name}">${f.required ? "" : '<option value=""></option>'}${f.options.map((o) => `<option${o === v ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`
        : `<input name="${f.name}" type="${f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "url" ? "url" : "text"}"${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ""}"${f.type === "number" ? ' step="any"' : ""} value="${esc(v)}"${f.required ? " required" : ""}>`;
      return `<label class="field"><span>${esc(f.label)}${f.required ? " *" : ""}</span>${input}</label>`;
    }).join("");
    const bg = modal(`<h2>${opts.title ? esc(opts.title) : `${!item ? "Add" : canEdit ? "Edit" : "View"}: ${esc(def.title)}`}</h2><div class="msg msg-err" hidden></div><form>${fields}${item ? byLine(item) : ""}
      <div class="actions">${canDel ? '<button type="button" class="btn btn-ghost" data-del>Delete</button>' : "<span></span>"}
      <span style="display:flex;gap:8px"><button type="button" class="btn btn-ghost" data-cancel>${canEdit ? "Cancel" : "Close"}</button>${canEdit ? '<button class="btn btn-primary">Save</button>' : ""}</span></div></form>`);
    const form = bg.querySelector("form"), box = bg.querySelector(".msg"), pick = {};
    if (!canEdit) form.querySelectorAll("input, select, textarea").forEach((e) => (e.disabled = true));
    const show = (field, src) => { const p = form.querySelector(`[data-prev="${field}"]`); if (p) p.innerHTML = src ? `<img src="${src}" alt="">` : '<span class="muted">No image</span>'; };
    def.fields.filter((f) => f.type === "image").forEach((f) => { if (item && item[f.name]) itemImg(name, item, f.name).then((src) => show(f.name, src)); });
    form.querySelectorAll("[data-img]").forEach((inp) => (inp.onchange = async () => {
      const file = inp.files[0]; if (!file) return;
      try { pick[inp.dataset.img] = await readImage(file); show(inp.dataset.img, pick[inp.dataset.img]); } catch (x) { box.textContent = x.message; box.hidden = false; }
    }));
    form.querySelectorAll("[data-imgrm]").forEach((b) => (b.onclick = () => { pick[b.dataset.imgrm] = "remove"; show(b.dataset.imgrm, null); b.remove(); }));
    bg.querySelector("[data-cancel]").onclick = () => bg.remove();
    const del = bg.querySelector("[data-del]");
    if (del) del.onclick = async () => { if (!confirm("Delete this entry?")) return; await api("delete", { col: name, id: item.id }); bg.remove(); cache[name] = null; onSaved(); };
    form.onsubmit = async (e) => {
      e.preventDefault(); box.hidden = true;
      const data = {}; def.fields.forEach((f) => { if (f.type === "image") return; const v = form.elements.namedItem(f.name).value; if (v !== "") data[f.name] = f.type === "number" ? Number(v) : v; });
      try {
        const rec = opts.op ? (await api(opts.op, { ...opts.body, item: data })).customer : await api("save", { col: name, id: item && item.id, item: data });
        for (const [field, v] of Object.entries(pick)) await api("item-image-save", v === "remove" ? { col: name, id: rec.id, field, remove: true } : { col: name, id: rec.id, field, data_url: v });
        bg.remove(); cache[name] = null; onSaved(rec);
      }
      catch (x) { box.textContent = x.message; box.hidden = false; }
    };
  }
  const addBtn = (name, label) => !can(`${name}.add`) ? "" : `<button class="btn btn-primary btn-sm" data-add="${name}">${esc(label || "Add")}</button>`;
  function wire(root, rerender) {
    root.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => editForm(b.dataset.add, null, rerender)));
    root.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = async () => {
      const [name, id] = b.dataset.edit.split("|"); const item = (await col(name)).find((x) => String(x.id) === id); editForm(name, item, rerender);
    }));
  }
  const editBtn = (name, id) => `<button class="btn btn-ghost btn-sm" data-edit="${name}|${esc(id)}">${can(`${name}.edit`) ? "Edit" : "View"}</button>`;
  const empty = (m) => `<div class="empty">${m}</div>`;
  // ---------- Leads pipeline, and profiles for leads and customers ----------
  // A lead moves First touched -> Interested -> Negotiation -> Closed, and can be Dropped at any stage. Every lead and
  // customer has a profile: details, a notes log and documents (lib/profiles.js). A closed lead becomes a customer profile.
  const STAGES = ["First touched", "Interested", "Negotiation", "Closed", "Dropped"];
  const STAGE_HINT = { "First touched": "Reached out to", Interested: "Said they're interested", Negotiation: "Talking terms", Closed: "Signed", Dropped: "Didn't go ahead" };
  const fileSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const readDataUrl = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("Couldn't read that file.")); r.readAsDataURL(file); });
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  // The form fields of a record (what "save" takes), so a stage change keeps everything else.
  const formFields = (colName, rec) => Object.fromEntries(schema[colName].fields.filter((f) => f.type !== "image" && rec[f.name] !== undefined && rec[f.name] !== "").map((f) => [f.name, rec[f.name]]));
  async function moveLead(rec, stage) {
    await api("save", { col: "leads", id: rec.id, item: { ...formFields("leads", rec), stage } }); cache.leads = null;
  }
  async function downloadDoc(colName, id, docId) {
    const f = await api(`profile-doc?col=${encodeURIComponent(colName)}&id=${encodeURIComponent(id)}&doc=${encodeURIComponent(docId)}`);
    const a = document.createElement("a"); a.href = f.data_url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
  }
  // Closed lead -> customer: the customer form, filled in from the lead; saving links the two.
  function makeCustomer(lead, onDone) {
    editForm("customers", null, (rec) => { cache.leads = null; onDone(rec); },
      { name: lead.company || lead.name, value: lead.value, status: "In delivery", start: today(), notes: lead.notes },
      { op: "customer-from-lead", body: { lead_id: lead.id }, title: `Customer profile for ${lead.company || lead.name}` });
  }
  async function openProfile(colName, id, onChange = () => {}) {
    const rec = (await col(colName, true)).find((x) => x.id === id); if (!rec) return;
    const isLead = colName === "leads", edit = can(`${colName}.edit`), one = isLead ? "lead" : "customer";
    const other = isLead ? "customers" : "leads", otherId = isLead ? rec.customer_id : rec.lead_id;
    const linked = otherId && can(`${other}.view`) ? (await col(other, true)).find((x) => x.id === otherId) : null;
    const reopen = () => { bg.remove(); onChange(); openProfile(colName, id, onChange); };
    const cell = (f, v) => f.name === "email" ? `<a href="mailto:${esc(v)}">${esc(v)}</a>` : f.type === "number" && /\$/.test(f.label) ? money(v) : f.type === "date" ? dateLabel(v) : f.type === "url" ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v);
    const facts = schema[colName].fields.filter((f) => f.type !== "image" && f.name !== "stage" && rec[f.name] !== undefined && rec[f.name] !== "")
      .map((f) => `<tr><td class="muted">${esc(f.label.replace(/\s*\(.*\)$/, ""))}</td><td class="pre">${cell(f, rec[f.name])}</td></tr>`).join("");
    const noteLi = (n, mine) => `<li class="pf-note" data-n="${esc(n.id)}"><div class="pf-meta">${avatar(n.by, 18)}<b>${esc(nameOf(n.by))}</b><span title="${esc(new Date(n.at).toLocaleString("en-US"))}">${ago(n.at)}</span>${n.edited_at ? '<span class="muted">edited</span>' : ""}
      ${mine && edit ? `<span class="pf-act"><button type="button" class="link-btn" data-ne="${esc(n.id)}">Edit</button><button type="button" class="link-btn" data-nd="${esc(n.id)}">Delete</button></span>` : ""}</div><div class="pre pf-text">${esc(n.text)}</div></li>`;
    const docLi = (d, c, rid, mine) => `<li class="pf-doc"><button type="button" class="link-btn" data-dl="${c}|${esc(rid)}|${esc(d.id)}">${esc(d.name)}</button><span class="muted">${fileSize(d.size)} · ${esc(nameOf(d.by))} · ${dateLabel(d.at)}</span>
      ${mine && edit ? `<button type="button" class="link-btn" data-dd="${esc(d.id)}">Remove</button>` : ""}</li>`;
    const notes = (rec.notes_log || []).slice().reverse(), docs = rec.docs || [];
    const hist = isLead ? (rec.stage_history || []).slice().reverse() : [];
    const fromOther = linked && ((linked.notes_log || []).length || (linked.docs || []).length) ? `<h3>From the ${isLead ? "customer" : "lead"} profile</h3>
      ${(linked.notes_log || []).length ? `<ul class="pf-notes">${linked.notes_log.slice().reverse().map((n) => noteLi(n, false)).join("")}</ul>` : ""}
      ${(linked.docs || []).length ? `<ul class="pf-docs">${linked.docs.map((d) => docLi(d, other, linked.id, false)).join("")}</ul>` : ""}` : "";
    const bg = modal(`<div class="pf-head"><div><h2 style="margin:0">${esc(rec.name)}</h2><p class="hint" style="margin:2px 0 0">${isLead ? `${esc(rec.company || "")}${rec.company ? " · " : ""}${esc(rec.stage)}` : `${esc(rec.offer || "")} · ${esc(rec.status || "")}`}</p></div>
        <span style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">${isLead && rec.stage === "Closed" && !rec.customer_id && can("customers.add") ? '<button type="button" class="btn btn-primary btn-sm" data-mkcust>Make customer profile</button>' : ""}
        ${linked ? `<button type="button" class="btn btn-ghost btn-sm" data-other>Open ${isLead ? "customer" : "lead"} profile</button>` : ""}<button type="button" class="btn btn-ghost btn-sm" data-editrec>${edit ? "Edit details" : "View details"}</button></span></div>
      ${isLead ? `<div class="pf-stages" role="group" aria-label="Pipeline stage">${STAGES.map((st) => `<button type="button" class="pf-stage${st === rec.stage ? " on" : ""}${st === "Dropped" ? " drop" : ""}" data-st="${esc(st)}"${!edit || st === rec.stage ? " disabled" : ""} title="${esc(STAGE_HINT[st])}">${esc(st)}</button>`).join("")}</div>` : ""}
      <div class="msg msg-err" hidden></div>
      <div class="pf-grid"><div>
        <h3>Notes</h3>${edit ? `<div class="pf-add"><textarea id="pfNote" rows="3" placeholder="Add a note: a call, an email, what was agreed…"></textarea><button type="button" class="btn btn-primary btn-sm" id="pfNoteAdd">Add note</button></div>` : ""}
        ${notes.length ? `<ul class="pf-notes">${notes.map((n) => noteLi(n, true)).join("")}</ul>` : `<p class="muted">No notes yet.</p>`}
        ${fromOther}
      </div><div>
        <h3>Details</h3>${facts ? `<table class="facts"><tbody>${facts}</tbody></table>` : '<p class="muted">No details yet.</p>'}
        <h3>Documents</h3>${docs.length ? `<ul class="pf-docs">${docs.map((d) => docLi(d, colName, rec.id, true)).join("")}</ul>` : '<p class="muted">No documents yet.</p>'}
        ${edit ? `<label class="btn btn-ghost btn-sm">Upload a document<input type="file" id="pfDoc" hidden></label><p class="hint" style="margin:6px 0 0">Up to 3 MB each.</p>` : ""}
        ${hist.length ? `<h3>Stage history</h3><ul class="pf-hist">${hist.map((h) => `<li><b>${esc(h.stage)}</b><span class="muted">${h.from ? `from ${esc(h.from)} · ` : ""}${esc(nameOf(h.by))} · ${dateLabel(h.at)}</span></li>`).join("")}</ul>` : ""}
        ${byLine(rec)}
      </div></div>
      <div class="actions"><span></span><button type="button" class="btn btn-ghost" data-x>Close</button></div>`);
    bg.querySelector(".modal").classList.add("modal-wide");
    const box = bg.querySelector(".msg"), fail = (x) => { box.textContent = x.message; box.hidden = false; };
    const run = async (fn) => { box.hidden = true; try { await fn(); cache[colName] = null; reopen(); } catch (x) { fail(x); } };
    bg.querySelector("[data-x]").onclick = () => bg.remove();
    bg.querySelector("[data-editrec]").onclick = () => { bg.remove(); editForm(colName, rec, () => { onChange(); openProfile(colName, id, onChange); }); };
    const oth = bg.querySelector("[data-other]"); if (oth) oth.onclick = () => { bg.remove(); openProfile(other, linked.id, onChange); };
    const mk = bg.querySelector("[data-mkcust]"); if (mk) mk.onclick = () => { bg.remove(); makeCustomer(rec, () => { onChange(); openProfile(colName, id, onChange); }); };
    bg.querySelectorAll("[data-st]").forEach((b) => (b.onclick = () => run(() => moveLead(rec, b.dataset.st))));
    const add = $("pfNoteAdd"); if (add) add.onclick = () => { const text = $("pfNote").value.trim(); if (!text) return; run(() => api("profile-note", { col: colName, id, text })); };
    bg.querySelectorAll("[data-nd]").forEach((b) => (b.onclick = () => { if (confirm("Delete this note?")) run(() => api("profile-note", { col: colName, id, note_id: b.dataset.nd, remove: true })); }));
    bg.querySelectorAll("[data-ne]").forEach((b) => (b.onclick = () => {
      const li = b.closest(".pf-note"), n = rec.notes_log.find((x) => x.id === b.dataset.ne), t = li.querySelector(".pf-text");
      t.outerHTML = `<div class="pf-add"><textarea rows="3">${esc(n.text)}</textarea><span style="display:flex;gap:8px"><button type="button" class="btn btn-primary btn-sm" data-save>Save</button><button type="button" class="btn btn-ghost btn-sm" data-cancel>Cancel</button></span></div>`;
      li.querySelector("[data-cancel]").onclick = reopen;
      li.querySelector("[data-save]").onclick = () => run(() => api("profile-note", { col: colName, id, note_id: n.id, text: li.querySelector("textarea").value }));
    }));
    const up = $("pfDoc"); if (up) up.onchange = () => { const f = up.files[0]; if (!f) return; if (f.size > 3 * 1024 * 1024) return fail(new Error("A document must be 3 MB or less."));
      run(async () => api("profile-doc", { col: colName, id, name: f.name, data_url: await readDataUrl(f) })); };
    bg.querySelectorAll("[data-dd]").forEach((b) => (b.onclick = () => { if (confirm("Remove this document?")) run(() => api("profile-doc", { col: colName, id, doc_id: b.dataset.dd, remove: true })); }));
    bg.querySelectorAll("[data-dl]").forEach((b) => (b.onclick = async () => { const [c, rid, d] = b.dataset.dl.split("|"); try { await downloadDoc(c, rid, d); } catch (x) { fail(x); } }));
  }
  // Import leads from a CSV or Excel (.xlsx) file: read it, show how the columns were understood, then add.
  function importLeadsForm(onDone, stage = "First touched") {
    const bg = modal(`<h2>Import leads</h2><p class="hint">A CSV or Excel (.xlsx) file with a heading row. Name (or First name and Last name), Email, Company, Phone, Stage, Value, Source, Next step and Notes are recognised; other columns are ignored. Leads whose email is already in the pipeline are skipped.</p>
      <div class="msg msg-err" hidden></div>
      <label class="field"><span>File</span><input type="file" id="liFile" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
      <label class="field"><span>Stage for rows without a Stage column</span><select id="liStage">${STAGES.map((st) => `<option${st === stage ? " selected" : ""}>${esc(st)}</option>`).join("")}</select></label>
      <div id="liPrev"></div>
      <div class="actions"><span></span><span style="display:flex;gap:8px"><button type="button" class="btn btn-ghost" data-x>Cancel</button><button type="button" class="btn btn-primary" id="liGo" disabled>Import</button></span></div>`);
    const box = bg.querySelector(".msg"), go = $("liGo");
    let payload = null;
    bg.querySelector("[data-x]").onclick = () => bg.remove();
    const check = async () => {
      const f = $("liFile").files[0]; box.hidden = true; go.disabled = true; $("liPrev").innerHTML = ""; if (!f) return;
      if (f.size > 3 * 1024 * 1024) { box.textContent = "The file must be 3 MB or less."; box.hidden = false; return; }
      payload = { data_base64: await readDataUrl(f), filename: f.name, stage: $("liStage").value };
      try {
        const r = await api("lead-import", { ...payload, dry_run: true });
        $("liPrev").innerHTML = `<p><b>${r.would_add}</b> lead${r.would_add === 1 ? "" : "s"} to add${r.skipped.length ? `, ${r.skipped.length} skipped` : ""}.</p>
          <p class="hint">Columns: ${r.columns.map((c) => `${esc(c.heading || "(blank)")} → ${c.field ? `<b>${esc({ first: "first name", last: "last name", next_step: "next step" }[c.field] || c.field)}</b>` : '<span class="muted">ignored</span>'}`).join(", ")}</p>
          ${r.preview.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Company</th><th>Email</th><th>Stage</th><th class="num">Value</th></tr></thead><tbody>${r.preview.map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.company || "")}</td><td>${esc(l.email || "")}</td><td>${esc(l.stage)}</td><td class="num">${money(l.value)}</td></tr>`).join("")}</tbody></table></div>${r.would_add > r.preview.length ? `<p class="hint">…and ${r.would_add - r.preview.length} more.</p>` : ""}` : ""}
          ${r.skipped.length ? `<p class="hint">Skipped: ${r.skipped.slice(0, 8).map((x) => `row ${x.row}${x.name ? ` (${esc(x.name)})` : ""}: ${esc(x.reason)}`).join("; ")}${r.skipped.length > 8 ? "…" : ""}</p>` : ""}`;
        go.disabled = !r.would_add;
      } catch (x) { box.textContent = x.message; box.hidden = false; }
    };
    $("liFile").onchange = check; $("liStage").onchange = check;
    go.onclick = async () => {
      go.disabled = true; box.hidden = true;
      try { const r = await api("lead-import", payload); cache.leads = null; bg.remove(); onDone(r); }
      catch (x) { box.textContent = x.message; box.hidden = false; go.disabled = false; }
    };
  }
  // One pipeline stage as a tab: its leads in a table. Move a lead with its "Move to" menu, by dragging its row onto
  // another stage's tab, or from its profile (click the name).
  function stageTab(el, rerender, leads, stage, tabs, wireTabs) {
    const edit = can("leads.edit"), mine = leads.filter((l) => l.stage === stage);
    const tot = mine.reduce((n, l) => n + (Number(l.value) || 0), 0);
    el.innerHTML = `${tabs}<div class="card"><div class="toolbar"><input id="pq" style="min-width:280px" placeholder="Search name, company or email"><span class="muted" id="pc"></span>
        <span style="margin-left:auto;display:flex;gap:8px">${can("leads.add") ? '<button type="button" class="btn btn-ghost btn-sm" id="pImport">Import CSV or Excel</button><button type="button" class="btn btn-primary btn-sm" id="pAdd">Add lead</button>' : ""}</span></div>
      <p class="hint" style="margin:0 0 10px">${esc(STAGE_HINT[stage])}.${tot ? ` Deal value ${money(tot)}.` : ""} Click a name for the profile (notes, documents, history).${edit ? " Move a lead with Move to, or drag its row onto another stage's tab." : ""}</p><div class="table-wrap" id="pt"></div></div>`;
    const draw = () => {
      const q = $("pq").value.trim().toLowerCase(), rows = mine.filter((l) => !q || `${l.name} ${l.company || ""} ${l.email || ""}`.toLowerCase().includes(q))
        .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
      $("pc").textContent = `${rows.length} lead${rows.length === 1 ? "" : "s"}`;
      $("pt").innerHTML = rows.length ? `<table><thead><tr><th>Name</th><th>Company</th><th>Email</th><th class="num">Value</th><th>Next step</th><th>Profile</th><th>Updated</th>${edit ? "<th>Move to</th>" : ""}</tr></thead><tbody>
        ${rows.map((l) => `<tr data-row="${esc(l.id)}"${edit ? ' draggable="true"' : ""}><td><button type="button" class="link-btn" data-pf="${esc(l.id)}">${esc(l.name)}</button>${l.customer_id ? ' <span class="badge good">Customer</span>' : stage === "Closed" && can("customers.add") ? ' <button type="button" class="btn btn-primary btn-sm" data-mkc="' + esc(l.id) + '">Make customer profile</button>' : ""}</td>
          <td>${esc(l.company || "")}</td><td>${l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : ""}</td><td class="num">${money(l.value)}</td><td>${esc(l.next_step || "")}</td>
          <td class="muted">${[(l.notes_log || []).length ? `${l.notes_log.length} note${l.notes_log.length === 1 ? "" : "s"}` : "", (l.docs || []).length ? `${l.docs.length} doc${l.docs.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</td>
          <td class="muted" style="white-space:nowrap">${l.updated_at ? dateLabel(l.updated_at) : ""}</td>
          ${edit ? `<td><select class="inline" data-mv="${esc(l.id)}" aria-label="Move ${esc(l.name)} to another stage"><option value="">Move to…</option>${STAGES.filter((st) => st !== stage).map((st) => `<option>${esc(st)}</option>`).join("")}</select></td>` : ""}</tr>`).join("")}</tbody></table>`
        : empty(q ? "No leads match." : `No leads in ${esc(stage)}.`);
      $("pt").querySelectorAll("[data-pf]").forEach((b) => (b.onclick = () => openProfile("leads", b.dataset.pf, rerender)));
      $("pt").querySelectorAll("[data-mkc]").forEach((b) => (b.onclick = () => makeCustomer(leads.find((l) => l.id === b.dataset.mkc), (rec) => { rerender(); if (rec) openProfile("customers", rec.id, rerender); })));
      $("pt").querySelectorAll("[data-mv]").forEach((sel) => (sel.onchange = async () => {
        if (!sel.value) return; sel.disabled = true;
        try { await moveLead(leads.find((l) => l.id === sel.dataset.mv), sel.value); rerender(); } catch (x) { alert(x.message); rerender(); }
      }));
      $("pt").querySelectorAll("tr[data-row]").forEach((tr) => {
        tr.ondragstart = (e) => { e.dataTransfer.setData("text/plain", tr.dataset.row); e.dataTransfer.effectAllowed = "move"; tr.classList.add("dragging"); el.classList.add("lead-dragging"); };
        tr.ondragend = () => { tr.classList.remove("dragging"); el.classList.remove("lead-dragging"); };
      });
    };
    // Drop a dragged row on another stage's tab to move it there.
    if (edit) el.querySelectorAll("[data-ltab]").forEach((t) => {
      const st = t.dataset.ltab; if (!STAGES.includes(st) || st === stage) return;
      t.ondragover = (e) => { e.preventDefault(); t.classList.add("drop-over"); };
      t.ondragleave = () => t.classList.remove("drop-over");
      t.ondrop = async (e) => {
        e.preventDefault(); t.classList.remove("drop-over");
        const l = leads.find((x) => x.id === e.dataTransfer.getData("text/plain")); if (!l) return;
        try { await moveLead(l, st); rerender(); } catch (x) { alert(x.message); rerender(); }
      };
    });
    $("pq").oninput = draw; draw(); wireTabs();
    if ($("pAdd")) $("pAdd").onclick = () => editForm("leads", null, rerender, { stage });
    if ($("pImport")) $("pImport").onclick = () => importLeadsForm((r) => { rerender(); if (r.skipped.length) alert(`Added ${r.added} lead${r.added === 1 ? "" : "s"}. ${r.skipped.length} skipped (already in the pipeline or no name).`); }, stage);
  }


  // ---------- derived numbers ----------
  const activeIn = (c, k) => { const s = (c.start || "").slice(0, 7), e = (c.end || "9999-12").slice(0, 7); return s && s <= k && e >= k; };
  const isRetainer = (c) => c.status === "On retainer" || ((c.offer === "Managed Ops retainer" || c.offer === "Core Defense") && c.monthly);
  // How many times an entry lands in month k ("2026-12"): once for one-time entries, and every repeat from its date
  // until its end date (or for good) for repeating ones. Monthly and longer repeats fall on the same day of the month
  // (the last day in shorter months).
  const REPEAT_DAYS = { Daily: 1, Weekly: 7, "Every 2 weeks": 14 }, REPEAT_MONTHS = { Monthly: 1, Quarterly: 3, Yearly: 12 };
  function timesInMonth(x, k) {
    const start = String(x.date || "").slice(0, 10), r = x.repeats || "One time";
    if (!start) return 0;
    if (!REPEAT_DAYS[r] && !REPEAT_MONTHS[r]) return start.slice(0, 7) === k ? 1 : 0;
    const [y, m] = k.split("-").map(Number), lastDay = new Date(y, m, 0).getDate();
    const last = `${k}-${String(lastDay).padStart(2, "0")}`, end = x.until && x.until < last ? x.until : last;
    if (start > end) return 0;
    const ms = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
    if (REPEAT_DAYS[r]) {
      const step = REPEAT_DAYS[r] * 864e5, s = ms(start), lo = Math.max(ms(`${k}-01`), s);
      return Math.max(0, Math.floor((ms(end) - s) / step) - Math.ceil((lo - s) / step) + 1);
    }
    const diff = y * 12 + m - (+start.slice(0, 4) * 12 + +start.slice(5, 7));
    if (diff < 0 || diff % REPEAT_MONTHS[r]) return 0;
    const on = `${k}-${String(Math.min(+start.slice(8, 10), lastDay)).padStart(2, "0")}`;
    return on >= start && on <= end ? 1 : 0;
  }
  const repeatLabel = (x) => !x.repeats || x.repeats === "One time" ? "One time" : `${x.repeats}${x.until ? `, until ${dateLabel(x.until)}` : ""}`;
  // An entry's share on one day ("2026-12-22"): one-time entries count in full on their date; repeating ones are spread
  // evenly over every day they cover, from their date until their end date (or for good). A monthly $41 counts as
  // $41 ÷ the days in that month each day, so the day view shows an ongoing cost as a steady line, not a spike.
  function timesOnDay(x, day) {
    const start = String(x.date || "").slice(0, 10), r = x.repeats || "One time";
    if (!start || day < start) return 0;
    if (!REPEAT_DAYS[r] && !REPEAT_MONTHS[r]) return day === start ? 1 : 0;
    if (x.until && day > x.until) return 0;
    if (REPEAT_DAYS[r]) return 1 / REPEAT_DAYS[r];
    return 1 / (new Date(+day.slice(0, 4), +day.slice(5, 7), 0).getDate() * REPEAT_MONTHS[r]);
  }
  // Income & costs periods. Short ones go day by day, longer ones month by month. Calendar periods (this week, this
  // month, this quarter) cover the whole period, so repeats still to come in it show too.
  const MONEY_RANGES = [["yesterday", "Yesterday"], ["today", "Today"], ["week", "This week"], ["lastweek", "Last week"], ["month", "This month"], ["lastmonth", "Last month"],
    ["ytd", "Year to date"], ["quarter", "This quarter"], ["lastquarter", "Last quarter"], ["6m", "6 months"], ["last6m", "Last 6 months"], ["year", "Year"]];
  // Date ranges shared by every chart. Short ones go day by day, longer ones month by month. Calendar periods (this
  // week, this month, this quarter) cover the whole period. "All time" starts at the chart's first record.
  const RANGES = [...MONEY_RANGES, ["lastyear", "Last year"], ["all", "All time"]];
  function rangeBuckets(id, firstMs) {
    const now = new Date(), Y = now.getFullYear(), M = now.getMonth(), D = now.getDate();
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const days = (a, b) => { const out = []; for (const d = new Date(a.getFullYear(), a.getMonth(), a.getDate()); d <= b; d.setDate(d.getDate() + 1)) { const k = ymd(d), from = d.getTime(); out.push({ k, label: `${MON[d.getMonth()]} ${d.getDate()}`, from, to: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(), n: (x) => timesOnDay(x, k) }); } return out; };
    const months = (y, m, count) => Array.from({ length: count }, (_, i) => { const a = new Date(y, m + i, 1), k = monthKey(a); return { k, label: monthLabel(k), from: a.getTime(), to: new Date(y, m + i + 1, 1).getTime(), n: (x) => timesInMonth(x, k) }; });
    const mon = new Date(Y, M, D - ((now.getDay() + 6) % 7)), q = M - (M % 3);
    switch (id) {
      case "today": return days(new Date(Y, M, D), new Date(Y, M, D));
      case "yesterday": return days(new Date(Y, M, D - 1), new Date(Y, M, D - 1));
      case "week": return days(mon, new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6));
      case "lastweek": return days(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() - 7), new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() - 1));
      case "month": return days(new Date(Y, M, 1), new Date(Y, M + 1, 0));
      case "lastmonth": return days(new Date(Y, M - 1, 1), new Date(Y, M, 0));
      case "ytd": return months(Y, 0, M + 1);
      case "quarter": return months(Y, q, 3);
      case "lastquarter": return months(Y, q - 3, 3);
      case "6m": return months(Y, M - 5, 6);
      case "last6m": return months(Y, M - 6, 6);
      case "lastyear": return months(Y - 1, 0, 12);
      case "all": {
        const f = new Date(Math.min(Number(firstMs) || now.getTime(), now.getTime()));
        if (now - f <= 62 * 864e5) return days(f, new Date(Y, M, D));
        return months(f.getFullYear(), f.getMonth(), (Y - f.getFullYear()) * 12 + M - f.getMonth() + 1);
      }
      default: return months(Y, M - 11, 12);
    }
  }
  const moneyBuckets = (id, first) => rangeBuckets(id, first);
  const dayMs = (v) => (v ? new Date(String(v).slice(0, 10) + "T00:00").getTime() : 0);
  const countIn = (buckets, list, ms) => buckets.map((b) => list.filter((x) => { const t = ms(x); return t >= b.from && t < b.to; }).length);
  const firstOf = (list, ms) => list.reduce((m, x) => { const t = ms(x); return t && t < m ? t : m; }, Date.now());
  const everyOf = (b) => Math.ceil(b.length / 12);
  const byWhat = (b) => (b[0] && b[0].k.length === 10 ? "by day" : "by month");
  const rangeName = (id) => (RANGES.find((x) => x[0] === id) || ["", ""])[1];
  const getRange = (key, def = "month") => { try { const v = localStorage.getItem("agz-range2-" + key); return RANGES.some((x) => x[0] === v) ? v : def; } catch { return def; } };
  const rangePicker = (key, cur) => `<select class="inline" data-range-key="${key}" aria-label="Date range">${RANGES.map(([v, t]) => `<option value="${v}"${v === cur ? " selected" : ""}>${t}</option>`).join("")}</select>`;
  document.addEventListener("change", (e) => {
    const sel = e.target.closest && e.target.closest("[data-range-key]");
    if (!sel) return;
    try { localStorage.setItem("agz-range2-" + sel.dataset.rangeKey, sel.value); } catch {}
    route();
  });
  const VS_LEGEND = () => `<div class="legend"><span><i style="background:#2F5D45"></i>Income</span><span><i style="background:#EE5F27"></i>Costs</span><span><i style="background:${VS_GOOD}"></i>Income ahead</span><span><i style="background:${VS_BAD}"></i>Costs ahead</span></div>`;
  const chartHead = (title, key, cur) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><h2 style="margin:0">${title}</h2>${rangePicker(key, cur)}</div>`;
  function financeBy(entries, buckets) {
    return buckets.map((b) => {
      const sum = (kind) => entries.filter((x) => x.kind === kind).reduce((a, x) => a + Number(x.amount || 0) * b.n(x), 0);
      const income = sum("Income"), fixed = sum("Fixed cost"), variable = sum("Variable cost");
      return { k: b.k, label: b.label, income, fixed, variable, costs: fixed + variable, margin: income - fixed - variable };
    });
  }
  function financeByMonth(entries, months) {
    return months.map((k) => {
      const sum = (kind) => entries.filter((x) => x.kind === kind).reduce((a, x) => a + Number(x.amount || 0) * timesInMonth(x, k), 0);
      const income = sum("Income"), fixed = sum("Fixed cost"), variable = sum("Variable cost");
      return { k, income, fixed, variable, costs: fixed + variable, margin: income - fixed - variable };
    });
  }

  // ---------- Overview → News: the significant things people added or changed, from pages this person can see ----------
  const ago = (iso) => {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`; return dateLabel(iso);
  };
  const clipText = (t, n = 140) => { t = String(t || "").split("\n")[0]; return t.length > n ? t.slice(0, n - 1) + "…" : t; };
  // feed: from GET news (which log types are switched on in Settings → News feed, and master-log entries for the rest).
  function newsFeed(d, feed) {
    const out = [], pg = (id, label) => `<a href="#${id}">${label}</a>`;
    const on = feed ? new Set(feed.units) : null;
    if (on) for (const k of ["product", "meetings", "customers", "outreach", "solutions", "devnotes", "articles"]) if (!on.has(k)) d[k] = [];
    const VERB = { create: "added", update: "changed", delete: "deleted", action: "" };
    const initials = (s) => String(s || "?").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    // Each post: title (the thing), action ("added to the Product tracker"), who, unit (its log type, for the picture), sub (details).
    for (const e of feed?.entries || []) {
      const t = feed.types[e.unit] || { name: e.unit, color: "#BDBDBD" }, isMail = /^[^\s@]+@[^\s@]+$/.test(e.actor || "");
      const team = isMail && PEOPLE[e.actor]; // a teammate: "Cole changed …"; a website visitor: "New in Newsletter signups"
      const what = e.what ? esc(e.what.charAt(0).toLowerCase() + e.what.slice(1)) : `${VERB[e.action] ?? esc(e.action)} an entry`;
      out.push({ at: e.at, unit: e.unit, who: team ? e.actor : null, name: team ? "" : esc(e.actor || ""), initials: initials(e.actor),
        title: esc(e.label || e.what || t.name), action: team ? what : e.action === "create" ? `new in ${esc(t.name)}` : what });
    }
    const changed = (x) => x.updated_at && x.created_at && new Date(x.updated_at) - new Date(x.created_at) > 60e3;
    for (const p of d.product) {
      if (p.created_at) out.push({ at: p.created_at, unit: "product", who: p.created_by, title: esc(p.item), action: `added to the ${pg("product", "Product tracker")}`, sub: `${statusBadge(p.status)} ${esc(clipText(p.notes))}` });
      if (changed(p)) out.push({ at: p.updated_at, unit: "product", who: p.updated_by, title: esc(p.item), action: `updated it in the ${pg("product", "Product tracker")}`, sub: statusBadge(p.status) });
    }
    for (const m of d.meetings) if (m.created_at) out.push({ at: m.created_at, unit: "meetings", who: m.created_by, title: `Meeting with ${esc(m.with)}`, action: `logged a ${pg("meetings", "meeting")}`, sub: `${dateLabel(m.date)}${m.goals ? ` · ${esc(clipText(m.goals))}` : ""}` });
    for (const c of d.customers) {
      if (c.created_at) out.push({ at: c.created_at, unit: "customers", who: c.created_by, title: esc(c.name), action: `added a ${pg("customers", "customer")}`, sub: `${esc(c.offer || "")} ${statusBadge(c.status)}` });
      if (changed(c)) out.push({ at: c.updated_at, unit: "customers", who: c.updated_by, title: esc(c.name), action: `updated a ${pg("customers", "customer")}`, sub: statusBadge(c.status) });
    }
    for (const o of d.outreach) if (o.created_at) out.push({ at: o.created_at, unit: "outreach", who: o.created_by, title: esc(o.campaign), action: `started an ${pg("outreach", "outreach")} campaign` });
    for (const s of d.solutions) if (s.created_at) out.push({ at: s.created_at, unit: "solutions", who: s.created_by, title: esc(s.name), action: `added a ${pg("solutions", "solution")}`, sub: esc(clipText(s.summary)) });
    for (const n of d.devnotes) if (n.created_at) out.push({ at: n.created_at, unit: "devnotes", who: n.created_by, title: esc(n.title), action: `wrote a ${pg("developer", "developer note")}` });
    for (const a of d.articles) if (a.published_at) {
      const name = a.author?.name || "";
      out.push({ at: a.published_at, unit: "articles", name: esc(name), initials: initials(name), img: a.cover_image_url || "", href: `/articles/${a.slug}`,
        title: `<a href="/articles/${esc(a.slug)}" target="_blank" rel="noopener">${esc(a.title)}</a>`, action: `published ${pg("articles", "an article")}` });
    }
    for (const p of feed?.instagram || []) {
      const cap = String(p.caption || "").replace(/\s+/g, " ").trim(), short = cap ? (cap.length > 120 ? cap.slice(0, 119) + "…" : cap) : `${p.type || "Post"} with no caption`;
      out.push({ at: p.at, unit: "instagram_posts", name: esc(`@${p.account || "instagram"}`), initials: "IG", img: p.image || "", href: p.url,
        title: `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(short)}</a>`, action: `posted on ${pg("social", "Instagram")}`, sub: esc(p.type || "") });
    }
    return out.filter((n) => !isNaN(new Date(n.at))).sort((a, b) => new Date(b.at) - new Date(a.at));
  }

  // ---------- log type pictures: a custom picture (Settings → Data map) or a colour-coded animated icon ----------
  const TYPE_PIC = {}; // unit -> data URL, once loaded
  const GROUP_COLOR = { g_leads: "#257de0", g_articles: "#f47230", g_mcp: "#00b894", g_business: "#f2a600", g_team: "#ee7fac", g_integrations: "#008a17", g_history: "#6a4ce2", g_outside: "#8A8A8A", g_social: "#b04fbf" };
  const GLYPH = {
    g_leads: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    g_articles: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    g_mcp: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4"/><circle cx="9.5" cy="13.5" r="1"/><circle cx="14.5" cy="13.5" r="1"/>',
    g_business: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18"/>',
    g_team: '<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3 3-5 6-5s6 2 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14c2.5.3 4.5 2 4.5 5"/>',
    g_integrations: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
    g_history: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    g_social: '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.5"/><circle cx="16.8" cy="7.2" r=".8"/>',
    g_outside: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z"/>',
    other: '<circle cx="7" cy="7" r="1.5"/><circle cx="17" cy="7" r="1.5"/><circle cx="7" cy="17" r="1.5"/><circle cx="17" cy="17" r="1.5"/><circle cx="12" cy="12" r="1.5"/>',
    product: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="m3.5 6 1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5"/>',
    meetings: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    customers: '<circle cx="10" cy="8" r="4"/><path d="M3 21c0-4 3-7 7-7 1.5 0 2.8.4 4 1"/><path d="m15 18 2 2 4-4"/>',
    outreach: '<path d="M21 3 3 11l7 3 3 7z"/><path d="M10 14 21 3"/>',
    solutions: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
    devnotes: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  };
  const RICH_GROUP = { product: "g_business", meetings: "g_business", customers: "g_business", outreach: "g_business", solutions: "g_business", devnotes: "g_business", articles: "g_articles", instagram_posts: "g_social" };
  // The default picture for a log type: its group's colour and an icon (the type's own for the main business types).
  // Instagram and X logos (one colour, follows the text colour), for the News label and the Social media tabs.
  const BRAND = {
    instagram: '<svg class="brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5"/><circle cx="12" cy="12" r="4.3"/><circle cx="17.6" cy="6.4" r="1.2" fill="currentColor" stroke="none"/></svg>',
    x: '<svg class="brand" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>',
  };
  const UNIT_BRAND = { instagram_posts: "instagram", x_posts: "x" };
  function typeArt(unit, group, color) {
    const g = group || RICH_GROUP[unit] || "other", c = color || GROUP_COLOR[g] || "#9E9E9E";
    return `<span class="nt-art" style="--c:${esc(c)}"><i class="nt-ring"></i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPH[unit] || GLYPH[g] || GLYPH.other}</svg></span>`;
  }
  // Settings → Data map → eye button: see the picture a log type shows in the News feed, and upload your own.
  async function typePicture(unit, name, group, color) {
    const edit = can("datamap.pictures");
    const bg = modal(`<h2>${esc(name)}</h2><p class="hint">This picture shows beside every ${esc(name)} post in the News feed.</p>
      <div class="msg msg-err" hidden></div><div class="tp-prev" id="tpPrev"><span class="muted">Loading…</span></div><p class="hint" id="tpNote" style="margin-top:8px"></p>
      <div class="actions"><span style="display:flex;gap:8px;flex-wrap:wrap">${edit ? `<label class="btn btn-ghost btn-sm">Upload picture<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" id="tpFile" hidden></label><button type="button" class="btn btn-ghost btn-sm" id="tpReset" hidden>Use the default</button>` : ""}</span>
      <button type="button" class="btn btn-ghost" data-x>Close</button></div>`);
    const err = bg.querySelector(".msg-err"), prev = bg.querySelector("#tpPrev"), note = bg.querySelector("#tpNote"), reset = bg.querySelector("#tpReset");
    bg.querySelector("[data-x]").onclick = () => bg.remove();
    const show = (url) => {
      prev.innerHTML = `<div class="nt-thumb tp-big">${url ? `<img src="${esc(url)}" alt="">` : typeArt(unit, group, color)}</div>`;
      note.textContent = url ? "Your own picture." : "The default: an animated icon in its group's colour.";
      if (reset) reset.hidden = !url;
    };
    delete TYPE_PIC[unit]; await loadTypePics([unit]); show(TYPE_PIC[unit]);
    const save = async (body) => {
      err.hidden = true;
      try { await api("type-image-save", { unit, ...body }); delete TYPE_PIC[unit]; await loadTypePics([unit]); show(TYPE_PIC[unit]); }
      catch (e) { err.textContent = e.message; err.hidden = false; }
    };
    if (edit) {
      bg.querySelector("#tpFile").onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        if (file.size > 1024 * 1024) { err.textContent = "The picture must be 1 MB or less."; err.hidden = false; return; }
        const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error("Couldn't read that file.")); r.readAsDataURL(file); });
        save({ data_url: data });
      };
      reset.onclick = () => save({ remove: true });
    }
  }
  async function loadTypePics(units) {
    await Promise.all(units.filter((u) => !(u in TYPE_PIC)).map(async (u) => { TYPE_PIC[u] = null; TYPE_PIC[u] = (await api(`type-image?unit=${encodeURIComponent(u)}`).catch(() => ({}))).data_url || null; }));
  }

  // ---------- pages ----------
  const PAGES = {
    overview: { wide: true, title: "Overview", sub: "Real records only. Sections without a data source say so.", async render(el) {
      const opt = (perm, load) => (can(perm) ? load() : Promise.resolve([]));
      const [leads, customers, finance, articles, meetings, product, outreach, solutions, devnotes] = await Promise.all([opt("leads.view", leadsData), opt("customers.view", () => col("customers")), opt("finance.view", () => col("finance")), opt("articles.view", articlesData), opt("meetings.view", () => col("meetings")),
        opt("product.view", () => col("product")), opt("outreach.view", () => col("outreach")), opt("solutions.view", () => col("solutions")), opt("devnotes.view", () => col("devnotes"))]);
      const feed = await api("news").catch(() => null);
      const news = newsFeed({ product, meetings, customers, outreach, solutions, devnotes, articles }, feed);
      const now = Date.now(), d30 = leads.filter((l) => now - new Date(l.at) < 30 * 864e5).length;
      const active = customers.filter((c) => c.status === "In delivery" || c.status === "On retainer");
      const mrr = customers.filter((c) => c.status === "On retainer").reduce((a, c) => a + Number(c.monthly || 0), 0);
      const months = lastMonths(6), fm = financeByMonth(finance, months), thisMonth = fm[fm.length - 1];
      const upcoming = meetings.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
      el.innerHTML = `<div class="grid tiles sticky-tiles">
          ${can("leads.view") ? tile("Leads, last 30 days", d30, "All website forms") : ""}
          ${!can("customers.view") ? "" : tile("Active customers", active.length, `${customers.filter((c) => c.status === "In delivery").length} in delivery · ${customers.filter((c) => c.status === "On retainer").length} on retainer`)}
          ${can("customers.view") ? tile("Retainer revenue a month", money(mrr) || "$0", "Customers on retainer") : ""}
          ${!can("finance.view") ? "" : tile(`Income, ${monthLabel(thisMonth.k)}`, money(thisMonth.income) || "$0", `Margin ${money(thisMonth.margin) || "$0"}`)}
          ${can("articles.view") ? tile("Articles live", articles.length, "agentized.com/articles") : ""}
        </div>
        <div class="ov-split"><div class="card ov-news"><div class="card-head"><div><h2>News</h2><p class="hint" style="margin:0">What the team added or changed lately, newest first. Only from pages you can see.</p></div>
          <span class="grid-pick" role="group" aria-label="Tiles per row">${[1, 2, 3].map((n) => `<button type="button" data-gcols="${n}" aria-label="${n * n} ${n === 1 ? "tile" : "tiles"}" title="${n * n} ${n === 1 ? "tile" : "tiles"}"><svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">${Array.from({ length: n * n }, (_, k) => { const g = 2, sz = (18 - g * (n - 1)) / n; return `<rect x="${(k % n) * (sz + g)}" y="${Math.floor(k / n) * (sz + g)}" width="${sz}" height="${sz}" rx="1.5" fill="currentColor"/>`; }).join("")}</svg></button>`).join("")}</span></div><div id="newsList"></div></div>
        <div class="ov-side">
          ${!can("leads.view") ? "" : (() => { const rg = getRange("ov-leads"), b = rangeBuckets(rg, firstOf(leads, (l) => Date.parse(l.at)));
            return `<div class="card">${chartHead("Leads", "ov-leads", rg)}<p class="hint">All sources, ${byWhat(b)}.</p>${lineChart([{ name: "Leads", color: "#2F5D45", values: countIn(b, leads, (l) => Date.parse(l.at)) }], b.map((x) => x.label), { every: everyOf(b) })}</div>`; })()}
          ${!can("finance.view") ? "" : (() => { const rg = getRange("ov-money"), f = financeBy(finance, rangeBuckets(rg, firstOf(finance, (x) => dayMs(x.date))));
            return `<div class="card">${chartHead("Income and costs", "ov-money", rg)}<p class="hint">From <a href="#money">Income &amp; costs</a>, ${byWhat(f)}.</p>${finance.length ? VS_LEGEND() + vsChart(f.map((x) => x.income), f.map((x) => x.costs), f.map((x) => x.label), { fmt: shortMoney, every: everyOf(f) }) : empty('No entries yet. <a href="#money">Add income and costs</a>.')}</div>`; })()}
        </div></div>
        <div class="grid two">
          ${!can("leads.view") ? "" : `<div class="card"><div class="card-head"><div><h2>Newest leads</h2></div><a class="btn btn-ghost btn-sm" href="#leads">All leads</a></div><div class="table-wrap">${leadTable(leads.slice(0, 6))}</div></div>`}
          ${!can("meetings.view") ? "" : `<div class="card"><div class="card-head"><div><h2>Latest meetings</h2></div><a class="btn btn-ghost btn-sm" href="#meetings">Calendar</a></div>
            ${upcoming.length ? `<table><tbody>${upcoming.map((m) => `<tr><td class="muted" style="white-space:nowrap">${dateLabel(m.date)}</td><td><b>${esc(m.with)}</b><div class="muted pre">${esc((m.goals || "").split("\n")[0])}</div></td></tr>`).join("")}</tbody></table>` : empty("No meetings logged yet.")}</div>`}
        </div>`;
      // 1, 4 or 9 tiles per page (1, 2 or 3 per row), like a photo grid. Starts on 4; your pick is remembered.
      let cols = Number(localStorage.getItem("agz-news-cols")) || 2;
      let PER = cols * cols, pages = Math.ceil(news.length / PER);
      let pg = 0;
      const setCols = (n) => {
        cols = n; localStorage.setItem("agz-news-cols", String(n));
        el.querySelectorAll("[data-gcols]").forEach((b) => { const on = Number(b.dataset.gcols) === n; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
        const first = pg * PER; PER = n * n; pages = Math.ceil(news.length / PER); pg = Math.floor(first / PER);
      };
      el.querySelectorAll("[data-gcols]").forEach((b) => (b.onclick = () => { setCols(Number(b.dataset.gcols)); drawNews(); }));
      setCols(cols);
      const drawNews = () => {
        const nums = [...new Set([0, pg - 1, pg, pg + 1, pages - 1])].filter((i) => i >= 0 && i < pages).sort((a, b) => a - b);
        let btns = "", prev = -1;
        nums.forEach((i) => { if (i - prev > 1) btns += '<span class="gap">…</span>'; btns += `<button type="button" data-np="${i}"${i === pg ? ' class="on" aria-current="page"' : ""}>${i + 1}</button>`; prev = i; });
        const thumb = (n) => {
          const t = feed?.types?.[n.unit] || {}, pic = n.img || TYPE_PIC[n.unit];
          const img = pic ? `<img class="nt-bg" src="${esc(pic)}" alt="" aria-hidden="true" loading="lazy"><img class="nt-fit" src="${esc(pic)}" alt="" loading="lazy">` : typeArt(n.unit, t.group, t.color);
          return `<div class="nt-thumb">${n.href && n.img ? `<a href="${esc(n.href)}" target="_blank" rel="noopener" title="Open the post">${img}</a>` : img}${t.name || n.unit ? `<span class="nt-type">${BRAND[UNIT_BRAND[n.unit]] || ""}${esc(t.name || ({ product: "Product tracker", meetings: "Meetings", customers: "Customers", outreach: "Outreach", solutions: "Solutions", devnotes: "Developer notes", articles: "Articles", instagram_posts: "Instagram posts" })[n.unit] || n.unit)}</span>` : ""}</div>`;
        };
        const byline = (n) => n.who ? `${avatar(n.who, 20)}<b>${esc(nameOf(n.who))}</b>` : n.name ? `<span class="av" style="width:20px;height:20px;font-size:9px">${esc(n.initials || "")}</span><b>${n.name}</b>` : "";
        $("newsList").innerHTML = news.length ? `<ul class="news" style="--ncols:${cols}">${news.slice(pg * PER, (pg + 1) * PER).map((n) => `<li>${thumb(n)}
          <div class="nt-body"><div class="nt-title">${n.title}</div><div class="nt-meta">${byline(n)} <span>${n.action}</span><span class="dot">•</span><span title="${esc(new Date(n.at).toLocaleString("en-US"))}">${ago(n.at)}</span></div>${n.sub ? `<div class="nt-sub muted">${n.sub}</div>` : ""}</div></li>`).join("")}</ul>
          ${pages > 1 ? `<div class="pager"><span>${pg * PER + 1}–${Math.min(news.length, (pg + 1) * PER)} of ${news.length}</span><span class="pages"><button type="button" data-np="${pg - 1}" aria-label="Previous page"${pg === 0 ? " disabled" : ""}>‹</button>${btns}<button type="button" data-np="${pg + 1}" aria-label="Next page"${pg === pages - 1 ? " disabled" : ""}>›</button></span></div>` : ""}` : empty("Nothing yet. New product tracker items, meetings, customers, campaigns, solutions and articles show up here.");
        $("newsList").querySelectorAll("[data-np]").forEach((b) => (b.onclick = () => { pg = Number(b.dataset.np); drawNews(); }));
      };
      drawNews();
      const withPics = [...new Set(news.map((n) => n.unit))].filter((u) => feed?.pictures?.[u]);
      if (withPics.length) loadTypePics(withPics).then(() => $("newsList") && drawNews());
    } },

    leads: { title: "Leads", sub: "Website leads and inquiries, and the sales pipeline, one tab per stage.", async render(el, rerender) {
      const [leads, pipe] = await Promise.all([leadsData(true), col("leads", true)]), sources = [...new Set(leads.map((l) => l.source))].sort();
      const inq = leads.filter((l) => l.inquiry), tab = STAGES.includes(PAGES.leads._tab) ? PAGES.leads._tab : "web";
      const tabs = `<div class="tabs lead-tabs" role="tablist">${[["web", "Website leads", leads.length], ...STAGES.map((st) => [st, st, pipe.filter((l) => l.stage === st).length])].map(([k, l, n]) => `<button role="tab" class="tab${k === tab ? " on" : ""}${k === "Dropped" ? " tab-drop" : ""}" data-ltab="${esc(k)}">${esc(l)}<span class="count">${n || ""}</span></button>`).join("")}</div>`;
      const wireTabs = () => el.querySelectorAll("[data-ltab]").forEach((b) => (b.onclick = () => { PAGES.leads._tab = b.dataset.ltab; rerender(); }));
      if (tab !== "web") return stageTab(el, rerender, pipe, tab, tabs, wireTabs);
      // Website leads: everyone who filled in a form, then the inquiries (contact forms, with their messages).
      el.innerHTML = `${tabs}<div class="card"><h2>Website leads</h2><p class="hint">Contact, assessment and other site forms, the newsletter and quiz leads are saved from now on; before this they were only emailed. Agent Readiness requests are saved from the start.</p>
        <div class="toolbar"><select id="lf"><option value="">All sources (${leads.length})</option>${sources.map((x) => `<option>${esc(x)}</option>`).join("")}</select>
        <input id="lq" placeholder="Search name, email or detail"><span class="muted" id="lc"></span></div><div class="table-wrap" id="lt"></div></div>
        <div class="card" style="margin-top:16px"><h2>Inquiries</h2><p class="hint">Contact and other site forms, with everything the person typed. Reply by email: the address links straight to it.</p>
        <div class="toolbar"><input id="iq" placeholder="Search name, email, company or message"><span class="muted" id="ic"></span></div><div class="table-wrap" id="it"></div></div>`;
      const inPipe = new Set(pipe.map((l) => String(l.email || "").toLowerCase()).filter(Boolean));
      const drawLeads = () => { const f = $("lf").value, q = $("lq").value.toLowerCase();
        const rows = leads.filter((l) => (!f || l.source === f) && (!q || `${l.name} ${l.email} ${l.detail}`.toLowerCase().includes(q)));
        $("lc").textContent = `${rows.length} shown`; $("lt").innerHTML = leadTable(rows, inPipe);
        // Add to pipeline: the lead form, filled in from what they sent.
        $("lt").querySelectorAll("[data-topipe]").forEach((b) => (b.onclick = () => { const l = rows[b.dataset.topipe];
          editForm("leads", null, rerender, { name: l.name || l.email, email: l.email, company: l.inquiry?.company || (l.source === "Quiz" ? l.detail : ""), phone: l.inquiry?.phone, source: l.source, stage: "First touched" }); })); };
      const drawInq = () => { const q = $("iq").value.toLowerCase();
        const rows = inq.filter((l) => !q || `${l.name} ${l.email} ${l.inquiry.company} ${l.inquiry.message} ${l.inquiry.topic}`.toLowerCase().includes(q));
        $("ic").textContent = `${rows.length} shown`;
        $("it").innerHTML = rows.length ? `<table><thead><tr><th>When</th><th>From</th><th>Company</th><th>Topic</th><th>Message</th></tr></thead><tbody>${rows.map((l) => { const i = l.inquiry, extra = Object.entries(i.other);
          return `<tr><td style="white-space:nowrap">${dateLabel(l.at)}<span class="muted sub2">${new Date(l.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span></td>
            <td><b>${esc(l.name)}</b>${l.email ? `<span class="sub2"><a href="mailto:${esc(l.email)}?subject=${encodeURIComponent("Re: your message to Agentized")}">${esc(l.email)}</a></span>` : ""}${i.phone ? `<span class="muted sub2">${esc(i.phone)}</span>` : ""}</td>
            <td>${esc(i.company)}</td><td>${esc(i.topic)}${i.form ? `<span class="muted sub2">${esc(i.form)}</span>` : ""}</td>
            <td class="pre inq-msg">${esc(i.message)}${extra.length ? `<span class="muted sub2">${extra.map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(" · ")}</span>` : ""}</td></tr>`; }).join("")}</tbody></table>` : empty("No inquiries yet.");
      };
      $("lf").onchange = drawLeads; $("lq").oninput = drawLeads; $("iq").oninput = drawInq; drawLeads(); drawInq(); wireTabs();
    } },

    customers: { title: "Customers", sub: "Current and past customers, jobs by month and retention.", actions: () => addBtn("customers", "Add customer"), async render(el, rerender) {
      const [cs, pipe] = await Promise.all([col("customers", true), can("leads.view") ? col("leads", true) : []]), months = lastMonths(6);
      // Closed leads without a customer profile yet: offer to make one.
      const toMake = can("customers.add") ? pipe.filter((l) => l.stage === "Closed" && !(l.customer_id && cs.some((c) => c.id === l.customer_id))) : [];
      const order = { "In delivery": 0, "On retainer": 1, Finished: 2, Left: 3 };
      const rows = cs.slice().sort((a, b) => (order[a.status] - order[b.status]) || String(b.start).localeCompare(String(a.start)));
      const offers = [...new Set(cs.map((c) => c.offer))];
      const ret = cs.filter(isRetainer), sixAgo = months[0];
      const base = ret.filter((c) => activeIn(c, sixAgo)), kept = base.filter((c) => c.status === "On retainer");
      const stayed = (c) => { const s = new Date(c.start + "T12:00:00"), e = c.end ? new Date(c.end + "T12:00:00") : new Date(); return Math.max(1, (e.getFullYear() - s.getFullYear()) * 12 + e.getMonth() - s.getMonth() + 1); };
      el.innerHTML = (toMake.length ? `<div class="card cust-make"><h2>${toMake.length} closed lead${toMake.length === 1 ? "" : "s"} ${toMake.length === 1 ? "doesn't" : "don't"} have a customer profile yet</h2><p class="hint">Make one to keep documents and notes about them as a customer. Their lead notes and documents stay linked.</p>
          <ul class="cust-make-list">${toMake.map((l) => `<li><span><b>${esc(l.company || l.name)}</b>${l.company ? `<span class="muted"> · ${esc(l.name)}</span>` : ""}${l.value ? `<span class="muted"> · ${money(l.value)}</span>` : ""}</span><span style="display:flex;gap:8px"><button type="button" class="btn btn-ghost btn-sm" data-leadpf="${esc(l.id)}">Lead profile</button><button type="button" class="btn btn-primary btn-sm" data-mkc="${esc(l.id)}">Make customer profile</button></span></li>`).join("")}</ul></div>` : "")
        + `<div class="card"><div class="table-wrap">${rows.length ? `<table><thead><tr><th>Customer</th><th>Offer</th><th>Status</th><th>Start</th><th>End</th><th class="num">Value</th><th class="num">Monthly</th><th>Added by</th><th></th></tr></thead><tbody>
          ${rows.map((c) => `<tr><td><button type="button" class="link-btn" data-cpf="${esc(c.id)}"><b>${esc(c.name)}</b></button>${(c.notes_log || []).length || (c.docs || []).length ? `<span class="muted sub2">${[(c.notes_log || []).length ? `${c.notes_log.length} note${c.notes_log.length === 1 ? "" : "s"}` : "", (c.docs || []).length ? `${c.docs.length} doc${c.docs.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</span>` : ""}</td><td>${esc(c.offer)}</td><td>${statusBadge(c.status)}</td><td>${dateLabel(c.start)}</td><td>${c.end ? dateLabel(c.end) : '<span class="muted">Ongoing</span>'}</td>
            <td class="num">${money(c.value)}</td><td class="num">${money(c.monthly)}</td><td>${whoCell(c)}</td><td class="row-actions">${c.timeline ? `<button class="btn btn-ghost btn-sm" data-tl="${esc(c.id)}">Timeline</button> ` : ""}${editBtn("customers", c.id)}</td></tr>`).join("")}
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
      el.querySelectorAll("[data-cpf]").forEach((b) => (b.onclick = () => openProfile("customers", b.dataset.cpf, rerender)));
      el.querySelectorAll("[data-leadpf]").forEach((b) => (b.onclick = () => openProfile("leads", b.dataset.leadpf, rerender)));
      el.querySelectorAll("[data-mkc]").forEach((b) => (b.onclick = () => makeCustomer(pipe.find((l) => l.id === b.dataset.mkc), (rec) => { rerender(); if (rec) openProfile("customers", rec.id, rerender); })));
      wire(el, rerender);
    } },

    outreach: { title: "Outreach", sub: "Campaigns and how they convert.", actions: () => addBtn("outreach", "Add campaign"), async render(el, rerender) {
      const cs = (await col("outreach")).slice().sort((a, b) => String(b.month).localeCompare(String(a.month)));
      const pct = (a, b) => (b ? `${((100 * (a || 0)) / b).toFixed(1)}%` : "");
      const tot = (k) => cs.reduce((a, c) => a + Number(c[k] || 0), 0);
      el.innerHTML = `<div class="card"><div class="table-wrap">${cs.length ? `<table><thead><tr><th>Campaign</th><th>Started</th><th class="num">Sent</th><th class="num">Replies</th><th class="num">Meetings</th><th class="num">Proposals</th><th class="num">Won</th><th class="num">Reply rate</th><th class="num">Win rate</th><th>Sent by</th><th>Added by</th><th></th></tr></thead><tbody>
        ${cs.map((c) => `<tr><td><b>${esc(c.campaign)}</b></td><td>${dateLabel(c.month)}</td>${["sent", "replies", "meetings", "proposals", "won"].map((k) => `<td class="num">${c[k] ?? ""}</td>`).join("")}<td class="num">${pct(c.replies, c.sent)}</td><td class="num">${pct(c.won, c.sent)}</td><td>${esc(c.sender)}</td><td>${whoCell(c)}</td><td class="row-actions">${editBtn("outreach", c.id)}</td></tr>`).join("")}
        <tr><td><b>Total</b></td><td></td>${["sent", "replies", "meetings", "proposals", "won"].map((k) => `<td class="num"><b>${tot(k)}</b></td>`).join("")}<td class="num"><b>${pct(tot("replies"), tot("sent"))}</b></td><td class="num"><b>${pct(tot("won"), tot("sent"))}</b></td><td></td><td></td><td></td></tr></tbody></table>`
        : empty("No campaigns yet. Add each campaign's numbers here.")}</div></div>
        <div class="card" style="margin-top:18px"><h2>Each outreach email</h2><p class="hint">Not connected yet. When the outreach bot writes every send to a log (date, campaign, recipient, result), it can show here email by email.</p></div>`;
      wire(el, rerender);
    } },

    money: { title: "Income & costs", sub: "Cash in and out by month, with margin.", actions: () => addBtn("finance", "Add entry"), async render(el, rerender) {
      const es = (await col("finance")).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const range = getRange("money");
      const fm = financeBy(es, rangeBuckets(range, firstOf(es, (x) => dayMs(x.date)))), daily = fm[0] && fm[0].k.length === 10;
      const every = Math.ceil(fm.length / 12);
      el.innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><h2 style="margin:0">Income vs costs</h2>
          ${rangePicker("money", range)}</div>
          ${es.length ? VS_LEGEND() + vsChart(fm.map((x) => x.income), fm.map((x) => x.costs), fm.map((x) => x.label), { fmt: shortMoney, height: 240, every }) : ""}
          <details class="fin-months" style="margin-top:10px"${es.length ? "" : " open"}><summary>${daily ? "Day by day" : "Month by month"}</summary><div class="table-wrap" style="margin-top:8px">${es.length ? `<table class="keep"><thead><tr><th>${daily ? "Day" : "Month"}</th><th class="num">Income</th><th class="num">Fixed</th><th class="num">Variable</th><th class="num">Total costs</th><th class="num">Margin</th></tr></thead><tbody>
          ${fm.map((x) => `<tr><td>${x.label}</td><td class="num">${money(x.income)}</td><td class="num">${money(x.fixed)}</td><td class="num">${money(x.variable)}</td><td class="num">${money(x.costs)}</td><td class="num"><b style="color:${x.margin < 0 ? "var(--red)" : "inherit"}">${money(x.margin)}</b></td></tr>`).join("")}</tbody></table>` : empty("No entries yet. Add each payment received and each cost. Set Repeats for ones that come back (a monthly subscription, a retainer), and each repeat counts in its month.")}</div></details></div>
        <div class="card" style="margin-top:18px"><h2>Entries</h2><div class="table-wrap">${es.length ? `<table><thead><tr><th>Date</th><th>Type</th><th class="num">Amount</th><th>Repeats</th><th>Category</th><th>Customer</th><th>Note</th><th>Added by</th><th></th></tr></thead><tbody>
          ${es.map((x) => `<tr><td>${dateLabel(x.date)}</td><td>${x.kind === "Income" ? '<span class="badge good">Income</span>' : `<span class="badge">${esc(x.kind)}</span>`}</td><td class="num">${money(x.amount)}</td><td class="muted">${esc(repeatLabel(x))}</td><td>${esc(x.category)}</td><td>${esc(x.customer)}</td><td class="muted">${esc(x.note)}</td><td>${whoCell(x)}</td><td class="row-actions">${editBtn("finance", x.id)}</td></tr>`).join("")}</tbody></table>` : empty("Nothing yet.")}</div></div>`;
      wire(el, rerender);
    } },

    // (SAMPLE_TYPES and TYPE_NAMES are defined near submitArticleForm.)
    articles: { title: "Articles", sub: "Everything published on agentized.com/articles, and what's waiting for approval.", wide: true, async render(el) {
      const [{ articles: as, drafts }, me] = await Promise.all([api("article-details"), api("me")]);
      const pubMs = (a) => Date.parse(a.published_at || ""), artRange = getRange("articles"), ab = rangeBuckets(artRange, firstOf(as, pubMs)), per = countIn(ab, as, pubMs);
      const waiting = drafts.filter((d) => d.status === "pending"), words = as.reduce((n, a) => n + a.words, 0);
      const authors = [...new Set(as.map((a) => a.author).filter(Boolean))];
      // The list's own date filter (starts on All time); rows keep their index for the details pop-up.
      const sel = calGet("art-list");
      const shown = as.map((a, i) => [a, i]).filter(([a]) => !sel || (pubMs(a) >= sel.from && pubMs(a) < sel.to));
      const tab = PAGES.articles._tab === "subs" ? "subs" : "list";
      const tabsHtml = `<div class="tabs" role="tablist"><button role="tab" class="tab${tab === "list" ? " on" : ""}" data-atab="list">Articles<span class="count">${as.length}</span></button><button role="tab" class="tab${tab === "subs" ? " on" : ""}" data-atab="subs">Submissions<span class="count">${waiting.length ? `${waiting.length} waiting` : ""}</span></button></div>`;
      const listHtml = (!as.length && me.storage === "dynamodb" ? `<div class="banner"><span>No articles in DynamoDB yet. They're still in Vercel Blob until you copy them over.</span><a class="btn btn-primary btn-sm" href="#developer">Copy on the Developer page</a></div>` : "")
        + `<div class="grid tiles">${tile("Articles live", as.length, authors.join(", "))}${tile("Waiting for approval", waiting.length, "Emailed to the author")}
          ${tile("Words published", words.toLocaleString("en-US"), as.length ? `About ${Math.round(words / as.length).toLocaleString("en-US")} per article` : "")}
          ${tile("Sources cited", as.reduce((n, a) => n + a.sources, 0), "In the Sources sections")}</div>
        <div class="ov-split"><div class="card"><div class="card-head"><div><h2>Articles</h2><p class="hint" style="margin:0">${!sel ? "" : `Showing ${shown.length} of ${as.length} (${esc(calLabel(sel))}). `}<span id="artListHint">Click a title for its summary and details.</span></p></div><span style="display:flex;gap:8px;align-items:center">${can("articles.views") ? `<button type="button" class="btn btn-ghost btn-sm art-flip" id="artFlip" aria-pressed="${!!PAGES.articles._stats}" title="Switch between article details and view stats" aria-label="Switch between article details and view stats"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h15M15 4l4 4-4 4"/><path d="M20 16H5M9 12l-4 4 4 4"/></svg></button>` : ""}${calButton("art-list")}<details class="art-samples"><summary class="btn btn-ghost btn-sm" title="Each article type's layout, filled with made-up text. Never published.">Samples</summary><div class="art-samples-menu">${SAMPLE_TYPES.map(([t, l]) => `<a href="/api/article-page?sample=${t}" target="_blank" rel="noopener">${l}</a>`).join("")}</div></details>${can("articles.delete") ? '<button type="button" class="btn btn-ghost btn-sm" id="artDelSel" disabled>Delete selected</button>' : ""}${can("articles.submit") ? '<button class="btn btn-primary btn-sm" id="artNew">Submit article</button>' : ""}</span></div><div class="table-wrap" id="artList">${shown.length ? `<table><thead><tr>${can("articles.delete") ? '<th style="width:28px"><input type="checkbox" id="artSelAll" aria-label="Select all articles"></th>' : ""}<th>Title</th><th>Type</th><th>Author</th><th>Published</th><th>Updated</th><th class="num">Words</th><th class="num">Read</th><th class="num">Sections</th><th class="num">Sources</th><th class="num">Links</th><th class="num">Images</th></tr></thead><tbody>
          ${shown.map(([a, i]) => `<tr>${can("articles.delete") ? `<td><input type="checkbox" data-asel="${esc(a.slug)}" aria-label="Select ${esc(a.title)}"></td>` : ""}<td><button class="link-btn" data-art="${i}">${esc(a.title)}</button></td><td class="muted">${a.type ? esc(TYPE_NAMES[a.type] || a.type) : ""}</td><td>${esc(a.author)}</td><td style="white-space:nowrap">${dateLabel(a.published_at)}</td><td class="muted" style="white-space:nowrap">${a.updated_at ? dateLabel(a.updated_at) : ""}</td>
            <td class="num">${a.words.toLocaleString("en-US")}</td><td class="num">${a.minutes} min</td><td class="num">${a.sections}</td><td class="num">${a.sources}</td><td class="num">${a.links}</td><td class="num">${a.images}</td></tr>`).join("")}</tbody></table>` : empty(as.length ? "No articles published in this period." : "No articles yet.")}</div></div>
        <div class="ov-side"><div class="card">${chartHead("Published", "articles", artRange)}<p class="hint">Articles published, ${byWhat(ab)}.</p>${lineChart([{ name: "Articles", color: "#2F5D45", values: per }], ab.map((x) => x.label), { every: everyOf(ab) })}</div>
          ${can("articles.views") ? `<div class="card">${chartHead("Article views", "art-views", getRange("art-views"))}<div id="artViews"><p class="muted">Loading…</p></div></div>
          <div class="card"><h2>Most read</h2><p class="hint" id="artTopHint">The 5 most-viewed articles in the same date range.</p><div id="artTop"><p class="muted">Loading…</p></div></div>` : ""}</div></div>`;
      const subsHtml = `<div class="card"><h2>Submissions</h2><p class="hint">Every article, edit and delete request sent through the MCP, newest first. Click a title to see what was sent and, for edits, what changed. Pending requests expire after 72 hours.</p><div class="table-wrap">${drafts.length ? `<table><thead><tr><th>Submitted</th><th>Author</th><th>Request</th><th>Title</th><th>Status</th><th>Expires</th>${can("articles.review") ? "<th></th>" : ""}</tr></thead><tbody>
          ${drafts.map((d, i) => `<tr><td style="white-space:nowrap">${dateLabel(d.submitted_at)}</td><td>${esc(d.author)}</td><td>${esc({ publish: "Publish", edit: "Edit", delete: "Delete" }[d.kind] || d.kind)}</td><td><button class="link-btn" data-sub="${i}">${esc(d.title || d.slug || "View")}</button></td>
            <td>${draftBadge(d)}</td><td class="muted">${d.status === "pending" && d.expires_at ? dateLabel(d.expires_at) : ""}</td>${can("articles.review") ? `<td style="white-space:nowrap">${reviewable(d) ? `<span class="rv-btns"><button type="button" class="btn btn-primary btn-sm" data-rv="approve" data-i="${i}">${REVIEW[d.kind || "publish"].yes}</button><button type="button" class="btn btn-ghost btn-sm" data-rv="deny" data-i="${i}">${REVIEW[d.kind || "publish"].no}</button>${d.kind === "delete" ? "" : `<button type="button" class="btn btn-ghost btn-sm" data-sub="${i}">Edit</button>`}</span>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table>` : empty("No submissions yet.")}</div></div>`;
      el.innerHTML = tabsHtml + (tab === "subs" ? subsHtml : listHtml);
      el.querySelectorAll("[data-atab]").forEach((b) => (b.onclick = () => { PAGES.articles._tab = b.dataset.atab; PAGES.articles.render(el); }));
      el.querySelectorAll("[data-sub]").forEach((b) => (b.onclick = () => openSubmission(drafts[b.dataset.sub])));
      el.querySelectorAll("[data-rv]").forEach((b) => (b.onclick = async () => {
        const d = drafts[b.dataset.i];
        if (!(await reviewSubmission(d, b.dataset.rv))) return;
        route();
      }));
      if (tab === "subs") return;
      // The flip button: swaps the list between article details and view stats (views, reading time, referrers, AI).
      const detailsHtml = $("artList").innerHTML, detailsHint = $("artListHint").textContent;
      const ymdOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
      const secsText = (n) => (n == null ? "" : n < 60 ? `${n}s` : `${Math.floor(n / 60)}m ${String(n % 60).padStart(2, "0")}s`);
      // paginate() puts its pager just after the table box; drop it before swapping the table or each swap adds another.
      const setList = (html) => { const box = $("artList"), nx = box.nextElementSibling; if (nx && nx.classList.contains("pager")) nx.remove(); box.innerHTML = html; box.querySelectorAll("[data-art]").forEach((b) => (b.onclick = openArt)); if (typeof bindSel === "function") { bindSel(); syncSel(); } };
      const showStats = async () => {
        const box = $("artList"), hint = $("artListHint");
        hint.textContent = "Loading view stats…";
        const from = sel ? sel.from : Math.min(...as.map(pubMs).filter(Number.isFinite), Date.now()), to = sel ? sel.to - 1 : Date.now();
        let d; try { d = await api(`article-stats?since=${ymdOf(from)}&until=${ymdOf(to)}`); } catch (e) { d = { error: e.message }; }
        if (!PAGES.articles._stats || !$("artList")) return;
        if (d.error) { hint.textContent = `Couldn't load view stats: ${d.error}`; return; }
        const by = new Map(d.articles.map((r) => [r.slug, r])), n = (v) => (v || 0).toLocaleString("en-US"), dash = '<span class="muted">–</span>';
        hint.textContent = d.vercel === "ok" ? detailsHint : `${detailsHint} Vercel ${d.vercel === "not connected" ? "isn't connected" : `didn't answer: ${d.vercel}`}, so views and referrers are missing.`;
        setList(shown.length ? `<table><thead><tr><th>Title</th><th>Author</th><th class="num">Views</th><th class="num">Visitors</th><th class="num">Avg. time</th><th>Top referrer</th><th class="num">AI referrals</th><th class="num">AI reads</th></tr></thead><tbody>
          ${shown.map(([a, i]) => { const r = by.get(a.slug) || {}, bots = Object.entries(r.ai_bots || {}).sort((x, y) => y[1] - x[1]);
            return `<tr><td><button class="link-btn" data-art="${i}">${esc(a.title)}</button></td><td>${esc(a.author)}</td><td class="num">${n(r.pageviews)}</td><td class="num">${n(r.visitors)}</td>
            <td class="num"${r.readers ? ` title="${r.readers.toLocaleString("en-US")} ${r.readers === 1 ? "reader" : "readers"}"` : ""}>${r.avg_secs != null ? secsText(r.avg_secs) : dash}</td>
            <td>${r.top_referrer ? `${esc(r.top_referrer.source)} <span class="muted">(${n(r.top_referrer.views)})</span>` : dash}</td><td class="num">${n(r.ai_referrals)}</td>
            <td class="num"${bots.length ? ` title="${esc(bots.map(([b, c]) => `${b}: ${c}`).join(", "))}"` : ""}>${n(r.ai_reads)}</td></tr>`; }).join("")}</tbody></table>` : detailsHtml);
      };
      if ($("artFlip")) $("artFlip").onclick = () => {
        PAGES.articles._stats = !PAGES.articles._stats; $("artFlip").setAttribute("aria-pressed", String(PAGES.articles._stats));
        if (PAGES.articles._stats) return showStats();
        setList(detailsHtml); $("artListHint").textContent = detailsHint;
      };
      function openArt() { openArticle(as[this.dataset.art]); }
      el.querySelectorAll("[data-art]").forEach((b) => (b.onclick = openArt));
      if (PAGES.articles._stats && $("artFlip")) showStats();
      bindCal("art-list", () => route());
      function openArticle(a) {
        const bg = modal(`<h2>${esc(a.title)}</h2>${a.cover ? `<img src="${esc(a.cover)}" alt="" style="width:100%;max-height:220px;object-fit:cover;margin-bottom:12px">` : ""}
          <p>${esc(a.summary)}</p><table><tbody>
          <tr><td class="muted">Author</td><td>${esc(a.author)}</td></tr><tr><td class="muted">Published</td><td>${dateLabel(a.published_at)}</td></tr>
          ${a.updated_at ? `<tr><td class="muted">Updated</td><td>${dateLabel(a.updated_at)}</td></tr>` : ""}
          <tr><td class="muted">Length</td><td>${a.words.toLocaleString("en-US")} words, ${a.minutes} min read, ${a.sections} sections</td></tr>
          <tr><td class="muted">Sources and links</td><td>${a.sources} sources, ${a.links} links, ${a.images} images</td></tr>
          ${a.tags.length ? `<tr><td class="muted">Tags</td><td>${a.tags.map(esc).join(", ")}</td></tr>` : ""}
          <tr><td class="muted">Type</td><td>${a.type && !a.type_label_only ? esc(TYPE_NAMES[a.type] || a.type) : can("articles.settype")
            ? `<select data-settype aria-label="Article type"><option value="">No type</option>${SAMPLE_TYPES.map(([t, l]) => `<option value="${t}"${a.type === t ? " selected" : ""}>${l}</option>`).join("")}</select> <span class="muted" style="font-size:12px">Label and filter only; the page doesn't change.</span>`
            : a.type ? `${esc(TYPE_NAMES[a.type] || a.type)} <span class="muted">(label only)</span>` : '<span class="muted">None</span>'}</td></tr></tbody></table>
          <div class="actions"><span style="display:flex;gap:8px"><a class="btn btn-green btn-sm" href="/articles/${esc(a.slug)}" target="_blank" rel="noopener">Open article</a><a class="btn btn-ghost btn-sm" href="/articles/${esc(a.slug)}.md" target="_blank" rel="noopener">Markdown</a>${can("articles.delete") ? '<button type="button" class="btn btn-ghost btn-sm" data-adel>Delete article</button>' : ""}</span><button class="btn btn-ghost" data-x>Close</button></div>`);
        bg.querySelector("[data-x]").onclick = () => bg.remove();
        const del = bg.querySelector("[data-adel]");
        if (del) del.onclick = () => { bg.remove(); deleteArticles([a.slug]); };
        const st = bg.querySelector("[data-settype]");
        if (st) st.onchange = async () => {
          if (!st.value) return;
          try { await api("article-set-type", { items: [{ slug: a.slug, article_type: st.value }] }); a.type = st.value; } catch (e) { alert(e.message); }
        };
      }
      // Select articles to delete (permission articles.delete).
      const selBtn = $("artDelSel"), picked = () => [...el.querySelectorAll("[data-asel]:checked")].map((x) => x.dataset.asel);
      const syncSel = () => { if (selBtn) { const n = picked().length; selBtn.disabled = !n; selBtn.textContent = n ? `Delete selected (${n})` : "Delete selected"; } };
      const bindSel = () => { el.querySelectorAll("[data-asel]").forEach((x) => (x.onchange = syncSel)); if ($("artSelAll")) $("artSelAll").onchange = (e) => { el.querySelectorAll("[data-asel]").forEach((x) => (x.checked = e.target.checked)); syncSel(); }; };
      bindSel();
      if (selBtn) selBtn.onclick = () => deleteArticles(picked());
      async function deleteArticles(slugs) {
        if (!slugs.length) return;
        const names = slugs.map((sl) => as.find((x) => x.slug === sl)?.title || sl);
        if (!confirm(`Delete ${slugs.length === 1 ? `"${names[0]}"` : `these ${slugs.length} articles`}? The page and the article are removed from the site right away, with their images and saved versions. This can't be undone.`)) return;
        try { await api("article-delete", { slugs }); } catch (e) { alert(e.message); }
        PAGES.articles.render(el);
      }
      if ($("artNew")) $("artNew").onclick = () => submitArticleForm(() => PAGES.articles.render(el));
      if (can("articles.views")) articleViewsCards(as);
    } },

    mcp: { title: "MCP monitor", sub: "The tools AI agents use (articles, the Product tracker, leads and the pipeline), who can use them, and every call they make.", async render(el, rerender) {
      const d = await api("mcp");
      const cur = d.tools.find((t) => t.name === PAGES.mcp._tool) || d.tools[0];
      const c = d.counts[cur.name] || { total: 0, day: 0, last: null };
      el.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="card-head"><div><h2>Server</h2><p class="hint" style="margin:0">Agents connect at <code>https://www.agentized.com/api/mcp</code>. ${d.tools.filter((t) => t.enabled).length} of ${d.tools.length} tools on.</p></div><button class="btn btn-ghost btn-sm" id="mcpRefresh">Refresh</button></div></div>
        <div class="toolbar" style="margin-bottom:14px"><label class="tool-pick"><span>Tool</span><select class="inline" id="mcpTool" aria-label="Tool">${d.tools.map((t) => { const c = (d.counts[t.name] || {}).day; return `<option value="${esc(t.name)}"${t.name === cur.name ? " selected" : ""}>${esc(t.name)}${t.enabled ? "" : " (off)"}${c ? ` · ${c} today` : ""}</option>`; }).join("")}</select></label></div>
        <div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2><code>${esc(cur.name)}</code></h2></div>
          <label class="switch"><input type="checkbox" id="mcpOn"${cur.enabled ? " checked" : ""}><span></span><b>${cur.enabled ? "On" : "Off"}</b></label></div>
          <p style="margin:0 0 12px;max-width:760px">${esc(cur.description)}</p>
          <p class="hint" style="margin:0">Inputs: ${cur.inputs.length ? cur.inputs.map((i) => `<code>${esc(i)}</code>${cur.required.includes(i) ? "*" : ""}`).join(", ") : "none"}${cur.required.length ? " (* required)" : ""}</p>
          ${d.environment !== "production" ? `<p class="hint" style="margin:12px 0 0;max-width:760px">AI agents call the MCP on the live site, and the live site doesn't log calls until the next "push live", so these counts stay at 0 here. The agent counts below come from records the live site already keeps, so they don't match yet.</p>` : ""}
          <div class="grid tiles" style="margin:16px 0 0">${tile("Calls, last 24 hours", c.day, "")}${tile("Calls logged", c.total, d.environment === "production" ? "Since logging started" : "On this deployment only")}${tile("Last call", c.last ? dateLabel(c.last) : "None", c.last ? new Date(c.last).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "")}</div></div>
        <div class="card" style="margin-bottom:18px"><h2>Agents with access</h2>${cur.uses_agent
          ? `<p class="hint">Agents an author allowed to publish, edit and delete without asking, by the author they represent. Removing one sends its future requests back to approval by email.</p><div class="table-wrap">${d.agents.length ? `<table><thead><tr><th>Representing</th><th>Agent</th><th>Allowed since</th><th class="num">Posts</th><th class="num">Edits</th><th class="num">Deletes</th><th>Last action</th><th></th></tr></thead><tbody>
            ${d.agents.map((a) => `<tr><td><b>${esc(a.author)}</b></td><td><code>${esc(a.agent.slice(0, 10))}</code></td><td>${a.granted_at ? dateLabel(a.granted_at) : ""}</td><td class="num">${a.posts}</td><td class="num">${a.edits}</td><td class="num">${a.deletes}</td><td class="muted">${a.last_action ? dateLabel(new Date(a.last_action).toISOString()) : ""}</td><td class="row-actions"><button class="btn btn-ghost btn-sm" data-rmagent="${esc(a.id)}">Remove</button></td></tr>`).join("")}</tbody></table>` : empty("No agent has been allowed to act without asking. Every request goes to the author by email.")}</div>`
          : `<p class="hint" style="margin:0">This tool doesn't use an agent token. Any connected agent can call it.</p>`}</div>
        <div class="card"><div class="card-head"><div><h2>Logs</h2><p class="hint" style="margin:0">The last 100 calls to <code>${esc(cur.name)}</code>. Agent IDs, account keys, files and article text are never logged.</p></div></div><div class="table-wrap" id="mcpLogs"><div class="muted">Loading…</div></div></div>
        ${can("agentkeys.manage") ? '<div class="card" style="margin-top:18px" id="akAll"></div>' : ""}`;
      if ($("akAll")) agentKeysCard($("akAll"), true);
      $("mcpTool").onchange = (e) => { PAGES.mcp._tool = e.target.value; rerender(); };
      if (!can("mcp.toggle")) $("mcpOn").disabled = true;
      if (!can("mcp.revoke")) el.querySelectorAll("[data-rmagent]").forEach((b) => b.remove());
      $("mcpRefresh").onclick = rerender;
      $("mcpOn").onchange = async (e) => {
        const on = e.target.checked;
        if (!on && !confirm(`Turn off ${cur.name}? Agents won't see it and calls to it will be refused.`)) { e.target.checked = true; return; }
        await api("mcp-toggle", { tool: cur.name, enabled: on }); rerender();
      };
      el.querySelectorAll("[data-rmagent]").forEach((b) => (b.onclick = async () => {
        if (!confirm("Remove this agent's access? Its future requests will need the author's approval by email.")) return;
        await api("mcp-remove-agent", { id: b.dataset.rmagent }); rerender();
      }));
      const { logs } = await api("mcp-logs", { tool: cur.name }, "GET");
      if (!$("mcpLogs")) return;
      const detail = (o) => Object.entries(o || {}).map(([k, v]) => `${esc(k.replace(/_/g, " "))}: ${esc(Array.isArray(v) ? v.join(", ") : v)}`).join(" · ");
      $("mcpLogs").innerHTML = logs.length ? `<table><thead><tr><th>Time</th><th>Result</th><th>Representing</th><th>Agent</th><th>Sent</th><th>Outcome</th><th class="num">ms</th><th>Client</th></tr></thead><tbody>
        ${logs.map((l) => `<tr><td style="white-space:nowrap">${dateLabel(l.at)} ${new Date(l.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}</td>
          <td>${l.ok ? '<span class="badge good">OK</span>' : '<span class="badge bad">Error</span>'}</td><td>${l.account ? `${esc(nameOf(l.account))}<span class="muted sub2">agent key</span>` : esc(l.author || "")}</td><td>${l.agent ? `<code>${esc(l.agent.slice(0, 10))}</code>` : ""}</td>
          <td class="muted">${detail(l.args)}</td><td>${l.ok ? detail(l.result) : `<span style="color:var(--red)">${esc(l.error)}</span>`}</td><td class="num">${l.ms ?? ""}</td><td class="muted">${esc(l.client || "")}</td></tr>`).join("")}</tbody></table>`
        : empty("No calls logged yet. Calls are logged from this update on.");
      labelCells($("mcpLogs"));
    } },

    settings: { title: "Settings", sub: "General setup, integration keys, email and security.", async render(el, rerender) {
      if (sessionStorage.getItem("stab")) { PAGES.settings._tab = sessionStorage.getItem("stab"); sessionStorage.removeItem("stab"); }
      const tabs = [["general", "General", "general.view"], ["map", "Data map", "datamap.view"], ["integrations", "Integrations", "integrations.view"], ["firewall", "Firewall", "firewall.view"], ["email", "Email", "email.view"],
        ["people", "People", "people.view"], ["roles", "Roles & permissions", "roles.view"], ["logs", "Log settings", "logsettings.view"], ["news", "News feed", "newsfeed.view"], ["security", "Sign-in & security", null]].filter(([, , p]) => !p || can(p));
      const cur = tabs.some(([k]) => k === PAGES.settings._tab) ? PAGES.settings._tab : tabs[0][0];
      el.innerHTML = `<div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" class="tab${k === cur ? " on" : ""}" data-stab="${k}">${l}</button>`).join("")}</div><div id="stabBody"><div class="muted">Loading…</div></div>`;
      el.querySelectorAll("[data-stab]").forEach((b) => (b.onclick = () => { PAGES.settings._tab = b.dataset.stab; PAGES.settings._role = undefined; rerender(); }));
      const onTab = el.querySelector(".tab.on"); if (onTab) onTab.parentElement.scrollLeft = onTab.offsetLeft - 16;
      const body = $("stabBody"), row = (k, v) => `<tr><td class="muted" style="width:220px">${k}</td><td>${v}</td></tr>`;
      if (cur === "general" || cur === "email") {
        const [g, me] = await Promise.all([api("general"), api("me")]);
        body.innerHTML = cur === "general"
          ? `<div class="card"><h2>General</h2><table><tbody>${row("This deployment", `${esc(g.environment === "production" ? "Live site" : g.environment === "preview" ? "Staging" : g.environment)}${g.branch ? ` (branch <code>${esc(g.branch)}</code>${g.commit ? `, <code>${esc(g.commit)}</code>` : ""})` : ""}`)}
              ${row("Live site", `<a href="${esc(me.live_url)}" target="_blank" rel="noopener">${esc(me.live_url)}</a>`)}${row("Staging", `<a href="${esc(me.staging_url)}" target="_blank" rel="noopener">Open staging</a> <span class="muted">(Vercel login)</span>`)}
              ${row("Storage", g.storage.backend === "dynamodb" ? `Amazon DynamoDB <code>${esc(g.storage.table)}</code>` : "Not connected")}${row("MCP server", `<code>${esc(g.mcp_url)}</code>`)}</tbody></table></div>`
          : `<div class="card"><h2>Email</h2><table><tbody>${row("Provider", esc(g.email.provider))}${row("Status", g.email.configured ? '<span class="badge good">Connected</span>' : '<span class="badge bad">Not set up</span>')}${row("Sends from", g.email.from ? esc(g.email.from) : "Not set")}</tbody></table>
              <p class="hint" style="margin:14px 0 0">The Resend key and sender are set in Vercel (Settings → Environment Variables: <code>RESEND_API_KEY</code>, <code>MAIL_FROM</code>), and changes apply to the next deploy. If an address hard-bounces or reports spam, Resend stops all mail to it until it is removed from the suppression list in the Resend dashboard.</p></div>`;
      } else if (cur === "firewall") {
        body.innerHTML = firewallCard(await api("firewall"));
      } else if (cur === "map") {
        const { map, counts } = await api("data-map");
        const st = PAGES.settings._map || (PAGES.settings._map = { closed: new Set(), open: new Set(), mode: "map", latest: {}, log: { days: 7, group: "", unit: "", action: "", who: "", q: "" } });
        const parent = {}, byId = {};
        (function index(n) { byId[n.id] = n; (n.children || []).forEach((c) => { parent[c.id] = n.id; index(c); }); })(map);
        // Colour coding: each group has a colour (lib/data-map.js); its units, links and log entries wear it.
        const groupOf = (id) => { let g = id; while (parent[g] && parent[g] !== "root") g = parent[g]; return byId[g] && parent[g] === "root" ? byId[g] : null; };
        const colorOf = (id) => (groupOf(id) || {}).color || "#BDBDBD";
        const sw = (id, sq) => `<i class="sw${sq ? " sq" : ""}" style="--c:${colorOf(id)}"></i>`;
        const unitChip = (id, attr = "data-go") => `<button type="button" class="chip link" ${attr}="${esc(id)}">${sw(id)}${esc(byId[id] ? byId[id].name : "Other")}</button>`;
        const canLog = can("masterlog.view");
        // A group's count is the sum of its units; null when none of them is stored on the site.
        const total = (n) => { if (!n.children) return counts[n.id] ?? null; const v = n.children.map(total).filter((x) => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
        const ind = (levels) => `<span class="ind">${levels.map((k) => `<i class="${k}"></i>`).join("")}</span>`;
        const TAGCLS = { Secret: "sec", Public: "pub", External: "ext", Log: "", Private: "", Expires: "", Setting: "", "Email only": "ext" };
        const walk = (n, depth, guides, last) => {
          const kids = n.children, lines = [...guides, ...(depth ? [last ? "t" : "l"] : [])];
          const open = kids ? !st.closed.has(n.id) : st.open.has(n.id);
          const count = kids ? total(n) : counts[n.id];
          let h = `<div class="dm-row${!kids && open ? " sel" : ""}" style="--c:${colorOf(n.id)}" data-${kids ? "g" : "u"}="${esc(n.id)}" id="dm-${esc(n.id)}">${ind(lines)}
            <span class="tog">${open ? "▾" : "▸"}</span><span class="nm ${depth === 0 ? "root" : kids ? "grp" : ""}">${depth ? sw(n.id, kids) : ""}${esc(n.name)}${(n.tags || []).map((t) => `<span class="tag ${TAGCLS[t] || ""}">${esc(t)}</span>`).join("")}</span>
            <span class="cnt">${count === null || count === undefined ? (kids ? "" : "Not stored here") : `${count.toLocaleString("en-US")} ${count === 1 ? "record" : "records"}`}</span>${!kids && n.prefixes && n.prefixes.length ? `<button type="button" class="icon-btn dm-eye" data-pic="${esc(n.id)}" title="Picture for ${esc(n.name)}" aria-label="See the picture for ${esc(n.name)}"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6z"/><circle cx="10" cy="10" r="2.5"/></svg></button>` : ""}</div>`;
          const g2 = [...guides, ...(depth ? [last ? "" : "v"] : [])];
          if (!kids && open) {
            const links = (n.links || []).filter((id) => byId[id]);
            h += `<div class="dm-detail" style="--c:${colorOf(n.id)}">${ind(g2)}<div class="dm-body">
              <p>${esc(n.about)}</p>
              <dl><dt>Stored at</dt><dd>${n.prefixes.length ? n.prefixes.map((x) => `<code>${esc(x)}</code>`).join(" ") : "Not stored on the site"}</dd>
              <dt>Fields</dt><dd>${n.fields.map((f) => `<span class="chip">${esc(f)}</span>`).join("")}</dd>
              <dt>Comes from</dt><dd>${esc(n.from)}</dd><dt>Used by</dt><dd>${esc(n.uses)}</dd>
              ${links.length ? `<dt>Connected to</dt><dd>${links.map((id) => `<button type="button" class="chip link" data-go="${esc(id)}">${sw(id)}${esc(byId[id].name)}<span class="muted"> · ${esc(groupOf(id) ? groupOf(id).name : "")}</span> →</button>`).join("")}</dd>` : ""}
              ${canLog && n.prefixes.length ? `<dt>Latest changes</dt><dd><div class="dm-latest" data-latest="${esc(n.id)}">${latestHtml(n.id)}</div><button type="button" class="link-btn" data-mlunit="${esc(n.id)}">Open in master log →</button></dd>` : ""}</dl></div></div>`;
          }
          if (kids && open) kids.forEach((c, i) => { h += walk(c, depth + 1, g2, i === kids.length - 1); });
          return h;
        };
        const ACT = { create: ["good", "Created"], update: ["warn", "Changed"], delete: ["bad", "Deleted"], action: ["", "Action"] };
        const actorHtml = (a) => (!a ? '<span class="muted">—</span>' : /@agentized\.com$/i.test(a) ? who(a) : esc(a));
        const when = (at) => `${dateLabel(at)} <span class="muted">${new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>`;
        function latestHtml(id) {
          const l = st.latest[id];
          if (!l) return '<span class="muted">Loading…</span>';
          if (!l.length) return '<span class="muted">No changes in the last 30 days.</span>';
          return l.map((e) => `<div class="ml-mini"><span class="badge ${ACT[e.action][0]}">${ACT[e.action][1]}</span> ${esc(e.what || e.label || e.path.split("/").pop())} <span class="muted">· ${actorHtml(e.actor)} · ${when(e.at)}</span></div>`).join("");
        }
        // Fetch the latest changes for units that are open and not loaded yet.
        const loadLatest = () => { if (!canLog) return;
          body.querySelectorAll("[data-latest]").forEach((el) => { const id = el.dataset.latest; if (st.latest[id]) return; st.latest[id] = null;
            api(`master-log?days=30&limit=5&unit=${encodeURIComponent(id)}`).then((r) => { st.latest[id] = r.entries; const box = body.querySelector(`[data-latest="${id}"]`); if (box) box.innerHTML = latestHtml(id); }).catch(() => {}); }); };
        const head = () => `<div class="dm-top">${canLog ? `<span class="seg" role="tablist"><button type="button" data-mode="map" class="${st.mode === "map" ? "on" : ""}">Map</button><button type="button" data-mode="log" class="${st.mode === "log" ? "on" : ""}">Master log</button></span>` : ""}
          <span class="dm-legend">${map.children.map((g) => `<button type="button" data-go="${esc(g.id)}">${sw(g.id, true)}${esc(g.name)}</button>`).join("")}</span></div>`;
        // The master log: every create, change and delete across the site, newest first.
        async function drawLog() {
          const f = st.log, units = Object.values(byId).filter((n) => !n.children && n.prefixes && n.prefixes.length && (!f.group || parent[n.id] === f.group));
          body.innerHTML = head() + `<div class="card"><div class="toolbar">
              <select class="inline" data-f="days">${[[1, "Today"], [7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"]].map(([v, l]) => `<option value="${v}"${f.days === v ? " selected" : ""}>${l}</option>`).join("")}</select>
              <select class="inline" data-f="group"><option value="">All groups</option>${map.children.map((g) => `<option value="${esc(g.id)}"${f.group === g.id ? " selected" : ""}>${esc(g.name)}</option>`).join("")}</select>
              <select class="inline" data-f="unit"><option value="">All units</option>${units.map((n) => `<option value="${esc(n.id)}"${f.unit === n.id ? " selected" : ""}>${esc(n.name)}</option>`).join("")}</select>
              <select class="inline" data-f="action"><option value="">Every action</option>${Object.entries(ACT).map(([k, [, l]]) => `<option value="${k}"${f.action === k ? " selected" : ""}>${l} only</option>`).join("")}</select>
              <select class="inline" data-f="who" id="mlWho"><option value="">Everyone</option></select>
              <input data-f="q" placeholder="Search what, person, path" value="${esc(f.q)}">
              <button type="button" class="btn btn-ghost btn-sm" id="mlRefresh">Refresh</button></div>
            <p class="hint" id="mlSum">Loading…</p><div class="table-wrap" id="mlT"></div><div id="mlMoreBox"></div></div>`;
          const qs = (extra = "") => `master-log?days=${f.days}&limit=300${f.group ? `&group=${f.group}` : ""}${f.unit ? `&unit=${encodeURIComponent(f.unit)}` : ""}${f.action ? `&action=${f.action}` : ""}${extra}`;
          let rows = [], total = 0, more = null;
          const table = () => {
            const people = [...new Set(rows.map((e) => e.actor || ""))].sort();
            $("mlWho").innerHTML = `<option value="">Everyone</option>${people.map((a) => `<option value="${esc(a)}"${f.who === a ? " selected" : ""}>${esc(!a ? "Nobody recorded" : /@/.test(a) && !/\s/.test(a) ? nameOf(a) : a)}</option>`).join("")}`;
            const q = f.q.toLowerCase(), shown = rows.filter((e) => (!f.who || (e.actor || "") === f.who) && (!q || `${e.what || ""} ${e.label} ${e.actor} ${e.via} ${e.path} ${e.op}`.toLowerCase().includes(q)));
            $("mlSum").textContent = `${total.toLocaleString("en-US")} ${total === 1 ? "entry" : "entries"} ${f.days === 1 ? "today" : `in the last ${f.days} days`}; ${rows.length.toLocaleString("en-US")} loaded${q || f.who ? `, ${shown.length} match` : ""}.`;
            $("mlT").innerHTML = shown.length ? `<table><thead><tr><th>When</th><th>Unit</th><th>Action</th><th>What</th><th>Who</th><th>Via</th><th>Path</th></tr></thead><tbody>${shown.map((e) => `<tr style="--c:${colorOf(e.unit)}">
                <td style="white-space:nowrap">${when(e.at)}</td><td>${unitChip(e.unit)}</td><td><span class="badge ${ACT[e.action] ? ACT[e.action][0] : ""}">${ACT[e.action] ? ACT[e.action][1] : esc(e.action)}</span></td>
                <td>${e.what ? `${esc(e.what)}${e.label && !e.what.includes(e.label) ? `<span class="sub2">${esc(e.label)}</span>` : ""}` : esc(e.label || "")}</td><td>${actorHtml(e.actor)}</td><td class="muted">${esc(e.via)}${e.op ? `<span class="sub2">${esc(e.op)}</span>` : ""}</td><td>${e.path ? `<span class="path-cell"><button type="button" class="copy-path" data-copy="${esc(e.path)}" title="Copy full path" aria-label="Copy full path"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5"/></svg></button><code class="path" title="${esc(e.path)}">${esc(e.path.split("/").pop())}</code></span>` : ""}</td></tr>`).join("")}</tbody></table>`
              : empty("Nothing logged for this filter yet. Every create, change and delete from now on shows up here.");
            $("mlT").querySelectorAll(".copy-path").forEach((b) => (b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => { b.classList.add("done"); b.title = "Copied"; setTimeout(() => { b.classList.remove("done"); b.title = "Copy full path"; }, 1500); })));
            $("mlMoreBox").innerHTML = more ? '<p style="margin:12px 0 0"><button type="button" class="btn btn-ghost btn-sm" id="mlMore">Load older entries</button></p>' : "";
            if ($("mlMore")) $("mlMore").onclick = async () => { const r = await api(qs(`&before=${encodeURIComponent(more)}`)); rows = rows.concat(r.entries); more = r.more; table(); };
          };
          body.querySelectorAll("[data-f]").forEach((el) => (el[el.tagName === "INPUT" ? "oninput" : "onchange"] = () => {
            const k = el.dataset.f; f[k] = k === "days" ? Number(el.value) : el.value;
            if (k === "group") f.unit = "";
            if (k === "q" || k === "who") table(); else drawLog();
          }));
          $("mlRefresh").onclick = () => drawLog();
          try { const r = await api(qs()); rows = r.entries; total = r.total; more = r.more; table(); } catch (x) { $("mlSum").textContent = x.message; }
        }
        const draw = () => {
          if (canLog && st.mode === "log") return drawLog();
          body.innerHTML = head() + `<div class="card-head" style="margin:4px 0 10px"><p class="hint" style="margin:0">Everything the site stores, by area. Click a group to fold it, or a unit to see what it holds and what it's connected to.</p>
            <span style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" data-dm="open">Open all</button><button class="btn btn-ghost btn-sm" data-dm="close">Close all</button></span></div><div class="dm-tree">${walk(map, 0, [], true)}</div>`;
          loadLatest();
        };
        draw();
        body.onclick = (e) => {
          const go = e.target.closest("[data-go]"), g = e.target.closest("[data-g]"), u = e.target.closest("[data-u]"), all = e.target.closest("[data-dm]");
          const mode = e.target.closest("[data-mode]"), mlu = e.target.closest("[data-mlunit]"), pic = e.target.closest("[data-pic]");
          if (pic) { const g = groupOf(pic.dataset.pic); typePicture(pic.dataset.pic, byId[pic.dataset.pic].name, g && g.id, colorOf(pic.dataset.pic)); return; }
          if (mode) { st.mode = mode.dataset.mode; draw(); return; }
          if (mlu) { st.mode = "log"; st.log.unit = mlu.dataset.mlunit; st.log.group = ""; draw(); return; }
          if (go && st.mode === "log") st.mode = "map";
          if (all) { const units = Object.values(byId).filter((n) => !n.children).map((n) => n.id);
            if (all.dataset.dm === "open") { st.closed.clear(); units.forEach((id) => st.open.add(id)); } else { st.open.clear(); } draw(); return; }
          if (go) { const id = go.dataset.go; st.open.add(id); for (let p = parent[id]; p; p = parent[p]) st.closed.delete(p); draw();
            const row = $("dm-" + id); if (row) { row.scrollIntoView({ block: "center", behavior: "smooth" }); row.classList.add("flash"); setTimeout(() => row.classList.remove("flash"), 1200); } return; }
          if (g) { const id = g.dataset.g; st.closed.has(id) ? st.closed.delete(id) : st.closed.add(id); draw(); return; }
          if (u) { const id = u.dataset.u; st.open.has(id) ? st.open.delete(id) : st.open.add(id); draw(); }
        };
      } else if (cur === "integrations") {
        const { integrations: list } = await api("integrations");
        const topics = [...new Set(list.map((i) => i.topic))];
        body.innerHTML = `<p class="hint">Keys are stored on the server and never shown again in full. Vercel and Google Search Console feed the Engagement page; Instagram and X feed Social media. A locked integration's keys can't be changed or removed until it's unlocked.</p>`
          + topics.map((t) => `<h3 class="topic">${esc(t)}</h3><div class="grid two">${list.filter((i) => i.topic === t).map((i) => {
            const any = Object.values(i.values).some(Boolean), lockBtn = can("integrations.lock");
            return `<div class="card integ"><div class="card-head"><h2>${esc(i.name)}</h2><span style="display:flex;align-items:center;gap:10px">${i.ready ? '<span class="badge good">Keys saved</span>' : any ? '<span class="badge warn">Missing required</span>' : '<span class="badge">Not set up</span>'}
              <button type="button" class="icon-lock${i.locked ? " on" : ""}" data-ilock="${esc(i.id)}" title="${i.locked ? "Locked. Click to unlock" : "Lock"}" aria-label="${i.locked ? `Unlock ${esc(i.name)}` : `Lock ${esc(i.name)}`}"${lockBtn ? "" : " disabled"}>${LOCK(i.locked)}</button></span></div>
              <p style="margin:0 0 6px;font-size:.9rem"><b>Used for:</b> ${esc(i.uses)}</p><p class="hint" style="margin:0 0 12px">${esc(i.needs)} <a href="${esc(i.docs)}" target="_blank" rel="noopener">Docs</a></p>
              <form data-integ="${esc(i.id)}">${i.fields.map((f) => { const v = i.values[f.name];
                return `<label class="field"><span>${esc(f.label)}${f.required ? " *" : ""}</span><input name="${esc(f.name)}" type="${f.secret ? "password" : "text"}" autocomplete="off" spellcheck="false" ${f.secret ? `placeholder="${v ? `Saved ${esc(v.hint)}. Type to replace` : ""}"` : `value="${esc(v?.value || "")}"`}></label>`; }).join("")}
              ${i.locked ? `<p class="by">Locked by ${who(i.locked_by)}${i.locked_at ? ` on ${dateLabel(i.locked_at)}` : ""}. Unlock it to change or remove the keys.</p>` : `<div class="actions" style="margin-top:4px">${any && can("integrations.clear") ? '<button type="button" class="btn btn-ghost btn-sm" data-clear>Remove keys</button>' : "<span></span>"}${can("integrations.edit") ? '<button class="btn btn-primary btn-sm">Save</button>' : ""}</div>`}
              <div class="msg" hidden></div>${i.updated_at ? `<p class="by">Last changed ${dateLabel(i.updated_at)} by ${who(i.updated_by)}</p>` : ""}</form></div>`; }).join("")}</div>`).join("");
        body.querySelectorAll("form[data-integ]").forEach((f) => { if (!can("integrations.edit") || list.find((i) => i.id === f.dataset.integ).locked) f.querySelectorAll("input").forEach((i) => (i.disabled = true)); });
        body.querySelectorAll("[data-ilock]").forEach((b) => (b.onclick = async () => {
          const i = list.find((x) => x.id === b.dataset.ilock);
          if (i.locked && !confirm(`Unlock ${i.name}? Its keys can then be changed or removed.`)) return;
          try { await api("integration-lock", { id: i.id, locked: !i.locked }); rerender(); } catch (x) { alert(x.message); }
        }));
        body.querySelectorAll("form[data-integ]").forEach((f) => {
          const id = f.dataset.integ, def = list.find((i) => i.id === id), msg = f.querySelector(".msg");
          f.onsubmit = async (e) => {
            e.preventDefault(); const values = {};
            def.fields.forEach((fd) => { const v = f.elements[fd.name].value; if (!fd.secret || v) values[fd.name] = v; });
            try { await api("integration-save", { id, values }); rerender(); } catch (x) { msg.className = "msg msg-err"; msg.textContent = x.message; msg.hidden = false; }
          };
          const clr = f.querySelector("[data-clear]");
          if (clr) clr.onclick = async () => { if (!confirm(`Remove all saved ${def.name} keys?`)) return; await api("integration-clear", { id }); rerender(); };
        });
      } else if (cur === "people") {
        await renderPeople(body, rerender);
      } else if (cur === "roles") {
        await renderRoles(body, rerender);
      } else if (cur === "logs") {
        await renderLogSettings(body, rerender);
      } else if (cur === "news") {
        await renderNewsSettings(body);
      } else {
        await PAGES.account.render(body, rerender);
        body.insertAdjacentHTML("beforeend", `<div class="card" style="margin-top:16px"><h2>How sign-in works</h2><table><tbody>${row("Who can sign in", "Only @agentized.com addresses")}${row("Sign-in methods", "Password, then a passkey (Windows Hello, Face ID, Touch ID), or an emailed code as backup")}${row("Sessions", "12 hours, then sign in again")}${row("New teammates", "One-time setup links, valid 24 hours")}</tbody></table></div>`);
      }
    } },

    engagement: { title: "Engagement", sub: "Who signs up, takes the quiz and fills in forms on the site.", wide: true, async render(el, rerender) {
      // One date range for the whole page (the same choices as every chart). Fetch enough days back, then keep only the range.
      const range = getRange("engagement"), tab = PAGES.engagement._tab || "web", pre = range === "all" ? null : rangeBuckets(range);
      const days = pre ? Math.min(3650, Math.ceil((Date.now() - pre[0].from) / 864e5) + 1) : 3650, raw = await api(`engagement?days=${days}${pre ? `&until=${pre[pre.length - 1].k.length === 10 ? pre[pre.length - 1].k : new Date(pre[pre.length - 1].to - 864e5).toISOString().slice(0, 10)}` : ""}`);
      const at = (r, k = "at") => Date.parse(r[k] || "") || 0;
      const eb = pre || rangeBuckets("all", Math.min(Date.now(), ...[...raw.newsletter, ...raw.forms, ...raw.readiness].map((r) => at(r)).filter(Boolean), ...raw.quiz.map((r) => at(r, "started")).filter(Boolean)));
      const lo = eb[0].from, hi = eb[eb.length - 1].to, inR = (k = "at") => (r) => { const t = at(r, k); return t >= lo && t < hi; };
      const d = { ...raw, newsletter: raw.newsletter.filter(inR()), forms: raw.forms.filter(inR()), readiness: raw.readiness.filter(inR()), quiz: raw.quiz.filter(inR("started")) };
      const tabs = [["web", "Site analytics"], ["site", "Frontend engagement"], ...(can("engagement.search") ? [["search", "Search performance"]] : [])];
      const sq = tab === "search" ? await api(`search?days=${days}${pre ? `&until=${new Date(Math.min(Date.now(), eb[eb.length - 1].to - 1)).toISOString().slice(0, 10)}` : ""}`).catch((x) => ({ connected: true, error: x.message })) : null;
      el.innerHTML = `<div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" class="tab${k === tab ? " on" : ""}" data-etab="${k}">${l}</button>`).join("")}</div>
        <div class="toolbar" style="margin-bottom:14px">${rangePicker("engagement", range)}</div>
        ${tab === "web" ? `<div id="siteTab">${siteTab(d.web, d.track, eb, range)}</div>` : tab === "search" ? `<div id="searchTab">${searchTab(sq, eb)}</div>` : `<div id="frontTab">${frontTab(d, eb, range)}</div>`}`;
      const gi = el.querySelector("[data-goint]"); if (gi) gi.onclick = () => sessionStorage.setItem("stab", "integrations");
      el.querySelectorAll("[data-etab]").forEach((x) => (x.onclick = () => { PAGES.engagement._tab = x.dataset.etab; rerender(); }));
      if (tab === "web") {
        const pages = (d.web && d.web.pages) || [];
        const draw = async () => { $("siteTab").innerHTML = siteTab(d.web, d.track, eb, range); if ($("srcCard")) await sourcesCard(eb, pages); };
        if ($("srcCard")) sourcesCard(eb, pages);
        // Click a small graph to make it the big one; the breakdowns underneath switch to match it.
        onSwap($("siteTab"), (k) => (PAGES.engagement._siteBig = k), draw);
      } else if (tab === "search") {
        onSwap($("searchTab"), (k) => (PAGES.engagement._searchBig = k), () => { $("searchTab").innerHTML = searchTab(sq, eb); });
        // Check now (Page indexing): runs the indexing check, then reloads the tab.
        $("searchTab").addEventListener("click", async (e) => {
          const b = e.target.closest("[data-idxcheck]"); if (!b) return;
          b.disabled = true; $("idxMsg").textContent = "Checking every page with Google… this can take a minute.";
          try { await api("search-index-check", {}); PAGES.engagement._searchBig = "indexing"; await rerender(); }
          catch (x) { const m = $("idxMsg"); if (m) m.textContent = x.message; b.disabled = false; }
        });
      }
      else onSwap($("frontTab"), (k) => (PAGES.engagement._frontBig = k), () => { $("frontTab").innerHTML = frontTab(d, eb, range); });
    } },

    social: { title: "Social media", sub: "Instagram and X: followers, reach and how each post did.", wide: true, async render(el, rerender) {
      const range = getRange("social"), net = PAGES.social._net || "instagram", pre = range === "all" ? null : rangeBuckets(range);
      const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
      const days = pre ? Math.min(730, Math.ceil((Date.now() - pre[0].from) / 864e5) + 1) : 730;
      const until = pre ? ymd(Math.min(Date.now(), pre[pre.length - 1].to - 1)) : "";
      const key = `${days}|${until}`;
      if (!PAGES.social._cache || PAGES.social._cache.key !== key) {
        el.innerHTML = `<p class="muted">Loading from Instagram and X…</p>`;
        PAGES.social._cache = { key, d: await api(`social?days=${days}${until ? `&until=${until}` : ""}`) };
      }
      const all = PAGES.social._cache.d, d = all[net];
      const first = d && d.posts && d.posts.length ? Math.min(...d.posts.map((p) => Date.parse(p.at))) : Date.now();
      const eb = pre || rangeBuckets("all", first);
      el.innerHTML = `<div class="tabs" role="tablist">${[["instagram", "Instagram"], ["x", "X"]].map(([k, l]) => `<button role="tab" class="tab${k === net ? " on" : ""}" data-snet="${k}"${k === "x" ? ' aria-label="X" title="X"' : ""}>${BRAND[k]}${k === "x" ? "" : l}</button>`).join("")}</div>
        <div class="toolbar" style="margin-bottom:14px">${rangePicker("social", range)}<button type="button" class="btn btn-ghost btn-sm" data-sreload>Refresh</button>${can("social.sync") ? `<button type="button" class="btn btn-ghost btn-sm" data-ssync title="Save new Instagram posts (for the News feed) and today's follower counts now. Runs by itself every 15 minutes.">Check for new posts now</button><span class="hint" id="syncMsg" style="margin:0"></span>` : ""}</div>
        <div id="socialTab">${socialTab(net, d, eb)}</div>`;
      el.querySelectorAll("[data-snet]").forEach((x) => (x.onclick = () => { PAGES.social._net = x.dataset.snet; rerender(); }));
      el.querySelector("[data-sreload]").onclick = () => { PAGES.social._cache = null; rerender(); };
      const sy = el.querySelector("[data-ssync]");
      if (sy) sy.onclick = async () => {
        sy.disabled = true; $("syncMsg").textContent = "Checking…";
        try { const r = await api("social-sync", {}); PAGES.social._cache = null; await rerender(); const m = $("syncMsg"); if (m) m.textContent = `${r.instagram_new} new Instagram post${r.instagram_new === 1 ? "" : "s"} saved${r.followers.length ? ", follower counts saved" : ""}${r.errors.length ? `. ${r.errors.join(" ")}` : "."}`; }
        catch (e) { $("syncMsg").textContent = e.message; sy.disabled = false; }
      };
      $("socialTab").addEventListener("click", (e) => {
        const b = e.target.closest("[data-stog]"); if (!b) return;
        const h = socHidden(net); h.has(b.dataset.stog) ? h.delete(b.dataset.stog) : h.add(b.dataset.stog);
        try { localStorage.setItem("agz-soc-hide-" + net, JSON.stringify([...h])); } catch {}
        $("socialTab").innerHTML = socialTab(net, d, eb);
      });
      if ($("socialTab").querySelector(".sg")) onSwap($("socialTab"), (k) => (PAGES.social[`_big_${net}`] = k), () => { $("socialTab").innerHTML = socialTab(net, d, eb); });
    } },

    meetings: { title: "Meetings", sub: "Calendar, what was discussed and the goals that came out of it.", actions: () => addBtn("meetings", "Add meeting"), async render(el, rerender) {
      const ms = await col("meetings");
      const now = new Date(); let y = PAGES.meetings._y ?? now.getFullYear(), m = PAGES.meetings._m ?? now.getMonth();
      const addable = can("meetings.add"); // click a day to add a meeting on it
      const first = new Date(y, m, 1), startDow = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
      let cal = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="dow">${d}</div>`).join("");
      for (let i = 0; i < startDow; i++) cal += `<div class="out"></div>`;
      for (let d = 1; d <= days; d++) {
        const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, today = y === now.getFullYear() && m === now.getMonth() && d === now.getDate();
        cal += `<div class="${today ? "today" : ""}${addable ? " addable" : ""}" data-day="${iso}"${addable ? ` title="Add a meeting on ${dateLabel(iso)}"` : ""}><b>${d}</b>${ms.filter((x) => x.date === iso).map((x) => `<span class="ev" data-edit="meetings|${esc(x.id)}" title="${esc(x.with)}">${esc(x.with)}</span>`).join("")}</div>`;
      }
      const list = ms.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      el.innerHTML = `<div class="card"><div class="card-head"><h2>${MON[m]} ${y}</h2><span style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" id="prevM">‹</button><button class="btn btn-ghost btn-sm" id="todayM">Today</button><button class="btn btn-ghost btn-sm" id="nextM">›</button></span></div><div class="cal">${cal}</div></div>
        <div class="card" style="margin-top:18px"><h2>Notes and goals</h2><p class="hint">Calendar and transcript connections aren't set up yet, so meetings are added here. Summaries can be generated from transcripts once one is connected.</p>
        <div class="table-wrap">${list.length ? `<table><thead><tr><th>Date</th><th>Meeting</th><th>Link</th><th>What was discussed</th><th>Potential goals</th><th>Added by</th><th></th></tr></thead><tbody>
        ${list.map((x) => `<tr><td style="white-space:nowrap">${dateLabel(x.date)}</td><td><b>${esc(x.with)}</b></td><td>${x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener">Join</a>` : ""}</td><td class="pre">${esc(x.discussed)}</td><td class="pre">${esc(x.goals)}</td><td>${whoCell(x)}</td><td class="row-actions">${editBtn("meetings", x.id)}</td></tr>`).join("")}</tbody></table>` : empty("No meetings yet.")}</div></div>`;
      const go = (dm) => { const d = new Date(y, m + dm, 1); PAGES.meetings._y = d.getFullYear(); PAGES.meetings._m = d.getMonth(); rerender(); };
      if (addable) el.querySelectorAll("[data-day]").forEach((c) => (c.onclick = (e) => { if (!e.target.closest(".ev")) editForm("meetings", null, rerender, { date: c.dataset.day }); }));
      $("prevM").onclick = () => go(-1); $("nextM").onclick = () => go(1); $("todayM").onclick = () => { PAGES.meetings._y = PAGES.meetings._m = undefined; rerender(); };
      wire(el, rerender);
    } },


    product: { title: "Product tracker", sub: "Everything decided to be done, and where it stands.", actions: () => addBtn("product", "Add item"), async render(el, rerender) {
      const ps = await col("product"), order = ["In progress", "Decided", "On staging", "Live", "Dropped"];
      el.innerHTML = `<div class="card"><div class="toolbar"><select id="pf"><option value="">All (${ps.length})</option>${order.map((s) => `<option>${s}</option>`).join("")}</select></div><div class="table-wrap" id="pt"></div></div>`;
      const draw = () => { const f = $("pf").value, rows = ps.filter((p) => !f || p.status === f).sort((a, b) => String(b.created_at || b.decided || "").localeCompare(String(a.created_at || a.decided || ""))); // newest first
        $("pt").innerHTML = rows.length ? `<table data-page-size="15"><thead><tr><th>Item</th><th>Status</th><th>Owner</th><th>Decided</th><th>Notes</th><th>Added by</th><th></th></tr></thead><tbody>${rows.map((p) => `<tr><td><b>${esc(p.item)}</b></td><td>${statusBadge(p.status)}</td><td>${esc(p.owner)}</td><td>${dateLabel(p.decided)}</td><td class="muted pre">${esc(p.notes)}</td><td>${whoCell(p)}${p.created_at ? `<span class="muted sub2" style="white-space:nowrap">${dateLabel(p.created_at)}, ${new Date(p.created_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>` : ""}</td><td class="row-actions">${editBtn("product", p.id)}</td></tr>`).join("")}</tbody></table>` : empty("Nothing here yet.");
        wire($("pt"), rerender); };
      $("pf").onchange = draw; draw(); wire(el, rerender);
    } },

    solutions: { title: "Solutions", sub: "Templates for solutions we've built: what each solves, where the code is and how to use it.", actions: () => addBtn("solutions", "Add solution"), async render(el, rerender) {
      const all = (await col("solutions")).slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      const tagsOf = (s) => String(s.tags || "").split(",").map((t) => t.trim()).filter(Boolean);
      const tags = [...new Set(all.flatMap(tagsOf))].sort();
      const st = PAGES.solutions._f || (PAGES.solutions._f = { q: "", tag: "" });
      // "owner/repo › folder" from a GitHub link, so the card says where the code is.
      const gh = (u) => { const m = /github\.com\/([^/]+)\/([^/#?]+)(?:\/(?:tree|blob)\/[^/]+\/?(.*))?/i.exec(u || ""); return m ? `${m[1]}/${m[2]}${m[3] ? ` › ${decodeURIComponent(m[3]).replace(/\/$/, "")}` : ""}` : u; };
      el.innerHTML = `<div class="toolbar" style="margin-bottom:14px"><input id="solQ" placeholder="Search solutions" value="${esc(st.q)}">${tags.length ? `<select class="inline" id="solT"><option value="">All tags</option>${tags.map((t) => `<option${t === st.tag ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>` : ""}<span class="muted" id="solC"></span></div><div id="solG"></div>`;
      const draw = () => {
        const q = st.q.toLowerCase(), rows = all.filter((s) => (!st.tag || tagsOf(s).includes(st.tag)) && (!q || `${s.name} ${s.summary || ""} ${s.setup || ""} ${s.tags || ""} ${s.github || ""}`.toLowerCase().includes(q)));
        $("solC").textContent = `${rows.length} of ${all.length}`;
        $("solG").innerHTML = rows.length ? `<div class="sol-grid">${rows.map((s) => `<div class="card sol">
            <button type="button" class="sol-shot" data-shot="${esc(s.id)}"${s.snapshot ? "" : " disabled"}>${s.snapshot ? '<span class="muted">Loading…</span>' : '<span class="muted">No snapshot</span>'}</button>
            <h2>${esc(s.name)}</h2>${s.summary ? `<p class="sol-sum">${esc(s.summary)}</p>` : ""}
            ${tagsOf(s).length ? `<p class="sol-tags">${tagsOf(s).map((t) => `<span>${esc(t)}</span>`).join("")}</p>` : ""}
            ${s.github ? `<p class="sol-gh"><a href="${esc(s.github)}" target="_blank" rel="noopener">${esc(gh(s.github))}</a></p>` : ""}
            <div class="sol-foot">${whoCell(s)}<span class="row-actions">${editBtn("solutions", s.id)}</span></div></div>`).join("")}</div>`
          : empty(all.length ? "No solution matches." : can("solutions.add") ? 'No solutions yet. Use <b>Add solution</b> to submit the first template.' : "No solutions yet.");
        rows.filter((s) => s.snapshot).forEach((s) => itemImg("solutions", s, "snapshot").then((src) => {
          const b = el.querySelector(`[data-shot="${CSS.escape(s.id)}"]`); if (b) b.innerHTML = src ? `<img src="${src}" alt="Snapshot of ${esc(s.name)}">` : '<span class="muted">Snapshot missing</span>';
        }));
        el.querySelectorAll("[data-shot]").forEach((b) => (b.onclick = () => { const img = b.querySelector("img"); if (!img) return;
          const m = modal(`<img src="${img.src}" alt="" style="width:100%;display:block"><div class="actions"><span></span><button class="btn btn-ghost" data-x>Close</button></div>`);
          m.querySelector(".modal").classList.add("modal-wide"); m.querySelector("[data-x]").onclick = () => m.remove(); }));
        wire($("solG"), rerender);
      };
      $("solQ").oninput = (e) => { st.q = e.target.value; draw(); };
      if ($("solT")) $("solT").onchange = (e) => { st.tag = e.target.value; draw(); };
      draw();
    } },

    developer: { title: "Developer", sub: "Notes, the staging site and storage.", actions: () => addBtn("devnotes", "Add note"), async render(el, rerender) {
      const [notes, me] = await Promise.all([col("devnotes"), api("me")]);
      const list = notes.slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      el.innerHTML = `<div class="grid two">
          <div class="card"><h2>Sites</h2><p class="hint">Changes go to staging first and reach the live site only on "push live".</p>
            <p><a class="btn btn-green btn-sm" href="${esc(me.staging_url)}" target="_blank" rel="noopener">Open staging</a> <a class="btn btn-ghost btn-sm" href="${esc(me.live_url)}" target="_blank" rel="noopener">Open live site</a></p>
            <p class="muted" style="font-size:.8rem;margin:0">Staging asks for a Vercel login.</p></div>
          <div class="card"><h2>Storage</h2><p class="hint">This site is using <b>${me.storage === "dynamodb" ? `Amazon DynamoDB (${esc(me.table)})` : "no storage (the AWS integration isn't connected)"}</b>.</p>
            ${me.storage === "dynamodb" ? `<p style="font-size:.88rem;margin:0 0 10px">Copy anything left in the old Vercel Blob storage (articles, images, leads, records) into AWS. Safe to run again: anything already copied is skipped.</p>
            ${copyLast(me.copy_last)}
            <button class="btn btn-primary btn-sm" id="copyBtn">${me.copy_last?.finished_at ? "Copy again" : "Copy old Blob records to AWS"}</button><div class="progress" hidden id="copyBar"><i></i></div><div class="muted" id="copyMsg" style="font-size:.82rem"></div>` : `<p class="muted" style="font-size:.85rem">DynamoDB isn't connected to this deployment.</p>`}</div>
        </div>
        <div class="card"><h2>Developer notes</h2><div class="table-wrap">${list.length ? `<table><thead><tr><th>Note</th><th>Link</th><th>Added by</th><th>Updated</th><th></th></tr></thead><tbody>
          ${list.map((n) => `<tr><td><b>${esc(n.title)}</b><div class="muted pre">${esc(n.body)}</div></td><td>${n.link ? `<a href="${esc(/^https?:\/\//.test(n.link) ? n.link : "#")}" target="_blank" rel="noopener">${esc(n.link)}</a>` : ""}</td><td>${whoCell(n)}</td><td class="muted">${dateLabel(n.updated_at)}</td><td class="row-actions">${editBtn("devnotes", n.id)}</td></tr>`).join("")}</tbody></table>` : empty("No notes yet.")}</div></div>`;
      const btn = $("copyBtn");
      if (btn && !can("devnotes.copy")) btn.replaceWith(Object.assign(document.createElement("p"), { className: "muted", textContent: "Your role doesn't include running the copy." }));
      else if (btn) btn.onclick = async () => {
        if (!confirm("Copy anything left in the old Vercel Blob storage into AWS DynamoDB now? The site no longer uses Blob; this is only to bring old records over.")) return;
        btn.disabled = true; $("copyBar").hidden = false;
        let cursor = null, copied = 0, skipped = 0, failed = [], pages = 0, leadsCopied = 0;
        try {
          do { const r = await api("copy", { cursor }); copied += r.copied; leadsCopied += r.leads || 0; skipped += r.skipped; failed = failed.concat(r.failed); cursor = r.next; pages++;
            $("copyBar").firstChild.style.width = Math.min(95, pages * 12) + "%"; $("copyMsg").textContent = `Copied ${copied}, already there ${skipped}${failed.length ? `, failed ${failed.length}` : ""}…`;
          } while (cursor);
          $("copyBar").firstChild.style.width = "100%";
          $("copyMsg").innerHTML = `Done. Copied ${copied} (${leadsCopied} of them leads and inquiries), already there ${skipped}.${failed.length ? `<br><b>Failed ${failed.length}:</b> ${esc(failed.slice(0, 5).join("; "))}` : ""}`;
          Object.keys(cache).forEach((k) => (cache[k] = null));
          btn.textContent = "Copy again";
        } catch (x) { $("copyMsg").textContent = `Stopped: ${x.message}. Run it again to continue.`; } finally { btn.disabled = false; }
      };
      wire(el, rerender);
    } },

    // After setup: a short welcome with your profile to fill in and what your role lets you do.
    welcome: { title: "Welcome to Agentized", sub: "Two quick things before you start: your profile, and what your role lets you do.", async render(el, rerender) {
      const [me, acc] = await Promise.all([api("me"), api("my-access")]);
      const lvl = (a) => a.level === "No access" ? '<span class="muted">No access</span>' : `<span class="badge good">${esc(a.level)}</span>${a.on < a.total ? ` <span class="muted">${a.on} of ${a.total} switches</span>` : ""}`;
      el.innerHTML = `<div class="welcome">
        <div class="card"><p class="setup-step">1 · Your profile</p><h2>How the team sees you</h2><p class="hint">Your name and picture show next to everything you add or change. You can change this any time from your picture at the bottom of the menu.</p>${profileForm(me.profile, true)}</div>
        <div class="card"><p class="setup-step">2 · Your access</p><h2>Your role: ${esc(acc.role ? acc.role.name : "None")}</h2>${acc.role && acc.role.description ? `<p class="hint">${esc(acc.role.description)}</p>` : ""}
          ${acc.groups.map((g) => `<h3 class="acc-group">${esc(g.name)}</h3><table class="acc"><tbody>${g.areas.map((a) => `<tr><td>${esc(a.name)}</td><td>${lvl(a)}</td></tr>`).join("")}</tbody></table>`).join("")}
          <p class="hint" style="margin-top:14px">Need more? Ask someone with a different role who can manage people. Nobody can change their own role or anyone with the same role.</p></div>
        </div>
        <div class="welcome-foot"><button class="btn btn-primary" id="welcomeDone">Go to the dashboard</button></div>`;
      wireProfile(el, me.profile, null, async () => { await loadPeople(); drawMe(await api("me")); });
      $("welcomeDone").onclick = async () => { await api("profile-save", { onboarded: true }).catch(() => {}); location.hash = `#${firstPage()}`; };
    } },

    profile: { title: "My profile", sub: "How you appear to the team, next to everything you add or change.", async render(el, rerender) {
      const me = await api("me");
      el.innerHTML = `<div class="card" style="max-width:820px">${profileForm(me.profile, true)}</div>${appearanceCard(me.profile)}`;
      wireProfile(el, me.profile, null, async () => { await loadPeople(); drawMe(await api("me")); rerender(); });
      wireAppearance(el, me.profile, rerender);
    } },

    account: { title: "Sign-in & security", sub: "Your password and passkeys (Windows Hello, Face ID, Touch ID).", async render(el, rerender) {
      const me = await api("me"), how = { authenticator: "your authenticator app", passkey: "a passkey", code: "an emailed code" }[me.method] || "a code";
      const pw = me.password;
      el.innerHTML = `<div class="card" style="margin-bottom:18px"><div class="card-head"><div><h2>Password</h2><p class="hint">${pw ? `Set ${dateLabel(pw.set_at)}${pw.last_used ? `, last used ${dateLabel(pw.last_used)}` : ""}. You type it first when you sign in, then confirm with your passkey (or a code).` : "Not set. Add one to sign in with your password and then your passkey."}</p></div>
        <span style="display:flex;gap:8px">${pw ? '<button class="btn btn-ghost btn-sm" id="pwRm">Remove</button>' : ""}<button class="btn btn-primary btn-sm" id="pwSet">${pw ? "Change" : "Set a password"}</button></span></div></div>
        <div class="card"><div class="card-head"><div><h2>Your passkeys</h2><p class="hint">Signed in as ${esc(me.email)} with ${me.method === "passkey" ? "a passkey" : "an emailed code"}. Passkeys work only on the site where they were added, so staging and the live site each need their own.</p></div>
        ${canPasskey() ? '<button class="btn btn-primary btn-sm" id="addPk">Add a passkey</button>' : ""}</div><div class="msg" id="pkMsg" hidden></div>
        ${me.passkeys.length ? `<table><thead><tr><th>Name</th><th>Added</th><th>Last used</th><th></th></tr></thead><tbody>${me.passkeys.map((p) => `<tr><td>${esc(p.name)} <span class="muted">${p.device === "multiDevice" ? "(synced)" : ""}</span></td><td>${dateLabel(p.created)}</td><td class="muted">${p.last_used ? dateLabel(p.last_used) : "Never"}</td><td class="row-actions"><button class="btn btn-ghost btn-sm" data-rm="${esc(p.id)}">Remove</button></td></tr>`).join("")}</tbody></table>`
        : empty("No passkeys yet. Add one so you can sign in without waiting for a code.")}</div>
        ${can("agentkeys.view") ? '<div class="card" style="margin-top:18px" id="akCard"></div>' : ""}`;
      if ($("akCard")) agentKeysCard($("akCard"), false);
      const pwForm = (remove) => {
        const bg = modal(`<h2>${remove ? "Remove your password" : pw ? "Change your password" : "Set a password"}</h2><div class="msg msg-err" hidden></div><form>
          <input type="email" autocomplete="username" value="${esc(me.email)}" hidden>
          ${pw ? '<label class="field"><span>Current password</span><input type="password" name="cur" autocomplete="current-password" required></label>' : ""}
          ${remove ? '<p class="hint">You can still sign in with a passkey or an emailed code.</p>' : '<label class="field"><span>New password (at least 10 characters)</span><input type="password" name="p1" autocomplete="new-password" minlength="10" required></label><label class="field"><span>Type it again</span><input type="password" name="p2" autocomplete="new-password" required></label>'}
          <div class="actions"><span></span><span style="display:flex;gap:8px"><button type="button" class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary">${remove ? "Remove" : "Save"}</button></span></div></form>`);
        const f = bg.querySelector("form"), box = bg.querySelector(".msg");
        addEyes(f); const rulesOk = remove ? () => true : pwChecklist(f.elements.namedItem("p1"), f.elements.namedItem("p2"), me.email);
        bg.querySelector("[data-x]").onclick = () => bg.remove();
        f.onsubmit = async (e) => {
          e.preventDefault(); box.hidden = true;
          const v = (n) => (f.elements.namedItem(n) || {}).value;
          if (!rulesOk()) { box.textContent = "Your new password doesn't meet every rule in the list yet."; box.hidden = false; return; }
          try { await api("password-set", remove ? { current: v("cur"), remove: true } : { current: v("cur"), password: v("p1") }); bg.remove(); rerender(); }
          catch (x) { box.textContent = x.message; box.hidden = false; }
        };
      };
      $("pwSet").onclick = () => pwForm(false);
      if ($("pwRm")) $("pwRm").onclick = () => pwForm(true);
      const btn = $("addPk");
      if (btn) regPrefetch = prefetched(() => api("passkey-register-options", {}));
      if (btn) btn.onclick = () => addPasskey().then(rerender).catch((x) => { const m = $("pkMsg"); m.className = "msg msg-err"; m.textContent = x.name === "NotAllowedError" ? "The passkey prompt was closed." : x.message; m.hidden = false; });
      el.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = async () => { if (!confirm("Remove this passkey?")) return; await api("passkey-remove", { id: b.dataset.rm }); rerender(); }));
    } },
  };

  let regPrefetch = null;
  async function addPasskey() {
    const { options, challenge_id } = await (regPrefetch || prefetched(() => api("passkey-register-options", {}))).take();
    const response = await passkeyCreate(options);
    const name = (prompt("Name this passkey (for example: Cole's iPhone)", deviceName()) || deviceName()).slice(0, 60);
    await api("passkey-register-verify", { challenge_id, response, name });
  }

  const tile = (label, value, note) => `<div class="card tile"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="note">${esc(note || "")}</div></div>`;
  function statusBadge(s) { const c = { "In delivery": "good", "On retainer": "good", Live: "good", Done: "good", Approved: "good", "In progress": "warn", "On staging": "warn", Left: "bad", Dropped: "bad" }[s] || ""; return `<span class="badge ${c}">${esc(s)}</span>`; }
  // toPipe: a Set of emails already in the pipeline; adds an "Add to pipeline" button to the other rows.
  function leadTable(rows, toPipe) {
    return rows.length ? `<table><thead><tr><th>Date</th><th>Source</th><th>Name</th><th>Email</th><th>Detail</th>${toPipe ? "<th></th>" : ""}</tr></thead><tbody>${rows.map((l, i) => `<tr><td style="white-space:nowrap">${dateLabel(l.at)}</td><td><span class="badge">${esc(l.source)}</span></td><td>${esc(l.name)}</td><td>${l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : ""}</td><td class="muted">${esc(l.detail)}</td>${toPipe ? `<td class="row-actions">${l.email && toPipe.has(String(l.email).toLowerCase()) ? '<span class="muted">In pipeline</span>' : can("leads.add") ? `<button type="button" class="btn btn-ghost btn-sm" data-topipe="${i}">Add to pipeline</button>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table>` : empty("No leads yet.");
  }
  const WEBSITE_TODO_ITEMS = [
        ["Knowing who a visitor is", "Matching an IP address to an email is unreliable (offices, phones and VPNs share and change IPs). The dependable way is a first-party cookie set when someone submits a form, so later visits from that browser show who it is. This is personal data: the privacy page must cover it, and visitors in California and the EU may need a consent choice."],
  ];
  const notConnected = (items) => `<div class="grid two">${items.map(([h, p]) => `<div class="card"><div class="card-head"><h2>${esc(h)}</h2><span class="badge warn">Not connected</span></div><p style="margin:0;color:var(--soft);font-size:.92rem">${esc(p)}</p></div>`).join("")}</div><p style="margin-top:14px"><a class="btn btn-ghost btn-sm" href="#settings" onclick="sessionStorage.setItem('stab','integrations')">Add keys in Settings → Integrations</a></p>`;
  // Developer → Storage: the last copy run, and why the button stays until the live site moves to DynamoDB.
  function copyLast(r) {
    if (!r) return "";
    const done = r.finished_at ? `Last copy finished ${dateLabel(r.finished_at)} at ${new Date(r.finished_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : `Last copy started ${dateLabel(r.started_at)} and didn't finish`;
    return `<div class="copy-last"><b>${done}</b>${r.by ? ` by ${esc(nameOf(r.by))}` : ""}. Copied ${r.copied}, already there ${r.skipped}${r.failed ? `, failed ${r.failed}` : ""}.
      <p>The site stores everything in AWS now and never writes to Vercel Blob. This copy only brings old records over. Once a run says it copied 0, nothing is left in Blob and the Blob store can be deleted in Vercel.</p></div>`;
  }

  // Articles → Submissions: approve, deny or edit a pending request right here (permission articles.review).
  const REVIEW = { publish: { yes: "Approve", no: "Deny", ask: "Publish this article on agentized.com now?" }, edit: { yes: "Approve", no: "Deny", ask: "Apply these changes to the live article now?" },
    delete: { yes: "Delete", no: "Keep", ask: "Delete this article from agentized.com now? This can't be undone." } };
  const reviewable = (d) => can("articles.review") && d.status === "pending" && (!d.expires_at || Date.parse(d.expires_at) > Date.now());
  async function reviewSubmission(d, action, article) {
    const r = REVIEW[d.kind || "publish"];
    if (action === "approve" && !confirm(r.ask)) return false;
    if (action === "deny" && !confirm(d.kind === "delete" ? "Keep the article and turn down the delete request?" : "Turn down this request? Nothing will be published or changed.")) return false;
    try { await api("submission-review", { author: d.key, id: d.id, action, ...(article ? { article } : {}) }); return true; }
    catch (e) { alert(e.message); return false; }
  }
  // Articles → Submissions: one request, with a before/after view for edits.
  const FIELD_NAME = { title: "Title", summary: "Summary", body_markdown: "Article text", cover_image_url: "Cover image", tags: "Tags" };
  const fieldText = (f, v) => f === "tags" ? (v || []).join(", ") : String(v ?? "");
  function lineDiff(a, b) {
    const x = String(a || "").split("\n"), y = String(b || "").split("\n"), n = x.length, m = y.length;
    if (n * m > 4e6) return [...x.map((t) => ["-", t]), ...y.map((t) => ["+", t])];
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (x[i] === y[j]) { out.push([" ", x[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push(["-", x[i++]]); else out.push(["+", y[j++]]); }
    while (i < n) out.push(["-", x[i++]]); while (j < m) out.push(["+", y[j++]]);
    return out;
  }
  function diffHtml(a, b) {
    const rows = lineDiff(a, b), keep = rows.map(() => false);
    rows.forEach((r, k) => { if (r[0] !== " ") for (let d = -2; d <= 2; d++) if (rows[k + d]) keep[k + d] = true; });
    let html = "", gap = 0;
    rows.forEach((r, k) => {
      if (!keep[k]) { gap++; return; }
      if (gap) { html += `<div class="dl gap">${gap} unchanged line${gap === 1 ? "" : "s"}</div>`; gap = 0; }
      html += `<div class="dl ${r[0] === "+" ? "add" : r[0] === "-" ? "del" : ""}"><span>${r[0] === " " ? "" : r[0]}</span>${esc(r[1]) || "&nbsp;"}</div>`;
    });
    if (gap) html += `<div class="dl gap">${gap} unchanged line${gap === 1 ? "" : "s"}</div>`;
    return `<div class="diff">${html || '<div class="dl gap">No differences</div>'}</div>`;
  }
  async function openSubmission(d) {
    const bg = modal(`<p class="muted">Loading…</p>`); bg.querySelector(".modal").classList.add("modal-wide");
    let r;
    try { r = await api(`draft?author=${encodeURIComponent(d.key)}&id=${encodeURIComponent(d.id)}`); }
    catch (x) { bg.querySelector(".modal").innerHTML = `<div class="msg msg-err">${esc(x.message)}</div><div class="actions"><span></span><button class="btn btn-ghost" data-x>Close</button></div>`; bg.querySelector("[data-x]").onclick = () => bg.remove(); return; }
    const s = r.draft, live = r.live, kind = s.kind || "publish";
    const head = { publish: "New article", edit: "Edit", delete: "Delete request" }[kind] || kind;
    const facts = `<table class="facts"><tbody><tr><td class="muted">Author</td><td>${esc(s.author_name)}</td></tr><tr><td class="muted">Status</td><td>${draftBadge(d)}</td></tr>
      ${s.submitted_at ? `<tr><td class="muted">Submitted</td><td>${dateLabel(s.submitted_at)}</td></tr>` : ""}
      ${s.status === "pending" && s.expires_at ? `<tr><td class="muted">Expires</td><td>${dateLabel(s.expires_at)}</td></tr>` : ""}
      ${s.updated_at ? `<tr><td class="muted">Applied</td><td>${dateLabel(s.updated_at)}</td></tr>` : ""}${s.decided_at ? `<tr><td class="muted">Decided</td><td>${dateLabel(s.decided_at)}</td></tr>` : ""}</tbody></table>`;
    let body = "";
    if (kind === "edit") {
      if (s.article && s.before) {
        const fields = (s.changed && s.changed.length ? s.changed : Object.keys(s.before));
        body = `<h3>What changed</h3>` + fields.map((f) => f === "body_markdown"
          ? `<div class="chg"><div class="chg-h">${FIELD_NAME[f]}</div>${diffHtml(s.before[f], s.article[f])}</div>`
          : `<div class="chg"><div class="chg-h">${FIELD_NAME[f] || esc(f)}</div><div class="diff"><div class="dl del"><span>-</span>${esc(fieldText(f, s.before[f])) || "<i>empty</i>"}</div><div class="dl add"><span>+</span>${esc(fieldText(f, s.article[f])) || "<i>empty</i>"}</div></div></div>`).join("");
      } else body = `<p class="banner-note">This edit was made before the dashboard started keeping a copy of each change, so only the result is available. ${live ? "Open the article to see it as it is now." : ""}</p>`;
    } else if (kind === "publish") {
      const a = s.article || live;
      body = a ? `<h3>${esc(a.title || "")}</h3>${a.summary ? `<p>${esc(a.summary)}</p>` : ""}<div class="sub-text">${esc(a.body_markdown || "")}</div>` : `<p class="muted">No copy of the article text is kept for this request.</p>`;
    } else body = `<p>Asked to delete <b>${esc(s.slug || "")}</b>.${live ? " The article is still live." : ""}</p>`;
    // With the review switch: edit the waiting copy, then save, approve or deny it.
    const rv = reviewable(d), a = s.article || {}, canEdit = rv && kind !== "delete";
    const editor = canEdit ? `<div class="rv-edit"><h3>Edit before deciding</h3>
      <label class="field"><span>Title</span><input id="rvTitle" value="${esc(a.title || "")}"></label>
      <label class="field"><span>Summary</span><textarea id="rvSummary" rows="2">${esc(a.summary || "")}</textarea></label>
      <label class="field"><span>Cover image URL</span><input id="rvCover" value="${esc(a.cover_image_url || "")}" placeholder="https://…"></label>
      <label class="field"><span>Tags (comma separated)</span><input id="rvTags" value="${esc((a.tags || []).join(", "))}"></label>
      <label class="field"><span>Article text (Markdown)</span><textarea id="rvBody" rows="16" style="font-family:ui-monospace,Consolas,monospace;font-size:13px">${esc(a.body_markdown || "")}</textarea></label><div class="msg msg-err" id="rvErr" hidden></div></div>` : "";
    bg.querySelector(".modal").innerHTML = `<h2>${esc(head)}: ${esc(s.title || s.article?.title || live?.title || s.slug || "")}</h2>${facts}${body}${editor}
      <div class="actions"><span style="display:flex;gap:8px;flex-wrap:wrap">${live && s.slug ? `<a class="btn btn-green btn-sm" href="/articles/${esc(s.slug)}" target="_blank" rel="noopener">Open article</a>` : ""}
        ${rv ? `${canEdit ? '<button type="button" class="btn btn-ghost" data-rvm="save">Save changes</button>' : ""}<button type="button" class="btn btn-ghost" data-rvm="deny">${REVIEW[kind].no}</button><button type="button" class="btn btn-primary" data-rvm="approve">${REVIEW[kind].yes}</button>` : ""}</span><button class="btn btn-ghost" data-x>Close</button></div>`;
    bg.querySelector("[data-x]").onclick = () => bg.remove();
    bg.querySelectorAll("[data-rvm]").forEach((b) => (b.onclick = async () => {
      const article = canEdit ? { title: bg.querySelector("#rvTitle").value, summary: bg.querySelector("#rvSummary").value, cover_image_url: bg.querySelector("#rvCover").value.trim() || null,
        tags: bg.querySelector("#rvTags").value.split(",").map((t) => t.trim()).filter(Boolean), body_markdown: bg.querySelector("#rvBody").value } : null;
      if (b.dataset.rvm === "save") {
        const err = bg.querySelector("#rvErr"); err.hidden = true;
        try { const r2 = await api("submission-review", { author: d.key, id: d.id, action: "save", article }); b.textContent = r2.edited.length ? "Saved" : "No changes"; setTimeout(() => (b.textContent = "Save changes"), 1500); }
        catch (e) { err.textContent = e.message; err.hidden = false; }
        return;
      }
      if (await reviewSubmission(d, b.dataset.rvm, article)) { bg.remove(); route(); }
    }));
  }

  // Settings → Firewall: the Vercel Firewall's live status (lib/vercel-firewall.js).
  function firewallCard(f) {
    const vlink = '<a href="https://vercel.com/dashboard" target="_blank" rel="noopener">Vercel → your project → Firewall</a>';
    if (!f.connected) return `<div class="card"><h2>Firewall</h2><p class="hint" style="margin:0">Read from Vercel. Save a Vercel access token and the project ID under ${can("integrations.view") ? '<a href="#settings" data-goint>Settings → Integrations → Vercel</a>' : "Settings → Integrations → Vercel"} first.</p></div>`;
    if (f.error) return `<div class="card"><h2>Firewall</h2><div class="msg msg-err">Couldn't read the Firewall from Vercel: ${esc(f.error)}</div></div>`;
    const on = (b, yes = "On", no = "Off") => (b ? `<span class="badge good">${yes}</span>` : `<span class="badge">${no}</span>`);
    const ACTION = { deny: "Block", challenge: "Challenge", log: "Log only", bypass: "Allow", rate_limit: "Rate limit", redirect: "Redirect" };
    const act = (a) => esc(ACTION[a] || a || "–");
    const MANAGED = { bot_protection: "Bot protection", ai_bots: "AI bots", owasp: "OWASP core rules", vercel_ruleset: "Vercel ruleset", bot_filter: "Bot filter" };
    const rules = f.rules.length ? `<table><thead><tr><th>Rule</th><th>Does</th><th>Rate limit</th><th>Status</th></tr></thead><tbody>${f.rules.map((r) => `<tr><td><b>${esc(r.name)}</b>${r.description ? `<div class="muted">${esc(r.description)}</div>` : ""}</td><td>${act(r.action)}</td><td>${r.rate_limit ? `${esc(String(r.rate_limit.limit))} requests / ${esc(String(r.rate_limit.window))} s` : "–"}</td><td>${on(r.active)}</td></tr>`).join("")}</tbody></table>` : empty("No custom rules.");
    const managed = f.managed.length ? `<table><thead><tr><th>Ruleset</th><th>Does</th><th>Status</th></tr></thead><tbody>${f.managed.map((m) => `<tr><td>${esc(MANAGED[m.id] || m.id)}</td><td>${act(m.action)}</td><td>${on(m.active)}</td></tr>`).join("")}</tbody></table>` : empty("No managed rulesets turned on.");
    const ips = f.ip_rules.length ? `<table><thead><tr><th>IP</th><th>Site</th><th>Does</th><th>Note</th></tr></thead><tbody>${f.ip_rules.map((i) => `<tr><td><code>${esc(i.ip)}</code></td><td>${esc(i.host)}</td><td>${act(i.action)}</td><td class="muted">${esc(i.notes)}</td></tr>`).join("")}</tbody></table>` : empty("No IP addresses blocked or allowed.");
    const attacks = f.anomalies.length ? `<table><thead><tr><th>Seen</th><th>Details</th></tr></thead><tbody>${f.anomalies.map((a) => `<tr><td style="white-space:nowrap">${a.startTime || a.atMinute ? dateLabel(new Date(a.startTime || a.atMinute).toISOString()) : "–"}</td><td class="muted"><code>${esc(JSON.stringify(a).slice(0, 300))}</code></td></tr>`).join("")}</tbody></table>` : empty("No attacks spotted right now.");
    return `${f.configured ? "" : `<div class="banner"><span>Vercel has no Firewall settings saved for this project yet, so only Vercel's built-in protection is running. Set rules in ${vlink} and publish them; they show up here.</span></div>`}
      <div class="grid tiles">${tile("Firewall", f.firewall_enabled ? "On" : "Off", f.updated_at ? `Changed ${dateLabel(f.updated_at)}` : "Vercel's built-in protection always runs")}
        ${tile("Custom rules", f.rules.filter((r) => r.active).length, `${f.rules.filter((r) => r.rate_limit && r.active).length} rate limits`)}
        ${tile("Bot protection", (f.managed.find((m) => m.id === "bot_protection") || {}).active ? "On" : "Off", f.bot_id ? "BotID on" : "Managed ruleset")}
        ${tile("Attack Challenge Mode", f.attack_mode ? "On" : "Off", f.attack_mode && f.attack_mode_until ? `Until ${dateLabel(f.attack_mode_until)}` : "Turn on during an attack")}</div>
      <div class="card" style="margin-bottom:18px"><h2>Attacks</h2><p class="hint">Traffic spikes Vercel flagged as possible attacks, right now.</p><div class="table-wrap">${attacks}</div></div>
      <div class="card" style="margin-bottom:18px"><h2>Custom rules</h2><p class="hint">Your own rules, in the order Vercel runs them. Change them in ${vlink}.</p><div class="table-wrap">${rules}</div></div>
      <div class="grid two"><div class="card"><h2>Managed rulesets</h2><div class="table-wrap">${managed}</div></div><div class="card"><h2>IP rules</h2><div class="table-wrap">${ips}</div></div></div>
      <p class="hint" style="margin-top:14px">Read live from Vercel${f.deployment_protection ? `. Preview deployments need a Vercel sign-in (${esc(f.deployment_protection.replace(/_/g, " "))})` : ""}.</p>`;
  }
  // A compact breakdown list: label (and a small second line) with its number, a faint bar behind for size.
  // Link targets for list rows: site pages open on the live site, referrers open their site.
  const pageUrl = (p) => (p && p.startsWith("/") ? `https://www.agentized.com${p}` : "");
  const hostUrl = (h) => (h && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h) ? `https://${h}` : "");
  const anyUrl = (u) => (/^https?:\/\//.test(u || "") ? u : pageUrl(u));
  function miniList(title, rows, { unit = "views", note = "" } = {}) {
    const n = (v) => Number(v || 0).toLocaleString("en-US"), max = Math.max(1, ...rows.map((r) => r.v || 0));
    return `<section class="mini"><header><b>${esc(title)}</b><span>${n(rows.length)}</span></header>${note ? `<p class="mini-note">${note}</p>` : ""}
      <div class="mini-rows">${rows.length ? rows.map((r) => `<div class="mini-row" title="${esc(r.tip || `${r.label}: ${n(r.v)} ${unit}`)}"><i style="width:${(((r.v || 0) / max) * 100).toFixed(1)}%"></i><span class="mini-l">${r.href ? `<a href="${esc(r.href)}" target="_blank" rel="noopener">${esc(r.label)}</a>` : esc(r.label)}${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span><span class="mini-v">${r.vText || n(r.v)}</span></div>`).join("") : '<p class="mini-empty">Nothing in this range yet.</p>'}</div></section>`;
  }
  // One big graph and smaller ones beside it; click a small one to make it big (animated where the browser can).
  function swapGrid(order, big, panel) {
    return `<div class="sg-grid${order.length === 1 ? " one" : ""}">${panel[big](big)}<div class="sg-small">${order.filter((k) => k !== big).map((k) => panel[k](k)).join("")}</div></div>`;
  }
  function onSwap(box, setBig, draw) {
    const swap = () => (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches ? document.startViewTransition(draw) : draw());
    box.addEventListener("click", (e) => {
      const g = e.target.closest(".sg[data-sg]");
      if (!g || g.classList.contains("big") || e.target.closest("select, a, button, input, label")) return;
      setBig(g.dataset.sg); swap();
    });
  }
  // Engagement → Frontend engagement: three graphs (signups, quiz, forms), then compact breakdowns for the big one.
  function frontTab(d, eb, range) {
    const n = (v) => Number(v || 0).toLocaleString("en-US"), at = (r, k = "at") => Date.parse(r[k] || "") || 0;
    const per = (list, key = "at") => countIn(eb, list, (r) => at(r, key)), labels = eb.map((b) => b.label), every = everyOf(eb);
    const pct = (x, of) => (of ? `${Math.round((x / of) * 100)}%` : "–");
    const done = d.quiz.filter((s) => s.completed === "Yes"), gave = d.quiz.filter((s) => s.email), reqs = [...d.forms, ...d.readiness.map((r) => ({ ...r, form: "Agent Readiness request" }))];
    const order = ["signups", "quiz", "forms"], big = order.includes(PAGES.engagement._frontBig) ? PAGES.engagement._frontBig : "quiz";
    const h = (k) => (k === big ? 240 : 130), cls = (k) => `card sg${k === big ? " big" : " small"}`;
    const S = {
      signups: [{ name: "Newsletter signups", color: "#257de0", values: per(d.newsletter) }],
      quiz: [{ name: "Quiz started", color: "#f47230", values: per(d.quiz, "started") }, { name: "Gave email", color: "#6a4ce2", values: per(gave, "started") }, { name: "Quiz finished", color: "#00b894", values: per(done, "completed_at") }],
      forms: [{ name: "Forms", color: "#f2a600", values: per(d.forms) }, { name: "Readiness requests", color: "#ec4647", values: per(d.readiness) }],
    };
    const hint = {
      signups: `${n(d.newsletter.length)} emails typed into Subscribe`,
      quiz: `${n(d.quiz.length)} started, ${n(gave.length)} gave an email (${pct(gave.length, d.quiz.length)}), ${n(done.length)} finished (${pct(done.length, d.quiz.length)})`,
      forms: `${n(reqs.length)} sent: ${n(d.forms.length)} forms, ${n(d.readiness.length)} readiness requests`,
    };
    const title = { signups: "Newsletter signups", quiz: "Quiz", forms: "Forms & readiness requests" };
    const panel = Object.fromEntries(order.map((key) => [key, (k) => `<div class="${cls(k)}" data-sg="${key}" style="view-transition-name:sg-${key}"><h2>${title[key]}</h2><p class="hint">${hint[key]}${k === big ? `, ${byWhat(eb)}.` : ""}</p>${k === big && S[key].length > 1 ? legend(S[key]) : ""}${lineChart(S[key], labels, { every, height: h(k) })}</div>`]));
    const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 6e4); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : dateLabel(iso); };
    const count = (list, f) => { const m = new Map(); list.forEach((r) => { const k = f(r) || "(unknown)"; m.set(k, (m.get(k) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([label, v]) => ({ label, v })); };
    const newest = (list, k = "at") => list.slice().sort((a, b) => String(b[k] || "").localeCompare(String(a[k] || "")));
    const STEP = { start: "Started", q1: "Question 1", q2: "Question 2", q3: "Question 3", q4: "Question 4", q5: "Question 5", q6: "Question 6", q7: "Question 7", q8: "Question 8",
      gate: "Email screen", lead: "Gave email", result: "Saw result", fit_open: "Opened fit check", qualify: "Sent fit check", book_click: "Clicked Book a call" };
    const starts = (d.funnel.find((f) => f.step === "start") || {}).reached || 0;
    const person = (r) => r.name || r.email || "Anonymous visitor";
    const parts = {
      signups: [
        miniList("Signed up on", count(d.newsletter, (r) => r.page).map((r) => ({ ...r, href: pageUrl(r.label) })), { unit: "signups" }),
        miniList("Latest signups", newest(d.newsletter).map((r) => ({ label: r.email || "(no email)", href: r.email ? `mailto:${r.email}` : "", sub: r.page, v: 0, vText: ago(r.at), tip: `${r.email} on ${r.page || "?"}, ${dateLabel(r.at)}` })), { unit: "" }),
      ],
      quiz: [
        miniList("Funnel", d.funnel.map((f) => ({ label: STEP[f.step] || f.step, v: f.reached, vText: `${n(f.reached)} <small class="muted">${pct(f.reached, starts)}</small>`, tip: `${STEP[f.step] || f.step}: ${n(f.reached)} sessions, ${pct(f.reached, starts)} of starts` })), { unit: "sessions", note: "Sessions that reached each step, all time." }),
        miniList("Where people stopped", count(d.quiz.filter((s) => s.completed !== "Yes"), (s) => s.last_step || "the start"), { unit: "sessions" }),
        miniList("Rungs", count(d.quiz.filter((s) => s.rung), (s) => `Rung ${s.rung}`), { unit: "sessions" }),
        miniList("Sessions", newest(d.quiz, "started").map((s) => ({ label: person(s), href: s.email ? `mailto:${s.email}` : "", sub: [s.name && s.email, s.company, s.completed === "Yes" ? "Finished" : `Stopped at ${s.last_step || "the start"}`, s.booked === "Yes" ? "Clicked Book a call" : ""].filter(Boolean).join(" · "), v: 0, vText: ago(s.started) })), { unit: "" }),
      ],
      forms: [
        miniList("By form", count(reqs, (r) => r.form), { unit: "sent" }),
        miniList("Latest", newest(reqs).map((r) => ({ label: person(r), href: r.email ? `mailto:${r.email}` : "", sub: [r.form, r.name && r.email, r.detail].filter(Boolean).join(" · "), v: 0, vText: ago(r.at) })), { unit: "" }),
      ],
    }[big];
    return `${swapGrid(order, big, panel)}<h2 class="bd-title">Breakdowns: ${title[big]}</h2><div class="mini-grid">${parts.join("")}</div>`;
  }
  // Marketing → Social media: one network at a time, same layout as Engagement (big/small graphs, compact breakdowns).
  // Post numbers are counted on the day each post went up.
  const socHidden = (net) => { try { return new Set(JSON.parse(localStorage.getItem("agz-soc-hide-" + net) || "[]")); } catch { return new Set(); } };
  function socialTab(net, d, eb) {
    const n = (v) => Number(v || 0).toLocaleString("en-US"), NAME = { instagram: "Instagram", x: "X" }[net];
    if (!d || !d.connected) return notConnected([[NAME, net === "x"
      ? "Add the account handle and bearer token in Settings → Integrations → X. The API key, API key secret, access token and access token secret add link clicks."
      : "Add the Instagram business account ID and a long-lived access token in Settings → Integrations → Instagram."]]);
    if (d.error) return `<div class="msg msg-err">Couldn't read ${NAME}: ${esc(d.error)}</div><p class="hint" style="margin-top:10px">Check the keys in ${can("integrations.view") ? '<a href="#settings" onclick="sessionStorage.setItem(\'stab\',\'integrations\')">Settings → Integrations</a>' : "Settings → Integrations"}.</p>`;
    const lo = eb[0].from, hi = eb[eb.length - 1].to, posts = d.posts.filter((p) => { const t = Date.parse(p.at); return t >= lo && t < hi; });
    const labels = eb.map((b) => b.label), every = everyOf(eb);
    const sumIn = (f) => eb.map((b) => posts.reduce((a, p) => { const t = Date.parse(p.at); return a + (t >= b.from && t < b.to ? Number(p[f] || 0) : 0); }, 0));
    const tot = (f) => posts.reduce((a, p) => a + Number(p[f] || 0), 0), has = (f) => posts.some((p) => p[f] != null);
    const a = d.account || {};
    const head = `<p class="hint" style="margin:-4px 0 14px"><a href="${esc(a.url || "#")}" target="_blank" rel="noopener">@${esc(a.username || "")}</a> · ${n(a.followers)} followers · ${n(a.following)} following · ${n(a.posts)} posts in all · ${n(posts.length)} in this range</p>`;
    const G = net === "instagram" ? {
      reach: { title: "Reach", hint: d.daily_error && !d.daily.length ? `Instagram didn't give account reach: ${esc(d.daily_error)}` : d.daily.length ? `${n(eb.map((b) => d.daily.filter((x) => { const t = dayMs(x.day); return t >= b.from && t < b.to; }).reduce((q, x) => q + x.reach, 0)).reduce((q, v) => q + v, 0))} accounts reached` : "Account reach per day isn't available for this token",
        series: [{ name: "Accounts reached", color: "#257de0", values: eb.map((b) => d.daily.filter((x) => { const t = dayMs(x.day); return t >= b.from && t < b.to; }).reduce((q, x) => q + x.reach, 0)) }], metric: "reach", unit: "reached" },
      engagement: { title: "Views, likes, comments, saves and shares", hint: `${has("views") ? `${n(tot("views"))} views, ` : d.post_insights_error ? `views unavailable (Instagram: ${esc(d.post_insights_error)}), ` : ""}${n(tot("likes"))} likes, ${n(tot("comments"))} comments, ${n(tot("saves"))} saves, ${n(tot("shares"))} shares`,
        series: [{ name: "Views", color: "#6a4ce2", values: sumIn("views") }, { name: "Likes", color: "#ec4647", values: sumIn("likes") }, { name: "Comments", color: "#257de0", values: sumIn("comments") }, { name: "Saves", color: "#f2a600", values: sumIn("saves") }, { name: "Shares", color: "#00b894", values: sumIn("shares") }], metric: "eng", unit: "interactions" },
    } : {
      views: { title: "Views", hint: `${n(tot("views"))} views across ${n(posts.length)} posts`, series: [{ name: "Views", color: "#257de0", values: sumIn("views") }], metric: "views", unit: "views" },
      engagement: { title: "Likes, reposts and replies", hint: `${n(tot("likes"))} likes, ${n(tot("reposts"))} reposts, ${n(tot("replies"))} replies, ${n(tot("quotes"))} quotes, ${n(tot("bookmarks"))} bookmarks`,
        series: [{ name: "Likes", color: "#ec4647", values: sumIn("likes") }, { name: "Reposts", color: "#00b894", values: sumIn("reposts") }, { name: "Replies", color: "#257de0", values: sumIn("replies") }, { name: "Quotes", color: "#f2a600", values: sumIn("quotes") }, { name: "Bookmarks", color: "#6a4ce2", values: sumIn("bookmarks") }], metric: "eng", unit: "interactions" },
      clicks: { title: "Link and profile clicks", hint: d.clicks ? `${n(tot("link_clicks"))} link clicks, ${n(tot("profile_clicks"))} profile clicks (posts from the last 30 days)` : esc(d.clicks_note || "Not available"),
        series: [{ name: "Link clicks", color: "#f47230", values: sumIn("link_clicks") }, { name: "Profile clicks", color: "#6a4ce2", values: sumIn("profile_clicks") }], metric: "link_clicks", unit: "link clicks" },
    };
    // Followers: the last count saved in each day or month (saved daily by the sync; the APIs only give today's number).
    const fh = d.followers || [], fval = eb.map((b) => { const inB = fh.filter((x) => { const t = dayMs(x.day); return t >= b.from && t < b.to; }); return inB.length ? inB[inB.length - 1].followers : null; });
    const fFirst = fh[0], fLast = fh[fh.length - 1], fDiff = fFirst && fLast ? fLast.followers - fFirst.followers : 0;
    G.followers = { title: "Followers", series: [{ name: "Followers", color: "#008a17", values: fval }], metric: "followers", unit: "followers", fit: true,
      hint: fh.length > 1 ? `${n(fLast.followers)} now, ${fDiff >= 0 ? "+" : "−"}${n(Math.abs(fDiff))} since ${dateLabel(fFirst.day)}` : fh.length ? `${n(fLast.followers)} on ${dateLabel(fLast.day)}. Saved once a day, so the line grows from here` : "Saved once a day from now on, so the line starts after the first check" };
    const order = Object.keys(G), big = order.includes(PAGES.social[`_big_${net}`]) ? PAGES.social[`_big_${net}`] : order[0];
    // The likes/comments graph is a stacked volume graph (like Visitor references): click a name in the key to hide it.
    const hid = socHidden(net), tsum = (sr) => sr.values.reduce((q, v) => q + v, 0);
    const chart = (key, k) => {
      if (key !== "engagement") return `${k === big ? legend(G[key].series) : ""}${lineChart(G[key].series, labels, { every, height: k === big ? 240 : 130, fit: !!G[key].fit, fmt: G[key].fit ? (v) => Number(v).toLocaleString("en-US") : (v) => v })}`;
      const shown = G[key].series.filter((sr) => !hid.has(sr.name));
      const keyRow = k === big ? `<div class="lg-key" role="group" aria-label="Show or hide">${G[key].series.map((sr) => `<button type="button" class="lg-tog${hid.has(sr.name) ? " off" : ""}" data-stog="${esc(sr.name)}" aria-pressed="${!hid.has(sr.name)}" title="${hid.has(sr.name) ? "Show" : "Hide"} ${esc(sr.name)}"><i style="background:${sr.color}"></i>${esc(sr.name)}<span>${n(tsum(sr))}</span></button>`).join("")}</div>` : "";
      return `${keyRow}${shown.length ? stackChart(shown, labels, { every, height: k === big ? 240 : 130, unit: "interactions" }) : empty("Everything is hidden. Click a name in the key to show it.")}`;
    };
    const panel = Object.fromEntries(order.map((key) => [key, (k) => `<div class="card sg${k === big ? " big" : " small"}" data-sg="${key}" style="view-transition-name:sg-${key}"><h2>${G[key].title}</h2><p class="hint">${G[key].hint}${k === big ? `, ${byWhat(eb)}${key === "reach" || key === "followers" ? "" : ", counted on the day each post went up"}${key === "engagement" ? ". Click a name in the key to hide it" : ""}.` : ""}</p>${chart(key, k)}</div>`]));
    // Breakdowns for the big graph
    const eng = (p) => net === "x" ? p.likes + p.reposts + p.replies + p.quotes + p.bookmarks : p.likes + p.comments + (p.saves || 0) + (p.shares || 0);
    const val = (p) => (G[big].metric === "eng" ? eng(p) : G[big].metric === "reach" ? Number(p.reach || 0) : Number(p[G[big].metric] || 0));
    const short = (t) => { const x = String(t || "").replace(/\s+/g, " ").trim(); return x ? (x.length > 90 ? x.slice(0, 89) + "…" : x) : "(no caption)"; };
    const line = (p) => (net === "x" ? [`${n(p.views)} views`, `${n(p.likes)} likes`, `${n(p.reposts)} reposts`, `${n(p.replies)} replies`, p.link_clicks != null ? `${n(p.link_clicks)} link clicks` : ""]
      : [p.type, p.reach != null ? `${n(p.reach)} reached` : "", `${n(p.likes)} likes`, `${n(p.comments)} comments`, p.saves != null ? `${n(p.saves)} saves` : ""]).filter(Boolean).join(" · ");
    const row = (p, v, vText) => ({ label: short(p.text), href: p.url, sub: `${dateLabel(p.at)} · ${line(p)}`, v, vText, tip: `${short(p.text)}\n${line(p)}` });
    if (big === "followers") {
      const rows = fh.slice().reverse().map((x, i, arr) => { const prev = arr[i + 1], ch = prev ? x.followers - prev.followers : null;
        return { label: dateLabel(x.day), sub: `${x.following != null ? `${n(x.following)} following · ` : ""}${x.posts != null ? `${n(x.posts)} posts` : ""}`, v: x.followers, vText: `${n(x.followers)}${ch ? ` <small class="${ch > 0 ? "up" : "down"}">${ch > 0 ? "+" : "−"}${n(Math.abs(ch))}</small>` : ""}` }; });
      const gains = fh.slice(1).map((x, i) => ({ label: dateLabel(x.day), v: x.followers - fh[i].followers })).filter((x) => x.v);
      return `${head}${swapGrid(order, big, panel)}<h2 class="bd-title">Breakdowns: Followers</h2><div class="mini-grid">${miniList("Day by day", rows, { unit: "followers" })}${miniList("Biggest changes", gains.sort((p, q) => Math.abs(q.v) - Math.abs(p.v)).map((x) => ({ ...x, v: Math.abs(x.v), vText: `${x.v > 0 ? "+" : "−"}${n(Math.abs(x.v))}` })), { unit: "followers" })}</div>`;
    }
    const ranked = posts.slice().sort((x, y) => val(y) - val(x)).filter((p) => val(p) > 0);
    const parts = [miniList(`Top posts by ${G[big].unit}`, ranked.map((p) => row(p, val(p))), { unit: G[big].unit })];
    const withViews = posts.filter((p) => Number(p.views || p.reach || 0) > 0);
    if (withViews.length) parts.push(miniList("Best engagement rate", withViews.map((p) => ({ p, r: eng(p) / Number(p.views || p.reach) })).sort((x, y) => y.r - x.r).map(({ p, r }) => row(p, r, `${(r * 100).toFixed(1)}%`)), { note: `Likes, ${net === "x" ? "reposts, replies, quotes and bookmarks" : "comments, saves and shares"} per ${net === "x" || has("views") ? "view" : "account reached"}.` }));
    if (net === "instagram") {
      const types = new Map(); posts.forEach((p) => { const t = types.get(p.type) || { n: 0, v: 0 }; t.n++; t.v += val(p); types.set(p.type, t); });
      parts.push(miniList(`Average ${G[big].unit} by post type`, [...types.entries()].map(([k, t]) => ({ label: k, sub: `${n(t.n)} posts`, v: Math.round(t.v / t.n) })).sort((x, y) => y.v - x.v), { unit: G[big].unit }));
    }
    parts.push(miniList("Latest posts", posts.slice().sort((x, y) => String(y.at).localeCompare(String(x.at))).map((p) => row(p, 0, dateLabel(p.at))), { unit: "" }));
    return `${head}${swapGrid(order, big, panel)}<h2 class="bd-title">Breakdowns: ${G[big].title}</h2><div class="mini-grid">${parts.join("")}</div>`;
  }
  // A small (?) next to a heading; hover or focus it to read what the graph covers.
  const qhelp = (text) => `<span class="qhelp" tabindex="0" role="button" aria-label="What is this? ${esc(text)}">?<span class="qpop" role="tooltip">${esc(text)}</span></span>`;
  // Engagement → Search performance (Google Search Console): clicks, impressions and position, big graph + two small,
  // then compact breakdowns (searches, pages, countries, devices) sorted by whatever the big graph shows.
  function searchTab(s, eb) {
    const n = (v) => Number(v || 0).toLocaleString("en-US"), pct = (v) => `${(v * 100).toFixed(1)}%`;
    const where = can("integrations.view") ? '<a href="#settings" data-goint>Settings → Integrations → Google Search Console</a>' : "Settings → Integrations → Google Search Console";
    if (!s || !s.connected) return `<div class="card"><p class="hint" style="margin:0">Needs Google Search Console. Save the property and a service account key under ${where}.</p></div>`;
    if (s.error) return `<div class="msg msg-err">Couldn't read Google Search Console: ${esc(s.error)}</div>`;
    const labels = eb.map((b) => b.label), every = everyOf(eb);
    const inB = (k, b) => { const ms = new Date(`${k}T00:00`).getTime(); return ms >= b.from && ms < b.to; };
    const per = (f) => eb.map((b) => s.over_time.filter((r) => inB(r.key, b)).reduce((a, r) => a + r[f], 0));
    const clicks = per("clicks"), impr = per("impressions");
    // Average position per bucket, weighted by impressions (empty buckets have no position).
    const pos = eb.map((b) => { const rs = s.over_time.filter((r) => inB(r.key, b)), w = rs.reduce((a, r) => a + r.impressions, 0);
      return w ? Math.round((rs.reduce((a, r) => a + r.position * r.impressions, 0) / w) * 10) / 10 : null; });
    const G = {
      clicks: { title: "Clicks from Google", hint: `${n(s.total.clicks)} clicks, ${pct(s.total.ctr)} of impressions`, series: [{ name: "Clicks", color: "#257de0", values: clicks }],
        help: "How many times someone clicked a Google search result and landed on agentized.com. The percentage is how often a result that showed up got clicked (clicks ÷ impressions)." },
      impressions: { title: "Impressions", hint: `${n(s.total.impressions)} times the site showed up in results`, series: [{ name: "Impressions", color: "#f47230", values: impr }],
        help: "How many times a link to agentized.com appeared in someone's Google results, whether or not they clicked it or scrolled down to it." },
      position: { title: "Average position", hint: `${s.total.position || "–"} on average, lower is better`, series: [{ name: "Average position", color: "#6a4ce2", values: pos }], fit: true,
        help: "Where agentized.com ranked in Google's results when it showed up, averaged over every search. 1 is the top result, 1 to 10 is roughly the first page, and 40 is around page four. Lower is better. Searches where the site ranks far down pull the average up, even if a few pages rank near the top." },
    };
    // Page indexing: the daily check's counts, carried forward to each bucket (empty before the first check).
    const ix = s.indexing || { checked: false }, hist = ix.history || {}, hdays = Object.keys(hist).sort();
    const atB = (b) => { let v = null; for (const d of hdays) if (new Date(`${d}T00:00`).getTime() < b.to) v = hist[d]; return v; };
    const ixb = eb.map(atB);
    const ixSeries = [{ name: "Not indexed", color: "#9e9e9e", values: ixb.map((v) => (v ? v.not_indexed : 0)) }, { name: "Indexed", color: "#12a05c", values: ixb.map((v) => (v ? v.indexed : 0)) }];
    const ixWhen = ix.checked ? new Date(ix.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    const ixBtn = can("engagement.indexcheck") ? `<button type="button" class="btn btn-ghost btn-sm" data-idxcheck title="Runs by itself every morning. A check takes up to a minute.">Check now</button><span class="hint" id="idxMsg" style="margin:0 0 0 8px"></span>` : "";
    G.indexing = { title: "Page indexing", hint: ix.checked ? `${n(ix.indexed)} indexed, ${n(ix.not_indexed)} not indexed, checked ${esc(ixWhen)}` : "Not checked yet. It runs every morning",
      help: "Which of the site's pages Google has put in its index, so they can show up in search. A page that isn't indexed can't get impressions or clicks. Every page in the sitemaps (plus any page Google showed) is checked once a day with Google's URL Inspection tool; the graph grows from the first check. Google's own Page indexing report also counts old links and redirects that aren't in the sitemaps, so its totals can be higher." };
    const order = ["clicks", "impressions", "position", "indexing"], big = order.includes(PAGES.engagement._searchBig) ? PAGES.engagement._searchBig : "clicks";
    const panel = Object.fromEntries(order.map((key) => [key, (k) => key === "indexing"
      ? `<div class="card sg${k === big ? " big" : " small"}" data-sg="indexing" style="view-transition-name:sg-sindexing"><h2>${G.indexing.title}${qhelp(G.indexing.help)}</h2><p class="hint">${G.indexing.hint}${k === big ? `, ${byWhat(eb)}` : ""}</p>${k === big ? `<div style="margin:0 0 8px">${ixBtn}</div>${legend(ixSeries)}` : ""}${stackChart(ixSeries, labels, { every, height: k === big ? 240 : 130, unit: "pages" })}</div>`
      : `<div class="card sg${k === big ? " big" : " small"}" data-sg="${key}" style="view-transition-name:sg-s${key}"><h2>${G[key].title}${qhelp(G[key].help)}</h2><p class="hint">${G[key].hint}${k === big ? `, ${byWhat(eb)}. The last 2-3 days are still filling in` : ""}</p>${k === big ? legend(G[key].series) : ""}${lineChart(G[key].series, labels, { every, height: k === big ? 240 : 130, fit: !!G[key].fit })}</div>`]));
    // Breakdowns follow the big graph: by clicks, by impressions, or best position first.
    const sortBy = { clicks: (a, b) => b.clicks - a.clicks, impressions: (a, b) => b.impressions - a.impressions, position: (a, b) => a.position - b.position }[big] || ((a, b) => b.clicks - a.clicks);
    const val = (r) => (big === "position" ? Math.max(0, 101 - r.position) : r[big]);
    const rows = (list, link, name = (k) => k) => [...list].filter((r) => big !== "position" || r.impressions > 0).sort(sortBy).map((r) => ({
      label: name(r.key), href: link ? link(r.key) : "", v: val(r), vText: big === "position" ? String(r.position) : n(r[big]),
      tip: `${name(r.key)}: ${n(r.clicks)} clicks, ${n(r.impressions)} impressions, ${pct(r.ctr)} click-through, position ${r.position}` }));
    const unit = { clicks: "clicks", impressions: "impressions", position: "position" }[big] || "clicks";
    const page = (u) => String(u).replace(/^https?:\/\/[^/]+/, "") || "/";
    // Google sends ISO 3-letter country codes; name the common ones, show the code for the rest.
    const A3 = { usa:"US",gbr:"GB",can:"CA",aus:"AU",nzl:"NZ",irl:"IE",ind:"IN",pak:"PK",bgd:"BD",lka:"LK",npl:"NP",phl:"PH",idn:"ID",mys:"MY",sgp:"SG",tha:"TH",vnm:"VN",chn:"CN",hkg:"HK",twn:"TW",jpn:"JP",kor:"KR",are:"AE",sau:"SA",qat:"QA",kwt:"KW",bhr:"BH",omn:"OM",isr:"IL",tur:"TR",egy:"EG",nga:"NG",ken:"KE",gha:"GH",zaf:"ZA",mar:"MA",deu:"DE",fra:"FR",esp:"ES",prt:"PT",ita:"IT",nld:"NL",bel:"BE",lux:"LU",che:"CH",aut:"AT",swe:"SE",nor:"NO",dnk:"DK",fin:"FI",isl:"IS",pol:"PL",cze:"CZ",svk:"SK",hun:"HU",rou:"RO",bgr:"BG",grc:"GR",hrv:"HR",srb:"RS",svn:"SI",ukr:"UA",rus:"RU",ltu:"LT",lva:"LV",est:"EE",mex:"MX",bra:"BR",arg:"AR",chl:"CL",col:"CO",per:"PE",ury:"UY",ecu:"EC",ven:"VE",cri:"CR",pan:"PA",dom:"DO",pri:"PR",jam:"JM" };
    const country = (c) => { const a2 = A3[String(c).toLowerCase()]; try { return a2 ? new Intl.DisplayNames(["en"], { type: "region" }).of(a2) : String(c).toUpperCase(); } catch { return String(c).toUpperCase(); } };
    const device = (d) => ({ DESKTOP: "Desktop", MOBILE: "Mobile", TABLET: "Tablet" })[d] || d;
    if (big === "indexing") {
      const ps = ix.pages || [], when = (t) => (t ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "never");
      const reasons = Object.entries(ix.reasons || {}).sort((a, b) => b[1] - a[1]).map(([r, c]) => ({ label: r, v: c, tip: `${r}: ${c} page${c === 1 ? "" : "s"}` }));
      const pageRow = (p) => ({ label: page(p.url), href: p.url, v: 1, vText: when(p.last_crawl), sub: p.indexed ? "" : p.state + (p.in_sitemap ? "" : " · not in a sitemap"),
        tip: `${p.url}: ${p.state}. Last crawled ${when(p.last_crawl)}${p.google_canonical && p.google_canonical !== p.url ? `. Google picked ${p.google_canonical} as the main version` : ""}` });
      const ixParts = [
        miniList("Why pages aren't indexed", reasons, { unit: "pages", note: "Google's reason for each page it left out." }),
        miniList("Not indexed", ps.filter((p) => !p.error && !p.indexed).map(pageRow), { unit: "last crawl", note: "Right side: when Google last crawled it." }),
        miniList("Indexed", ps.filter((p) => p.indexed).map(pageRow), { unit: "last crawl" }),
      ];
      const body = ix.checked ? `<div class="mini-grid">${ixParts.join("")}</div><p class="hint" style="margin-top:12px">${n(ix.pages_checked)} pages checked with Google's URL Inspection tool${ix.errors ? `, ${n(ix.errors)} couldn't be checked` : ""}.</p>`
        : `<p class="hint">${ix.error ? `Couldn't read the last check: ${esc(ix.error)}` : "No check has run yet. It runs every morning" + (ixBtn ? ", or press Check now." : ".")}</p>`;
      return `${swapGrid(order, big, panel)}<h2 class="bd-title">Breakdowns: Page indexing</h2>${body}`;
    }
    const parts = [
      miniList("Searches", rows(s.queries), { unit, note: "What people typed into Google before seeing the site." }),
      miniList("Pages", rows(s.pages, (u) => u, page), { unit }),
      miniList("Countries", rows(s.countries, null, (c) => country(c)), { unit }),
      miniList("Devices", rows(s.devices, null, device), { unit }),
    ];
    return `${swapGrid(order, big, panel)}<h2 class="bd-title">Breakdowns: ${G[big].title}</h2><div class="mini-grid">${parts.join("")}</div><p class="hint" style="margin-top:12px">From Google Search Console (${esc(s.site)}), ${esc(s.start)} to ${esc(s.end)}. Google keeps about 16 months.</p>`;
  }

  // Engagement → Site analytics: the graphs first, then one dropdown per breakdown underneath.
  function siteTab(w, t, eb, range) {
    const n = (v) => Number(v || 0).toLocaleString("en-US"), ok = w && w.connected && !w.error;
    const dayIn = (k, b) => { const ms = new Date(String(k).slice(0, 10) + "T00:00").getTime(); return ms >= b.from && ms < b.to; };
    const perBucket = (obj) => eb.map((b) => Object.entries(obj || {}).reduce((a, [k, v]) => a + (dayIn(k, b) ? v : 0), 0));
    const labels = eb.map((b) => b.label), every = everyOf(eb);
    const setup = `Save a Vercel access token and the project ID under ${can("integrations.view") ? '<a href="#settings" data-goint>Settings → Integrations → Vercel</a>' : "Settings → Integrations → Vercel"}.`;
    // Graphs
    let visits;
    if (!w || !w.connected) visits = `<p class="hint" style="margin:0">Needs Vercel Web Analytics. ${setup}</p>`;
    else if (w.error) visits = `<div class="msg msg-err">Couldn't read Vercel Web Analytics: ${esc(w.error)}</div>`;
    else {
      const sum = (k) => eb.map((b) => w.over_time.filter((p) => dayIn(p.key, b)).reduce((a, p) => a + (p[k] || 0), 0));
      const series = [{ name: "Page views", color: "#257de0", values: sum("pageviews") }, { name: "Visitors", color: "#f47230", values: sum("visitors") }];
      visits = `<p class="hint">${n(w.total.pageviews)} page views from ${n(w.total.visitors)} visitors, ${byWhat(eb)}. Live site only.</p>${legend(series)}${lineChart(series, labels, { every })}`;
    }
    const clicks = t ? perBucket(t.clicks_per_day) : [], bots = t ? perBucket(t.bots_per_day) : [];
    const act = [{ name: "Button & link clicks", color: "#00b894", values: clicks }, { name: "AI crawler page fetches", color: "#6a4ce2", values: bots }];
    const sumOf = (a) => a.reduce((x, v) => x + v, 0);
    // One big graph on the left, the other two small on the right (click a small one to swap it in).
    const order = ["visits", ...(can("engagement.sources") ? ["sources"] : []), "activity"];
    const big = order.includes(PAGES.engagement._siteBig) ? PAGES.engagement._siteBig : "visits";
    const h = (k) => (k === big ? 240 : 130);
    const panel = {
      visits: (k) => `<div class="card sg${k === big ? " big" : " small"}" data-sg="visits" style="view-transition-name:sg-visits"><h2>Website visits</h2>${ok
        ? (() => { const sum = (f) => eb.map((b) => w.over_time.filter((p) => dayIn(p.key, b)).reduce((a, p) => a + (p[f] || 0), 0));
            const series = [{ name: "Page views", color: "#257de0", values: sum("pageviews") }, { name: "Visitors", color: "#f47230", values: sum("visitors") }];
            return `<p class="hint">${n(w.total.pageviews)} page views from ${n(w.total.visitors)} visitors${k === big ? `, ${byWhat(eb)}. Live site only.` : ""}</p>${k === big ? legend(series) : ""}${lineChart(series, labels, { every, height: h(k) })}`; })()
        : visits}</div>`,
      sources: (k) => `<div class="card sg${k === big ? " big" : " small"}" data-sg="sources" id="srcCard" style="view-transition-name:sg-sources"><h2>Visitor references</h2><p class="muted">Loading…</p></div>`,
      activity: (k) => `<div class="card sg${k === big ? " big" : " small"}" data-sg="activity" style="view-transition-name:sg-activity"><h2>Clicks and AI crawlers</h2><p class="hint">${n(sumOf(clicks))} clicks and ${n(sumOf(bots))} AI crawler fetches${k === big ? `, ${byWhat(eb)}.` : ""}</p>${k === big ? legend(act) : ""}${lineChart(act, labels, { every, height: h(k) })}</div>`,
    };
    const graphs = `<div class="sg-grid${order.length === 1 ? " one" : ""}">${panel[big](big)}<div class="sg-small">${order.filter((k) => k !== big).map((k) => panel[k](k)).join("")}</div></div>`;
    // The breakdowns that go with the big graph: compact lists side by side, each scrolling on its own.
    const mini = miniList;
    const vlist = (list, link) => list.map((r) => ({ label: r.key || "(direct or unknown)", href: link ? link(r.key) : "", v: r.pageviews, tip: `${r.key || "(direct or unknown)"}: ${n(r.pageviews)} views, ${n(r.visitors)} visitors` }));
    const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 6e4); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : dateLabel(iso); };
    const parts = {
      visits: ok ? [mini("Top pages", vlist(w.pages, pageUrl)), mini("Referrers", vlist(w.referrers, hostUrl)), mini("Countries", vlist(w.countries))] : [],
      sources: [`<section class="mini wide"><header><b>Sources per page</b><span>views</span></header><div id="srcPivot"><p class="mini-empty">Loading…</p></div></section>`],
      activity: t ? [
        mini("Button and link clicks", t.clicks.map((c) => ({ label: c.label || "(no text)", href: anyUrl(c.href), sub: `${c.page} → ${c.href}`, v: c.count })), { unit: "clicks" }),
        mini("AI services reading the site", t.bots.map((b) => ({ label: b.bot, sub: b.company, v: b.count })), { unit: "fetches", note: "Spotted by the name each crawler sends, so close, not exact." }),
        mini("Pages AI reads most", t.bot_pages.map((p) => ({ label: p.page, href: pageUrl(p.page), sub: p.bot, v: p.count })), { unit: "fetches" }),
        mini("Latest AI fetches", t.bot_recent.map((r) => ({ label: r.page, href: pageUrl(r.page), sub: r.bot, v: 1, vText: ago(r.at), tip: `${r.bot} read ${r.page}, ${dateLabel(r.at)}` })), { unit: "" }),
      ] : [],
    }[big];
    const title = { visits: "Website visits", sources: "Visitor references", activity: "Clicks and AI crawlers" }[big];
    return `${graphs}<h2 class="bd-title">Breakdowns: ${title}</h2><div class="mini-grid">${parts.length ? parts.join("") : empty("Nothing to break down yet.")}</div>${big === "activity" ? `<p class="hint" style="margin-top:12px">Not tracked yet: ${WEBSITE_TODO_ITEMS.map(([h]) => esc(h)).join(", ")}.</p>` : ""}`;
  }

  // Engagement → Site analytics: which sites sent visitors, per page, and their volume over time (stacked).
  // Colours follow the source (Google is always blue, and so on), never its rank.
  const SOURCE_COLOR = { "Direct or unknown": "#6a4ce2", Google: "#257de0", ChatGPT: "#00b894", Perplexity: "#f2a600", LinkedIn: "#f47230", Bing: "#ee7fac", X: "#008a17", Claude: "#ec4647" };
  const SPARE_COLORS = ["#0f8b8d", "#8c5a2b", "#b04fbf", "#5b6b00", "#c2185b", "#455a64"];
  function stackChart(series, labels, { fmt = (v) => v.toLocaleString("en-US"), height = 220, every = 1, pick = "", unit = "visits" } = {}) {
    const W = 560, H = height, L = 46, B = 22, T = 16, R = 8, n = labels.length;
    const totals = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] || 0), 0));
    const ax = axisTicks(Math.max(0, ...totals), true), nice = ax.top || 1;
    const step = (W - L - R) / n, x = (i) => L + i * step + step / 2, y = (v) => T + (H - T - B) * (1 - v / nice);
    let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" data-top="${nice}" data-t="${T}" data-plot="${H - T - B}">`;
    for (let i = 0; i <= ax.n; i++) { const gy = T + (H - T - B) * (1 - i / ax.n); svg += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${gy}" y2="${gy}"/><text x="${L - 6}" y="${gy + 4}" text-anchor="end">${esc(fmt(ax.step * i))}</text>`; }
    labels.forEach((lab, i) => { if (i % every === 0) svg += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(lab)}</text>`; });
    const base = labels.map(() => 0);
    for (const s of series) {
      const top = s.values.map((v, i) => base[i] + (v || 0));
      const pts = n === 1 ? [[x(0) - step / 3, 0], [x(0) + step / 3, 0]] : labels.map((_, i) => [x(i), i]);
      const up = pts.map(([px, i]) => `${px},${y(top[i] ?? top[0])}`), down = pts.slice().reverse().map(([px, i]) => `${px},${y(base[i] ?? base[0])}`);
      svg += `<polygon class="band${pick && pick !== s.name ? " dim" : ""}" data-band="${esc(s.name)}" points="${up.concat(down).join(" ")}" fill="${s.color}" fill-opacity=".82" stroke="var(--card, #fff)" stroke-width="1"/>`;
      top.forEach((v, i) => (base[i] = v));
    }
    labels.forEach((lab, i) => {
      const t = `${lab} · ${fmt(totals[i])} ${unit} · ` + series.filter((s) => s.values[i]).map((s) => `${s.name}: ${fmt(s.values[i])}`).join(" · ");
      svg += `<g class="col"><line class="cross" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}"/><rect x="${L + i * step}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" data-col="${i}" data-tip="${esc(t)}"/></g>`;
    });
    return svg + "</svg>";
  }
  // Sources you untick in the table are left out of the chart (kept per browser), so the rest compare fairly.
  const srcHidden = () => { try { return new Set(JSON.parse(localStorage.getItem("agz-src-hide") || "[]")); } catch { return new Set(); } };
  const setSrcHidden = (set) => { try { localStorage.setItem("agz-src-hide", JSON.stringify([...set])); } catch {} };
  async function sourcesCard(eb, pages) {
    const card = $("srcCard"); if (!card) return;
    const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const daily = byWhat(eb) === "by day", path = PAGES.engagement._srcPath || "";
    const days = Math.max(1, Math.ceil((eb[eb.length - 1].to - eb[0].from) / 864e5));
    const url = `web-sources?days=${days}&until=${ymd(eb[eb.length - 1].to - 1)}&step=${daily ? "day" : "month"}${path ? `&path=${encodeURIComponent(path)}` : ""}`;
    let d = PAGES.engagement._srcCache && PAGES.engagement._srcCache.url === url ? PAGES.engagement._srcCache.d : null;
    if (!d) {
      try { d = await api(url); } catch (e) { d = { connected: true, error: e.message }; }
      if (!d.error) PAGES.engagement._srcCache = { url, d };
    }
    if (!$("srcCard")) return;
    card.style.opacity = "";
    const head = `<h2>Visitor references</h2>`;
    if (!d.connected) { card.innerHTML = `${head}<p class="hint" style="margin:0">Needs Vercel Web Analytics (Settings → Integrations → Vercel).</p>`; return; }
    if (d.error) { card.innerHTML = `${head}<div class="msg msg-err">Couldn't read Vercel Web Analytics: ${esc(d.error)}</div>`; return; }
    drawSources(card, d, eb, pages, path, daily);
  }
  function drawSources(card, d, eb, pages, path, daily) {
    const head = `<h2>Visitor references</h2>`, hidden = srcHidden(), n = (v) => v.toLocaleString("en-US");
    // Bands: the 6 biggest sources, then "Everything else". Bands and colours are fixed for the data set, so hiding
    // one (click it in the key) only takes it out of the stack; nothing gets repainted.
    const all = new Map(); d.over_time.forEach((r) => all.set(r.source, (all.get(r.source) || 0) + r.pageviews));
    d.by_page.forEach((r) => all.has(r.source) || all.set(r.source, 0));
    const ranked = [...all.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    let spare = 0; const color = new Map(ranked.map((k) => [k, SOURCE_COLOR[k] || SPARE_COLORS[spare++ % SPARE_COLORS.length]]));
    const top = ranked.slice(0, 6), OTHER = "Everything else", bandOf = (src) => (top.includes(src) ? src : OTHER);
    const bands = [...top, ...(ranked.length > top.length ? [OTHER] : [])];
    const colorOf = (b) => (b === OTHER ? "#8A8A8A" : color.get(b));
    const series = bands.filter((b) => !hidden.has(b)).map((name) => ({ name, color: colorOf(name), values: eb.map(() => 0) }));
    for (const r of d.over_time) {
      const b = bandOf(r.source); if (hidden.has(b)) continue;
      const k = String(r.at).slice(0, daily ? 10 : 7), i = eb.findIndex((x) => x.k === k);
      if (i >= 0) series.find((x) => x.name === b).values[i] += r.pageviews;
    }
    const total = series.reduce((a, x) => a + x.values.reduce((q, v) => q + v, 0), 0);
    if (card.classList.contains("small")) {
      card.innerHTML = `${head}<p class="hint">${n(total)} page views${path ? ` to ${esc(path)}` : ""}, top source ${esc(series[0] ? series[0].name : "–")}</p>${series.length ? stackChart(series, eb.map((b) => b.label), { every: everyOf(eb), height: 130 }) : ""}`;
      return;
    }
    // Page filter, grouped (main pages, articles, other) with each page's views, biggest first.
    const views = new Map(); pages.forEach((p) => views.set(p.key, p.pageviews));
    const fromRows = new Map(); d.by_page.forEach((r) => fromRows.set(r.page, (fromRows.get(r.page) || 0) + r.pageviews));
    fromRows.forEach((v, k) => views.has(k) || views.set(k, v));
    const list = [...new Set([path, ...views.keys()].filter((p) => p && p !== "Others" && p !== "Other pages"))].sort((a, b) => (views.get(b) || 0) - (views.get(a) || 0));
    const group = (p) => (p.startsWith("/articles/") ? "Articles" : /^\/[^/]*$/.test(p) ? "Main pages" : "Other pages");
    const opt = (p) => `<option value="${esc(p)}"${p === path ? " selected" : ""}>${esc(p)}${views.get(p) ? ` (${n(views.get(p))})` : ""}</option>`;
    const groups = ["Main pages", "Articles", "Other pages"].map((g) => [g, list.filter((p) => group(p) === g)]).filter(([, l]) => l.length);
    const key = `<div class="lg-key" role="group" aria-label="Show or hide a source">${bands.map((b) => `<button type="button" class="lg-tog${hidden.has(b) ? " off" : ""}" data-tog="${esc(b)}" aria-pressed="${!hidden.has(b)}" title="${hidden.has(b) ? "Show" : "Hide"} ${esc(b)}"><i style="background:${colorOf(b)}"></i>${esc(b)}<span>${n(b === OTHER ? ranked.filter((k) => !top.includes(k)).reduce((a, k) => a + all.get(k), 0) : all.get(b))}</span></button>`).join("")}</div>`;
    card.innerHTML = `<div class="card-head"><div>${head}<p class="hint" style="margin:0">${n(total)} page views shown, by the site that sent the visitor, ${byWhat(eb)}. Click a source in the key to hide or show it. "Direct or unknown" means typed in, bookmarked, or the site didn't say.</p></div>
        <select class="inline" id="srcPath" aria-label="Page"><option value="">All pages</option>${groups.map(([g, l]) => `<optgroup label="${g} (${l.length})">${l.map(opt).join("")}</optgroup>`).join("")}</select></div>
      ${key}${series.length ? `<div class="src-chart">${stackChart(series, eb.map((b) => b.label), { every: everyOf(eb), height: 240, pick: series.some((x) => x.name === PAGES.engagement._srcPick) ? PAGES.engagement._srcPick : "" })}</div><p class="hint" style="margin:6px 0 0">Click a colour on the graph to see what it is.</p><div id="srcPick"></div>` : empty("Every source is hidden. Click one in the key to show it.")}`;
    // Click a colour band: say which source it is and where its visitors landed.
    const showPick = () => {
      const box = $("srcPick"), b = PAGES.engagement._srcPick, sv = series.find((x) => x.name === b); if (!box) return;
      card.querySelectorAll("polygon.band").forEach((p) => p.classList.toggle("dim", !!sv && p.dataset.band !== b));
      if (!sv) { box.innerHTML = ""; return; }
      const sum = sv.values.reduce((a, v) => a + v, 0), peak = sv.values.indexOf(Math.max(...sv.values));
      const members = b === OTHER ? ranked.filter((k) => !top.includes(k)) : [b];
      const what = b === OTHER ? `The smaller sources added together: ${esc(members.map((k) => `${k} (${n(all.get(k))})`).join(", "))}.`
        : b === "Direct or unknown" ? "Visitors who typed the address, used a bookmark, or came from a site or app that didn't say where they came from."
        : b === "Other sites" ? "Sites Vercel lumps together because each sent too few visits to list on its own." : `Visitors who arrived from a link on ${esc(b)}.`;
      const pg = new Map(); d.by_page.filter((r) => members.includes(r.source)).forEach((r) => pg.set(r.page, (pg.get(r.page) || 0) + r.pageviews));
      const rows = [...pg.entries()].sort((x, y) => y[1] - x[1]).map(([page, v]) => ({ label: page, href: pageUrl(page), v }));
      const srcRows = b === OTHER ? members.map((k) => ({ label: k, v: all.get(k) })) : [];
      box.innerHTML = `<div class="src-pick"><div class="src-pick-head"><span><i style="background:${colorOf(b)}"></i><b>${esc(b)}</b></span><button type="button" class="link" data-unpick>Close</button></div>
        <p class="hint" style="margin:4px 0 8px">${what} ${n(sum)} page views in this range (${total ? Math.round((sum / total) * 100) : 0}% of what's shown)${sum ? `, busiest in ${esc(eb[peak].label)}` : ""}.</p>
        <div class="mini-grid">${miniList(path ? `Pages (filtered to ${path})` : "Pages it sent visitors to", rows)}${srcRows.length ? miniList("Sources inside", srcRows) : ""}</div></div>`;
      box.querySelector("[data-unpick]").onclick = () => { PAGES.engagement._srcPick = ""; showPick(); };
    };
    const svg = card.querySelector(".src-chart svg");
    if (svg) svg.addEventListener("click", (e) => {
      const r = e.target.closest("[data-col]"); if (!r) return;
      const i = Number(r.dataset.col), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const yv = pt.matrixTransform(svg.getScreenCTM().inverse()).y, v = Number(svg.dataset.top) * (1 - (yv - Number(svg.dataset.t)) / Number(svg.dataset.plot));
      let acc = 0, hit = "";
      for (const sr of series) { const val = sr.values[i] || 0; if (val && v >= acc && v <= acc + val) { hit = sr.name; break; } acc += val; }
      if (!hit) return;
      PAGES.engagement._srcPick = hit === PAGES.engagement._srcPick ? "" : hit; showPick();
    });
    showPick();
    card.querySelectorAll("[data-tog]").forEach((b) => (b.onclick = () => { const h = srcHidden(); h.has(b.dataset.tog) ? h.delete(b.dataset.tog) : h.add(b.dataset.tog); setSrcHidden(h); drawSources(card, d, eb, pages, path, daily); }));
    $("srcPath").onchange = (e) => { PAGES.engagement._srcPath = e.target.value; card.style.opacity = ".6"; sourcesCard(eb, pages); };
    // Breakdown: pages down the side, sources across, shaded by views (hidden sources left out).
    const box = $("srcPivot"); if (!box) return;
    const cols = bands.filter((b) => !hidden.has(b)), rowsBy = new Map();
    for (const r of d.by_page) { const b = bandOf(r.source); if (hidden.has(b)) continue; const row = rowsBy.get(r.page) || { page: r.page, total: 0 }; row[b] = (row[b] || 0) + r.pageviews; row.total += r.pageviews; rowsBy.set(r.page, row); }
    const rows = [...rowsBy.values()].sort((a, b) => b.total - a.total), max = Math.max(1, ...rows.flatMap((r) => cols.map((c) => r[c] || 0)));
    box.innerHTML = rows.length ? `<div class="pivot-wrap"><table class="pivot keep"><thead><tr><th>Page</th>${cols.map((c) => `<th class="num" title="${esc(c)}"><i style="background:${colorOf(c)}"></i>${esc(c)}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td title="${esc(r.page)}">${pageUrl(r.page) ? `<a href="${esc(pageUrl(r.page))}" target="_blank" rel="noopener">${esc(r.page)}</a>` : esc(r.page)}</td>${cols.map((c) => { const v = r[c] || 0; return `<td class="num" style="background:${v ? `rgba(47,93,69,${(0.08 + 0.5 * v / max).toFixed(2)})` : "transparent"}" title="${esc(r.page)} ← ${esc(c)}: ${n(v)} views">${v ? n(v) : ""}</td>`; }).join("")}<td class="num"><b>${n(r.total)}</b></td></tr>`).join("")}</tbody></table></div>` : empty("No visits in this range.");
  }



  const draftBadge = (d) => d.status === "pending" ? '<span class="badge warn">Waiting</span>' : d.status === "published" || d.status === "updated" || d.status === "deleted" ? `<span class="badge good">${esc(d.status.charAt(0).toUpperCase() + d.status.slice(1))}${d.auto ? " (auto)" : ""}</span>` : `<span class="badge">${esc(d.status || "")}</span>`;

  // ---------- profiles ----------
  function profileForm(p, editable) {
    const f = (k, label, n) => `<label class="field"><span>${label}</span><input name="${k}" maxlength="${n}" value="${esc(p[k] || "")}"${editable ? "" : " disabled"}></label>`;
    return `<form class="profile-form"><div class="pf-photo"><span class="pf-pic">${avatar(p.email, 88)}</span>
        <div><b>Profile picture</b><p class="hint" style="margin:2px 0 8px">JPEG, PNG or WebP. It's cropped to a square.</p>
        ${editable ? `<span style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn btn-ghost btn-sm">Upload picture<input type="file" accept="image/*" hidden data-photo></label><button type="button" class="btn btn-ghost btn-sm" data-nophoto>Remove</button></span>` : ""}</div></div>
      <div class="form-2">${f("name", "Name", 80)}${f("title", "Job title", 80)}${f("department", "Department", 80)}${f("phone", "Phone", 40)}${f("location", "Location", 80)}</div>
      <label class="field"><span>About</span><textarea name="about" maxlength="600"${editable ? "" : " disabled"}>${esc(p.about || "")}</textarea></label>
      <p class="by">Signs in as <b>${esc(p.email)}</b>${p.joined ? ` · joined ${dateLabel(p.joined)}` : ""}. The email can't be changed here because it's how they sign in.</p>
      <div class="msg" hidden></div>
      ${editable ? '<div class="actions" style="display:flex;justify-content:flex-end"><button class="btn btn-primary">Save profile</button></div>' : ""}</form>`;
  }
  // email: null for your own profile, or the address of the person being edited (needs people.manage).
  function wireProfile(root, p, email, onSaved) {
    const form = root.querySelector(".profile-form"), msg = form.querySelector(".msg"), pic = form.querySelector(".pf-pic");
    let photo; // undefined = unchanged
    const show = (m, ok) => { msg.className = `msg ${ok ? "msg-ok" : "msg-err"}`; msg.textContent = m; msg.hidden = !m; };
    const input = form.querySelector("[data-photo]");
    if (input) input.onchange = async () => {
      const file = input.files[0]; if (!file) return;
      try { photo = await readPhoto(file); pic.innerHTML = `<img class="av" src="${photo}" alt="" style="width:88px;height:88px">`; show(""); } catch (x) { show(x.message); }
    };
    const rm = form.querySelector("[data-nophoto]");
    if (rm) rm.onclick = () => { photo = ""; pic.innerHTML = `<span class="av" style="width:88px;height:88px;font-size:35px">${esc(initialsOf(p.email))}</span>`; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(["name", "title", "department", "phone", "location", "about"].map((k) => [k, form.elements[k].value]));
      if (photo !== undefined) body.photo = photo;
      if (email) body.email = email;
      const b = form.querySelector("button.btn-primary"); b.disabled = true;
      try { await api("profile-save", body); show("Saved.", true); await onSaved(); } catch (x) { show(x.message); } finally { b.disabled = false; }
    };
  }

  // ---------- Settings -> People ----------
  async function renderPeople(body, rerender) {
    const [{ people }, r] = await Promise.all([api("people"), api("roles"), loadPeople()]);
    const roleName = (id) => (r.roles.find((x) => x.id === id) || {}).name || id;
    const manage = can("people.manage");
    // Same rule as the server: not yourself, and not anyone with your role.
    const touch = (p) => manage && p.email !== MY_EMAIL && p.role !== MY_ROLE;
    const lockNote = (p) => p.email === MY_EMAIL ? "You" : "Same role as you";
    body.innerHTML = `<div class="card"><h2>People</h2><p class="hint">Everyone who has signed in or been sent a setup link. New people get the <b>${esc(roleName(r.default_role))}</b> role${can("roles.view") ? ", which you can change under Roles &amp; permissions" : ""}.</p>
      <div class="table-wrap"><table><thead><tr><th>Person</th><th>Title</th><th>Role</th><th>Sign-in</th><th>Last seen</th><th>Access</th><th></th></tr></thead><tbody>
      ${people.map((p) => `<tr><td><span class="who">${avatar(p.email, 32)}<span><b>${esc(p.name || p.email.split("@")[0])}</b><span class="muted sub2">${esc(p.email)}</span></span></span></td>
        <td>${esc(p.title)}${p.department ? `<span class="muted sub2">${esc(p.department)}</span>` : ""}</td>
        <td>${touch(p) ? `<select class="inline" data-role="${esc(p.email)}" aria-label="Role">${r.roles.map((x) => `<option value="${esc(x.id)}"${x.id === p.role ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` : `${esc(roleName(p.role))}${manage ? `<span class="muted sub2">${lockNote(p)}</span>` : ""}`}</td>
        <td class="muted">${[p.password ? "Password" : "", p.passkeys ? `${p.passkeys} passkey${p.passkeys > 1 ? "s" : ""}` : "", ""].filter(Boolean).join(" · ") || "Emailed code"}</td>
        <td class="muted">${p.last_seen ? dateLabel(p.last_seen) : "Not yet"}</td>
        <td>${touch(p) ? `<label class="switch"><input type="checkbox" data-access="${esc(p.email)}"${p.disabled ? "" : " checked"}><span></span>${p.disabled ? "Off" : "On"}</label>` : p.disabled ? '<span class="badge bad">Off</span>' : '<span class="badge good">On</span>'}</td>
        <td class="row-actions"><button class="btn btn-ghost btn-sm" data-prof="${esc(p.email)}">${touch(p) || p.email === MY_EMAIL ? "Edit profile" : "Profile"}</button></td></tr>`).join("")}
      </tbody></table></div></div>`
      + (can("people.invite") ? `<div class="card" style="margin-top:16px"><h2>Set up a teammate</h2>
        <p class="hint">Makes a one-time link for an @agentized.com address. Opening it lets them set a password and add a passkey (Windows Hello, Face ID, Touch ID), and signs them in. It works once and expires in 24 hours. Send it to them directly.</p>
        <form id="inviteForm" class="toolbar"><input id="inviteEmail" type="email" placeholder="name@agentized.com" required style="min-width:260px">
          <select id="inviteRole" class="inline" aria-label="Role">${(manage ? r.roles : r.roles.filter((x) => x.id === r.default_role)).map((x) => `<option value="${esc(x.id)}"${x.id === r.default_role ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
          <button class="btn btn-primary btn-sm">Make setup link</button></form><div class="msg" id="inviteMsg" hidden></div></div>` : "");
    const fail = (x) => { alert(x.message); rerender(); };
    body.querySelectorAll("[data-role]").forEach((sel) => (sel.onchange = () => api("person-update", { email: sel.dataset.role, role: sel.value }).then(rerender, fail)));
    body.querySelectorAll("[data-access]").forEach((cb) => (cb.onchange = () => {
      if (!cb.checked && !confirm(`Turn off ${cb.dataset.access}'s access? They're signed out and can't sign in until it's turned back on.`)) { cb.checked = true; return; }
      api("person-update", { email: cb.dataset.access, disabled: !cb.checked }).then(rerender, fail);
    }));
    body.querySelectorAll("[data-prof]").forEach((b) => (b.onclick = () => {
      const p = people.find((x) => x.email === b.dataset.prof);
      const edit = touch(p) || p.email === MY_EMAIL;
      const bg = modal(`<h2>${esc(p.name || p.email)}</h2>${profileForm(p, edit)}${manage && !edit ? '<p class="hint">People with the same role can\'t change each other. Someone with a different role can.</p>' : ""}<div class="actions"><span></span><button class="btn btn-ghost" data-x>Close</button></div>`);
      bg.querySelector("[data-x]").onclick = () => bg.remove();
      if (edit) wireProfile(bg, p, p.email, async () => { bg.remove(); rerender(); });
    }));
    const inv = $("inviteForm");
    if (inv) inv.onsubmit = async (e) => {
      e.preventDefault(); const m = $("inviteMsg");
      try {
        const res = await api("setup-link", { email: $("inviteEmail").value, role: $("inviteRole").value });
        m.className = "msg msg-ok"; m.hidden = false;
        m.innerHTML = `Setup link for <b>${esc(res.email)}</b> (expires ${dateLabel(res.expires)}):<br><input readonly value="${esc(res.url)}" style="width:100%;margin:8px 0;padding:6px 8px;font-size:.8rem"><button type="button" class="btn btn-ghost btn-sm" id="copyLink">Copy link</button>`;
        $("copyLink").onclick = () => navigator.clipboard.writeText(res.url).then(() => ($("copyLink").textContent = "Copied"));
      } catch (x) { m.className = "msg msg-err"; m.textContent = x.message; m.hidden = false; }
    };
  }

  // ---------- Settings -> Roles & permissions ----------
  // A role works like a breaker box: a main switch, one breaker per group, and a switch per permission.
  // Picking a level for a page (No access / View / Edit / Full) sets that page's switches; Advanced shows each one.
  async function renderRoles(body, rerender) {
    const r = await api("roles"), manage = can("roles.manage");
    if (PAGES.settings._role !== undefined) return roleEditor(body, r, rerender);
    const total = r.groups.reduce((n, g) => n + g.areas.reduce((m, a) => m + a.perms.length, 0), 0);
    body.innerHTML = `<div class="card"><div class="card-head"><div><h2>Roles</h2><p class="hint" style="margin:0">Each person has one role, set under People. Every role can be changed or deleted, as long as someone can still manage people and roles.</p></div>
        ${manage ? '<button class="btn btn-primary btn-sm" id="newRole">New role</button>' : ""}</div>
      <div class="toolbar"><span>New people get</span><select id="defRole" class="inline"${manage ? "" : " disabled"}>${r.roles.map((x) => `<option value="${esc(x.id)}"${x.id === r.default_role ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>
      <div class="table-wrap"><table><thead><tr><th>Role</th><th>Allows</th><th class="num">People</th><th>Main switch</th><th></th></tr></thead><tbody>
      ${r.roles.map((x) => `<tr><td><b>${esc(x.name)}</b>${x.id === MY_ROLE ? ' <span class="badge">Your role</span>' : ""}<span class="muted sub2">${esc(x.description)}</span></td>
        <td>${x.all ? "Everything, including new features" : `${x.perms.length} of ${total} switches`}${(x.breakers_off || []).length ? `<span class="muted sub2">${x.breakers_off.length} breaker${x.breakers_off.length > 1 ? "s" : ""} off</span>` : ""}</td>
        <td class="num">${x.people}</td><td>${x.power === false ? '<span class="badge bad">Off</span>' : '<span class="badge good">On</span>'}</td>
        <td class="row-actions">${manage ? `<button class="btn btn-ghost btn-sm" data-dup="${esc(x.id)}">Duplicate</button> ` : ""}<button class="btn btn-ghost btn-sm" data-open="${esc(x.id)}">${manage && x.id !== MY_ROLE ? "Edit" : "View"}</button></td></tr>`).join("")}
      </tbody></table></div></div>`;
    if ($("newRole")) $("newRole").onclick = () => { PAGES.settings._role = null; PAGES.settings._dup = false; rerender(); };
    body.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => { PAGES.settings._role = b.dataset.open; PAGES.settings._dup = false; rerender(); }));
    body.querySelectorAll("[data-dup]").forEach((b) => (b.onclick = () => { PAGES.settings._role = b.dataset.dup; PAGES.settings._dup = true; rerender(); }));
    $("defRole").onchange = (e) => api("role-default", { role: e.target.value }).then(rerender, (x) => { alert(x.message); rerender(); });
  }
  function roleEditor(body, r, rerender) {
    const dup = PAGES.settings._dup, src = r.roles.find((x) => x.id === PAGES.settings._role) || null;
    const mine = Boolean(src && !dup && src.id === MY_ROLE), manage = can("roles.manage") && !mine;
    const d = { id: src && !dup ? src.id : undefined, name: src ? (dup ? `${src.name} (copy)` : src.name) : "", description: src ? src.description || "" : "",
      all: Boolean(src && src.all), power: src ? src.power !== false : true, perms: new Set(src ? src.perms : []), off: new Set(src ? src.breakers_off || [] : []) };
    let advanced = false;
    const tierName = Object.fromEntries(r.tiers.map((t) => [t.level, t.name]));
    const key = (a, p) => `${a.id}.${p.id}`;
    const has = (k) => d.all || d.perms.has(k);
    const levelsOf = (a) => [0, ...new Set(a.perms.map((p) => p.tier))].sort();
    const levelOf = (a) => { for (const L of levelsOf(a)) if (a.perms.every((p) => has(key(a, p)) === p.tier <= L)) return L; return -1; };
    const setLevel = (a, L) => a.perms.forEach((p) => (p.tier <= L ? d.perms.add(key(a, p)) : d.perms.delete(key(a, p))));
    const dis = manage ? "" : " disabled";
    body.innerHTML = `<p style="margin:0 0 12px"><button class="link-btn" id="backRoles">← All roles</button></p>
      ${mine ? '<div class="banner"><span>This is your role, so you can only look at it. Someone with a different role has to change it. You can still duplicate it into a new role.</span></div>' : ""}
      <div class="card"><h2 style="margin-bottom:12px">${d.id ? esc(d.name) : "New role"}</h2>
        <div class="form-2"><label class="field"><span>Role name *</span><input id="rName" maxlength="60" value="${esc(d.name)}"${dis}></label>
        <label class="field"><span>Description</span><input id="rDesc" maxlength="300" value="${esc(d.description)}"${dis}></label></div>
        <div class="mains">
          <div><label class="switch"><input type="checkbox" id="rPower"${d.power ? " checked" : ""}${dis}><span></span><b>Main switch</b></label>
            <p class="hint">Off cuts every switch below for everyone with this role, without forgetting how they're set.</p></div>
          <div><label class="switch"><input type="checkbox" id="rAll"${d.all ? " checked" : ""}${dis}><span></span><b>Everything</b></label>
            <p class="hint">Allows every permission, including ones for features added later. Breakers below still apply.</p></div>
        </div></div>
      <div class="card-head" style="margin:20px 0 10px;flex-wrap:wrap"><div><h2 style="font-size:16px">Breaker panel</h2><p class="hint" style="margin:0">Each group has a breaker. Pick a level for each page, or turn on Advanced to flip single switches.</p></div>
        <span style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><span class="muted">Set every page to</span><span class="seg">${r.tiers.map((t) => `<button type="button" data-all="${t.level}"${dis}>${esc(t.name)}</button>`).join("")}</span>
        <label class="switch"><input type="checkbox" id="rAdv"><span></span>Advanced</label></span></div>
      <div id="panel"></div>
      <div class="msg msg-err" id="rErr" hidden></div>
      <div class="role-foot">${d.id && manage ? '<button class="btn btn-ghost" id="rDel">Delete role</button>' : "<span></span>"}
        <span style="display:flex;gap:8px"><button class="btn btn-ghost" id="rCancel">${manage ? "Cancel" : "Back"}</button>${manage ? '<button class="btn btn-primary" id="rSave">Save role</button>' : ""}</span></div>`;
    const draw = () => {
      $("panel").className = `panel${d.power ? "" : " cut"}`;
      $("panel").innerHTML = r.groups.map((g) => {
        const ks = g.areas.flatMap((a) => a.perms.map((p) => key(a, p))), on = ks.filter(has).length, off = d.off.has(g.id);
        return `<section class="breaker${off ? " tripped" : ""}"><header><div><b>${esc(g.name)}</b><span class="muted">${off ? "Breaker off" : `${on} of ${ks.length} on`}</span></div>
          <label class="switch" title="${esc(g.name)} breaker"><input type="checkbox" data-brk="${esc(g.id)}"${off ? "" : " checked"}${dis}><span></span></label></header>
          ${g.areas.map((a) => { const L = levelOf(a);
            return `<div class="circuit"><div class="c-row"><span>${esc(a.name)}</span><span class="seg">${levelsOf(a).map((l) => `<button type="button" data-lv="${esc(a.id)}:${l}" class="${L === l ? "on" : ""}"${d.all || !manage ? " disabled" : ""}>${esc(tierName[l])}</button>`).join("")}${L === -1 ? '<span class="custom">Custom</span>' : ""}</span></div>
              ${advanced ? `<div class="c-sw">${a.perms.map((p) => `<label class="switch sm"><input type="checkbox" data-pm="${esc(key(a, p))}"${has(key(a, p)) ? " checked" : ""}${d.all || !manage ? " disabled" : ""}><span></span>${esc(p.name)}</label>`).join("")}</div>` : ""}</div>`; }).join("")}
        </section>`;
      }).join("");
    };
    draw();
    const areas = r.groups.flatMap((g) => g.areas);
    $("panel").onclick = (e) => { const b = e.target.closest("[data-lv]"); if (!b || b.disabled) return; const [id, l] = b.dataset.lv.split(":"); setLevel(areas.find((a) => a.id === id), Number(l)); draw(); };
    $("panel").onchange = (e) => {
      const t = e.target;
      if (t.dataset.brk) { t.checked ? d.off.delete(t.dataset.brk) : d.off.add(t.dataset.brk); draw(); }
      if (t.dataset.pm) { t.checked ? d.perms.add(t.dataset.pm) : d.perms.delete(t.dataset.pm); draw(); }
    };
    body.querySelectorAll("[data-all]").forEach((b) => (b.onclick = () => { if (d.all) return; areas.forEach((a) => setLevel(a, Math.min(Number(b.dataset.all), Math.max(...levelsOf(a))))); draw(); }));
    $("rPower").onchange = (e) => { d.power = e.target.checked; draw(); };
    $("rAll").onchange = (e) => { d.all = e.target.checked; draw(); };
    $("rAdv").onchange = (e) => { advanced = e.target.checked; draw(); };
    const back = () => { PAGES.settings._role = undefined; rerender(); };
    $("backRoles").onclick = back; $("rCancel").onclick = back;
    const err = (m) => { $("rErr").textContent = m; $("rErr").hidden = !m; if (m) $("rErr").scrollIntoView({ block: "center" }); };
    if ($("rSave")) $("rSave").onclick = async () => {
      err(""); $("rSave").disabled = true;
      try {
        await api("role-save", { role: { id: d.id, name: $("rName").value, description: $("rDesc").value, all: d.all, power: d.power, perms: [...d.perms], breakers_off: [...d.off] } });
        const me = await api("me"); PERMS = new Set(me.perms); back();
      } catch (x) { err(x.message); } finally { if ($("rSave")) $("rSave").disabled = false; }
    };
    if ($("rDel")) $("rDel").onclick = () => {
      const others = r.roles.filter((x) => x.id !== d.id), count = src.people;
      const bg = modal(`<h2>Delete ${esc(src.name)}?</h2><div class="msg msg-err" hidden></div>
        ${count ? `<label class="field"><span>Move its ${count} ${count === 1 ? "person" : "people"} to</span><select id="moveTo">${others.map((x) => `<option value="${esc(x.id)}"${x.id === r.default_role ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>` : "<p>Nobody has this role.</p>"}
        <div class="actions"><button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-go>Delete role</button></div>`);
      bg.querySelector("[data-x]").onclick = () => bg.remove();
      bg.querySelector("[data-go]").onclick = async () => {
        try { await api("role-delete", { id: d.id, move_to: count ? bg.querySelector("#moveTo").value : undefined }); bg.remove(); back(); }
        catch (x) { const m = bg.querySelector(".msg"); m.textContent = x.message; m.hidden = false; }
      };
    };
  }

  // ---------- Settings -> Activity ----------
  // ---------- Settings -> Log settings ----------
  // Log types (Data map units) sit in buckets. Drag a type to another bucket (or use its Move to menu); each bucket has a
  // keep-for period and a lock; a type can override its bucket. Every change saves straight away.
  // Padlock: solid body with a keyhole when locked; outline body with the shackle lifted and swung open when unlocked.
  const LOCK = (closed) => closed
    ? `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" fill="none" stroke="currentColor" stroke-width="1.6"/><path fill="currentColor" fill-rule="evenodd" d="M5 8.5h10a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 15 18H5a1.5 1.5 0 0 1-1.5-1.5V10A1.5 1.5 0 0 1 5 8.5Zm5 3a1.25 1.25 0 0 0-.6 2.35V15.5h1.2v-1.65A1.25 1.25 0 0 0 10 11.5Z"/></svg>`
    : `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6.5 9V5.5a3.5 3.5 0 0 1 6.9-.8" stroke-linecap="round"/><rect x="4.25" y="9.25" width="11.5" height="8" rx="1.25"/><path d="M10 12.25v2.5" stroke-linecap="round"/></svg>`;
  async function renderLogSettings(body, rerender) {
    const d = await api("log-settings");
    let st = d.settings;
    const types = Object.fromEntries(d.types.map((t) => [t.id, t]));
    const dur = (days) => (d.durations.find((x) => x.days === days) || { name: days === null ? "Forever" : `${days} days` }).name;
    const durOpts = (sel, withDefault) => (withDefault ? `<option value="inherit">Bucket's (${esc(withDefault)})</option>` : "") + d.durations.map((x) => `<option value="${x.days === null ? "null" : x.days}"${sel === x.days ? " selected" : ""}>${esc(x.name)}</option>`).join("");
    const parseDays = (v) => (v === "null" ? null : Number(v));
    const edit = can("logsettings.edit"), lock = can("logsettings.lock"), del = can("logsettings.delete");
    const stat = (u) => d.stats[u] || { total: 0, expired: 0 };
    const last = d.last_cleanup;
    const save = async (next) => {
      try { st = await api("log-settings-save", { settings: next }); draw(); flash("Saved."); }
      catch (x) { alert(x.message); rerender(); }
    };
    const clone = () => JSON.parse(JSON.stringify(st));
    const flash = (m) => { const el = $("lsSaved"); if (!el) return; el.textContent = m; el.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => (el.hidden = true), 1600); };
    const move = (unit, to) => {
      const n = clone(), from = n.buckets.find((b) => b.units.includes(unit)), dest = n.buckets.find((b) => b.id === to);
      if (!dest || from === dest) return;
      if (from.locked || dest.locked) { alert(`"${(from.locked ? from : dest).name}" is locked. Unlock it first.`); return; }
      from.units = from.units.filter((u) => u !== unit); dest.units.push(unit); save(n);
    };
    function draw() {
      body.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="card-head"><div><h2>Log settings</h2>
          <p class="hint" style="margin:0">How long the master log keeps each type of entry. Drag a type into another bucket, or use its <b>Move to</b> menu. A type can keep its bucket's period or have its own. A locked bucket can't be changed until it's unlocked.</p></div>
          <span style="display:flex;gap:8px;flex-wrap:wrap">${edit ? '<button class="btn btn-ghost btn-sm" id="lsAdd">Add bucket</button>' : ""}${del ? '<button class="btn btn-ghost btn-sm" id="lsRun">Clean up now</button>' : ""}</span></div>
        <p class="by" style="margin:0">Expired entries are deleted every night (8:30 UTC, live site only). ${last ? `Last cleanup ${dateLabel(last.at)} by ${esc(last.by)}: removed ${last.removed}${last.left ? `, ${last.left} left for the next run` : ""}.` : "No cleanup has run yet."} ${st.updated_at ? `Settings last changed ${dateLabel(st.updated_at)} by ${who(st.updated_by)}.` : ""}
          <span class="msg-ok saved" id="lsSaved" hidden></span></p></div>
        <div class="buckets">${st.buckets.map((b) => {
          const units = b.units.filter((u) => types[u]), total = units.reduce((n, u) => n + stat(u).total, 0), expired = units.reduce((n, u) => n + stat(u).expired, 0);
          const ro = b.locked || !edit;
          return `<section class="bucket${b.locked ? " locked" : ""}" data-bucket="${esc(b.id)}">
            <header>
              <div class="b-title">${ro ? `<b>${esc(b.name)}</b>` : `<input class="b-name" data-bname="${esc(b.id)}" value="${esc(b.name)}" maxlength="60" aria-label="Bucket name">`}
                <button type="button" class="icon-lock${b.locked ? " on" : ""}" data-lock="${esc(b.id)}" title="${b.locked ? `Locked${b.locked_by ? ` by ${esc(nameOf(b.locked_by))}` : ""}${b.locked_at ? ` on ${dateLabel(b.locked_at)}` : ""}. ${lock ? "Click to unlock." : ""}` : lock ? "Lock this bucket" : "Unlocked"}"${lock ? "" : " disabled"} aria-label="${b.locked ? "Unlock" : "Lock"} ${esc(b.name)}">${LOCK(b.locked)}</button>
                ${del && !b.locked && !b.default ? `<button type="button" class="icon-del" data-bdel="${esc(b.id)}" title="Delete bucket" aria-label="Delete ${esc(b.name)}">×</button>` : ""}</div>
              <label class="b-keep"><span>Keep for</span><select class="inline" data-bdays="${esc(b.id)}"${ro ? " disabled" : ""}>${durOpts(b.days)}</select></label>
              <div class="b-meta">${units.length} type${units.length === 1 ? "" : "s"} · ${total.toLocaleString("en-US")} entries${expired ? ` · <span class="warn-t">${expired.toLocaleString("en-US")} past their time</span>` : ""}
                ${b.default ? '<span class="b-def">New log types land here</span>' : edit && !b.locked ? `<button type="button" class="link-btn" data-bdef="${esc(b.id)}">Make default</button>` : ""}
                ${b.locked ? `<span class="b-lockline">${LOCK(true)} Locked${b.locked_by ? ` by ${esc(nameOf(b.locked_by))}` : ""}</span>` : ""}</div>
            </header>
            <div class="b-zone">${units.map((u) => { const t = types[u], o = u in st.overrides ? st.overrides[u] : undefined, sx = stat(u);
              return `<div class="ltype"${ro ? "" : ` draggable="true"`} data-unit="${esc(u)}" style="--c:${t.color || "#BDBDBD"}">
                ${ro ? "" : '<span class="grip" aria-hidden="true">⋮⋮</span>'}<div class="lt-main"><div class="lt-name"><i class="sw" style="--c:${t.color || "#BDBDBD"}"></i>${esc(t.name)}<span class="muted"> · ${esc(t.group_name)}</span></div>
                <div class="lt-row"><select class="inline" data-ov="${esc(u)}"${ro ? " disabled" : ""} aria-label="Keep ${esc(t.name)} for">${durOpts(o, dur(b.days)).replace(o === undefined ? 'value="inherit"' : "\u0000", 'value="inherit" selected')}</select>
                ${ro ? "" : `<select class="inline mv" data-mv="${esc(u)}" aria-label="Move ${esc(t.name)} to"><option value="">Move to…</option>${st.buckets.filter((x) => x.id !== b.id).map((x) => `<option value="${esc(x.id)}"${x.locked ? " disabled" : ""}>${esc(x.name)}${x.locked ? " (locked)" : ""}</option>`).join("")}</select>`}</div>
                <div class="lt-stat muted">${sx.total.toLocaleString("en-US")} entries${sx.expired ? ` · <span class="warn-t">${sx.expired} past their time</span>` : ""}${o !== undefined ? ` · own period` : ""}</div></div></div>`; }).join("") || '<div class="b-empty">Drop log types here</div>'}</div>
          </section>`; }).join("")}</div>`;
      wireLogs();
    }
    function wireLogs() {
      let dragging = null, dragY = -1, raf = 0, scroller = null;
      // Scroll the page while dragging near the top or bottom edge.
      const findScroller = () => { for (let n = body; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n; } return document.scrollingElement; };
      const tick = () => {
        if (!dragging) { raf = 0; return; }
        const isDoc = scroller === document.scrollingElement, r = isDoc ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
        const edge = 90, top = dragY - r.top, bot = r.bottom - dragY;
        if (dragY >= 0 && top < edge) scroller.scrollTop -= Math.ceil((edge - Math.max(top, 0)) / 4);
        else if (dragY >= 0 && bot < edge) scroller.scrollTop += Math.ceil((edge - Math.max(bot, 0)) / 4);
        raf = requestAnimationFrame(tick);
      };
      const onDragMove = (e) => { if (dragging && e.clientY) dragY = e.clientY; };
      if (window._logDragMove) document.removeEventListener("dragover", window._logDragMove);
      window._logDragMove = onDragMove; document.addEventListener("dragover", onDragMove);
      body.querySelectorAll(".ltype[draggable]").forEach((el) => {
        el.addEventListener("dragstart", (e) => { dragging = el.dataset.unit; e.dataTransfer.setData("text/plain", dragging); e.dataTransfer.effectAllowed = "move"; el.classList.add("dragging"); scroller = findScroller(); dragY = -1; if (!raf) raf = requestAnimationFrame(tick); });
        el.addEventListener("dragend", () => { dragging = null; dragY = -1; el.classList.remove("dragging"); body.querySelectorAll(".bucket.over").forEach((b) => b.classList.remove("over")); });
      });
      body.querySelectorAll(".bucket").forEach((zone) => {
        const b = st.buckets.find((x) => x.id === zone.dataset.bucket);
        zone.addEventListener("dragover", (e) => { if (!dragging || b.locked || !edit) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; zone.classList.add("over"); });
        zone.addEventListener("dragleave", (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove("over"); });
        zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); const u = e.dataTransfer.getData("text/plain") || dragging; dragging = null; if (u) move(u, b.id); });
      });
      body.querySelectorAll("[data-mv]").forEach((sel) => (sel.onchange = () => sel.value && move(sel.dataset.mv, sel.value)));
      body.querySelectorAll("[data-ov]").forEach((sel) => (sel.onchange = () => { const n = clone(); if (sel.value === "inherit") delete n.overrides[sel.dataset.ov]; else n.overrides[sel.dataset.ov] = parseDays(sel.value); save(n); }));
      body.querySelectorAll("[data-bdays]").forEach((sel) => (sel.onchange = () => { const n = clone(); n.buckets.find((b) => b.id === sel.dataset.bdays).days = parseDays(sel.value); save(n); }));
      body.querySelectorAll("[data-bname]").forEach((inp) => (inp.onchange = () => { const n = clone(); n.buckets.find((b) => b.id === inp.dataset.bname).name = inp.value; save(n); }));
      body.querySelectorAll("[data-bdef]").forEach((b) => (b.onclick = () => { const n = clone(); n.buckets.forEach((x) => (x.default = x.id === b.dataset.bdef)); save(n); }));
      body.querySelectorAll("[data-lock]").forEach((b) => (b.onclick = () => {
        const n = clone(), bk = n.buckets.find((x) => x.id === b.dataset.lock);
        if (!bk.locked && !confirm(`Lock "${bk.name}"? Nobody can change its period or move log types in or out until it's unlocked.`)) return;
        bk.locked = !bk.locked; save(n);
      }));
      body.querySelectorAll("[data-bdel]").forEach((b) => (b.onclick = () => {
        const n = clone(), bk = n.buckets.find((x) => x.id === b.dataset.bdel), def = n.buckets.find((x) => x.default);
        if (!confirm(`Delete "${bk.name}"? Its ${bk.units.length} log type${bk.units.length === 1 ? "" : "s"} move to "${def.name}".`)) return;
        def.units.push(...bk.units); n.buckets = n.buckets.filter((x) => x !== bk); save(n);
      }));
      if ($("lsAdd")) $("lsAdd").onclick = () => { const n = clone(); n.buckets.push({ name: "New bucket", days: 365, locked: false, units: [] }); save(n).then(() => { const ins = body.querySelectorAll(".b-name"); const last = ins[ins.length - 1]; if (last) { last.focus(); last.select(); } }); };
      if ($("lsRun")) $("lsRun").onclick = async () => {
        if (!confirm("Delete every master log entry that's past its keep-for period now?")) return;
        try { const r = await api("log-cleanup-now", {}); alert(`Removed ${r.removed} entries${r.left ? `; ${r.left} more will go in the next run` : ""}.`); rerender(); } catch (x) { alert(x.message); }
      };
    }
    draw();
  }

  // ---------- navigation ----------
  // Simple 20px outline icons for the nav.
  const ICON = {
    overview: '<path d="M3.5 9 10 3.5 16.5 9v7a.5.5 0 0 1-.5.5h-3.5v-5h-5v5H4a.5.5 0 0 1-.5-.5z"/>',
    leads: '<path d="M3.5 5.5h13v9h-13z"/><path d="m3.5 6 6.5 5 6.5-5"/>',
    customers: '<circle cx="7.5" cy="7" r="2.5"/><path d="M3 16c0-2.5 2-4.2 4.5-4.2S12 13.5 12 16"/><circle cx="13.8" cy="7.8" r="2"/><path d="M13.5 11.8c2 0 3.5 1.5 3.5 3.7"/>',
    outreach: '<path d="M3 10 17 3.5 13.5 17 10 11z"/><path d="M10 11 17 3.5"/>',
    money: '<rect x="2.5" y="5" width="15" height="10" rx="1"/><circle cx="10" cy="10" r="2.2"/>',
    articles: '<path d="M5 2.5h7l3.5 3.5v11.5H5z"/><path d="M12 2.5V6h3.5M7.5 10h5M7.5 13h5"/>',
    social: '<path d="M3.5 4.5h13v9H9l-3.5 3v-3h-2z"/>',
    engagement: '<path d="M2.5 10h3l2-5 3 10 2-6 1.5 1h3.5"/>',
    meetings: '<rect x="3" y="4.5" width="14" height="12" rx="1"/><path d="M3 8h14M7 3v3M13 3v3"/>',
    product: '<path d="M8.5 5.5h8M8.5 10h8M8.5 14.5h8"/><path d="m3.5 5.5 1.2 1.2 2-2.2M3.5 10l1.2 1.2 2-2.2M3.5 14.5l1.2 1.2 2-2.2"/>',
    mcp: '<path d="M7 3v4M13 3v4"/><path d="M5 7h10v3a5 5 0 0 1-10 0z"/><path d="M10 15v2.5"/>',
    developer: '<path d="m7 6-4 4 4 4M13 6l4 4-4 4"/>',
    solutions: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><path d="M14 11v6M11 14h6"/>',
    settings: '<g transform="scale(.8333)" stroke-width="1.7"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></g>',
  };
  const NAV = [["", ["overview"]], ["Sales", ["leads", "customers", "outreach"]], ["Finance", ["money"]], ["Marketing", ["articles", "engagement", "social"]],
    ["Operations", ["meetings", "product"]], ["Build", ["solutions", "mcp", "developer"]]];
  // The permission each page needs to show up (null: everyone). Add new pages here.
  const PAGE_PERM = { overview: "overview.view", leads: "leads.view", customers: "customers.view", outreach: "outreach.view", money: "finance.view", articles: "articles.view",
    social: "social.view", engagement: "engagement.view", meetings: "meetings.view", product: "product.view", mcp: "mcp.view", developer: "devnotes.view", solutions: "solutions.view",
    settings: null, account: null, profile: null, welcome: null };
  const canSee = (id) => !PAGE_PERM[id] || can(PAGE_PERM[id]);
  const firstPage = () => NAV.flatMap(([, ids]) => ids).find(canSee) || "settings";
  function drawNav(current) {
    const link = (id) => `<a href="#${id}" class="${id === current ? "on" : ""}"${id === current ? ' aria-current="page"' : ""}><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICON[id]}</svg>${esc(PAGES[id].title)}</a>`;
    $("nav").innerHTML = NAV.map(([g, ids]) => [g, ids.filter(canSee)]).filter(([, ids]) => ids.length)
      .map(([g, ids]) => (g ? `<div class="nav-group">${g}</div>` : `<div class="nav-group" aria-hidden="true"></div>`) + ids.map(link).join("")).join("");
    // Settings, with your own profile picture beside it: click it to edit your profile.
    $("navBottom").innerHTML = `<div class="nav-bottom-row">${link("settings")}<a href="#profile" class="nav-me${current === "profile" ? " on" : ""}" title="Edit your profile" aria-label="Edit your profile">${avatar(MY_EMAIL, 30)}</a></div>`;
  }
  let routeSeq = 0;
  async function route() {
    if (location.hash === "#account") { PAGES.settings._tab = "security"; history.replaceState(null, "", "#settings"); }
    const want = location.hash.slice(1), id = PAGES[want] ? want : firstPage(), page = PAGES[id];
    closeMe(); document.querySelectorAll(".modal-bg").forEach((m) => m.remove()); // a pop-up doesn't follow you to another page
    drawNav(id); $("side").classList.remove("open");
    $("pageTitle").textContent = page.title; $("pageSub").textContent = page.sub || "";
    $("pageActions").innerHTML = page.actions ? page.actions() : "";
    const rerender = () => route();
    $("pageActions").querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => editForm(b.dataset.add, null, rerender)));
    const el = $("content"), seq = ++routeSeq; el.innerHTML = `<div class="muted">Loading…</div>`;
    document.body.classList.toggle("page-wide", !!page.wide); // pages that use the full width of the window
    if (!canSee(id)) { $("pageActions").innerHTML = ""; el.innerHTML = empty("Your role doesn't include this page. Ask an admin if you need it."); return; }
    // If another page was opened while this one loaded, drop this one's result.
    try {
      await page.render(el, rerender);
      if (seq === routeSeq) { labelCells(el); paginate(el); if (route._last !== id) { route._last = id; el.classList.add("pop"); } clearTimeout(route._pop); route._pop = setTimeout(() => el.classList.remove("pop"), 900); }
    }
    catch (x) { if (seq === routeSeq && x.message !== "Sign in first.") el.innerHTML = `<div class="msg msg-err">${esc(x.message)}</div>`; }
  }
  // Copy each column heading onto its cells so phone layouts can show "Label  value" per row.
  function labelCells(root) {
    root.querySelectorAll("table").forEach((t) => {
      const heads = [...t.querySelectorAll("thead th")].map((th) => th.textContent.trim());
      if (heads.length) t.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (heads[i]) td.dataset.label = heads[i]; }));
    });
  }
  // Pagination for every table: 25 rows a page, with a pager under the table. A closing "Total" row stays on every page.
  const PAGE_SIZE = 25;
  function paginate(root) {
    root.querySelectorAll("table").forEach((t) => {
      const tb = t.tBodies[0];
      if (!tb || t.dataset.paged) return;
      const all = [...tb.rows], last = all[all.length - 1];
      const pinned = last && last.cells[0] && last.cells[0].textContent.trim() === "Total" ? last : null;
      const rows = pinned ? all.slice(0, -1) : all;
      const size = Number(t.dataset.pageSize) || PAGE_SIZE; // a table can ask for its own page size: <table data-page-size="15">
      if (rows.length <= size) return;
      t.dataset.paged = "1";
      const pages = Math.ceil(rows.length / size), pager = document.createElement("div");
      pager.className = "pager";
      (t.parentElement.classList.contains("table-wrap") ? t.parentElement : t).after(pager);
      const show = (n) => {
        rows.forEach((r, i) => (r.hidden = Math.floor(i / size) !== n));
        const nums = [...new Set([0, n - 1, n, n + 1, pages - 1])].filter((i) => i >= 0 && i < pages).sort((a, b) => a - b);
        let btns = "", prev = -1;
        nums.forEach((i) => { if (i - prev > 1) btns += '<span class="gap">…</span>'; btns += `<button type="button" data-p="${i}"${i === n ? ' class="on" aria-current="page"' : ""}>${i + 1}</button>`; prev = i; });
        pager.innerHTML = `<span>${n * size + 1}–${Math.min(rows.length, (n + 1) * size)} of ${rows.length}</span>
          <span class="pages"><button type="button" data-p="${n - 1}" aria-label="Previous page"${n === 0 ? " disabled" : ""}>‹</button>${btns}<button type="button" data-p="${n + 1}" aria-label="Next page"${n === pages - 1 ? " disabled" : ""}>›</button></span>`;
        pager.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => show(Number(b.dataset.p))));
      };
      show(0);
    });
  }
  new MutationObserver(() => { labelCells($("content")); paginate($("content")); }).observe($("content"), { childList: true, subtree: true });
  // Sticky headers: tab bars and the Overview cards stick just under the title bar, so they need its height.
  new ResizeObserver(() => document.documentElement.style.setProperty("--top-h", $("pageTop").offsetHeight + "px")).observe($("pageTop"));
  addEventListener("scroll", () => $("pageTop").classList.toggle("stuck", scrollY > 4), { passive: true });
  // On phones the page area is the scroller (see the app shell in admin.css).
  document.querySelector(".main").addEventListener("scroll", (e) => $("pageTop").classList.toggle("stuck", e.target.scrollTop > 4), { passive: true });
  // The sticky headers each hold a copy of the fixed page background, clipped to the header. The copy stays put
  // like the real one, so the header looks see-through but hides whatever scrolls under it. Pure CSS while scrolling.
  const headerBg = () => { const c = $("mainBg").cloneNode(true); c.removeAttribute("id"); c.classList.add("hdr-bg"); return c; };
  const addHeaderBgs = () => {
    for (const el of [$("pageTop"), ...$("content").querySelectorAll(":scope > .tabs, :scope > .sticky-tiles")]) {
      if (!el.querySelector(":scope > .hdr-bg")) el.prepend(headerBg());
    }
  };
  addHeaderBgs();
  new MutationObserver(addHeaderBgs).observe($("content"), { childList: true });
  new MutationObserver(() => document.querySelectorAll(".hdr-bg").forEach((c) => c.replaceWith(headerBg())))
    .observe($("mainBg"), { attributes: true, attributeFilter: ["class", "style"] });
  // Phone menu: a dimmed backdrop; tapping it closes the menu.
  const scrim = document.createElement("div"); scrim.className = "scrim"; scrim.hidden = true; document.body.appendChild(scrim);
  scrim.onclick = () => $("side").classList.remove("open");
  new MutationObserver(() => (scrim.hidden = !$("side").classList.contains("open"))).observe($("side"), { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("hashchange", () => { const t = (location.hash.match(/^#setup=([A-Za-z0-9_-]+)$/) || [])[1]; if (t) showSetup(t); else route(); });

  // Your look: light or dark mode, and your background picture behind the content area (the sign-in background if none).
  let bgAt = null;
  function setTheme(t) { document.documentElement.dataset.theme = t; localStorage.setItem("theme", t); }
  function setBackground(dataUrl) {
    const bg = $("mainBg");
    bg.classList.toggle("photo", !!dataUrl);
    bg.style.backgroundImage = dataUrl ? `url("${dataUrl}")` : "";
  }
  async function applyLook(p) {
    setTheme(p?.theme === "dark" ? "dark" : "light");
    const at = p?.background_at || null;
    if (at === bgAt) return; bgAt = at;
    if (!at) return setBackground(null);
    try { setBackground((await api("my-background")).data_url); } catch { setBackground(null); }
  }
  function appearanceCard(p) {
    return `<div class="card" style="max-width:820px;margin-top:18px"><h2>Appearance</h2><p class="hint">Only you see these.</p>
      <div class="look-row"><b>Mode</b><span class="seg" role="radiogroup" aria-label="Mode">${["light", "dark"].map((t) => `<button type="button" role="radio" aria-checked="${p.theme === t}" class="${p.theme === t ? "on" : ""}" data-theme="${t}">${t === "light" ? "Light" : "Dark"}</button>`).join("")}</span></div>
      <div class="look-row"><b>Background</b><span class="look-bg"><span class="look-prev${p.background_at ? "" : " default"}" id="lookPrev"></span>
        <span style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn btn-ghost btn-sm">Upload picture<input type="file" accept="image/jpeg,image/png,image/webp" hidden id="lookFile"></label>${p.background_at ? '<button type="button" class="btn btn-ghost btn-sm" id="lookReset">Use the default</button>' : ""}</span></span></div>
      <p class="hint" style="margin:6px 0 0">It fills the space behind each page. The default is the sign-in background. JPEG, PNG or WebP, up to 2 MB.</p>
      <div class="msg" hidden></div></div>`;
  }
  function wireAppearance(root, p, rerender) {
    const msg = root.querySelector(".look-row ~ .msg"), fail = (x) => { msg.className = "msg msg-err"; msg.textContent = x.message; msg.hidden = false; };
    const prev = $("lookPrev"); if (p.background_at) prev.style.backgroundImage = $("mainBg").style.backgroundImage;
    root.querySelectorAll("[data-theme]").forEach((b) => (b.onclick = async () => {
      const t = b.dataset.theme; setTheme(t);
      root.querySelectorAll("[data-theme]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
      try { await api("profile-save", { theme: t }); } catch (x) { fail(x); }
    }));
    $("lookFile").onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return; msg.hidden = true;
      try { const data = await readImage(file, 2400); const r = await api("background-save", { data_url: data }); bgAt = r.background.at; setBackground(data); rerender(); } catch (x) { fail(x); }
    };
    if ($("lookReset")) $("lookReset").onclick = async () => { try { await api("background-save", { remove: true }); bgAt = null; setBackground(null); rerender(); } catch (x) { fail(x); } };
  }

  // Scrolls the page while something is dragged near the top or bottom edge. Returns start() for dragstart and stop() for dragend/drop.
  function edgeScroll(from) {
    let on = false, y = -1, raf = 0, sc = null;
    const find = () => { for (let n = from; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n; } return document.scrollingElement; };
    const tick = () => {
      if (!on) { raf = 0; return; }
      const r = sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect(), edge = 90, top = y - r.top, bot = r.bottom - y;
      if (y >= 0 && top < edge) sc.scrollTop -= Math.ceil((edge - Math.max(top, 0)) / 4);
      else if (y >= 0 && bot < edge) sc.scrollTop += Math.ceil((edge - Math.max(bot, 0)) / 4);
      raf = requestAnimationFrame(tick);
    };
    if (window._newsDragMove) document.removeEventListener("dragover", window._newsDragMove);
    window._newsDragMove = (e) => { if (on && e.clientY) y = e.clientY; }; document.addEventListener("dragover", window._newsDragMove);
    return { start() { on = true; y = -1; sc = find(); if (!raf) raf = requestAnimationFrame(tick); }, stop() { on = false; y = -1; } };
  }

  // ---------- Settings → News feed: drag log types between "Shown in News" and "Not shown" ----------
  async function renderNewsSettings(body) {
    let st = await api("news-settings");
    const edit = can("newsfeed.edit"), types = Object.fromEntries(st.types.map((t) => [t.id, t]));
    const save = async (units) => {
      const prev = st.units; st = { ...st, units }; draw();
      try { const r = await api("news-settings-save", { units }); st = { ...st, ...r }; draw(); const s = $("nfSaved"); if (s) { s.textContent = "Saved."; s.hidden = false; setTimeout(() => (s.hidden = true), 1600); } }
      catch (x) { st = { ...st, units: prev }; draw(); alert(x.message); }
    };
    const chip = (u, shown) => { const t = types[u] || { name: u, group_name: "", color: "#BDBDBD" };
      return `<div class="ltype"${edit ? ` draggable="true"` : ""} data-unit="${esc(u)}" style="--c:${t.color}">${edit ? '<span class="grip" aria-hidden="true">⋮⋮</span>' : ""}
        <div class="lt-main"><div class="lt-name"><i class="sw" style="--c:${t.color}"></i>${esc(t.name)}<span class="muted"> · ${esc(t.group_name)}</span></div>
        <div class="lt-stat muted">${st.rich.includes(u) ? "Shown with its status and notes" : "Shown from the master log"}</div></div>
        ${edit ? `<button type="button" class="btn btn-ghost btn-sm nf-mv" data-nfmv="${esc(u)}">${shown ? "Hide" : "Show"}</button>` : ""}</div>`; };
    function draw() {
      const on = st.units.filter((u) => types[u]), off = st.types.map((t) => t.id).filter((u) => !on.includes(u));
      body.innerHTML = `<div class="card" style="margin-bottom:16px"><h2>News feed</h2><p class="hint" style="margin:0">Which log types show in the News feed on the Overview page. Drag a type from one side to the other${edit ? ", or use its Show and Hide button" : ""}. Everyone only sees news from areas their role can open.</p>
        <p class="by" style="margin:8px 0 0">${st.updated_at ? `Last changed ${dateLabel(st.updated_at)} by ${who(st.updated_by)}.` : "Showing the starting set."} <span class="msg-ok saved" id="nfSaved" hidden></span></p></div>
        <div class="buckets nf-cols">${[["on", "Shown in News", on], ["off", "Not shown", off]].map(([k, name, list]) => `<section class="bucket" data-nf="${k}"><header><div class="b-title"><b>${name}</b></div><div class="b-meta">${list.length} type${list.length === 1 ? "" : "s"}</div></header>
          <div class="b-zone">${list.map((u) => chip(u, k === "on")).join("") || '<div class="b-empty">Drop log types here</div>'}</div></section>`).join("")}</div>`;
      wire();
    }
    function wire() {
      if (!edit) return;
      const sc = edgeScroll(body); let dragging = null;
      const move = (u, to) => { const has = st.units.includes(u); if (to === "on" && !has) save([...st.units, u]); if (to === "off" && has) save(st.units.filter((x) => x !== u)); };
      body.querySelectorAll(".ltype[draggable]").forEach((el) => {
        el.addEventListener("dragstart", (e) => { dragging = el.dataset.unit; e.dataTransfer.setData("text/plain", dragging); e.dataTransfer.effectAllowed = "move"; el.classList.add("dragging"); sc.start(); });
        el.addEventListener("dragend", () => { dragging = null; sc.stop(); el.classList.remove("dragging"); body.querySelectorAll(".bucket.over").forEach((b) => b.classList.remove("over")); });
      });
      body.querySelectorAll("[data-nf]").forEach((zone) => {
        zone.addEventListener("dragover", (e) => { if (!dragging) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; zone.classList.add("over"); });
        zone.addEventListener("dragleave", (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove("over"); });
        zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); const u = e.dataTransfer.getData("text/plain") || dragging; dragging = null; sc.stop(); if (u) move(u, zone.dataset.nf); });
      });
      body.querySelectorAll("[data-nfmv]").forEach((b) => (b.onclick = () => move(b.dataset.nfmv, st.units.includes(b.dataset.nfmv) ? "off" : "on")));
    }
    draw();
  }

  async function boot() {
    try {
      const me = await api("me");
      PERMS = new Set(me.perms);
      [schema] = await Promise.all([api("schema").then((x) => x.collections), loadPeople()]);
      $("signin").hidden = true; $("app").hidden = false;
      drawMe(me);
      applyLook(me.profile);
      route();
      if (!me.passkeys.length && canPasskey() && !sessionStorage.getItem("totpAsked")) { sessionStorage.setItem("totpAsked", "1"); location.hash = "#account"; }
    } catch (x) { showSignin(); }
  }
  const setupToken = (location.hash.match(/^#setup=([A-Za-z0-9_-]+)$/) || [])[1];
  if (setupToken) showSetup(setupToken); else boot();
})();
