// PowerPoint (.pptx) -> article. Used by the MCP tool submit_presentation.
// Each visible slide becomes a section: its title is the ## heading, then its bullets, text, tables and pictures, then
// its speaker notes as paragraphs. Links in the slides stay links. A title slide at the start is dropped (the article's
// own title and summary replace it). Pictures are uploaded to the site; the result goes through submitArticle, so it
// is checked against the writing guidelines and published only when the author clicks Publish (same as any article).
// Requirements so the article reads well: an article title and summary, at least 2 content slides, and a title on
// every slide that has content.
import { randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { ApiError, findAuthor, sniffImage, submitArticle } from "./articles.js";

export const MAX_PPTX_BYTES = 50 * 1024 * 1024;   // source_url downloads; data_base64 is capped by the 4.5 MB request limit
export const MAX_SLIDES = 80, MAX_DECK_IMAGES = 40, MIN_SLIDES = 2;
const MAX_UNZIPPED = 300 * 1024 * 1024, MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

// ---------- zip ----------
export function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new ApiError(415, "That file is not a .pptx (it is not a zip file). Save it as PowerPoint (.pptx), not .ppt or PDF.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16), total = 0;
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new ApiError(415, "The .pptx file is damaged.");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    total += usize;
    if (total > MAX_UNZIPPED) throw new ApiError(413, "The .pptx unpacks to more than 300 MB.");
    files.set(name, () => {
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const raw = buf.subarray(start, start + csize);
      if (method === 0) return raw;
      if (method === 8) return inflateRawSync(raw, { maxOutputLength: Math.max(usize, 1) });
      throw new ApiError(415, `The .pptx uses an unsupported compression (${method}).`);
    });
  }
  return { has: (n) => files.has(n), bytes: (n) => (files.has(n) ? files.get(n)() : null), text: (n) => (files.has(n) ? files.get(n)().toString("utf8") : null) };
}

// ---------- xml helpers ----------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unxml = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === "#"
  ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m));
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`)); return m ? unxml(m[1]) : null; };
const mdText = (s) => s.replace(/([\\`*_[\]<>|])/g, "\\$1");
const relsOf = (zip, part) => {
  const i = part.lastIndexOf("/");
  const xml = zip.text(`${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`) || "";
  const map = {};
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id"), target = attr(m[0], "Target") || "", ext = attr(m[0], "TargetMode") === "External";
    map[id] = { type: attr(m[0], "Type") || "", target: ext ? target : resolve(part.slice(0, i), target), external: ext };
  }
  return map;
};
function resolve(dir, target) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = dir.split("/");
  for (const seg of target.split("/")) { if (seg === "..") parts.pop(); else if (seg !== ".") parts.push(seg); }
  return parts.join("/");
}

// One <a:p> paragraph -> { text (markdown), level, bullet }
function paragraph(p, rels) {
  const pPr = (p.match(/<a:pPr\b[^>]*\/?>/) || [""])[0];
  const level = Number(attr(pPr, "lvl") || 0);
  const bullet = /<a:bu(Char|AutoNum|Blip)\b/.test(p) ? true : /<a:buNone\b/.test(p) ? false : null;
  let text = "";
  for (const m of p.matchAll(/<a:(r|fld)\b[\s\S]*?<\/a:\1>|<a:br\b[^>]*\/>/g)) {
    const run = m[0];
    if (run.startsWith("<a:br")) { text += " "; continue; }
    if (run.startsWith("<a:fld") && /type="slidenum"/.test(run)) continue;
    let t = (run.match(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/) || [])[1];
    if (!t) continue;
    t = mdText(unxml(t));
    const rPr = (run.match(/<a:rPr\b[^>]*>/) || [""])[0];
    const link = run.match(/<a:hlinkClick\b[^>]*r:id="([^"]+)"/);
    const href = link && rels[link[1]] && rels[link[1]].external ? rels[link[1]].target : null;
    if (attr(rPr, "b") === "1" && t.trim()) t = t.replace(/^(\s*)(.*?)(\s*)$/, "$1**$2**$3");
    if (href && /^https?:\/\//i.test(href) && t.trim()) t = `[${t.trim()}](${href.replace(/[()\s]/g, (c) => ({ "(": "%28", ")": "%29" }[c] || "%20"))})`;
    text += t;
  }
  return { text: text.replace(/\*\*(\s*)\*\*/g, "$1").replace(/\s+/g, " ").trim(), level, bullet };
}

// ---------- parse the deck ----------
export function parseDeck(buf) {
  const zip = readZip(buf);
  const pres = zip.text("ppt/presentation.xml");
  if (!pres) throw new ApiError(415, "That file is not a PowerPoint deck (no ppt/presentation.xml). Save it as .pptx.");
  const prels = relsOf(zip, "ppt/presentation.xml");
  const order = [...pres.matchAll(/<p:sldId\b[^>]*>/g)].map((m) => prels[attr(m[0], "r:id")]?.target).filter(Boolean);
  if (order.length > MAX_SLIDES) throw new ApiError(413, `The deck has ${order.length} slides; the limit is ${MAX_SLIDES}.`);

  const slides = [];
  order.forEach((part, idx) => {
    const xml = zip.text(part);
    if (!xml || /<p:sld\b[^>]*\sshow="0"/.test(xml)) return; // missing or hidden slide
    const rels = relsOf(zip, part);
    const s = { number: idx + 1, title: "", titleSlide: false, blocks: [], notes: [] };
    for (const m of xml.matchAll(/<p:(sp|pic|graphicFrame)\b[\s\S]*?<\/p:\1>/g)) {
      const el = m[0], kind = m[1];
      if (kind === "pic") {
        const id = (el.match(/<a:blip\b[^>]*r:embed="([^"]+)"/) || [])[1];
        const nv = (el.match(/<p:cNvPr\b[^>]*>/) || [""])[0];
        if (id && rels[id] && !rels[id].external) s.blocks.push({ image: rels[id].target, alt: attr(nv, "descr") || attr(nv, "title") || "" });
        continue;
      }
      if (kind === "graphicFrame") {
        const rows = [...el.matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].map((r) => [...r[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)]
          .map((c) => [...c[0].matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)].map((p) => paragraph(p[0], rels).text).filter(Boolean).join(" ")));
        if (rows.length) s.blocks.push({ table: rows });
        continue;
      }
      const ph = (el.match(/<p:ph\b[^>]*>/) || [""])[0], type = ph ? attr(ph, "type") || "body" : null;
      const paras = [...el.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)].map((p) => paragraph(p[0], rels)).filter((p) => p.text);
      if (!paras.length) continue;
      if (type === "title" || type === "ctrTitle") {
        s.title = s.title || paras.map((p) => p.text.replace(/\*\*/g, "")).join(" ");
        if (type === "ctrTitle") s.titleSlide = true;
        continue;
      }
      if (["sldNum", "dt", "ftr", "hdr"].includes(type)) continue;
      const asBullets = type === "body" || type === "obj";
      s.blocks.push({ paras: paras.map((p) => ({ ...p, bullet: p.bullet ?? asBullets })), subtitle: type === "subTitle" });
    }
    const notesPart = Object.values(rels).find((r) => r.type.endsWith("/notesSlide"));
    const nx = notesPart && zip.text(notesPart.target);
    if (nx) {
      const nrels = relsOf(zip, notesPart.target);
      for (const m of nx.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)) {
        const ph = (m[0].match(/<p:ph\b[^>]*>/) || [""])[0];
        if (attr(ph, "type") !== "body") continue;
        for (const p of m[0].matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)) { const t = paragraph(p[0], nrels).text; if (t) s.notes.push(t); }
      }
    }
    slides.push(s);
  });
  return { zip, slides };
}

// ---------- build the markdown ----------
function slideMarkdown(s, imageUrl, includeNotes) {
  const out = [`## ${s.title.replace(/\n/g, " ")}`, ""];
  for (const b of s.blocks) {
    if (b.image) { const url = imageUrl(b.image); if (url) out.push(`![${b.alt.replace(/[[\]]/g, "")}](${url})`, ""); continue; }
    if (b.table) {
      const w = Math.max(...b.table.map((r) => r.length)), row = (r) => `| ${Array.from({ length: w }, (_, i) => r[i] || "").join(" | ")} |`;
      out.push(row(b.table[0]), `|${" --- |".repeat(w)}`, ...b.table.slice(1).map(row), "");
      continue;
    }
    let inList = false;
    for (const p of b.paras) {
      if (p.bullet) { out.push(`${"  ".repeat(Math.min(p.level, 4))}- ${p.text}`); inList = true; }
      else { if (inList) out.push(""); out.push(b.subtitle ? `*${p.text}*` : p.text, ""); inList = false; }
    }
    if (inList) out.push("");
  }
  if (includeNotes) for (const n of s.notes) out.push(n, "");
  return out.join("\n");
}

async function loadDeck({ data_base64, source_url }, fetchImpl) {
  let buf;
  if (data_base64) buf = Buffer.from(String(data_base64).replace(/^data:[^,]+,/, ""), "base64");
  else if (source_url) {
    if (!/^https:\/\//i.test(source_url)) throw new ApiError(400, "source_url must be an https link to the .pptx file.");
    const res = await fetchImpl(source_url, { redirect: "follow" });
    if (!res.ok) throw new ApiError(400, `Could not download source_url (HTTP ${res.status}). Use a direct download link that needs no sign-in.`);
    if (Number(res.headers.get("content-length") || 0) > MAX_PPTX_BYTES) throw new ApiError(413, "The .pptx must be 50 MB or smaller.");
    buf = Buffer.from(await res.arrayBuffer());
  } else throw new ApiError(400, "Send data_base64 (the .pptx file, base64-encoded; about 3 MB max) or source_url (an https download link to it).");
  if (!buf.length) throw new ApiError(400, "The file is empty.");
  if (buf.length > MAX_PPTX_BYTES) throw new ApiError(413, "The .pptx must be 50 MB or smaller.");
  return buf;
}

// input: { author_first_name, title, summary, data_base64 | source_url, intro_markdown, include_notes, cover_image_url, tags,
//          dry_run, agent_id }. Returns submitArticle's result plus slide counts, skipped images and (on dry runs) the markdown.
export async function submitPresentation(input, { store, mailer, env = process.env, now = Date.now(), fetchImpl = fetch }) {
  const at = String(input.article_type || "").trim().toLowerCase();
  if (["study", "news", "ranking", "guide"].includes(at)) throw new ApiError(400, `A ${at} is built from its type_fields, not slides. Use submit_article with article_type "${at}". A deck can be a blog or sponsored post.`);
  if (!String(input.summary || "").trim()) throw new ApiError(400, "summary is required: 1–2 sentences on what the presentation covers (shown under the title and in search results).");
  const d = await deckMarkdown(input, { store, env, fetchImpl });
  const result = await submitArticle({
    author_first_name: input.author_first_name, title: input.title, summary: input.summary, body_markdown: d.body,
    cover_image_url: input.cover_image_url || d.firstImage || undefined, tags: input.tags, dry_run: input.dry_run, agent_id: input.agent_id,
    article_type: input.article_type, type_fields: input.type_fields, skipped_sections: input.skipped_sections,
  }, { store, mailer, env, now });
  // The deck's first picture is the default cover (for the article list and link previews); the "cover is also in the
  // text" warning is only useful when the author picked the cover, so drop it here.
  if (!input.cover_image_url && Array.isArray(result.warnings)) result.warnings = result.warnings.filter((w) => !/^The cover image is also in the article text/.test(w));
  return {
    ...result,
    slides_used: d.slides_used, slides_skipped: d.slides_skipped, pictures: d.pictures,
    ...(d.warnings.length ? { picture_warnings: d.warnings } : {}),
    ...(input.dry_run ? { body_markdown: d.body } : {}),
  };
}

// The dashboard's "Load presentation" (Articles → Submit article): turns a deck into Markdown, with its pictures
// uploaded, so the form can be filled in, checked and edited before it is sent.
export async function presentationDraft(input, { store, env = process.env, fetchImpl = fetch }) {
  const d = await deckMarkdown({ ...input, dry_run: false }, { store, env, fetchImpl });
  return { title: d.deckTitle, body_markdown: d.body, cover_image_url: d.firstImage || null, slides_used: d.slides_used, pictures: d.pictures, picture_warnings: d.warnings };
}

async function deckMarkdown(input, { store, env, fetchImpl }) {
  const author = findAuthor(input.author_first_name, env);
  const { zip, slides: all } = parseDeck(await loadDeck(input, fetchImpl));
  const deckTitle = all[0]?.titleSlide ? all[0].title || "" : "";

  // A title slide at the start repeats the article title, so it is dropped. Empty slides are skipped.
  const slides = all.filter((s, i) => !(i === 0 && s.titleSlide) && (s.title || s.blocks.length));
  const untitled = slides.filter((s) => !s.title).map((s) => s.number);
  if (untitled.length) throw new ApiError(400, `Every slide needs a title, because each one becomes a heading in the article. Add a title to slide${untitled.length > 1 ? "s" : ""} ${untitled.join(", ")} and send it again.`);
  if (slides.length < MIN_SLIDES) throw new ApiError(400, `The deck needs at least ${MIN_SLIDES} slides with content (not counting the title slide).`);

  const warnings = [], urls = new Map();
  const imageParts = [...new Set(slides.flatMap((s) => s.blocks.filter((b) => b.image).map((b) => b.image)))];
  let uploaded = 0;
  for (const part of imageParts) {
    const bytes = zip.bytes(part), type = bytes && sniffImage(bytes), name = part.split("/").pop();
    if (!type) { warnings.push(`Picture ${name} was left out: only PNG, JPEG, WebP and GIF can be shown (save charts and icons as PNG).`); continue; }
    if (bytes.length > MAX_IMAGE_BYTES) { warnings.push(`Picture ${name} was left out: it is over 4 MB.`); continue; }
    if (uploaded >= MAX_DECK_IMAGES) { warnings.push(`Picture ${name} was left out: the limit is ${MAX_DECK_IMAGES} pictures per deck.`); continue; }
    uploaded++;
    urls.set(part, input.dry_run ? `https://www.agentized.com/media/preview/${name}`
      : await store.writeFile(`images/${author.key.toLowerCase()}/${randomUUID()}.${EXT[type]}`, bytes, type));
  }

  const intro = String(input.intro_markdown || "").trim();
  const body = [intro, ...slides.map((s) => slideMarkdown(s, (p) => urls.get(p), input.include_notes !== false))].filter(Boolean).join("\n\n").trim();
  const firstImage = slides.flatMap((s) => s.blocks.filter((b) => b.image).map((b) => urls.get(b.image))).find(Boolean);
  return { body, firstImage, deckTitle, warnings, slides_used: slides.length, slides_skipped: all.length - slides.length, pictures: uploaded };
}
