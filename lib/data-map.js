// Settings → Data map: every kind of data the site stores, as a tree. Each unit says what it is, where it lives,
// its fields, what writes it, what uses it and which other units it connects to (`links` are unit ids).
// `prefixes` are store paths, used to count records. Keep this in step with the code that writes the data.
import { COLLECTIONS, INTEGRATIONS } from "./admin-schema.js";

const LIST_LINKS = {
  customers: ["finance", "meetings", "outreach"], finance: ["customers"], meetings: ["customers", "google_calendar", "fireflies"],
  outreach: ["customers", "readiness", "forms"], agents: ["mcp_logs"], devnotes: ["product", "solutions"], product: ["devnotes", "solutions"], solutions: ["devnotes", "product"],
};
const LIST_USES = {
  customers: "Customers page (jobs by month, retention), Overview tiles (active customers, retainer revenue).",
  finance: "Income & costs page (monthly margin), Overview (income and costs chart).",
  meetings: "Meetings page (calendar, notes and goals), Overview (latest meetings).",
  outreach: "Outreach page (reply and win rates).", agents: "Agent KPIs page.", devnotes: "Developer page.", product: "Product tracker page.", solutions: "Build → Solutions (template gallery with snapshots and GitHub links).",
};

export const DATA_MAP = {
  id: "root", name: "Agentized data", children: [
    { id: "g_leads", color: "#257de0", name: "Leads & website forms", children: [
      { id: "readiness", name: "Agent Readiness requests", tags: ["Private"], prefixes: ["readiness/leads/"],
        about: "One record per request made on /agent-readiness.",
        fields: ["Name", "Work email", "Website URL", "Industry categories", "UTM source / medium / campaign", "Referrer", "Submitted at"],
        from: "The form on agentized.com/agent-readiness (POST /api/agent-readiness). Free email domains are refused.",
        uses: "Leads page, Engagement page and Overview. Also emailed to Jas, Cole and Mark when it arrives.",
        links: ["forms", "outreach", "customers", "rate_limits"] },
      { id: "forms", name: "Contact & other site forms", tags: ["Private"], prefixes: ["leads/forms/"],
        about: "Contact, assessment and other site forms. Saved since the dashboard update; before that they were only emailed.",
        fields: ["Form name", "Name", "Email", "Company", "Every other field on the form", "Sent at"],
        from: "Site forms posting to /api/lead.", uses: "Leads page, Engagement page and Overview. Emailed to Jas, Cole and Mark.",
        links: ["readiness", "customers", "rate_limits"] },
      { id: "newsletter", name: "Newsletter subscribers", tags: ["Private"], prefixes: ["leads/newsletter/"],
        about: "People who subscribed on the Articles page.", fields: ["Email", "Subscribed at"],
        from: "The Subscribe box on agentized.com/articles (POST /api/subscribe).", uses: "Leads page and Engagement page. Emailed to Cole and Mark.",
        links: ["articles", "rate_limits"] },
      { id: "quiz_leads", name: "Quiz leads", tags: ["Private"], prefixes: ["leads/quiz/"],
        about: "People who left their details at the end of the \"Which rung are you on?\" quiz.", fields: ["Name", "Email", "Company", "Rung"],
        from: "The quiz (POST /api/quiz).", uses: "Leads page and Engagement page. Emailed to Cole and Mark.", links: ["quiz_sessions"] },
      { id: "quiz_sessions", name: "Quiz sessions", tags: ["Private", "Log"], prefixes: ["quiz/events/"],
        about: "Every step of every quiz session, so a session can be rebuilt for the daily report.",
        fields: ["Step reached", "IP address", "Browser", "Lead details", "Fit, revenue and funding answers", "UTM tags", "Time"],
        from: "The quiz, on each step.", uses: "The Engagement page (quiz funnel and sessions) and the daily quiz report (a CSV emailed to Cole and Mark).", links: ["quiz_leads"] },
      { id: "emailed_only", name: "Quote requests & scorecard results", tags: ["Email only"], prefixes: [],
        about: "Not stored. These are emailed and nothing is kept on the site.",
        fields: ["Quote: company and contact details", "Scorecard: score out of 14 and band"],
        from: "The quote API (POST /api/quote-request) and the scorecard (POST /api/scorecard).",
        uses: "Quotes go to Jas, Cole and Mark. Scorecard results go to Cole and Mark.", links: ["rate_limits", "nitrosend"] },
    ] },
    { id: "g_articles", color: "#f47230", name: "Articles", children: [
      { id: "articles", name: "Published articles", tags: ["Public"], prefixes: ["articles/"],
        about: "Every live article. The public pages, the sitemap and llms.txt are built from these.",
        fields: ["Slug", "Title", "Summary", "Body (Markdown)", "Cover image", "Tags", "Author", "Published at", "Updated at"],
        from: "The MCP tools submit_article, submit_presentation and edit_article, once the author approves (or a trusted agent acts).",
        uses: "agentized.com/articles and each article page (also as .md), the sitemap, llms.txt, the Articles page here.",
        links: ["drafts", "images", "trust", "mcp_logs", "newsletter"] },
      { id: "drafts", name: "Submissions & approvals", tags: ["Private"], prefixes: ["drafts/"],
        about: "Each publish, edit or delete request and where it stands. Pending requests expire after 72 hours.",
        fields: ["Author", "Request (publish / edit / delete)", "Status", "Copy of the article", "Approval link (hashed)", "Submitted at", "Expires at"],
        from: "The MCP tools, the Submit article form on the dashboard's Articles page (marked with who sent it), and the author's click on the emailed preview.",
        uses: "The approval page, get_submission, the Submissions table on the Articles page.", links: ["articles", "trust", "mcp_logs"] },
      { id: "images", name: "Images", tags: ["Public"], prefixes: ["images/"],
        about: "Pictures uploaded for articles, served at agentized.com/media/….", fields: ["Image file", "Type", "Uploaded at"],
        from: "The MCP tool upload_image, pictures inside PowerPoint decks (submit_presentation), and cover images added in the dashboard's Submit article form.",
        uses: "Article pages and covers.", links: ["articles"] },
      { id: "trust", name: "Trusted agents", tags: ["Private"], prefixes: ["trust/"],
        about: "AI agents an author allowed to publish, edit and delete without asking, by author.",
        fields: ["Author", "Agent (hashed ID, never the ID itself)", "Allowed since", "Times of its posts, edits and deletes", "Stop links (hashed)"],
        from: "The author picking \"Publish, and don't ask next time\" on an emailed preview.",
        uses: "The MCP server (auto-publish and daily limits). The MCP monitor lists them and can remove them.",
        links: ["articles", "drafts", "mcp_logs"] },
    ] },
    { id: "g_mcp", color: "#00b894", name: "MCP (AI agent tools)", children: [
      { id: "mcp_settings", name: "Tool switches", tags: ["Setting"], prefixes: ["mcp/settings.json"],
        about: "Which MCP tools are turned off, and who changed them.", fields: ["Tools turned off", "Change history (who, when)"],
        from: "The on/off switches on the MCP monitor.", uses: "The MCP server hides and refuses tools that are off.", links: ["mcp_logs"] },
      { id: "mcp_logs", name: "Tool call logs", tags: ["Log"], prefixes: ["mcp/logs/"],
        about: "One record per MCP tool call. Agent IDs, files and article text are never logged.",
        fields: ["Time", "Tool", "OK or error", "Author represented", "Agent (hashed)", "What was sent (summary)", "Outcome", "Duration", "Client"],
        from: "The MCP server, on every call.", uses: "The MCP monitor's logs and call counts.", links: ["trust", "articles", "mcp_settings"] },
    ] },
    { id: "g_business", color: "#f2a600", name: "Business records", children: Object.entries(COLLECTIONS).map(([col, def]) => ({
      id: col, name: { finance: "Income & costs", outreach: "Outreach campaigns", agents: "Agent KPIs", devnotes: "Developer notes" }[col] || def.title,
      tags: ["Private"], prefixes: [`admin/data/${col}/`, ...(def.fields.some((f) => f.type === "image") ? [`admin/files/${col}/`] : [])],
      about: col === "agents" ? "What each bot is measured on. Starts from the Grok KPI report until the first edit."
        : col === "solutions" ? "Templates for solutions the team has built: what each solves, where its code lives on GitHub (a repo or a subfolder in one), how to use it and a snapshot. Snapshots are image files kept next to each record."
        : `Entered by the team on the dashboard.`,
      fields: [...def.fields.map((f) => f.label.replace(/\s*\(.*\)$/, "")), "Last changed by", "Last changed at"],
      from: "The Add / Edit buttons on the dashboard.", uses: LIST_USES[col] || "", links: LIST_LINKS[col] || [],
    })) },
    { id: "g_team", color: "#ee7fac", name: "Team & sign-in", children: [
      { id: "people", name: "People & profiles", tags: ["Private"], prefixes: ["admin/people/", "admin/files/backgrounds/"],
        about: "One per person who has signed in or been sent a setup link: their profile, their role, and whether their access is on. Background pictures are separate files under admin/files/backgrounds/.",
        fields: ["Email", "Name", "Job title", "Department", "Phone", "Location", "About", "Profile picture", "Light or dark mode", "Background picture (file)", "Role", "Access on/off", "Joined", "Last seen"],
        from: "First sign-in (gets the default role), My profile, and Settings → People.", uses: "Every dashboard request (which role applies), the \"Added by\" names and pictures everywhere, and authors' faces on article pages (/media/authors/<first name>).",
        links: ["roles", "users", "sessions", "master_log"] },
      { id: "roles", name: "Roles & permissions", tags: ["Private"], prefixes: ["admin/roles/", "admin/roles-config.json"],
        about: "Each role's switches, group breakers, main switch and \"Everything\" setting, plus which role new people get. What each switch means is in lib/permissions.js.",
        fields: ["Name", "Description", "Switches on", "Breakers off", "Main switch", "Everything", "Default role for new people"],
        from: "Settings → Roles & permissions. The starting roles are written on first use.", uses: "Every dashboard request is checked against the person's role.",
        links: ["people", "master_log"] },
      { id: "activity", name: "Old activity log (retired)", tags: ["Private", "Log"], prefixes: ["admin/audit/"],
        about: "The dashboard's old who-changed-what list. It merged into the master log, which now carries the same one-line summary on each entry. Nothing new is written here; the old lines are kept.",
        fields: ["When", "Who", "What changed"], from: "Dashboard changes, until the merge.", uses: "Nothing any more.",
        links: ["master_log"] },
      { id: "users", name: "Admin accounts", tags: ["Secret"], prefixes: ["admin/users/"],
        about: "One per @agentized.com person who has set up sign-in.",
        fields: ["Email", "Password (salted scrypt hash only, never the password)", "Passkeys (public keys, device, last used)", "Authenticator app key", "Set up at"],
        from: "Setting up a passkey or an authenticator.", uses: "Sign-in.", links: ["sessions", "setup_links", "temp_signin"] },
      { id: "sessions", name: "Sign-in sessions", tags: ["Secret", "Expires"], prefixes: ["admin/sessions/"],
        about: "Who is signed in. Each lasts 12 hours.", fields: ["Email", "How they signed in", "Expires at"],
        from: "Signing in.", uses: "Every dashboard request checks it.", links: ["users"] },
      { id: "setup_links", name: "Setup links", tags: ["Secret", "Expires"], prefixes: ["admin/setup/"],
        about: "One-time links for a teammate's first sign-in. Valid 24 hours, then gone after one use. Setup runs in order: a code emailed to the address, a password, then a passkey or the authenticator app.",
        fields: ["Email", "Made by", "Expires at", "Link (hashed)", "Emailed code (hashed)", "Email confirmed at", "Password set at"], from: "Settings → People → Set up a teammate.", uses: "The setup page.", links: ["users", "people"] },
      { id: "temp_signin", name: "Codes & passkey checks", tags: ["Secret", "Expires"], prefixes: ["admin/codes/", "admin/challenges/", "admin/totp-pending/"],
        about: "Short-lived sign-in steps: emailed codes (10 minutes), passkey checks (5 minutes), authenticator setups (15 minutes).",
        fields: ["Code (hashed)", "Tries", "Expires at"], from: "Each sign-in attempt.", uses: "Sign-in.", links: ["users", "nitrosend"] },
      { id: "rate_limits", name: "Rate limits", tags: ["Log", "Expires"],
        prefixes: ["admin/rate/", "lead/rate/", "readiness/rate/", "subscribe/rate/", "quotes/rate/", "scorecard/rate/", "quiz/reportrate/"],
        about: "Timestamps used to stop floods (for example 5 form posts per IP per hour, 6 authenticator tries per 10 minutes).",
        fields: ["Time", "Hashed IP or email"], from: "Every form post and sign-in attempt.", uses: "The same forms and sign-in, to refuse floods.",
        links: ["readiness", "forms", "newsletter", "emailed_only", "users"] },
    ] },
    { id: "g_integrations", color: "#008a17", name: "Integrations", children: INTEGRATIONS.map((i) => ({
      id: i.id, name: i.name, tags: ["Secret"], prefixes: [`admin/integrations/${i.id}.json`],
      about: `Keys for ${i.name}.${i.id === "vercel" ? " Used to read Web Analytics for the Engagement page." : " Saved keys aren't used to pull data yet."} Can be locked so the keys can't be changed or removed.`, fields: [...i.fields.map((f) => f.label), "Locked by / at"],
      from: "Settings → Integrations.", uses: i.uses, links: { google_calendar: ["meetings"], fireflies: ["meetings"], instagram: [], x: [], vercel: ["engagement_web"] }[i.id] || [],
    })) },
    { id: "g_history", color: "#6a4ce2", name: "History", children: [
      { id: "master_log", name: "Master log", tags: ["Private", "Log"], prefixes: ["log/"],
        about: "One entry for every record or file the site creates, changes or deletes, from any part of the site: the dashboard, sign-in, website forms, the articles API, the MCP server and approvals. It holds who did it, how, when and a short label, never the record's contents.",
        fields: ["When", "Created / changed / deleted", "Unit", "Label", "Summary of the dashboard change (\"Added customer: Acme\")", "Who (for website forms, the email typed in)", "Via (which part of the site)", "Store path"],
        from: "Every write to the store (lib/master-log.js hooks it), so new features are logged automatically.", uses: "Settings → Data map → Master log, and each unit's latest changes.",
        links: ["people", "log_settings", "activity"] },
      { id: "log_settings", name: "Log settings", tags: ["Setting"], prefixes: ["admin/log-settings.json", "admin/log-cleanup-last.json"],
        about: "How long the master log keeps each type of entry: the buckets, each bucket's keep-for period and lock, per-type overrides, and when the nightly cleanup last ran.",
        fields: ["Buckets", "Keep-for period", "Locked by / at", "Per-type overrides", "Last cleanup"],
        from: "Settings → Log settings, and the nightly cleanup.", uses: "The master log (what it skips) and the nightly cleanup (what it deletes).",
        links: ["master_log"] },
      { id: "news_settings", name: "News feed settings", tags: ["Setting"], prefixes: ["admin/news-settings.json"],
        about: "Which log types show in the News feed on the Overview page.",
        fields: ["Log types shown", "Last changed by / at"],
        from: "Settings → News feed (drag and drop).", uses: "The News feed on the Overview page. Each person only sees entries from areas their role can open.",
        links: ["master_log"] },
      { id: "copy_runs", name: "Storage copy runs", tags: ["Setting"], prefixes: ["admin/copy-last.json"],
        about: "The last copy from Vercel Blob into DynamoDB: who ran it, when it started and finished, and how many items were copied, already there or failed.",
        fields: ["Started / finished at", "Run by", "Copied", "Already there", "Failed"],
        from: "Developer → Storage → Copy from Vercel Blob.", uses: "The Storage card on the Developer page.",
        links: ["people"] },
    ] },
    { id: "g_outside", color: "#8A8A8A", name: "Kept outside the site", children: [
      { id: "engagement_web", name: "Vercel Web Analytics", tags: ["External"], prefixes: [],
        about: "Page views and visitors counted by Vercel's analytics script on the site's pages (production only). Read live from Vercel each time the Engagement page opens; nothing is copied into the site's storage.",
        fields: ["Page views", "Visitors", "By day or week", "Top pages", "Referrers", "Countries"],
        from: "Vercel's analytics script (/_vercel/insights) on each page.", uses: "Marketing → Engagement (Website visits).", links: ["vercel", "newsletter", "quiz_sessions"] },
      { id: "env", name: "Vercel environment variables", tags: ["External", "Secret"], prefixes: [],
        about: "Settings that live in Vercel, not in the site's storage.",
        fields: ["Nitrosend key and sender (NITROSEND_API_KEY, MAIL_FROM)", "Author names and emails (AUTHOR_…)", "AWS DynamoDB connection"],
        from: "Vercel → Settings → Environment Variables.", uses: "Email, article authors, storage.", links: ["nitrosend", "articles"] },
      { id: "nitrosend", name: "Nitrosend", tags: ["External"], prefixes: [],
        about: "Sends every email the site sends. Keeps its own contacts and suppression list (addresses it won't send to).",
        fields: ["Sent emails", "Contacts and lists", "Suppressions (bounces, complaints)"], from: "Every email the site sends.",
        uses: "Lead alerts, sign-in codes, article approvals.", links: ["readiness", "forms", "drafts", "temp_signin"] },
      { id: "blob", name: "Vercel Blob (old storage)", tags: ["External"], prefixes: [],
        about: "Where everything lived before DynamoDB. Stays until the copy on the Developer page has run.",
        fields: ["The same records as above, from before the move"], from: "The site before the move.", uses: "The copy tool on the Developer page.",
        links: ["articles", "images", "drafts", "trust"] },
    ] },
  ],
};

export async function dataMapCounts({ store }) {
  const counts = {};
  const units = [];
  const walk = (n) => { if (n.prefixes) units.push(n); (n.children || []).forEach(walk); };
  walk(DATA_MAP);
  await Promise.all(units.map(async (u) => {
    if (!u.prefixes.length) { counts[u.id] = null; return; }
    let n = 0;
    for (const p of u.prefixes) n += (await store.list(p)).filter((b) => (p.endsWith("/") ? true : b.pathname === p) && !b.pathname.startsWith("_chunks/")).length;
    counts[u.id] = n;
  }));
  return counts;
}
