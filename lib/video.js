// Video embeds in articles. A YouTube, Vimeo or Loom video can go in body_markdown two ways:
//   1. its link on a line by itself:   https://www.youtube.com/watch?v=dQw4w9WgXcQ
//   2. the site's own embed code:      <iframe src="https://player.vimeo.com/video/76979871" ...></iframe>
// Either way the page shows our own iframe, built from the video ID, so nothing from the pasted code is used.
// Any other iframe (or other HTML) is shown as text and never runs.

export const IFRAME_RE = /<iframe\b[^>]*>(?:[\s\S]*?<\/iframe>)?/gi;

const seconds = (t) => {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
};

// Returns { provider, embed, watch, tall } for a supported video link, or null.
export function videoFromUrl(raw) {
  let u;
  try { u = new URL(String(raw || "").trim().replace(/&amp;/g, "&")); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^(www\.|m\.)/, "");
  const path = u.pathname;

  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "youtu.be") {
    let id = null, tall = false;
    if (host === "youtu.be") id = path.slice(1).split("/")[0];
    else if (path === "/watch") id = u.searchParams.get("v");
    else {
      const m = /^\/(embed|shorts|live|v)\/([^/?#]+)/.exec(path);
      if (m) { id = m[2]; tall = m[1] === "shorts"; }
    }
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    const start = seconds(u.searchParams.get("t") || u.searchParams.get("start"));
    return { provider: "YouTube", tall, embed: `https://www.youtube-nocookie.com/embed/${id}${start ? `?start=${start}` : ""}`,
      watch: `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ""}` };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = host === "vimeo.com" ? /^\/(\d+)(?:\/([a-f0-9]+))?\/?$/.exec(path) : /^\/video\/(\d+)\/?$/.exec(path);
    if (!m) return null;
    const hash = m[2] || u.searchParams.get("h");
    const h = hash && /^[a-f0-9]+$/.test(hash) ? hash : null;
    return { provider: "Vimeo", tall: false, embed: `https://player.vimeo.com/video/${m[1]}${h ? `?h=${h}` : ""}`,
      watch: `https://vimeo.com/${m[1]}${h ? `/${h}` : ""}` };
  }
  if (host === "loom.com") {
    const m = /^\/(share|embed)\/([a-f0-9]{32})\/?$/.exec(path);
    if (!m) return null;
    return { provider: "Loom", tall: false, embed: `https://www.loom.com/embed/${m[2]}`, watch: `https://www.loom.com/share/${m[2]}` };
  }
  return null;
}

// Returns the video for a pasted <iframe> tag, or null if it is not from a supported site.
export function videoFromIframe(tag) {
  const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
  const title = /\btitle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  const v = src && videoFromUrl(src[1] ?? src[2] ?? src[3]);
  return v ? { ...v, title: title ? (title[1] ?? title[2]) : "" } : null;
}

// A bare video link on its own line (optionally in <angle brackets>).
export function videoFromLine(text) {
  const t = String(text || "").trim().replace(/^<(.*)>$/, "$1");
  return /^https?:\/\/\S+$/.test(t) ? videoFromUrl(t) : null;
}

const escAttr = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function videoHtml(v) {
  const title = v.title || `${v.provider} video`;
  return `<div class="art-video${v.tall ? " art-video-tall" : ""}"><iframe src="${escAttr(v.embed)}" title="${escAttr(title)}" loading="lazy" ` +
    `allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen ` +
    `referrerpolicy="strict-origin-when-cross-origin"></iframe></div>\n`;
}

// For the Markdown copy: pasted iframes become plain links that AI agents can follow.
export function iframesToLinks(md) {
  return String(md || "").replace(IFRAME_RE, (tag) => {
    const v = videoFromIframe(tag);
    return v ? `[${v.title || `${v.provider} video`}](${v.watch})` : tag;
  });
}

// iframes in the article that will NOT be shown as videos (for the guideline warnings).
export function unsupportedIframes(md) {
  return (String(md || "").match(IFRAME_RE) || []).filter((tag) => !videoFromIframe(tag));
}
