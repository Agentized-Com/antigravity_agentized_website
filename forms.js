// Spam protection for the site's forms.
// 1. Vercel BotID (botid.js, copied from the botid package): it quietly checks that a real browser is sending each form,
//    and the server (lib/bot-check.js) turns away requests that fail. No puzzles for visitors.
// 2. Forms that used to post straight to the server are sent from here instead, so BotID can vouch for them. They land
//    on the same thank-you page; if something goes wrong the visitor sees the reason under the button.
import { initBotId } from "/botid.js";

window.process = window.process || { env: { NODE_ENV: "production" } }; // botid.js reads process.env.NODE_ENV
const plainFetch = window.fetch.bind(window); // before BotID wraps fetch, for the fallback below
try {
  initBotId({ protect: ["/api/lead", "/api/subscribe", "/api/quiz", "/api/agent-readiness", "/api/scorecard", "/api/quote-request"].map((path) => ({ path, method: "POST" })) });
} catch (e) { console.error("BotID didn't start", e); }

// "Yes, call me" box: the phone number is required only while it is ticked.
document.querySelectorAll("input[data-call-consent]").forEach((box) => {
  const phone = box.form && box.form.querySelector('input[name="phone"]');
  if (!phone) return;
  const sync = () => { phone.required = box.checked; };
  box.addEventListener("change", sync); sync();
});

document.querySelectorAll('form[action^="/api/"]').forEach((form) => {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"], input[type="submit"]'), label = btn && (btn.textContent || btn.value);
    let msg = form.querySelector(".form-error");
    if (!msg) { msg = document.createElement("p"); msg.className = "form-error"; msg.setAttribute("role", "alert"); msg.style.cssText = "color:#B3261E;margin:10px 0 0;font-size:.95rem"; (btn ? btn.parentElement : form).appendChild(msg); }
    msg.textContent = "";
    try {
      const opts = () => ({ method: "POST", body: new URLSearchParams(new FormData(form)), headers: { "content-type": "application/x-www-form-urlencoded" } });
      // If BotID's own script can't load (a strict blocker, say), send it plainly so the visitor still gets an answer.
      const res = await fetch(form.getAttribute("action"), opts()).catch(() => plainFetch(form.getAttribute("action"), opts()));
      if (res.ok || res.redirected) { location.href = res.redirected ? res.url : "/thanks.html"; return; }
      msg.textContent = (await res.text()).slice(0, 300) || "Could not send the form. Please try again.";
    } catch {
      msg.textContent = "Could not send the form. Check your connection and try again.";
    }
    if (btn) { btn.disabled = false; if (btn.textContent !== undefined && label) btn.textContent = label; }
  });
});
