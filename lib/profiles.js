// Profiles for leads and customers (lists marked profile: true in lib/admin-schema.js): a notes log and documents.
//   Notes live on the record (notes_log: [{ id, text, at, by, edited_at? }]).
//   Documents are files at admin/files/<list>/<id>/docs/<doc id>; the record keeps their name, type and size (docs: [...]).
// Also: importing leads from a CSV or Excel file, and making a customer profile from a closed lead.
import { randomUUID } from "node:crypto";
import { AdminError, listCollection, saveItem } from "./admin.js";
import { COLLECTIONS, LEAD_STAGES } from "./admin-schema.js";
import { stripHidden } from "./injection.js";
import { readZip } from "./pptx.js";

export const MAX_DOC = 3 * 1024 * 1024; // the dashboard sends files as base64 in one request (Vercel's 4.5 MB limit)
const MAX_NOTES = 500, MAX_DOCS = 100;

function profileList(col) {
  if (!COLLECTIONS[col]?.profile) throw new AdminError(400, "That list has no profiles.");
}
const recPath = (col, id) => `admin/data/${col}/${String(id || "").replace(/[^a-z0-9-]/g, "")}.json`;
async function readEntry(store, col, id) {
  profileList(col);
  const rec = await store.readRecord(recPath(col, id));
  if (!rec) throw new AdminError(404, `No ${col === "leads" ? "lead" : "customer"} with that id.`);
  return rec;
}
const stamp = (rec, email, now) => ({ ...rec, updated_by: email, updated_at: new Date(now).toISOString() });

// Add a note (text), change one (note_id + text) or delete one (note_id + remove).
export async function profileNote(session, { col, id, text, note_id, remove }, { store, now = Date.now() }) {
  const rec = await readEntry(store, col, id), notes = rec.notes_log || [], at = new Date(now).toISOString();
  const clean = stripHidden(String(text ?? "")).trim().slice(0, 8000);
  let note;
  if (note_id) {
    note = notes.find((n) => n.id === note_id);
    if (!note) throw new AdminError(404, "No note with that id.");
    if (remove) rec.notes_log = notes.filter((n) => n.id !== note_id);
    else { if (!clean) throw new AdminError(400, "Write the note first."); note.text = clean; note.edited_at = at; note.edited_by = session.email; }
  } else {
    if (!clean) throw new AdminError(400, "Write the note first.");
    if (notes.length >= MAX_NOTES) throw new AdminError(400, `A profile holds up to ${MAX_NOTES} notes.`);
    note = { id: randomUUID().slice(0, 12), text: clean, at, by: session.email };
    rec.notes_log = [...notes, note];
  }
  const out = stamp(rec, session.email, now);
  await store.writeRecord(recPath(col, id), out);
  return { entry: out, note, removed: !!remove };
}

// Upload a document (name + data_url) or delete one (doc_id + remove).
export async function profileDoc(session, { col, id, name, data_url, doc_id, remove }, { store, now = Date.now() }) {
  const rec = await readEntry(store, col, id), docs = rec.docs || [];
  let doc;
  if (remove) {
    doc = docs.find((d) => d.id === doc_id);
    if (!doc) throw new AdminError(404, "No document with that id.");
    await store.remove(`admin/files/${col}/${rec.id}/docs/${doc.id}`).catch(() => {});
    rec.docs = docs.filter((d) => d.id !== doc_id);
  } else {
    const m = /^data:([\w.+-]+\/[\w.+-]+)?(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(String(data_url || ""));
    if (!m) throw new AdminError(400, "Send the file as a base64 data URL.");
    const buf = Buffer.from(m[2], "base64");
    if (!buf.length) throw new AdminError(400, "The file is empty.");
    if (buf.length > MAX_DOC) throw new AdminError(413, "A document must be 3 MB or less.");
    if (docs.length >= MAX_DOCS) throw new AdminError(400, `A profile holds up to ${MAX_DOCS} documents.`);
    const fileName = stripHidden(String(name || "document")).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 160) || "document";
    doc = { id: randomUUID().slice(0, 12), name: fileName, type: m[1] || "application/octet-stream", size: buf.length, at: new Date(now).toISOString(), by: session.email };
    await store.writeFile(`admin/files/${col}/${rec.id}/docs/${doc.id}`, buf, doc.type, true);
    rec.docs = [...docs, doc];
  }
  const out = stamp(rec, session.email, now);
  await store.writeRecord(recPath(col, id), out);
  return { entry: out, doc, removed: !!remove };
}

// Download a document: { name, type, buf }.
export async function profileDocFile({ store }, col, id, docId) {
  const rec = await readEntry(store, col, id), doc = (rec.docs || []).find((d) => d.id === docId);
  if (!doc) throw new AdminError(404, "No document with that id.");
  const f = await store.readBinary(`admin/files/${col}/${rec.id}/docs/${doc.id}`);
  if (!f) throw new AdminError(404, "The document's file is missing.");
  return { name: doc.name, type: doc.type, buf: f.buf };
}

// ---------- closed lead -> customer ----------
// Saves a customer from the form (item), linked both ways to the lead, so each profile shows the other's history.
export async function customerFromLead(session, { lead_id, item }, { store, now = Date.now() }) {
  const lead = await readEntry(store, "leads", lead_id);
  if (lead.customer_id && (await store.readRecord(recPath("customers", lead.customer_id)))) throw new AdminError(409, "This lead already has a customer profile.");
  const cust = await saveItem(session, { col: "customers", item }, { store, now });
  const linked = { ...cust, lead_id: lead.id };
  await store.writeRecord(recPath("customers", cust.id), linked);
  await store.writeRecord(recPath("leads", lead.id), stamp({ ...lead, customer_id: cust.id }, session.email, now));
  return { customer: linked, lead_name: lead.name };
}

// ---------- import from a CSV or Excel file ----------
export function parseCsv(text) {
  const src = String(text || "").replace(/^\uFEFF/, ""), first = src.split(/\r?\n/, 1)[0] || "";
  // The delimiter is whichever of , ; or tab appears most in the header row.
  const delim = [",", ";", "\t"].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"' && cell === "") q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim()));
}

const unxml = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => e[0] === "#"
  ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e.toLowerCase()]);
// The first sheet of an .xlsx file, as rows of text.
export function parseXlsx(buf) {
  let zip;
  try { zip = readZip(buf); } catch { throw new AdminError(415, "That file isn't a CSV or an Excel (.xlsx) file."); }
  const strings = [...(zip.text("xl/sharedStrings.xml") || "").matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unxml(t[1])).join(""));
  const wb = zip.text("xl/workbook.xml") || "", rels = zip.text("xl/_rels/workbook.xml.rels") || "";
  const rid = /<sheet\b[^>]*r:id="([^"]+)"/.exec(wb)?.[1];
  const target = rid && new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1];
  const part = target ? (target.startsWith("/") ? target.slice(1) : `xl/${target}`) : "xl/worksheets/sheet1.xml";
  const xml = zip.text(part);
  if (!xml) throw new AdminError(415, "Couldn't find a sheet in that Excel file.");
  const col = (ref) => [...ref.replace(/\d+/g, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const rows = [];
  for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], body = c[2] || "", ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1], t = /t="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      const val = t === "s" ? strings[Number(v)] ?? "" : t === "inlineStr" ? [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => unxml(x[1])).join("") : unxml(v ?? "");
      row[ref ? col(ref) : row.length] = val;
    }
    rows.push(Array.from(row, (v) => v ?? ""));
  }
  return rows.filter((r) => r.some((v) => String(v).trim()));
}

// Which lead field each column heading means.
const HEADINGS = [
  ["first", /^(first( ?name)?|given name|forename)$/], ["last", /^(last( ?name)?|surname|family name)$/],
  ["name", /^(name|full name|contact|contact name|lead|lead name|person)$/], ["email", /^(e-?mail|email address|work email|e-?mail address)$/],
  ["company", /^(company|company name|organi[sz]ation|account|business|firm)$/], ["phone", /^(phone|phone number|mobile|cell|telephone|tel)$/],
  ["stage", /^(stage|pipeline stage|status|deal stage)$/], ["value", /^(value|deal value|amount|deal size|deal amount|\$)$/],
  ["source", /^(source|lead source|channel|origin)$/], ["next_step", /^(next step|next action|follow ?up)$/],
  ["notes", /^(notes?|summary|comments?|description|details)$/],
];
const fieldOf = (h) => { const k = String(h || "").toLowerCase().replace(/[_*]+/g, " ").replace(/\s+/g, " ").trim(); return (HEADINGS.find(([, re]) => re.test(k)) || [])[0] || null; };
const stageOf = (v) => {
  const k = String(v || "").toLowerCase().trim();
  if (!k) return null;
  return LEAD_STAGES.find((s) => s.toLowerCase() === k) || (/^(new|touched|contacted|reached|outreach|first)/.test(k) ? "First touched" : /interest|qualified|warm/.test(k) ? "Interested"
    : /negotiat|proposal|quote/.test(k) ? "Negotiation" : /closed|won|signed|customer/.test(k) ? "Closed" : /drop|lost|dead|no$/.test(k) ? "Dropped" : null);
};

// Read the rows of a CSV/Excel file (data_base64 + filename) or of csv_text into leads. dry_run shows what would be added.
export async function importLeads(session, { data_base64, csv_text, filename = "", stage, source, dry_run }, { store, now = Date.now() }) {
  let rows;
  if (csv_text) rows = parseCsv(csv_text);
  else {
    const b64 = String(data_base64 || "").replace(/^data:[^,]*,/, "");
    if (!b64) throw new AdminError(400, "Send the file (data_base64) or the CSV text (csv_text).");
    const buf = Buffer.from(b64, "base64");
    if (buf.length > MAX_DOC) throw new AdminError(413, "The file must be 3 MB or less.");
    rows = buf[0] === 0x50 && buf[1] === 0x4b ? parseXlsx(buf) : /\.xls$/i.test(filename)
      ? (() => { throw new AdminError(415, "Old .xls files aren't supported. Save it as .xlsx or CSV."); })() : parseCsv(buf.toString("utf8"));
  }
  if (rows.length < 2) throw new AdminError(400, "The file needs a heading row and at least one lead.");
  const heads = rows[0].map(fieldOf);
  if (!heads.some((h) => ["name", "first", "last", "email", "company"].includes(h))) throw new AdminError(400, "Couldn't find a Name, Email or Company column. Check the heading row.");
  const defStage = LEAD_STAGES.includes(stage) ? stage : "First touched";
  const have = new Set((await listCollection("leads", { store })).map((l) => String(l.email || "").toLowerCase()).filter(Boolean));
  const leads = [], skipped = [];
  for (const [i, r] of rows.slice(1).entries()) {
    const v = {}; heads.forEach((h, j) => { if (h && String(r[j] ?? "").trim()) v[h] = String(r[j]).trim(); });
    const name = v.name || [v.first, v.last].filter(Boolean).join(" ") || v.email || v.company;
    if (!name) { skipped.push({ row: i + 2, reason: "No name, email or company." }); continue; }
    const email = (v.email || "").toLowerCase();
    if (email && have.has(email)) { skipped.push({ row: i + 2, name, reason: "A lead with this email is already in the pipeline." }); continue; }
    if (email) have.add(email);
    const value = v.value ? Number(String(v.value).replace(/[$,\s]/g, "")) : undefined;
    leads.push({ name, company: v.company, email: v.email, phone: v.phone, stage: stageOf(v.stage) || defStage,
      value: Number.isFinite(value) ? value : undefined, source: v.source || source || `Imported${filename ? ` from ${String(filename).slice(0, 80)}` : ""}`,
      next_step: v.next_step, notes: v.notes });
  }
  if (leads.length > 1000) throw new AdminError(400, "Import up to 1,000 leads at a time.");
  if (dry_run) return { dry_run: true, would_add: leads.length, skipped, columns: rows[0].map((h, j) => ({ heading: h, field: heads[j] })), preview: leads.slice(0, 10) };
  const added = [];
  for (const l of leads) added.push(await saveItem(session, { col: "leads", item: Object.fromEntries(Object.entries(l).filter(([, x]) => x !== undefined && x !== "")) }, { store, now }));
  return { added: added.length, skipped, leads: added };
}
