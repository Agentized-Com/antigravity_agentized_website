// A picture for each log type (Data map unit): the News feed shows it beside every post of that type. Without one,
// the dashboard draws a colour-coded animated icon for the type's group. Set from Settings → Data map (eye button).
//   admin/type-images.json            { units: { <unit>: { type, size, at, by } } }
//   admin/files/type-images/<unit>    the picture itself
import { AdminError } from "./admin.js";
import { logTypes } from "./log-settings.js";

const META = "admin/type-images.json", MAX = 1024 * 1024;
const fileOf = (unit) => `admin/files/type-images/${unit}`;
const iso = (t) => new Date(t).toISOString();

export async function typeImages({ store }) {
  return ((await store.readRecord(META).catch(() => null)) || {}).units || {};
}

export async function typeImage({ store }, unit) {
  const meta = (await typeImages({ store }))[unit];
  if (!meta) return { data_url: null };
  const file = await store.readBinary(fileOf(unit));
  return { data_url: file ? `data:${meta.type};base64,${file.buf.toString("base64")}` : null, at: meta.at };
}

export async function saveTypeImage(session, { unit, data_url, remove }, { store, now = Date.now() }) {
  const t = logTypes().find((x) => x.id === unit);
  if (!t) throw new AdminError(400, "That log type doesn't exist.");
  const rec = (await store.readRecord(META).catch(() => null)) || { units: {} };
  rec.units = rec.units || {};
  if (remove) {
    await store.remove(fileOf(unit)).catch(() => {});
    delete rec.units[unit];
  } else {
    const m = /^data:(image\/(?:jpeg|png|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(String(data_url || ""));
    if (!m) throw new AdminError(400, "Send a JPEG, PNG, WebP, GIF or SVG picture.");
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > MAX) throw new AdminError(413, "The picture must be 1 MB or less.");
    if (m[1] === "image/svg+xml" && /<script|on\w+\s*=|javascript:/i.test(buf.toString("utf8"))) throw new AdminError(400, "That SVG has scripts in it. Use a plain picture.");
    await store.writeFile(fileOf(unit), buf, m[1], true);
    rec.units[unit] = { type: m[1], size: buf.length, at: iso(now), by: session.email };
  }
  rec.updated_at = iso(now); rec.updated_by = session.email;
  await store.writeRecord(META, rec);
  return { unit, name: t.name, picture: rec.units[unit] || null };
}
