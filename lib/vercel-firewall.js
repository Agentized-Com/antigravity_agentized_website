// Settings → Firewall: the Vercel Firewall's live status for this project, read from Vercel's API with the same access
// token and project ID as Site analytics (Settings → Integrations → Vercel). Nothing is stored; it's read each time.
const API = "https://api.vercel.com";

export async function firewallStatus({ store }, { fetchImpl = fetch } = {}) {
  const rec = await store.readRecord("admin/integrations/vercel.json").catch(() => null);
  const v = rec?.values || {};
  if (!v.api_token || !v.project_id) return { connected: false };
  const ask = async (path, params = {}) => {
    const q = new URLSearchParams({ projectId: v.project_id, ...params });
    if (v.team_id) q.set("teamId", v.team_id);
    const res = await fetchImpl(`${API}${path}?${q}`, { headers: { Authorization: `Bearer ${v.api_token}` } });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  try {
    const [cfg, attack, proj] = await Promise.all([
      ask("/v1/security/firewall/config/active"), ask("/v1/security/firewall/attack-status"), ask(`/v9/projects/${encodeURIComponent(v.project_id)}`),
    ]);
    for (const r of [attack, proj]) if (r.status === 401 || r.status === 403) return { connected: true, error: "The Vercel token can't read this project's security settings." };
    const c = cfg.status === 200 ? cfg.body : {}, sec = proj.body?.security || {};
    const mitigate = (r) => r.action?.mitigate || {};
    return {
      connected: true,
      configured: cfg.status === 200,
      firewall_enabled: c.firewallEnabled ?? sec.firewallEnabled ?? false,
      version: c.version ?? null, updated_at: c.updatedAt ? new Date(c.updatedAt).toISOString() : null,
      rules: (c.rules || []).map((r) => ({ name: r.name || r.id, description: r.description || "", active: r.active !== false, action: mitigate(r).action || "",
        rate_limit: mitigate(r).rateLimit ? { limit: mitigate(r).rateLimit.limit, window: mitigate(r).rateLimit.window, algo: mitigate(r).rateLimit.algo || "" } : null })),
      managed: Object.entries(c.managedRules || {}).map(([id, m]) => ({ id, active: !!m.active, action: m.action || "" })),
      owasp: Object.entries(c.crs || {}).filter(([, m]) => m && m.active).map(([id, m]) => ({ id, action: m.action || "" })),
      ip_rules: (c.ips || []).map((i) => ({ ip: i.ip, host: i.hostname || "", action: i.action || "", notes: i.notes || "" })),
      bot_id: c.botIdEnabled ?? null,
      attack_mode: !!sec.attackModeEnabled, attack_mode_until: sec.attackModeActiveUntil ? new Date(sec.attackModeActiveUntil).toISOString() : null,
      anomalies: (attack.body?.anomalies || []).slice(0, 20),
      deployment_protection: proj.body?.ssoProtection?.deploymentType || null,
    };
  } catch (e) {
    return { connected: true, error: e.message };
  }
}
