# Planned work

Notes for later. Nothing here is built yet.

## 1. Email moved from Nitrosend to Resend (done in code)

The mailer in [lib/runtime.js](../lib/runtime.js) now sends through Resend (`POST https://api.resend.com/emails`). It still sends one recipient per request with an idempotency key, the same as before. Every site email goes through it: article approvals, sign-in codes, lead alerts, signup alerts and the daily quiz CSV.

To switch it on in Vercel (Settings → Environment Variables, for both Production and Preview):
1. In Resend, verify the agentized.com domain (add its DNS records) and create an API key with sending access.
2. Add `RESEND_API_KEY`. `MAIL_FROM` stays, but it must be an address on the verified domain. Resend requires a From address.
3. Redeploy. The dashboard's General page should show Provider: Resend, Connected.
4. Remove `NITROSEND_API_KEY` afterwards.

The AI-crawler tracking secret ([middleware.js](../middleware.js), [lib/track.js](../lib/track.js)) is now made from `RESEND_API_KEY`, so crawler counts also need that key set.

Cold outreach never goes through Resend or agentized.com. Use a separate domain with its own mailboxes and a sequencer.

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
