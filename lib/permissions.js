// Every permission the admin dashboard checks, grouped like a breaker box:
//   group (breaker)  ->  area (one page or tab)  ->  permission (one switch).
// A role turns individual switches on; each group's breaker and the role's main switch can cut power to them
// without losing the switch settings underneath.
//
// ADDING A FEATURE? Give it a permission here (or reuse one), map each new API op in OP_PERMS below, and gate its
// page/buttons in admin-app.js with can(). tests/roles.test.js fails if an op in api/admin.js has no entry here.
// Admin-style roles with "Everything" switched on get new permissions automatically; other roles start with them off.

// Tier each switch belongs to: 1 View, 2 Edit, 3 Full. Picking a tier for an area turns on every switch at or below it.
export const TIERS = [
  { level: 0, name: "No access" },
  { level: 1, name: "View" },
  { level: 2, name: "Edit" },
  { level: 3, name: "Full" },
];

const view = (name) => ({ id: "view", name, tier: 1 });
const crud = (things) => [
  view(`See ${things}`),
  { id: "add", name: `Add ${things}`, tier: 2 },
  { id: "edit", name: `Edit ${things}`, tier: 2 },
  { id: "delete", name: `Delete ${things}`, tier: 3 },
];

export const PERMISSION_GROUPS = [
  { id: "home", name: "Home", areas: [
    { id: "overview", name: "Overview", perms: [view("See the overview page")] },
  ] },
  { id: "sales", name: "Sales", areas: [
    { id: "leads", name: "Leads", perms: [
      view("See leads, the pipeline and lead profiles (contact details, notes and documents)"),
      { id: "add", name: "Add leads, one at a time or from a CSV or Excel file", tier: 2 },
      { id: "edit", name: "Edit leads, move them along the pipeline, and add notes and documents to their profiles", tier: 2 },
      { id: "delete", name: "Delete leads", tier: 3 },
    ] },
    { id: "customers", name: "Customers", perms: [view("See customers and their profiles (notes and documents)"), { id: "add", name: "Add customers, including from a closed lead", tier: 2 }, { id: "edit", name: "Edit customers and add notes and documents to their profiles", tier: 2 }, { id: "delete", name: "Delete customers", tier: 3 }] },
    { id: "outreach", name: "Outreach", perms: crud("campaigns") },
  ] },
  { id: "finance", name: "Finance", areas: [
    { id: "finance", name: "Income & costs", perms: crud("income and cost entries") },
  ] },
  { id: "marketing", name: "Marketing", areas: [
    { id: "articles", name: "Articles", perms: [view("See articles and submissions"), { id: "views", name: "See article views, the most-read articles, and each article's visitors, reading time, referrers and AI reads", tier: 1 }, { id: "submit", name: "Submit articles (they go to the author for approval)", tier: 2 }, { id: "review", name: "Approve, deny and edit submissions in the Submissions list (no email link needed)", tier: 3 }, { id: "delete", name: "Delete articles right away from the Articles list (removes the page, the article and its images)", tier: 3 }, { id: "settype", name: "Set the type label on old articles (the label and the /articles filter only)", tier: 3 }] },
    { id: "social", name: "Social media", perms: [view("See social media numbers, follower history and Instagram posts in the News feed"), { id: "sync", name: "Check Instagram and X for new posts and follower counts now", tier: 2 }] },
    { id: "engagement", name: "Engagement", perms: [{ id: "sources", name: "See where website visits come from (referrers per page, from Vercel Web Analytics)", tier: 1 }, { id: "search", name: "See Google search performance: clicks, impressions, average position, the searches, pages, countries and devices behind them, and which pages Google has indexed (from Google Search Console)", tier: 1 }, { id: "indexcheck", name: "Check which pages Google has indexed now, instead of waiting for the daily check (uses part of Google's daily URL Inspection allowance)", tier: 2 }, view("See newsletter signups, quiz sessions, form submissions (with the emails people typed), button clicks and AI crawler visits")] },
  ] },
  { id: "operations", name: "Operations", areas: [
    { id: "meetings", name: "Meetings", perms: crud("meetings") },
    { id: "product", name: "Product tracker", perms: crud("tracker items") },
  ] },
  { id: "build", name: "Build", areas: [
    { id: "mcp", name: "MCP monitor", perms: [
      view("See tools, agents with access and logs"),
      { id: "toggle", name: "Turn tools on and off", tier: 2 },
      { id: "revoke", name: "Remove an agent's access", tier: 3 },
    ] },
    { id: "devnotes", name: "Developer", perms: [
      ...crud("developer notes"),
      { id: "copy", name: "Copy storage from Vercel Blob to DynamoDB", tier: 3 },
    ] },
    { id: "agentkeys", name: "Agent keys", perms: [
      view("Make agent keys so an AI agent can use the MCP tools as you, with your permissions"),
      { id: "manage", name: "See and remove everyone's agent keys", tier: 3 },
    ] },
    { id: "solutions", name: "Solutions", perms: crud("solution templates (with their GitHub links and snapshots)") },
  ] },
  { id: "settings", name: "Settings", areas: [
    { id: "general", name: "General", perms: [view("See deployment and storage details")] },
    { id: "datamap", name: "Data map", perms: [view("See the data map"), { id: "pictures", name: "Change the picture each log type shows in the News feed", tier: 2 }] },
    { id: "firewall", name: "Firewall", perms: [view("See the Vercel Firewall status: rules, bot protection, blocked IPs and attacks")] },
    { id: "integrations", name: "Integrations", perms: [
      view("See which keys are saved"),
      { id: "edit", name: "Save keys", tier: 2 },
      { id: "clear", name: "Remove keys", tier: 3 },
      { id: "lock", name: "Lock and unlock integrations", tier: 3 },
    ] },
    { id: "email", name: "Email", perms: [view("See email setup")] },
    { id: "people", name: "People", perms: [
      view("See everyone's profile and role"),
      { id: "invite", name: "Make setup links for new teammates", tier: 2 },
      { id: "manage", name: "Change roles, edit profiles and turn access off", tier: 3 },
    ] },
    { id: "roles", name: "Roles & permissions", perms: [
      view("See roles and what they allow"),
      { id: "manage", name: "Create, edit and delete roles", tier: 3 },
    ] },
    { id: "newsfeed", name: "News feed", perms: [
      view("See which log types show in the News feed"),
      { id: "edit", name: "Choose which log types show in the News feed", tier: 2 },
    ] },
    { id: "masterlog", name: "Master log", perms: [view("See every create, change and delete across the site, sign-ins included")] },
    { id: "logsettings", name: "Log settings", perms: [
      view("See how long each log type is kept"),
      { id: "edit", name: "Change keep-for periods, move log types between buckets, add and rename buckets", tier: 2 },
      { id: "lock", name: "Lock and unlock buckets", tier: 3 },
      { id: "delete", name: "Delete buckets and run the cleanup now", tier: 3 },
    ] },
  ] },
];

export const ALL_PERMS = PERMISSION_GROUPS.flatMap((g) => g.areas.flatMap((a) => a.perms.map((p) => `${a.id}.${p.id}`)));
export const GROUP_IDS = PERMISSION_GROUPS.map((g) => g.id);
const GROUP_OF = Object.fromEntries(PERMISSION_GROUPS.flatMap((g) => g.areas.flatMap((a) => a.perms.map((p) => [`${a.id}.${p.id}`, g.id]))));
export const groupOfPerm = (perm) => GROUP_OF[perm];

// Every switch in an area at or below a tier, e.g. tier("customers", 2) -> view, add, edit.
export function tier(areaId, level) {
  const area = PERMISSION_GROUPS.flatMap((g) => g.areas).find((a) => a.id === areaId);
  return area ? area.perms.filter((p) => p.tier <= level).map((p) => `${areaId}.${p.id}`) : [];
}
const tiers = (spec) => Object.entries(spec).flatMap(([area, level]) => tier(area, level));

// The starting roles. All of them, Admin included, can be renamed, changed or deleted afterwards.
export const DEFAULT_ROLES = [
  { id: "admin", name: "Admin", description: "Everything, including features added later. Can manage people and roles.", all: true, perms: [] },
  { id: "manager", name: "Manager", description: "Runs sales, money and operations. Sees build and settings, can invite teammates.",
    perms: tiers({ overview: 1, leads: 1, customers: 3, outreach: 3, finance: 3, articles: 2, social: 1, engagement: 1, meetings: 3, product: 3,
      mcp: 1, devnotes: 2, solutions: 1, agentkeys: 1, general: 1, datamap: 1, integrations: 1, email: 1, people: 2, roles: 1, masterlog: 1 }) },
  { id: "sales", name: "Sales", description: "Leads, customers, outreach and meetings.",
    perms: tiers({ overview: 1, leads: 1, customers: 2, outreach: 3, meetings: 2, articles: 1, engagement: 1, product: 1 }) },
  { id: "marketing", name: "Marketing", description: "Articles, social, engagement and leads.",
    perms: tiers({ overview: 1, leads: 1, articles: 2, social: 1, engagement: 1, meetings: 2, product: 1 }) },
  { id: "finance", name: "Finance", description: "Income, costs and customers' fees.",
    perms: tiers({ overview: 1, finance: 3, customers: 1 }) },
  { id: "developer", name: "Developer", description: "MCP tools, developer notes, integrations and storage.",
    perms: tiers({ overview: 1, mcp: 3, devnotes: 3, solutions: 3, agentkeys: 3, product: 2, general: 1, datamap: 1, integrations: 3, email: 1, masterlog: 1, firewall: 1 }) },
  { id: "viewer", name: "Viewer", description: "Can look at the main pages but change nothing.",
    perms: tiers({ overview: 1, leads: 1, customers: 1, outreach: 1, finance: 1, articles: 1, social: 1, engagement: 1, meetings: 1, product: 1, mcp: 1, devnotes: 1, solutions: 1, general: 1, datamap: 1 }) },
];
export const STARTING_DEFAULT_ROLE = "viewer";

// The permission each admin API op needs. null = anyone signed in (their own profile, passkeys, authenticator).
// A function gets (input, session) and returns the permission, or a list of which any one is enough.
const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
export const OP_PERMS = {
  GET: {
    me: null, schema: null, profiles: null,
    leads: "leads.view",
    articles: "articles.view", "article-details": "articles.view", "article-views": "articles.views", "article-stats": "articles.views", "web-sources": "engagement.sources", social: "social.view", draft: "articles.view", "article-authors": "articles.submit", "article-types": "articles.submit", "my-access": null, "my-background": null,
    "item-image": (q) => `${q.get("col")}.view`,
    "profile-doc": (q) => `${q.get("col")}.view`,
    list: (q) => `${q.get("col")}.view`,
    integrations: "integrations.view",
    general: ["general.view", "email.view"],
    mcp: "mcp.view", "mcp-logs": "mcp.view",
    "data-map": "datamap.view", firewall: "firewall.view",
    people: "people.view",
    roles: ["roles.view", "people.view"],
    engagement: "engagement.view", search: "engagement.search",
    "master-log": "masterlog.view",
    "log-settings": "logsettings.view",
    news: null, "news-settings": "newsfeed.view", "type-images": null, "type-image": null,
    "agent-keys": (q) => (q.get("all") === "1" ? "agentkeys.manage" : "agentkeys.view"),
  },
  POST: {
    "search-index-check": "engagement.indexcheck",
    save: (b) => `${b.col}.${b.id ? "edit" : "add"}`,
    delete: (b) => `${b.col}.delete`,
    "item-image-save": (b) => `${b.col}.edit`,
    "profile-note": (b) => `${b.col}.edit`, "profile-doc": (b) => `${b.col}.edit`, "lead-import": "leads.add", "customer-from-lead": "customers.add",
    "submission-review": "articles.review", "article-check": "articles.submit", "article-submit": "articles.submit", "article-image": "articles.submit", "article-pptx": "articles.submit", "article-delete": "articles.delete", "article-data": "articles.submit", "article-set-type": "articles.settype",
    "password-set": null, "background-save": null,
    "passkey-register-options": null, "passkey-register-verify": null, "passkey-remove": null,
    "totp-start": null, "totp-confirm": null, "totp-remove": null,
    "profile-save": (b, s) => (b.email && !same(b.email, s.email) ? "people.manage" : null),
    "social-sync": "social.sync", "integration-save": "integrations.edit", "integration-clear": "integrations.clear", "integration-lock": "integrations.lock",
    "mcp-toggle": "mcp.toggle", "mcp-remove-agent": "mcp.revoke",
    "setup-link": "people.invite",
    copy: "devnotes.copy",
    "person-update": "people.manage",
    "log-settings-save": "logsettings.edit", "news-settings-save": "newsfeed.edit",
    "type-image-save": "datamap.pictures",
    "agent-key-create": "agentkeys.view", "agent-key-remove": ["agentkeys.view", "agentkeys.manage"], "log-cleanup-now": "logsettings.delete",
    "role-save": "roles.manage", "role-delete": "roles.manage", "role-default": "roles.manage",
  },
};
export function requiredPerm(method, op, input, session) {
  const table = OP_PERMS[method] || {};
  if (!(op in table)) return undefined; // not listed: refused
  const need = table[op];
  return typeof need === "function" ? need(input, session) : need;
}
export function allowed(perms, need) {
  if (need === null) return true;
  if (need === undefined) return false;
  return (Array.isArray(need) ? need : [need]).some((p) => perms.has(p));
}
