// Counts button and link clicks on agentized.com for our own dashboard (see /privacy). It sends only the page, the
// button's text and where it leads: no cookies, no IDs, nothing about you. Browsers with Global Privacy Control on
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
})();
