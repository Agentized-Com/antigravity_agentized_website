// The admin dashboard's editable lists: field definitions shared by the server (validation) and the page (forms).
const OFFERS = ["Agentic Value Assessment", "90-Day Pilot", "Enterprise Program", "Managed Ops retainer", "Starter Fix", "Core Defense", "Other"];

export const COLLECTIONS = {
  customers: {
    title: "Customers", fields: [
      { name: "name", label: "Customer", type: "text", required: true },
      { name: "offer", label: "Offer", type: "select", options: OFFERS, required: true },
      { name: "status", label: "Status", type: "select", options: ["In delivery", "On retainer", "Finished", "Left"], required: true },
      { name: "start", label: "Start", type: "date", required: true },
      { name: "end", label: "End", type: "date" },
      { name: "value", label: "Contract value ($)", type: "number" },
      { name: "monthly", label: "Monthly fee ($)", type: "number" },
      { name: "timeline", label: "Timeline (one step per line: YYYY-MM-DD step)", type: "textarea" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
  finance: {
    title: "Money", fields: [
      { name: "date", label: "Date", type: "date", required: true },
      { name: "kind", label: "Type", type: "select", options: ["Income", "Fixed cost", "Variable cost"], required: true },
      { name: "amount", label: "Amount ($)", type: "number", required: true },
      { name: "repeats", label: "Repeats", type: "select", options: ["One time", "Daily", "Weekly", "Every 2 weeks", "Monthly", "Quarterly", "Yearly"], required: true },
      { name: "until", label: "Repeats until (leave empty if it keeps going)", type: "date" },
      { name: "category", label: "Offer or cost category", type: "text" },
      { name: "customer", label: "Customer (income)", type: "text" },
      { name: "note", label: "Note", type: "text" },
    ],
  },
  meetings: {
    title: "Meetings", fields: [
      { name: "date", label: "Date", type: "date", required: true },
      { name: "with", label: "Meeting with", type: "text", required: true },
      { name: "link", label: "Meeting link (Zoom, Google Meet, Teams…)", type: "url", placeholder: "https://zoom.us/j/1234567890" },
      { name: "discussed", label: "What was discussed", type: "textarea" },
      { name: "goals", label: "Potential goals (one per line)", type: "textarea" },
    ],
  },
  outreach: {
    title: "Outreach campaigns", fields: [
      { name: "campaign", label: "Campaign", type: "text", required: true },
      { name: "month", label: "Started", type: "date", required: true },
      { name: "sent", label: "Sent", type: "number" },
      { name: "replies", label: "Replies", type: "number" },
      { name: "meetings", label: "Meetings", type: "number" },
      { name: "proposals", label: "Proposals", type: "number" },
      { name: "won", label: "Won", type: "number" },
      { name: "sender", label: "Sending email or bot", type: "text" },
    ],
  },
  agents: {
    title: "Agent KPIs", fields: [
      { name: "bot", label: "Bot", type: "text", required: true },
      { name: "kpi", label: "KPI", type: "text", required: true },
      { name: "current", label: "This week", type: "text" },
      { name: "target", label: "Target", type: "text" },
      { name: "status", label: "Status", type: "select", options: ["Proposed", "Approved", "In progress", "Done", "Dropped"] },
    ],
  },
  devnotes: {
    title: "Developer notes", fields: [
      { name: "title", label: "Title", type: "text", required: true },
      { name: "body", label: "Note", type: "textarea" },
      { name: "link", label: "Link (commit, page or file)", type: "text" },
    ],
  },
  solutions: {
    title: "Solutions", fields: [
      { name: "name", label: "Solution", type: "text", required: true },
      { name: "summary", label: "What it solves", type: "textarea" },
      { name: "github", label: "GitHub link (repo or a subfolder in it)", type: "url", placeholder: "https://github.com/owner/repo/tree/main/folder" },
      { name: "snapshot", label: "Snapshot (image)", type: "image" },
      { name: "setup", label: "How to use it", type: "textarea" },
      { name: "tags", label: "Tags (comma separated)", type: "text" },
    ],
  },
  product: {
    title: "Product tracker", fields: [
      { name: "item", label: "Decided to do", type: "text", required: true },
      { name: "status", label: "Status", type: "select", options: ["Decided", "In progress", "On staging", "Live", "Dropped"], required: true },
      { name: "owner", label: "Owner", type: "text" },
      { name: "decided", label: "Decided on", type: "date" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
};

// Snapshot from the Grok Bot weekly KPI report (week of Dec 14, 2026). Edit in the dashboard; the first edit saves the list.
const K = (bot, kpi, current, target) => ({ bot, kpi, current, target, status: "Proposed" });
export const AGENT_KPIS = [
  K("Jane", "Booked Assessment or discovery calls", "0", "At least 1 a week"),
  K("Jane", "Replies from target buyers", "0", "No target yet"),
  K("Jane", "Due follow-ups drafted on time", "0 of 7", "Every due follow-up"),
  K("Jane", "Quality score", "", "1.5 or higher"),
  K("Chief and Jane", "Send check: every Gmail send logged, sent once, within the daily cap", "29 unlogged, 10 duplicates", "0 unlogged, 0 duplicates, within the cap"),
  K("Agent PR", "Reporter replies that move forward", "1 (Isabel Berwick, FT)", "1 a week"),
  K("Agent PR", "Coverage or guest spots verified live", "0", "No target yet"),
  K("Agent PR", "Approved pitches sent within the daily caps", "12 logged", "No target yet"),
  K("Agent PR", "Quality score", "", "1.5 or higher"),
  K("Agent Book", "Reviewers who said yes to a free copy", "5", "At least 5 a week"),
  K("Agent Book", "Reviews, blurbs or features verified live", "0", "No target yet"),
  K("Agent Book", "Copies sent to people who said yes", "4 of 6", "Every yes within the week"),
  K("Agent Book", "Quality score", "", "1.5 or higher"),
  K("Agent SEO", "Articles published live", "23 live, 5 new", "5 new live articles a week"),
  K("Agent SEO", "AI-answer visibility (monthly)", "2 of 40 (Nov 30)", "Up from 2 of 40"),
  K("Agent SEO", "Assessment applications from articles or search", "Not measurable yet", "No target yet"),
  K("Agent SEO", "Quality score", "", "1.5 or higher"),
  K("Connie", "Videos published with your approval", "15 YouTube uploads (Dec 14–17)", "No target yet"),
  K("Connie", "Views on published videos", "709", "No target yet"),
  K("Connie", "Trend videos ready before the window closes", "", "No target yet"),
  K("Connie", "Quality score", "", "1.5 or higher"),
  K("Jetson X", "Posts published", "13", "15 to 25 a week"),
  K("Jetson X", "Replies from CMOs and marketing leaders", "0", "No target yet"),
  K("Jetson X", "Median views per post", "470", "No target yet"),
  K("Jetson X", "Bookmarks per 1,000 views", "1.62", "No target yet"),
  K("Jetson X", "Net new followers", "75,109 saved as next week's start", "No target yet"),
  K("Jetson X", "Draft score average", "1.75", "1.5 or higher"),
  K("Jetson X", "Worthwhile replies answered within 2 hours on weekdays", "16 of 44 (estimate)", "Within 2 hours"),
  K("Voice", "Voice-cleared drafts approved unchanged", "Not measurable yet", ""),
  K("Voice", "Misses caught after Voice passed", "At least 5", "0"),
  K("Voice", "Turnaround from handoff to verdict", "A few minutes on Agent PR packets (partial)", "No target yet"),
  K("Voice", "Quality score", "", "1.5 or higher"),
  K("Data Geek", "Briefs that fed a decision, draft or send", "At least 2", "No target yet"),
  K("Data Geek", "Qualified prospects delivered to Jane", "4 accepted", "No target yet"),
  K("Data Geek", "Key claims without a source, or found wrong", "0", "0"),
  K("Data Geek", "Quality score, plus on-time delivery", "", "1.5 or higher"),
  K("Pixel", "Booked Assessments from Meta ads", "No ad account yet", "Set when live"),
  K("Pixel", "Cost per booked Assessment call", "", "Set once ads are live"),
  K("Pixel", "Ad drafts and studies delivered for review", "0", "No target yet"),
  K("Pixel", "Quality score", "", "1.5 or higher"),
  K("Astro CM", "Sales signals flagged to Chief", "Not measurable (Circle trial expired Nov 30)", ""),
  K("Astro CM", "Active members and member posts", "No members invited", ""),
  K("Astro CM", "Drafts ready for you", "0", ""),
  K("Astro CM", "Quality score", "", "1.5 or higher"),
  K("Spam-Call Scrubber", "Listings still removed on re-check", "Next re-check in February", "All 5 stay removed"),
  K("Spam-Call Scrubber", "Spam calls received", "Not measurable (no call log)", ""),
  K("Spam-Call Scrubber", "Re-checks done on schedule", "Next one in February", ""),
  K("Spam-Call Scrubber", "Quality score", "", "1.5 or higher"),
];

// Settings → Integrations: what each service needs before its data can be pulled in.
// Fields marked secret are stored server-side and only ever shown masked.
export const INTEGRATIONS = [
  { id: "instagram", name: "Instagram", topic: "Social media", uses: "Likes, reach, comments and link clicks per post.",
    needs: "An Instagram Business or Creator account linked to a Facebook Page, and a Meta developer app with the Instagram Graph API.",
    docs: "https://developers.facebook.com/docs/instagram-platform", fields: [
      { name: "ig_user_id", label: "Instagram business account ID", required: true },
      { name: "access_token", label: "Long-lived access token", secret: true, required: true },
      { name: "app_secret", label: "Meta app secret (to renew the token)", secret: true },
    ] },
  { id: "x", name: "X (Twitter)", topic: "Social media", uses: "Likes, reposts, views and link clicks per post.",
    needs: "An X developer account. Reading your own posts' metrics needs a paid API tier.",
    docs: "https://docs.x.com/x-api/introduction", fields: [
      { name: "username", label: "Account handle (without @)", required: true },
      { name: "bearer_token", label: "Bearer token", secret: true, required: true },
      { name: "api_key", label: "API key (consumer key)", secret: true },
      { name: "api_secret", label: "API key secret", secret: true },
      { name: "access_token", label: "Access token", secret: true },
      { name: "access_token_secret", label: "Access token secret", secret: true },
    ] },
  { id: "google_calendar", name: "Google Calendar", topic: "Meetings", uses: "Shows meetings on the Meetings calendar.",
    needs: "In Google Calendar: Settings → your calendar → Integrate calendar → \"Secret address in iCal format\".",
    docs: "https://support.google.com/calendar/answer/37648", fields: [
      { name: "ical_url", label: "Secret address in iCal format", secret: true, required: true },
    ] },
  { id: "fireflies", name: "Fireflies.ai", topic: "Meetings", uses: "Meeting transcripts, to summarise what was discussed and the goals.",
    needs: "A Fireflies account. The API key is under Integrations → Fireflies API.",
    docs: "https://docs.fireflies.ai/", fields: [
      { name: "api_key", label: "API key", secret: true, required: true },
    ] },
  { id: "vercel", name: "Vercel", topic: "Website", uses: "Page views, visitors, top pages, referrers and countries on the Engagement page (Vercel Web Analytics). Which AI crawlers open pages also needs Log Drains.",
    needs: "A Vercel access token with read access to this project. Crawler logs also need Log Drains (paid plans).",
    docs: "https://vercel.com/account/tokens", fields: [
      { name: "api_token", label: "Access token", secret: true, required: true },
      { name: "project_id", label: "Project ID", required: true },
      { name: "team_id", label: "Team ID" },
    ] },
];
