# Planned work

Notes for later. Nothing here is built yet.

## 1. Move email from Nitrosend to SendGrid

All email currently goes through Nitrosend. Where it's used:

- [lib/runtime.js](../lib/runtime.js): the actual sender (`sendNitrosend`, about lines 59–87). It sends one recipient per request with an idempotency key. This is the only place that talks to Nitrosend's API, so swapping it for SendGrid's `POST https://api.sendgrid.com/v3/mail/send` covers every email:
  - article approval emails ([lib/articles.js](../lib/articles.js))
  - newsletter signups ([lib/subscribe.js](../lib/subscribe.js))
  - contact form leads ([lib/lead.js](../lib/lead.js))
  - dashboard emails ([api/admin.js](../api/admin.js))
- Env vars: `NITROSEND_API_KEY` becomes `SENDGRID_API_KEY`. `MAIL_FROM` stays, but the sender address has to be verified in SendGrid (Single Sender, or domain authentication for agentized.com through DNS records).
- [api/admin.js:119](../api/admin.js#L119): the dashboard's email status says `provider: "Nitrosend"`. Change the label and the env var it checks.
- [lib/data-map.js](../lib/data-map.js) and [admin-app.js](../admin-app.js) mention Nitrosend in text. Update them.
- [quiz/config.js](../quiz/config.js) has an old comment about Nitrosend. Update or remove it.
- Tests: [tests/articles.test.js](../tests/articles.test.js) and [tests/roles.test.js](../tests/roles.test.js) mention Nitrosend.

**Gotcha. Don't just delete `NITROSEND_API_KEY`:** [middleware.js](../middleware.js) (`secret()`) and [lib/track.js](../lib/track.js) (`botSecret()`) hash that key to make the shared secret for AI crawler tracking. If the variable is removed, crawler visits stop being counted. Do one of these:
- Switch both files to hash `SENDGRID_API_KEY`, or better, a dedicated `BOT_TRACK_SECRET`.
- Change both at the same time and deploy them together.

Steps:
1. Create a SendGrid API key with only the Mail Send permission.
2. Verify the sender or domain.
3. Add the key in Vercel.
4. Swap the sender and the tracking secret.
5. Test on staging, then push live.
6. Remove the Nitrosend key.

## 2. Combining the data so it's actionable

**Rule: no graph with two different scales (one on the left, one on the right).** Raw numbers can't share one scale either. In the last 90 days the site had 28,099 impressions and 59 clicks, so on a shared scale the clicks line would sit flat at zero. Giving each metric its own scale is misleading, because you can make any two lines look related by stretching one of the scales.

### 2a. Article funnel table (the actionable one, build first)

Search Console's page data, article views, and quiz, form and lead data all share the article's URL. Join them into one row per article:

> Google impressions → Google clicks → click rate → average position → article views → quiz starts / forms → leads

What it tells you:
- **Seen in Google but rarely clicked** (low click rate): fix the title or meta description.
- **Ranks deep** (high average position): strengthen the page, with more depth, internal links and sources.
- **Brings in people who act** (forms, leads): write more articles like it.

Limit: the Search Console page breakdown currently fetches the top 50 pages. Raise the limit or fetch per page if needed.

### 2b. Compare tab (overlay graph, for spotting patterns)

- Pick 2–3 metrics from any source: impressions, Google clicks, article views, site visits, Instagram likes, X engagement, quiz sessions, leads.
- Each line is shown as a percentage of its own average for the date range (100 = a normal day). All lines share one scale.
- Markers on the timeline show when an article was published or an Instagram or X post went up. Instagram and the site share no ID, only dates, so this is the honest way to link them: "we posted; did clicks go up in the next few days?"
- A lag setting (0–7 days) shifts one line to test delayed effects.
- A one-line summary says whether the lines move together, and how weakly. With only about 2 months of Google data, treat it as a hint, not proof.

As with every dashboard feature: give it a permission, an OP_PERMS entry, `can()` gating, a data-map entry and logging.
