// Keeps a copy of social media data the APIs don't keep for us. Run every 15 minutes by the vercel.json cron
// (/api/admin/social-sync), and by "Check now" on the Social media page.
//   social/instagram/posts/<media id>.json    one record per Instagram post: caption, link, type, picture, when posted
//   images/instagram/<media id>.jpg            the post's picture (or a video's cover), for the News feed preview
//   social/followers/<instagram|x>/<YYYY-MM>.json   { days: { "YYYY-MM-DD": { followers, following, posts } } }, one value a day
// New posts show in the News feed; follower counts make the Followers graph (the APIs only give today's number).
import { instagram, xStats } from "./social.js";

const POSTS = "social/instagram/posts/", FOLLOW = (net, month) => `social/followers/${net}/${month}.json`;
const MAX_IMG = 3 * 1024 * 1024;
const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

export async function saveFollowers(store, net, account, now = Date.now()) {
  if (!account || account.followers == null) return false;
  const d = day(now), path = FOLLOW(net, d.slice(0, 7));
  const rec = (await store.readRecord(path).catch(() => null)) || { days: {} };
  const old = rec.days[d], val = { followers: account.followers, following: account.following ?? null, posts: account.posts ?? null };
  // One write a day, plus one when the number changes, so the log isn't flooded.
  if (old && old.followers === val.followers && old.following === val.following && old.posts === val.posts) return false;
  rec.days[d] = val;
  await store.writeRecord(path, { ...rec, updated_at: new Date(now).toISOString() });
  return true;
}

export async function socialSync({ store }, { now = Date.now(), fetchImpl = fetch } = {}) {
  const out = { instagram_new: 0, followers: [], errors: [] };
  // Instagram: the last 30 days of posts (the first run keeps them all; after that only new ones are written).
  const ig = await instagram({ store }, { days: 30, fetchImpl, fresh: true, media: true });
  if (ig.connected && !ig.error) {
    const have = new Set((await store.list(POSTS)).map((x) => x.pathname.slice(POSTS.length).replace(/\.json$/, "")));
    for (const p of ig.posts.slice().sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
      if (have.has(String(p.id)) || !/^\d+$/.test(String(p.id))) continue;
      let img = null;
      if (p.picture) {
        try {
          const res = await fetchImpl(p.picture);
          const buf = Buffer.from(await res.arrayBuffer());
          if (res.ok && buf.length && buf.length <= MAX_IMG) { await store.writeFile(`images/instagram/${p.id}.jpg`, buf, "image/jpeg", true); img = `/media/images/instagram/${p.id}.jpg`; }
        } catch (err) { out.errors.push(`Picture for post ${p.id}: ${err.message}`); }
      }
      await store.writeRecord(`${POSTS}${p.id}.json`, { id: String(p.id), at: p.at, caption: p.text, url: p.url, type: p.type, image: img, account: ig.account.username, synced_at: new Date(now).toISOString() });
      out.instagram_new++;
    }
    if (await saveFollowers(store, "instagram", ig.account, now)) out.followers.push("instagram");
  } else if (ig.error) out.errors.push(`Instagram: ${ig.error}`);
  // X charges per request, so its follower count is asked for once a day (opening the Social media page also saves it).
  const today = day(now), xDone = (await store.readRecord(FOLLOW("x", today.slice(0, 7))).catch(() => null))?.days?.[today];
  const x = xDone ? { connected: false } : await xStats({ store }, { days: 1, fetchImpl, fresh: true, accountOnly: true });
  if (xDone) {}
  else if (x.connected && !x.error) { if (await saveFollowers(store, "x", x.account, now)) out.followers.push("x"); }
  else if (x.error) out.errors.push(`X: ${x.error}`);
  return out;
}

// Saved Instagram posts, newest first (for the News feed).
export async function savedInstagramPosts({ store }, { limit = 40 } = {}) {
  const items = (await store.list(POSTS)).sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt))).slice(0, limit * 2);
  const recs = (await Promise.all(items.map((i) => store.readRecord(i.pathname).catch(() => null)))).filter(Boolean);
  return recs.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit);
}

// Follower history for the Social media page: [{ day, followers, following, posts }] for the range.
export async function followerHistory({ store }, net, { since, until }) {
  const out = [], months = [];
  for (let d = new Date(`${since.slice(0, 7)}-01T00:00:00Z`); d.toISOString().slice(0, 7) <= until.slice(0, 7) && months.length < 30; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 7));
  for (const m of months) {
    const rec = await store.readRecord(FOLLOW(net, m)).catch(() => null);
    for (const [k, v] of Object.entries(rec?.days || {})) if (k >= since && k <= until) out.push({ day: k, ...v });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
