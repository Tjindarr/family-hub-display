// MCP (agent access) for the HomeDash Docker server.
// Loaded by server.js; kept dependency-injected so tests can run it without /data, HA or push.
const crypto = require("crypto");

const REDACTED = "[redacted]";
const SECRET_KEY = /token|password|secret|api[-_]?key|privatekey|credential/i;
const MIN_TOKEN_LENGTH = 16;

/** Returns 200 when the caller may use MCP, 404 when agent access is off, 401 otherwise. */
function authorizeMcp(authorizationHeader, env) {
  const token = (env && env.MCP_API_TOKEN) || "";
  if (token.length < MIN_TOKEN_LENGTH) return 404;
  const supplied = Buffer.from(typeof authorizationHeader === "string" ? authorizationHeader : "");
  const expected = Buffer.from(`Bearer ${token}`);
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return 401;
  return 200;
}

function isReadOnly(env) {
  return /^(1|true|yes|on)$/i.test(String((env && env.MCP_READ_ONLY) || "").trim());
}

/** Deep copy with every credential-like value replaced, so no tool can return stored secrets. */
function redactConfig(value, key) {
  if (key !== undefined && SECRET_KEY.test(key) && value !== null && typeof value !== "object") {
    return value === "" || value === undefined ? value : REDACTED;
  }
  if (Array.isArray(value)) return value.map((v) => redactConfig(v));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactConfig(v, k);
    return out;
  }
  return value;
}

/** Put back stored values wherever an agent echoed the redaction marker. */
function restoreRedacted(patch, current) {
  if (patch === REDACTED) {
    if (current === undefined) throw new Error("A redacted value was sent for a setting that has no stored value.");
    return current;
  }
  if (Array.isArray(patch)) return patch.map((v, i) => restoreRedacted(v, Array.isArray(current) ? current[i] : undefined));
  if (patch && typeof patch === "object") {
    const out = {};
    for (const [k, v] of Object.entries(patch)) out[k] = restoreRedacted(v, current && typeof current === "object" ? current[k] : undefined);
    return out;
  }
  return patch;
}

// ── Points and streaks: same rules as src/lib/chores-types.ts ──
function kidPoints(data, kidId) {
  const choreMap = new Map((data.chores || []).map((c) => [c.id, c]));
  const chorePoints = (data.logs || [])
    .filter((l) => l.kidId === kidId && !l.undoneAt && !String(l.choreId).startsWith("grade_"))
    .reduce((sum, l) => {
      const chore = choreMap.get(l.choreId);
      const base = (chore && chore.points != null ? chore.points : l.points) || 0;
      return sum + base * (l.bonusMultiplier || 1) + (l.earlyBonusEarned || 0);
    }, 0);
  const gradePoints = (data.grades || []).filter((g) => g.kidId === kidId).reduce((s, g) => s + (g.pointsAwarded || 0), 0);
  const rewardMap = new Map((data.rewards || []).map((r) => [r.id, r]));
  const spent = (data.rewardClaims || []).filter((c) => c.kidId === kidId).reduce((s, c) => s + ((rewardMap.get(c.rewardId) || {}).pointsCost || 0), 0);
  const earned = chorePoints + gradePoints;
  return { earned, chorePoints, gradePoints, spent, available: earned - spent };
}

function kidStreak(data, kidId, now = new Date()) {
  const dates = new Set((data.logs || []).filter((l) => l.kidId === kidId && !l.undoneAt).map((l) => new Date(l.completedAt).toDateString()));
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    if (dates.has(d.toDateString())) streak++;
    else if (i > 0) break;
  }
  return streak;
}

function summarizeTibberHome(home, days, now = new Date()) {
  const tz = home.timeZone || "UTC";
  const ym = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit" }).format(d);
  const ymd = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const nodes = ((home.consumption && home.consumption.nodes) || []).map((n) => ({
    date: ymd(new Date(n.from)), month: ym(new Date(n.from)), complete: new Date(n.to).getTime() <= now.getTime(),
    kwh: typeof n.consumption === "number" ? n.consumption : null,
    cost: typeof n.cost === "number" ? n.cost : null, currency: n.currency || null,
  }));
  const thisMonth = ym(now);
  const monthNodes = nodes.filter((n) => n.month === thisMonth);
  const sum = (list, key) => list.reduce((s, n) => s + (n[key] || 0), 0);
  const current = home.currentSubscription && home.currentSubscription.priceInfo && home.currentSubscription.priceInfo.current;
  return {
    home: { id: home.id, name: home.appNickname || (home.address && home.address.address1) || home.id, timeZone: tz },
    currentPrice: current ? { total: current.total, currency: current.currency, startsAt: current.startsAt } : null,
    days: nodes.filter((n) => n.complete).slice(-days).map(({ date, kwh, cost, currency }) => ({ date, kwh, cost, currency })),
    monthToDate: {
      month: thisMonth, kwh: sum(monthNodes, "kwh"), cost: sum(monthNodes, "cost"),
      currency: (monthNodes.find((n) => n.currency) || {}).currency || null,
      daysWithoutReadings: monthNodes.filter((n) => n.kwh === null).length,
    },
    note: "Missing readings are null and are never estimated.",
  };
}

const ok = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const fail = (message) => ({ content: [{ type: "text", text: message }], isError: true });

function createMcpServer(deps) {
  const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
  const { z } = require("zod");
  const readOnly = !!deps.readOnly;

  const server = new McpServer(
    { name: "family-hub-display", title: "Family Hub Display", version: "1.0.0" },
    { instructions: "Tools for the HomeDash family dashboard: read Home Assistant sensor values, Tibber electricity price and usage, the family chore system (kids, points, chores, rewards, grades, approvals), gallery photos and dashboard settings. Device control is not available here; use Home Assistant for that." + (readOnly ? " This server is read-only." : "") },
  );

  const wrap = (handler) => async (args) => {
    try { return ok(await handler(args || {})); }
    catch (err) { return fail(err && err.expose ? err.message : (err && err.message) || "The request failed."); }
  };
  const read = (name, title, description, inputSchema, handler) =>
    server.registerTool(name, { title, description, inputSchema, annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false } }, wrap(handler));
  const write = (name, title, description, inputSchema, handler, annotations = {}) => {
    if (readOnly) return;
    server.registerTool(name, { title, description, inputSchema, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, ...annotations } }, wrap(handler));
  };
  const destructive = { destructiveHint: true, idempotentHint: true };

  const route = async (method, path, params, body) => {
    const result = await deps.callRoute(method, path, { params: params || {}, body: body || {} });
    if (result.status >= 400) throw new Error((result.body && result.body.error) || "The request failed.");
    return result.body;
  };
  const chores = () => deps.readChores();
  const need = (list, id, label) => {
    const found = (list || []).find((x) => x.id === id);
    if (!found) throw new Error(`${label} not found: ${id}`);
    return found;
  };
  const defined = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
  const id = z.string().min(1).max(100);
  const limit = (max, def) => z.number().int().min(1).max(max).default(def);

  // ── Home Assistant (read-only) ──
  read("get_home_states", "Home states", "Read current Home Assistant entity states (sensors, lights, people, etc.). Read-only; filter to keep results small.", {
    domain: z.string().max(40).optional().describe("Entity domain such as sensor, light, person, climate."),
    search: z.string().max(100).optional().describe("Text to match in the entity ID or friendly name."),
    entity_ids: z.array(z.string().max(200)).max(100).optional().describe("Exact entity IDs to return."),
    include_attributes: z.boolean().default(false).describe("Include all attributes instead of just name and unit."),
    limit: limit(500, 50),
  }, ({ domain, search, entity_ids, include_attributes, limit: max }) => {
    const { connected, states } = deps.getHAStates();
    const q = search ? search.toLowerCase() : "";
    const matches = states.filter((s) => {
      if (!s || !s.entity_id) return false;
      if (domain && !s.entity_id.startsWith(`${domain}.`)) return false;
      if (entity_ids && !entity_ids.includes(s.entity_id)) return false;
      if (q && !s.entity_id.toLowerCase().includes(q) && !String((s.attributes || {}).friendly_name || "").toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      connected, total: matches.length,
      states: matches.slice(0, max).map((s) => {
        const a = s.attributes || {};
        const base = { entity_id: s.entity_id, state: s.state, name: a.friendly_name, unit: a.unit_of_measurement, last_changed: s.last_changed };
        if (!include_attributes) return base;
        const { access_token, entity_picture, ...rest } = a;
        return { ...base, attributes: redactConfig(rest) };
      }),
    };
  });

  // ── Tibber ──
  read("list_tibber_homes", "Tibber homes", "List the Tibber homes available to the configured Tibber account.", {}, async () => {
    const homes = await deps.getTibberHomes();
    return homes.map((h) => ({ id: h.id, name: h.appNickname || (h.address && h.address.address1) || h.id }));
  });
  read("get_tibber_energy", "Tibber energy", "Current electricity price, daily kWh and cost for the last 2-30 complete days, and month-to-date totals.", {
    home_id: z.string().regex(/^[a-zA-Z0-9-]{1,80}$/).optional().describe("Tibber home ID; defaults to the first home."),
    days: z.number().int().min(2).max(30).default(7),
  }, async ({ home_id, days }) => {
    const homes = await deps.getTibberHomes();
    const home = home_id ? homes.find((h) => h.id === home_id) : homes[0];
    if (!home) throw new Error("This Tibber home is unavailable to the configured token.");
    return summarizeTibberHome(home, days);
  });

  // ── Chores: read ──
  read("get_chores_overview", "Chores overview", "Kids with earned, spent and available points, current streak and badges, plus counts of items waiting for a parent.", {}, () => {
    const data = chores();
    const badgeMap = new Map((data.badges || []).map((b) => [b.id, b]));
    return {
      kids: (data.kids || []).map((k) => ({
        id: k.id, name: k.name, points: kidPoints(data, k.id), streakDays: kidStreak(data, k.id),
        badges: (data.kidBadges || []).filter((kb) => kb.kidId === k.id).map((kb) => ({ id: kb.badgeId, name: (badgeMap.get(kb.badgeId) || {}).name, earnedAt: kb.earnedAt })),
      })),
      waiting: {
        choreCompletions: (data.logs || []).filter((l) => !l.undoneAt && !l.approved && (((data.chores || []).find((c) => c.id === l.choreId) || {}).requireApproval)).length,
        submissions: (data.submissions || []).filter((s) => s.status === "pending").length,
        gradeSubmissions: (data.gradeSubmissions || []).filter((s) => s.status === "pending").length,
      },
      settings: data.settings || {},
    };
  });
  read("list_chores", "Chores", "List chores with points, schedule and who has completed each one today.", {
    include_paused: z.boolean().default(false),
  }, ({ include_paused }) => {
    const data = chores();
    const today = new Date().toDateString();
    return (data.chores || [])
      .filter((c) => !String(c.id).startsWith("grade_") && (include_paused || !c.paused))
      .map((c) => ({ ...c, completedTodayBy: (data.logs || []).filter((l) => l.choreId === c.id && !l.undoneAt && new Date(l.completedAt).toDateString() === today).map((l) => l.kidId) }));
  });
  read("get_chore_history", "Chore history", "Completed chores, newest first, optionally for one kid.", {
    kid_id: id.optional(), include_undone: z.boolean().default(false), limit: limit(500, 50),
  }, ({ kid_id, include_undone, limit: max }) => {
    const data = chores();
    const choreMap = new Map((data.chores || []).map((c) => [c.id, c]));
    const subMap = new Map((data.submissions || []).map((s) => [`submission_${s.id}`, s]));
    return (data.logs || [])
      .filter((l) => (!kid_id || l.kidId === kid_id) && (include_undone || !l.undoneAt))
      .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)))
      .slice(0, max)
      .map((l) => {
        const chore = choreMap.get(l.choreId);
        const base = (chore && chore.points != null ? chore.points : l.points) || 0;
        return { ...l, title: chore ? chore.title : (subMap.get(l.choreId) || {}).title, pointsEarned: base * (l.bonusMultiplier || 1) + (l.earlyBonusEarned || 0) };
      });
  });
  read("list_pending_approvals", "Waiting for approval", "Chore completions, kid submissions and grade submissions that are waiting for a parent decision.", {}, () => {
    const data = chores();
    const choreMap = new Map((data.chores || []).map((c) => [c.id, c]));
    return {
      choreCompletions: (data.logs || []).filter((l) => !l.undoneAt && !l.approved && (choreMap.get(l.choreId) || {}).requireApproval).map((l) => ({ ...l, title: choreMap.get(l.choreId).title })),
      submissions: (data.submissions || []).filter((s) => s.status === "pending"),
      gradeSubmissions: (data.gradeSubmissions || []).filter((s) => s.status === "pending"),
    };
  });
  read("list_rewards", "Rewards", "Rewards with their point cost, and the history of claimed rewards.", { claims_limit: limit(500, 50) }, ({ claims_limit }) => {
    const data = chores();
    return {
      rewards: data.rewards || [],
      claims: [...(data.rewardClaims || [])].sort((a, b) => String(b.claimedAt).localeCompare(String(a.claimedAt))).slice(0, claims_limit),
    };
  });
  read("list_grades", "School grades", "Recorded school grades, newest first, optionally for one kid.", { kid_id: id.optional(), limit: limit(500, 50) }, ({ kid_id, limit: max }) =>
    [...(chores().grades || [])].filter((g) => !kid_id || g.kidId === kid_id).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, max));

  // ── Dashboard + photos: read ──
  read("get_dashboard_settings", "Dashboard settings", "Read dashboard settings with all credentials removed. Without `sections` it lists the available sections; pass section names to read them.", {
    sections: z.array(z.string().max(100)).max(50).optional().describe("Top-level setting names to return, such as widgetOrder, tibberWidgets or mobileDashboard."),
  }, ({ sections }) => {
    const config = redactConfig(deps.readConfig());
    if (!sections) {
      return { sections: Object.entries(config).map(([name, v]) => ({ name, type: Array.isArray(v) ? "list" : typeof v, items: Array.isArray(v) ? v.length : undefined })) };
    }
    return Object.fromEntries(sections.filter((s) => s in config).map((s) => [s, config[s]]));
  });
  read("list_photos", "Gallery photos", "List the photos in the dashboard photo gallery.", { limit: limit(1000, 100) }, ({ limit: max }) => {
    const photos = deps.listPhotos();
    return { total: photos.length, photos: photos.slice(0, max) };
  });

  // ── Chores: change ──
  const kidFields = { name: z.string().min(1).max(60), avatar: z.string().max(500).optional().describe("Emoji or image path."), color: z.string().max(60).optional().describe("HSL color string.") };
  write("add_kid", "Add kid", "Add a kid to the chore system.", kidFields, (a) => route("post", "/api/chores/kids", {}, { avatar: "🙂", color: "200 80% 55%", ...defined(a) }));
  write("update_kid", "Update kid", "Change a kid's name, avatar or color.", { kid_id: id, name: kidFields.name.optional(), avatar: kidFields.avatar, color: kidFields.color },
    ({ kid_id, ...rest }) => route("put", "/api/chores/kids/:id", { id: kid_id }, defined(rest)), { idempotentHint: true });
  write("delete_kid", "Delete kid", "Remove a kid from the chore system. Their history stays in the log.", { kid_id: id }, ({ kid_id }) => {
    need(chores().kids, kid_id, "Kid");
    return route("delete", "/api/chores/kids/:id", { id: kid_id });
  }, destructive);

  const choreFields = {
    title: z.string().min(1).max(200), icon: z.string().max(20).optional(), points: z.number().int().min(0).max(1000).optional(),
    timeOfDay: z.enum(["morning", "afternoon", "evening", "anytime"]).optional(),
    recurrence: z.object({ type: z.enum(["once", "daily", "interval", "weekly"]), intervalDays: z.number().int().min(1).max(365).optional(), weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional() }).optional(),
    requirePhoto: z.boolean().optional(), requireApproval: z.boolean().optional(), paused: z.boolean().optional(),
    category: z.string().max(60).optional(), deadline: z.string().regex(/^\d{2}:\d{2}$/).optional().describe("HH:MM"), earlyBonus: z.number().int().min(0).max(1000).optional(),
    rotationKids: z.array(id).max(50).optional(), perKid: z.boolean().optional(), completionNote: z.string().max(500).optional(),
  };
  write("add_chore", "Add chore", "Create a chore. Kids are notified if that setting is on.", choreFields, (a) =>
    route("post", "/api/chores/chores", {}, { icon: "🧹", points: 5, difficulty: 1, timeOfDay: "anytime", recurrence: { type: "daily" }, requirePhoto: false, requireApproval: false, paused: false, ...defined(a) }));
  write("update_chore", "Update chore", "Change an existing chore; only the fields you send are changed.", { chore_id: id, ...choreFields, title: choreFields.title.optional() },
    ({ chore_id, ...rest }) => route("put", "/api/chores/chores/:id", { id: chore_id }, defined(rest)), { idempotentHint: true });
  write("delete_chore", "Delete chore", "Delete a chore.", { chore_id: id }, ({ chore_id }) => {
    need(chores().chores, chore_id, "Chore");
    return route("delete", "/api/chores/chores/:id", { id: chore_id });
  }, destructive);

  write("complete_chore", "Complete chore", "Mark a chore as done by a kid. Streak and early bonuses and badges apply as in the app.", { chore_id: id, kid_id: id }, ({ chore_id, kid_id }) => {
    const data = chores();
    need(data.chores, chore_id, "Chore"); need(data.kids, kid_id, "Kid");
    return route("post", "/api/chores/logs", {}, { choreId: chore_id, kidId: kid_id });
  });
  write("undo_chore_completion", "Undo completion", "Undo a chore completion so its points no longer count.", { log_id: id }, ({ log_id }) => route("put", "/api/chores/logs/:id/undo", { id: log_id }), { idempotentHint: true });
  write("approve_chore_completion", "Approve completion", "Approve a completed chore that requires parent approval.", { log_id: id }, ({ log_id }) => route("put", "/api/chores/logs/:id/approve", { id: log_id }), { idempotentHint: true });

  const pendingOnly = (item, label) => { if (item.status !== "pending") throw new Error(`${label} was already ${item.status}.`); };
  write("review_submission", "Review submission", "Approve (with points) or reject a chore a kid submitted themselves.", {
    submission_id: id, decision: z.enum(["approve", "reject"]),
    points: z.number().int().min(1).max(1000).optional().describe("Points to award on approval; defaults to what the kid suggested."),
    reason: z.string().max(300).optional().describe("Shown to the kid on rejection."),
  }, ({ submission_id, decision, points, reason }) => {
    pendingOnly(need(chores().submissions, submission_id, "Submission"), "Submission");
    return decision === "approve"
      ? route("put", "/api/chores/submissions/:id/approve", { id: submission_id }, defined({ points }))
      : route("put", "/api/chores/submissions/:id/reject", { id: submission_id }, defined({ reason }));
  });
  write("review_grade_submission", "Review grade submission", "Approve (with points) or reject a school grade a kid submitted.", {
    submission_id: id, decision: z.enum(["approve", "reject"]),
    points_awarded: z.number().int().min(0).max(1000).optional(), reason: z.string().max(300).optional(),
  }, ({ submission_id, decision, points_awarded, reason }) => {
    pendingOnly(need(chores().gradeSubmissions, submission_id, "Grade submission"), "Grade submission");
    return decision === "approve"
      ? route("put", "/api/chores/grade-submissions/:id/approve", { id: submission_id }, { pointsAwarded: points_awarded || 0 })
      : route("put", "/api/chores/grade-submissions/:id/reject", { id: submission_id }, defined({ reason }));
  });

  write("add_grade", "Add grade", "Record a school grade for a kid, optionally awarding points.", {
    kid_id: id, type: z.enum(["exam", "term"]).default("exam"), subject: z.string().min(1).max(100), grade: z.string().min(1).max(20),
    term: z.string().max(50).optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), points_awarded: z.number().int().min(0).max(1000).default(0),
  }, ({ kid_id, points_awarded, ...rest }) => {
    need(chores().kids, kid_id, "Kid");
    return route("post", "/api/chores/grades", {}, { kidId: kid_id, pointsAwarded: points_awarded, ...defined(rest) });
  });
  write("delete_grade", "Delete grade", "Delete a recorded grade and the points it awarded.", { grade_id: id }, ({ grade_id }) => {
    need(chores().grades, grade_id, "Grade");
    return route("delete", "/api/chores/grades/:id", { id: grade_id });
  }, destructive);

  const rewardFields = { title: z.string().min(1).max(200), icon: z.string().max(20).optional(), pointsCost: z.number().int().min(0).max(100000) };
  write("add_reward", "Add reward", "Create a reward kids can claim with points.", rewardFields, (a) => route("post", "/api/chores/rewards", {}, { icon: "🎁", ...defined(a) }));
  write("update_reward", "Update reward", "Change a reward's title, icon or cost.", { reward_id: id, title: rewardFields.title.optional(), icon: rewardFields.icon, pointsCost: rewardFields.pointsCost.optional() },
    ({ reward_id, ...rest }) => route("put", "/api/chores/rewards/:id", { id: reward_id }, defined(rest)), { idempotentHint: true });
  write("delete_reward", "Delete reward", "Delete a reward.", { reward_id: id }, ({ reward_id }) => {
    need(chores().rewards, reward_id, "Reward");
    return route("delete", "/api/chores/rewards/:id", { id: reward_id });
  }, destructive);
  write("claim_reward", "Claim reward", "Claim a reward for a kid, spending their points. Fails if they do not have enough.", { reward_id: id, kid_id: id }, ({ reward_id, kid_id }) => {
    need(chores().kids, kid_id, "Kid");
    return route("post", "/api/chores/rewards/claim", {}, { rewardId: reward_id, kidId: kid_id });
  });

  write("update_chore_settings", "Update chore settings", "Change chore system settings such as streak bonuses, categories or grade scale; only the fields you send are changed.", {
    settings: z.record(z.string(), z.unknown()),
  }, ({ settings }) => route("put", "/api/chores/settings", {}, settings), { idempotentHint: true });

  // ── Dashboard settings + notifications: change ──
  write("update_dashboard_settings", "Update dashboard settings", "Replace whole top-level sections of the dashboard settings (read them first with get_dashboard_settings). A backup is made before saving. The Home Assistant connection cannot be changed here.", {
    sections: z.record(z.string(), z.unknown()).describe("Map of section name to its complete new value."),
  }, ({ sections }) => {
    const names = Object.keys(sections);
    if (names.length === 0) throw new Error("Send at least one section to change.");
    const blocked = names.filter((n) => n === "haUrl" || SECRET_KEY.test(n));
    if (blocked.length) throw new Error(`These settings can only be changed in the dashboard itself: ${blocked.join(", ")}`);
    const current = deps.readConfig();
    if (!current || typeof current !== "object" || Array.isArray(current)) throw new Error("Stored settings could not be read.");
    const next = { ...current };
    for (const name of names) next[name] = restoreRedacted(sections[name], current[name]);
    deps.writeConfig(next);
    return { updated: names };
  }, { idempotentHint: true });

  write("send_test_notification", "Send test notification", "Send a test push notification to subscribed parent or kid devices.", { role: z.enum(["parent", "kid"]).default("parent") },
    ({ role }) => route("post", "/api/push/test", {}, { role }));

  return server;
}

/** Express handler for POST /mcp (stateless Streamable HTTP). */
function createMcpHandler(getDeps, env) {
  return async (req, res) => {
    const status = authorizeMcp(req.headers.authorization, env);
    if (status === 404) return res.status(404).json({ error: "Agent access is off. Set MCP_API_TOKEN (at least 16 characters) on the container to enable it." });
    if (status === 401) return res.status(401).set("WWW-Authenticate", "Bearer").json({ error: "Invalid or missing access key." });
    res.set("Cache-Control", "no-store");
    if (req.method !== "POST") return res.status(405).set("Allow", "POST").json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
    try {
      const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
      const server = createMcpServer({ ...getDeps(), readOnly: isReadOnly(env) });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => { transport.close().catch(() => {}); server.close().catch(() => {}); });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("[MCP] Request failed:", err && err.message);
      if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error." }, id: null });
    }
  };
}

module.exports = { authorizeMcp, isReadOnly, redactConfig, restoreRedacted, kidPoints, kidStreak, summarizeTibberHome, createMcpServer, createMcpHandler, REDACTED };
