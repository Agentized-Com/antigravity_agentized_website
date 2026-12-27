// Markdown copies of the offer pages (/assessment.md, /consulting.md, /faq.md, /quiz.md), built from the live HTML
// on each request so they can't drift from the page. Same format as the article .md copies: the H1 as "# ", section
// headings and FAQ questions as "## " / "### ", lists and tables in Markdown, full-URL links, and the
// "Published by Agentized" footer. The site menu, footer, buttons, forms and scripts are left out.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const SITE = "https://www.agentized.com";
export const PAGES = { assessment: "assessment.html", consulting: "consulting.html", faq: "faq.html", quiz: "quiz/index.html" };

const VOID = new Set(["br", "img", "input", "meta", "link", "hr", "source", "wbr", "area", "base", "col", "embed", "param", "track"]);
const SKIP = new Set(["script", "style", "noscript", "svg", "nav", "footer", "form", "button", "template", "select",
  "textarea", "input", "label", "iframe", "img", "picture", "video", "canvas", "head"]);
const SKIP_CLASS = /\b(site-nav|site-foot|mobile-menu|form-card|hp-field|cta-row|btn)\b/;
const BLOCK = new Set(["p", "div", "section", "header", "main", "article", "aside", "ul", "ol", "li", "table", "thead",
  "tbody", "tr", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "details", "summary", "blockquote", "figure", "figcaption", "dl", "dt", "dd"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
  ndash: "–", mdash: "—", hellip: "…", rarr: "→", larr: "←", middot: "·", copy: "©", trade: "™", reg: "®", times: "×" };

const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m);

// Small HTML parser: enough for the site's own hand-written pages.
export function parse(html) {
  const root = { tag: "#root", attrs: {}, kids: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-z0-9]+)\s*>|<([a-z0-9]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+|<)/gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1]) {
      const t = m[1].toLowerCase();
      const i = stack.map((n) => n.tag).lastIndexOf(t);
      if (i > 0) stack.length = i;
    } else if (m[2]) {
      const tag = m[2].toLowerCase(), attrs = {};
      for (const a of m[3].matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))
        attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? "");
      const node = { tag, attrs, kids: [] };
      top.kids.push(node);
      if (tag === "script" || tag === "style") {  // raw text: skip to the closing tag
        const end = html.toLowerCase().indexOf(`</${tag}`, re.lastIndex);
        re.lastIndex = end < 0 ? html.length : end;
      } else if (!VOID.has(tag) && !m[4]) stack.push(node);
    } else if (m[5] !== undefined) top.kids.push({ text: decode(m[5]) });
  }
  return root;
}

const skip = (n) => n.tag && (SKIP.has(n.tag) || n.attrs.hidden !== undefined || n.attrs["aria-hidden"] === "true"
  || SKIP_CLASS.test(n.attrs.class || "") || (n.tag === "section" && n.attrs.id === "quiz"));
const abs = (href) => /^https?:\/\//.test(href) ? href : href.startsWith("#") ? "" : `${SITE}${href.startsWith("/") ? "" : "/"}${href}`;
const isBlock = (n) => n.tag && BLOCK.has(n.tag);
const hasBlock = (n) => (n.kids || []).some((k) => !skip(k) && (isBlock(k) || hasBlock(k)));
const tidy = (s) => s.replace(/\s+/g, " ").trim();

function inline(n) {
  if (n.text !== undefined) return n.text;
  if (skip(n)) return "";
  if (n.tag === "br") return " ";
  const inner = n.kids.map(inline).join("");
  if (n.tag === "strong" || n.tag === "b") return tidy(inner) ? `**${tidy(inner)}**` : "";
  if (n.tag === "em" || n.tag === "i") return tidy(inner) ? `*${tidy(inner)}*` : "";
  if (n.tag === "code") return `\`${tidy(inner)}\``;
  if (n.tag === "a") { const u = abs(n.attrs.href || ""); return u && tidy(inner) ? `[${tidy(inner)}](${u})` : inner; }
  return isBlock(n) ? ` ${inner} ` : inner;
}

const text = (n) => tidy(inline(n));
const cls = (n) => n.attrs?.class || "";

// Returns a list of Markdown blocks.
function blocks(n, ctx = {}) {
  if (n.text !== undefined) return tidy(n.text) ? [tidy(n.text)] : [];
  if (skip(n)) return [];
  const t = n.tag, out = [];
  const kids = () => {
    const res = [];
    let run = [];
    const flush = () => { const s = tidy(run.map(inline).join("")); if (s) res.push(s); run = []; };
    for (const k of n.kids) {
      if (k.text !== undefined || (!isBlock(k) && !hasBlock(k))) run.push(k);
      else { flush(); res.push(...blocks(k, ctx)); }
    }
    flush();
    return res;
  };
  const h = /^h([1-6])$/.exec(t);
  if (h) { const s = text(n); return s ? [`${"#".repeat(Number(h[1]))} ${ctx.num ? ctx.num + ". " : ""}${s}`] : []; }
  if (t === "ul" || t === "ol") {
    const items = n.kids.filter((k) => k.tag === "li" && !skip(k));
    return [items.map((li, i) => `${t === "ol" ? `${i + 1}.` : "-"} ${tidy(blocks(li).join(" "))}`).join("\n")];
  }
  if (t === "table") {
    const rows = [];
    const walk = (x) => (x.kids || []).forEach((k) => k.tag === "tr" ? rows.push(k.kids.filter((c) => c.tag === "td" || c.tag === "th").map((c) => text(c).replace(/\|/g, "\\|"))) : walk(k));
    walk(n);
    if (!rows.length) return [];
    return [[`| ${rows[0].join(" | ")} |`, `|${rows[0].map(() => "---").join("|")}|`, ...rows.slice(1).map((r) => `| ${r.join(" | ")} |`)].join("\n")];
  }
  if (t === "summary") { const s = text(n); return s ? [`### ${s}`] : []; }
  // Numbered steps: <div class="...-item"><span class="...-num">01</span>...</div>
  const numKid = n.kids?.find((k) => /-num\b/.test(cls(k)));
  if (numKid) {
    const num = text(numKid).replace(/^0+(?=\d)/, "");
    const rest = { ...n, kids: n.kids.filter((k) => k !== numKid) };
    const inner = rest.kids.flatMap((k) => blocks(k, { num }));
    if (inner.some((b) => b.startsWith("#"))) return inner;
    // e.g. <strong>Align</strong><span>text</span>  ->  "1. **Align**: text"
    const parts = rest.kids.flatMap((k) => k.kids ? k.kids : [k]).map(text).filter(Boolean);
    return [`${num}. ${parts[0]}${parts.length > 1 ? ": " + parts.slice(1).join(" ") : ""}`];
  }
  // A link wrapping a card (heading + text): link the heading.
  if (t === "a" && hasBlock(n)) {
    const u = abs(n.attrs.href || "");
    return kids().map((b, i) => (i === 0 && u && /^#+ /.test(b) ? b.replace(/^(#+ )(.*)$/, `$1[$2](${u})`) : b));
  }
  out.push(...kids());
  return out;
}

// The page's visible content: everything between the site menu and the site footer.
export function htmlToMarkdown(html, canonical) {
  const body = parse(html);
  const md = blocks(body).filter(Boolean);
  // Join list items that came out as separate blocks into one list.
  const merged = [];
  for (const b of md) {
    const prev = merged[merged.length - 1];
    if (prev && /^\d+\. /.test(b) && /^\d+\. /m.test(prev.split("\n").pop())) merged[merged.length - 1] = `${prev}\n${b}`;
    else merged.push(b);
  }
  return [...merged, "---", `Published by Agentized (${SITE}). Canonical page: ${canonical}`].join("\n\n") + "\n";
}

// The eight quiz questions live in quiz/quiz.js, not the page HTML.
export function quizQuestions(js) {
  return [...js.matchAll(/\{\s*q\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
}

export function pageMarkdown(page, root = process.cwd()) {
  const file = PAGES[page];
  if (!file) return null;
  const html = readFileSync(join(root, file), "utf8");
  const canonical = `${SITE}/${page}`;
  if (page !== "quiz") return htmlToMarkdown(html, canonical);
  const qs = quizQuestions(readFileSync(join(root, "quiz/quiz.js"), "utf8"));
  // Put the questions where the quiz sits on the page: after the three "You'll see" points.
  const first = htmlToMarkdown(html, canonical).split("\n\n");
  const at = first.findIndex((b) => b.startsWith("- "));
  first.splice(at < 0 ? 1 : at + 1, 0, "## The eight questions", qs.map((q, i) => `${i + 1}. ${q}`).join("\n"));
  return first.join("\n\n");
}
