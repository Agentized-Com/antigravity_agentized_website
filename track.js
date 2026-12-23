// Counts button and link clicks on agentized.com for our own dashboard (see /privacy). It sends only the page, the
// button's text and where it leads (and, on articles, how many seconds the page was open): no cookies, no IDs, nothing about you. Browsers with Global Privacy Control on
// send nothing.
(function () {
  if (navigator.globalPrivacyControl) return;
  var page = location.pathname;
  if (/^\/(admin|approve|api)/.test(page)) return;
  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest && e.target.closest('a, button, [role="button"], input[type="submit"]');
    if (!el) return;
    var label = (el.getAttribute("data-track") || el.getAttribute("aria-label") || el.innerText || el.value || "").replace(/\s+/g, " ").trim().slice(0, 80);
    var href = el.getAttribute("href") || "";
    if (href) {
      try {
        var u = new URL(href, location.href);
        href = /^https?:$/.test(u.protocol) ? (u.origin === location.origin ? u.pathname + u.hash : u.host + u.pathname) : u.protocol;
      } catch (_) { href = ""; }
    }
    if (!label && !href) return;
    try { navigator.sendBeacon("/api/track", new Blob([JSON.stringify({ page: page, label: label, href: href.slice(0, 160) })], { type: "application/json" })); } catch (_) {}
  }, true);
  // On article pages, also send how long the page was visible (in seconds) when you leave or switch tabs.
  var art = page.replace(/\/+$/, "");
  if (!/^\/articles\/[^/]+$/.test(art) || /\.md$/.test(art)) return;
  var shown = document.visibilityState === "visible" ? Date.now() : 0, secs = 0, sent = false;
  function report() {
    if (shown) { secs += (Date.now() - shown) / 1000; shown = 0; }
    var s = Math.min(Math.round(secs), 1800);
    if (s < 1) return;
    try { navigator.sendBeacon("/api/track", new Blob([JSON.stringify({ page: art, secs: s, first: !sent })], { type: "application/json" })); } catch (_) {}
    sent = true; secs = 0;
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") shown = Date.now(); else report();
  });
  window.addEventListener("pagehide", report);
})();
