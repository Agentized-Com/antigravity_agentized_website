// The admin dashboard's editable lists: field definitions shared by the server (validation) and the page (forms).
const OFFERS = ["Agentic Value Assessment", "90-Day Pilot", "Enterprise Program", "Managed Ops retainer", "Starter Fix", "Core Defense", "Other"];

// The sales pipeline, in order. A lead can be dropped from any stage.
export const LEAD_STAGES = ["First touched", "Interested", "Negotiation", "Closed", "Dropped"];

// profile: true = each entry also has a profile with a notes log and documents (lib/profiles.js).
export const COLLECTIONS = {
  leads: {
    title: "Leads", profile: true, fields: [
      { name: "name", label: "Name", type: "text", required: true },
      { name: "company", label: "Company", type: "text" },
      { name: "email", label: "Email", type: "text" },
      { name: "phone", label: "Phone", type: "text" },
      { name: "stage", label: "Pipeline stage", type: "select", options: LEAD_STAGES, required: true },
      { name: "value", label: "Deal value ($)", type: "number" },
      { name: "source", label: "Source (where they came from)", type: "text" },
      { name: "next_step", label: "Next step", type: "text" },
      { name: "notes", label: "Summary", type: "textarea" },
    ],
  },
  customers: {
    title: "Customers", profile: true, fields: [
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
  { id: "google_search_console", name: "Google Search Console", topic: "Website", uses: "Google search clicks, impressions, average position and the searches and pages behind them, on Engagement → Search performance.",
    needs: "A Google Cloud service account with the Google Search Console API turned on, added as a user (Restricted is enough) on the Search Console property. Paste its whole .json key.",
    docs: "https://developers.google.com/webmaster-tools/v1/how-tos/authorizing", fields: [
      { name: "site_url", label: "Property (sc-domain:agentized.com, or https://www.agentized.com/)", required: true },
      { name: "service_account_json", label: "Service account key (the whole .json file)", secret: true, required: true },
    ] },
];
