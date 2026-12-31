// Raw data files for studies (MCP tool upload_data_file). Saved under data/<author>/<id>/<name> and served from
// agentized.com/media/data/... as a download (never shown in the browser). A file with an API key, account key, token
// or private key in it is refused; emails and phone numbers only warn, because some studies need them (but usually
// shouldn't publish them).
import { randomUUID } from "node:crypto";
import { ApiError, findAuthor } from "./articles.js";
import { readZip } from "./pptx.js";

export const MAX_DATA_BYTES = 3 * 1024 * 1024; // the MCP request limit is 4.5 MB, and base64 adds a third
export const MAX_DATA_PER_DAY = 20;
export const DATA_TYPES = { csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json", jsonl: "application/x-ndjson", txt: "text/plain", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };

const SECRETS = [
  ["an Agentized account key", /\bagz_[A-Za-z0-9_-]{16,}/],
  ["an Anthropic API key", /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ["an OpenAI-style API key", /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}/],
  ["an AWS access key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["a Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["a GitHub token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/],
  ["a Slack token", /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
  ["a Stripe key", /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/],
  ["a Facebook or Instagram token", /\bEAA[A-Za-z0-9]{60,}/],
  ["a Resend API key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ["a private key", /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
  ["a login token (JWT)", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ["a password or secret field", /["']?(?:password|passwd|secret|api[_-]?key|access[_-]?token|client[_-]?secret)["']?\s*[:=]\s*["']?[^\s"',;]{8,}/i],
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?<![\w.])(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?![\w.])/g;

// The text to scan: the file itself, or every sheet and string inside an .xlsx.
function textOf(buf, ext) {
  if (ext !== "xlsx") return buf.toString("utf8");
  let zip;
  try { zip = readZip(buf); } catch { throw new ApiError(415, "That file isn't a valid .xlsx file."); }
  return [...zip.entries()].filter(([n]) => /\.xml$/.test(n)).map(([, read]) => read().toString("utf8")).join("\n");
}

export function scanData(text) {
  const lineOf = (i) => text.slice(0, i).split("\n").length;
  for (const [what, re] of SECRETS) {
    const m = re.exec(text);
    if (m) throw new ApiError(400, `This file contains what looks like ${what} (line ${lineOf(m.index)}). Remove it and upload again; raw data files are public.`);
  }
  const warnings = [], emails = text.match(EMAIL) || [], phones = text.match(PHONE) || [];
  if (emails.length) warnings.push(`The file has ${emails.length} email address${emails.length === 1 ? "" : "es"}. Raw data is public: remove them unless the study needs them.`);
  if (phones.length) warnings.push(`The file has ${phones.length} phone number${phones.length === 1 ? "" : "s"}. Raw data is public: remove them unless the study needs them.`);
  return warnings;
}

export async function uploadDataFile({ author_first_name, filename, data_base64, text }, { store, env = process.env, now = Date.now() }) {
  const author = findAuthor(author_first_name, env);
  const name = String(filename || "").trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
  if (!name || !DATA_TYPES[ext]) throw new ApiError(400, `filename must end in one of: ${Object.keys(DATA_TYPES).map((x) => `.${x}`).join(", ")}.`);
  let buf;
  if (typeof text === "string" && text.length) {
    if (ext === "xlsx") throw new ApiError(400, "Send an .xlsx file as data_base64, not text.");
    buf = Buffer.from(text, "utf8");
  } else if (data_base64) buf = Buffer.from(String(data_base64).replace(/^data:[^,]+,/, ""), "base64");
  else throw new ApiError(400, "Send the file as text (CSV, JSON and other text files) or data_base64.");
  if (!buf.length) throw new ApiError(400, "The file is empty.");
  if (buf.length > MAX_DATA_BYTES) throw new ApiError(413, `Raw data files must be ${MAX_DATA_BYTES / 1024 / 1024} MB or smaller. Split it into several files, or compress the columns.`);
  if (ext === "json") { try { JSON.parse(buf.toString("utf8")); } catch { throw new ApiError(400, "That .json file isn't valid JSON."); } }
  const warnings = scanData(textOf(buf, ext));
  const prefix = `data/${author.key.toLowerCase()}/`;
  const today = (await store.list(prefix)).filter((b) => now - new Date(b.uploadedAt).getTime() < 24 * 3600 * 1000);
  if (today.length >= MAX_DATA_PER_DAY) throw new ApiError(429, `Data file limit reached (${MAX_DATA_PER_DAY} per author per day).`);
  const url = await store.writeFile(`${prefix}${randomUUID()}/${name}`, buf, DATA_TYPES[ext]);
  return { url, filename: name, bytes: buf.length, warnings, next_step: "Use this url as raw_data_url, and in made_from for charts built from it." };
}
