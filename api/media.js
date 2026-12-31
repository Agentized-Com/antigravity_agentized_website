// GET /media/images/<file>  (vercel.json rewrites /media/:path* here)
// Streams an uploaded image from the site's store (DynamoDB when connected, else the private Blob store).
// Image names are random and never reused, so the CDN can cache them for a year.
import { createHash } from "node:crypto";
import { store } from "../lib/runtime.js";
import { authorPhoto } from "../lib/render.js";
import { traced } from "../lib/master-log.js";
import { DATA_TYPES } from "../lib/data-files.js";

const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

// GET /media/authors/<firstname>: the author's face for article bylines. It is the picture on the dashboard profile
// whose email matches AUTHOR_<FIRSTNAME>_EMAIL; if that profile has none, the old photo file; else their initials.
// Cached for 5 minutes, so a new profile picture shows on the site shortly after it is saved.
const FACE_CACHE = { "Cache-Control": "public, max-age=300, s-maxage=300", "X-Content-Type-Options": "nosniff" };
async function authorFaceFile(first) {
  const key = first.toUpperCase(), email = String(process.env[`AUTHOR_${key}_EMAIL`] || "").trim().toLowerCase();
  const name = process.env[`AUTHOR_${key}_NAME`] || first.charAt(0).toUpperCase() + first.slice(1);
  if (email) {
    try {
      const p = await store.readRecord(`admin/people/${createHash("sha256").update(email).digest("hex")}.json`);
      const m = String(p?.photo || "").match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
      if (m) return new Response(Buffer.from(m[2], "base64"), { headers: { "Content-Type": m[1], ...FACE_CACHE } });
    } catch (err) { console.error(err); }
  }
  const old = authorPhoto({ first_name: first });
  if (old) return new Response(null, { status: 302, headers: { Location: old, ...FACE_CACHE } });
  const initials = name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase().replace(/[^A-Z]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#2F5D45"/><text x="32" y="40" font-family="Arial,sans-serif" font-size="24" font-weight="700" fill="#fff" text-anchor="middle">${initials}</text></svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", ...FACE_CACHE } });
}

export default traced("Media", {
  async fetch(request) {
    const path = new URL(request.url).searchParams.get("path") || "";
    const author = path.match(/^authors\/([a-z]+)$/);
    if (author) return authorFaceFile(author[1]);
    // Raw data files for studies: always a download, never shown in the browser.
    const data = path.match(/^data\/[a-z]+\/[a-f0-9-]{36}\/([A-Za-z0-9._-]+)$/);
    if (data) {
      const ext = data[1].split(".").pop().toLowerCase();
      if (!DATA_TYPES[ext]) return new Response("Not found", { status: 404 });
      const file = await store.readBinary(path).catch(() => null);
      if (!file) return new Response("Not found", { status: 404 });
      return new Response(file.buf, { headers: { "Content-Type": DATA_TYPES[ext], "Content-Disposition": `attachment; filename="${data[1]}"`,
        "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
    }
    if (!/^images\/([a-z]+\/)?[a-f0-9-]+\.(png|jpg|webp|gif)$/.test(path)) return new Response("Not found", { status: 404 });
    try {
      const file = await store.readBinary(path);
      if (!file) return new Response("Not found", { status: 404 });
      return new Response(file.buf, {
        headers: {
          "Content-Type": TYPES[path.split(".").pop()],
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (err) {
      console.error(err);
      return new Response("Not found", { status: 404 });
    }
  },
});
