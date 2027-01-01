const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const webpush = require("web-push");
const http = require("http");
const WebSocket = require("ws");
const { createMcpHandler, kidPoints } = require("./mcp-server.cjs");
const { createAccess } = require("./access.cjs");

const app = express();
const PORT = 80;
const CONFIG_PATH = "/data/config.json";
const CONFIG_BACKUP_DIR = "/data/config-backups";
const MAX_CONFIG_BACKUPS = 3;
const CHORES_PATH = "/data/chores.json";
const PHOTOS_DIR = "/data/photos";
const THUMBS_DIR = "/data/photos/thumbs";
const PUSH_SUBS_PATH = "/data/push-subscriptions.json";
const VAPID_PATH = "/data/vapid-keys.json";

// Ensure directories exist
[path.dirname(CONFIG_PATH), PHOTOS_DIR, THUMBS_DIR, CONFIG_BACKUP_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// ── Config backup helpers ──
function createConfigBackup() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return;
    const content = fs.readFileSync(CONFIG_PATH, "utf-8");
    // Don't backup empty/invalid configs
    const parsed = JSON.parse(content);
    if (!parsed || Object.keys(parsed).length === 0) return;

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupPath = path.join(CONFIG_BACKUP_DIR, `config-${timestamp}.json`);
    fs.writeFileSync(backupPath, content);

    // Prune old backups, keep only MAX_CONFIG_BACKUPS
    const backups = fs.readdirSync(CONFIG_BACKUP_DIR)
      .filter(f => f.startsWith("config-") && f.endsWith(".json"))
      .sort()
      .reverse();
    for (let i = MAX_CONFIG_BACKUPS; i < backups.length; i++) {
      fs.unlinkSync(path.join(CONFIG_BACKUP_DIR, backups[i]));
    }
  } catch (err) {
    console.error("Failed to create config backup:", err);
  }
}

function listConfigBackups() {
  try {
    return fs.readdirSync(CONFIG_BACKUP_DIR)
      .filter(f => f.startsWith("config-") && f.endsWith(".json"))
      .sort()
      .reverse()
      .map(f => {
        const stats = fs.statSync(path.join(CONFIG_BACKUP_DIR, f));
        // Parse timestamp from filename: config-2026-03-01T21-32-24-006Z.json
        const tsMatch = f.match(/^config-(.+)\.json$/);
        const ts = tsMatch ? tsMatch[1].replace(/-/g, (m, i) => i <= 15 ? (i === 10 ? "T" : [4,7].includes(i) ? "-" : [13,16].includes(i) ? ":" : m) : m) : "";
        return { filename: f, size: stats.size, createdAt: stats.birthtimeMs || stats.ctimeMs };
      });
  } catch { return []; }
}

// Ensure config file exists
if (!fs.existsSync(CONFIG_PATH)) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify({}));
}

// Ensure chores file exists
const DEFAULT_BADGES = [
  { id: "first-chore", name: "First Chore!", icon: "⭐", description: "Completed your first chore", condition: { type: "total_chores", value: 1 } },
  { id: "ten-chores", name: "Getting Started", icon: "🔥", description: "Completed 10 chores", condition: { type: "total_chores", value: 10 } },
  { id: "fifty-chores", name: "Chore Champion", icon: "🏆", description: "Completed 50 chores", condition: { type: "total_chores", value: 50 } },
  { id: "hundred-chores", name: "Chore Legend", icon: "👑", description: "Completed 100 chores", condition: { type: "total_chores", value: 100 } },
  { id: "streak-3", name: "3-Day Streak", icon: "🔥", description: "Did chores 3 days in a row", condition: { type: "streak_days", value: 3 } },
  { id: "streak-7", name: "Weekly Warrior", icon: "💪", description: "Did chores 7 days in a row", condition: { type: "streak_days", value: 7 } },
  { id: "streak-30", name: "Monthly Master", icon: "🌟", description: "Did chores 30 days in a row", condition: { type: "streak_days", value: 30 } },
  { id: "points-100", name: "100 Points!", icon: "💯", description: "Earned 100 points total", condition: { type: "total_points", value: 100 } },
  { id: "points-500", name: "Point Pro", icon: "🎯", description: "Earned 500 points total", condition: { type: "total_points", value: 500 } },
];

const EMPTY_CHORES = { kids: [], chores: [], logs: [], badges: DEFAULT_BADGES, kidBadges: [], rewards: [], rewardClaims: [] };

if (!fs.existsSync(CHORES_PATH)) {
  fs.writeFileSync(CHORES_PATH, JSON.stringify(EMPTY_CHORES, null, 2));
}

function readChores() {
  try { return JSON.parse(fs.readFileSync(CHORES_PATH, "utf-8")); }
  catch { return { ...EMPTY_CHORES }; }
}

function writeChores(data) {
  fs.writeFileSync(CHORES_PATH, JSON.stringify(data, null, 2));
}

function uid() { return crypto.randomBytes(8).toString("hex"); }

// ── Web Push setup ──
function getVapidKeys() {
  if (fs.existsSync(VAPID_PATH)) {
    try { return JSON.parse(fs.readFileSync(VAPID_PATH, "utf-8")); } catch {}
  }
  const keys = webpush.generateVAPIDKeys();
  const vapid = { publicKey: keys.publicKey, privateKey: keys.privateKey };
  fs.writeFileSync(VAPID_PATH, JSON.stringify(vapid, null, 2));
  console.log("Generated new VAPID keys");
  return vapid;
}

const vapidKeys = getVapidKeys();
webpush.setVapidDetails("mailto:homedash@homedash.lundg.se", vapidKeys.publicKey, vapidKeys.privateKey);

function readPushSubs() {
  try { return JSON.parse(fs.readFileSync(PUSH_SUBS_PATH, "utf-8")); }
  catch { return []; }
}

function writePushSubs(subs) {
  fs.writeFileSync(PUSH_SUBS_PATH, JSON.stringify(subs, null, 2));
}

// Send push to all subscribers matching a role (and optionally kidId)
async function sendPush(targetRole, payload, targetKidId) {
  const subs = readPushSubs();
  console.log(`[PUSH] Sending to role="${targetRole}"${targetKidId ? ` kidId="${targetKidId}"` : ""}, total subs: ${subs.length}`);
  const targets = subs.filter((s) => {
    if (s.role !== targetRole) return false;
    if (targetKidId && s.kidId && s.kidId !== targetKidId) return false;
    return true;
  });
  console.log(`[PUSH] Matched ${targets.length} subscriber(s) for payload: ${payload.title}`);
  if (targets.length === 0) {
    console.log("[PUSH] No matching subscribers found!");
    return;
  }
  const expired = [];
  for (const sub of targets) {
    try {
      console.log(`[PUSH] Sending to endpoint: ${sub.subscription.endpoint.slice(0, 60)}...`);
      await webpush.sendNotification(sub.subscription, JSON.stringify(payload));
      console.log(`[PUSH] ✅ Sent successfully`);
    } catch (err) {
      if (err.statusCode === 410 || err.statusCode === 404) {
        expired.push(sub.subscription.endpoint);
      }
      console.error(`[PUSH] ❌ Failed:`, err.statusCode || err.message, err.body || "");
    }
  }
  // Clean up expired subscriptions
  if (expired.length > 0) {
    console.log(`[PUSH] Cleaning up ${expired.length} expired subscription(s)`);
    const remaining = subs.filter((s) => !expired.includes(s.subscription.endpoint));
    writePushSubs(remaining);
  }
}

// JSON body parsing
app.use(express.json({ limit: "50mb" }));

// ── Access protection (on when HOMEDASH_OWNER_PASSWORD is set): every /api request is checked here ──
const access = createAccess({
  filePath: "/data/access.json",
  kidExists: (kidId) => (readChores().kids || []).some((k) => k.id === kidId),
});
app.use(access.guard);
access.mount(app);
if (access.status().misconfigured) console.warn("[ACCESS] HOMEDASH_OWNER_PASSWORD must be at least 12 characters; nobody can sign in until it is.");
else console.log(`[ACCESS] Access protection is ${access.status().enabled ? "on" : "off (set HOMEDASH_OWNER_PASSWORD to turn it on)"}`);

// ── Tibber API (server-only personal token; callers are checked by the access guard) ──
const tibberCache = new Map();
const tibberPending = new Map();
function authorizeTibber(req, res) {
  if (!process.env.TIBBER_API_TOKEN) {
    res.status(503).json({ error: "Add TIBBER_API_TOKEN as a private Unraid container variable and restart HomeDash." });
    return false;
  }
  res.set("Cache-Control", "no-store");
  return true;
}

async function queryTibber(query, variables, cacheKey) {
  const cached = tibberCache.get(cacheKey);
  if (cached && Date.now() - cached.time < 5 * 60_000) return cached.data;
  if (tibberPending.has(cacheKey)) return tibberPending.get(cacheKey);
  const pending = (async () => {
    const response = await fetch("https://api.tibber.com/v1-beta/gql", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.TIBBER_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const message = response.status === 401 || response.status === 403 ? "Tibber rejected the token. Check its validity and home/consumption access scopes." : response.status === 429 ? "Tibber rate limit reached. Try again later." : "Tibber is temporarily unavailable.";
      throw new Error(message);
    }
    const body = await response.json();
    if (body.errors?.length || !body.data?.viewer) throw new Error("Tibber could not return this data. Check your token scopes, home ID and active subscription.");
    if (tibberCache.size >= 100) tibberCache.delete(tibberCache.keys().next().value);
    tibberCache.set(cacheKey, { time: Date.now(), data: body.data.viewer });
    return body.data.viewer;
  })();
  tibberPending.set(cacheKey, pending);
  try { return await pending; } finally { tibberPending.delete(cacheKey); }
}

app.get("/api/tibber/homes", async (req, res) => {
  if (!authorizeTibber(req, res)) return;
  try {
    const viewer = await queryTibber("query { viewer { homes { id appNickname address { address1 } } } }", {}, "homes");
    res.json((viewer.homes || []).map((home) => ({ id: home.id, name: home.appNickname || home.address?.address1 || home.id })));
  } catch (err) { res.status(502).json({ error: err.name === "TimeoutError" ? "Tibber took too long to respond. Try again." : err.message }); }
});

app.get("/api/tibber/homes/:homeId/data", async (req, res) => {
  if (!authorizeTibber(req, res)) return;
  const homeId = req.params.homeId;
  const days = Number(req.query.days ?? 7);
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(homeId) || !Number.isInteger(days) || days < 2 || days > 30) {
    return res.status(400).json({ error: "Choose a valid Tibber home ID and between 2 and 30 days." });
  }
  try {
    const home = (await fetchTibberHomeData()).find((h) => h.id === homeId);
    if (!home) return res.status(404).json({ error: "This Tibber home is unavailable to your token." });
    res.json(home);
  } catch (err) { res.status(502).json({ error: err.name === "TimeoutError" ? "Tibber took too long to respond. Try again." : err.message }); }
});

async function fetchTibberHomeData() {
  const viewer = await queryTibber(`query HomeDashEnergy($last: Int!) {
      viewer { homes {
        id appNickname timeZone address { address1 }
        currentSubscription { priceInfo(resolution: QUARTER_HOURLY) { current { total currency startsAt } } }
        consumption(resolution: DAILY, last: $last) { nodes { from to consumption consumptionUnit cost currency } }
      } }
    }`, { last: 32 }, "data:month-and-history");
  return viewer.homes || [];
}

// ── Tibber Overview: prices, hourly/daily/monthly usage, optional production ──
const TIBBER_HOME_ID = /^[a-zA-Z0-9-]{1,80}$/;
const TIBBER_PRICE_FIELDS = "total energy tax startsAt currency level";
const TIBBER_USAGE_FIELDS = "nodes { from to consumption cost currency }";
const TIBBER_PRODUCTION_FIELDS = "nodes { from to production profit currency }";
function tibberError(err) {
  return { error: err.name === "TimeoutError" ? "Tibber took too long to respond. Try again." : err.message };
}

app.get("/api/tibber/homes/:homeId/overview", async (req, res) => {
  if (!authorizeTibber(req, res)) return;
  const homeId = req.params.homeId;
  if (!TIBBER_HOME_ID.test(homeId)) return res.status(400).json({ error: "Choose a valid Tibber home ID." });
  try {
    const viewer = await queryTibber(`query HomeDashOverview($id: ID!) {
      viewer { home(id: $id) {
        id appNickname timeZone mainFuseSize address { address1 }
        features { realTimeConsumptionEnabled }
        meteringPointData { gridCompany priceAreaCode estimatedAnnualConsumption }
        currentSubscription { priceInfo(resolution: QUARTER_HOURLY) { current { ${TIBBER_PRICE_FIELDS} } today { ${TIBBER_PRICE_FIELDS} } tomorrow { ${TIBBER_PRICE_FIELDS} } } }
        hourly: consumption(resolution: HOURLY, last: 48) { ${TIBBER_USAGE_FIELDS} }
        daily: consumption(resolution: DAILY, last: 62) { ${TIBBER_USAGE_FIELDS} }
        monthly: consumption(resolution: MONTHLY, last: 13) { ${TIBBER_USAGE_FIELDS} }
      } }
    }`, { id: homeId }, `overview:${homeId}`);
    if (!viewer.home) return res.status(404).json({ error: "This Tibber home is unavailable to your token." });
    const home = { ...viewer.home };
    if (req.query.production === "1") {
      // Asked separately: a home whose meter reports no production must not fail prices and usage.
      try {
        const production = await queryTibber(`query HomeDashProduction($id: ID!) {
          viewer { home(id: $id) {
            productionDaily: production(resolution: DAILY, last: 62) { ${TIBBER_PRODUCTION_FIELDS} }
            productionMonthly: production(resolution: MONTHLY, last: 13) { ${TIBBER_PRODUCTION_FIELDS} }
          } }
        }`, { id: homeId }, `production:${homeId}`);
        home.productionDaily = production.home?.productionDaily || null;
        home.productionMonthly = production.home?.productionMonthly || null;
      } catch { home.productionDaily = null; home.productionMonthly = null; }
    }
    res.json(home);
  } catch (err) { res.status(502).json(tibberError(err)); }
});

// ── Tibber live readings (Pulse/Watty) ──
// One upstream subscription per home, opened by the first poll and closed a minute after the last one.
// Reconnects only happen on a poll, after a growing delay, as Tibber's API terms require.
const tibberLive = new Map();
const TIBBER_LIVE_FIELDS = "timestamp power accumulatedConsumption accumulatedCost accumulatedProduction accumulatedReward accumulatedConsumptionLastHour currency minPower averagePower maxPower powerProduction voltagePhase1 voltagePhase2 voltagePhase3 currentL1 currentL2 currentL3 signalStrength";
function closeTibberLive(state, retry) {
  state.connected = false;
  const socket = state.socket;
  state.socket = null;
  if (socket) { try { socket.terminate(); } catch { /* already closed */ } }
  if (retry) {
    state.attempts += 1;
    state.retryAt = Date.now() + Math.min(5 * 60_000, 5000 * 2 ** state.attempts) + Math.floor(Math.random() * 3000);
  }
}
async function connectTibberLive(homeId, state) {
  state.connecting = true;
  try {
    const viewer = await queryTibber("query HomeDashLive($id: ID!) { viewer { websocketSubscriptionUrl home(id: $id) { features { realTimeConsumptionEnabled } } } }", { id: homeId }, `live-info:${homeId}`);
    state.available = !!viewer.home?.features?.realTimeConsumptionEnabled && /^wss:\/\//.test(viewer.websocketSubscriptionUrl || "");
    if (!state.available) { state.retryAt = Date.now() + 5 * 60_000; return; }
    const socket = new WebSocket(viewer.websocketSubscriptionUrl, "graphql-transport-ws", { headers: { "User-Agent": "HomeDash/1.0" }, handshakeTimeout: 15000 });
    state.socket = socket;
    const send = (message) => { if (state.socket === socket && socket.readyState === 1) socket.send(JSON.stringify(message)); };
    socket.on("open", () => send({ type: "connection_init", payload: { token: process.env.TIBBER_API_TOKEN } }));
    socket.on("message", (raw) => {
      let message;
      try { message = JSON.parse(String(raw)); } catch { return; }
      if (message.type === "connection_ack") {
        send({ id: "live", type: "subscribe", payload: { query: `subscription { liveMeasurement(homeId: "${homeId}") { ${TIBBER_LIVE_FIELDS} } }` } });
      } else if (message.type === "ping") {
        send({ type: "pong" });
      } else if (message.type === "next" && message.payload?.data?.liveMeasurement) {
        state.reading = message.payload.data.liveMeasurement;
        state.receivedAt = Date.now();
        state.connected = true;
        state.attempts = 0;
      } else if (message.type === "error" || message.type === "complete") {
        if (state.socket === socket) closeTibberLive(state, true);
      }
    });
    socket.on("error", () => { if (state.socket === socket) closeTibberLive(state, true); });
    socket.on("close", () => { if (state.socket === socket) closeTibberLive(state, true); });
  } catch {
    closeTibberLive(state, true);
  } finally { state.connecting = false; }
}
function pollTibberLive(homeId) {
  let state = tibberLive.get(homeId);
  if (!state) {
    if (tibberLive.size >= 5) return null;
    state = { socket: null, connecting: false, connected: false, available: null, reading: null, receivedAt: 0, attempts: 0, retryAt: 0, lastPoll: 0 };
    state.idle = setInterval(() => {
      if (Date.now() - state.lastPoll < 60_000) return;
      clearInterval(state.idle);
      closeTibberLive(state, false);
      tibberLive.delete(homeId);
    }, 15_000);
    if (state.idle.unref) state.idle.unref();
    tibberLive.set(homeId, state);
  }
  state.lastPoll = Date.now();
  if (!state.socket && !state.connecting && Date.now() >= state.retryAt) connectTibberLive(homeId, state);
  return state;
}

app.get("/api/tibber/homes/:homeId/live", (req, res) => {
  if (!authorizeTibber(req, res)) return;
  const homeId = req.params.homeId;
  if (!TIBBER_HOME_ID.test(homeId)) return res.status(400).json({ error: "Choose a valid Tibber home ID." });
  const state = pollTibberLive(homeId);
  if (!state) return res.status(429).json({ error: "Too many Tibber homes are being watched live. Try again in a minute." });
  // A reading older than two minutes is no longer "live": report none rather than a stale value.
  const fresh = state.reading && Date.now() - state.receivedAt < 120_000;
  res.json({ available: state.available, connected: state.connected && !!fresh, reading: fresh ? state.reading : null });
});

// --- Config API ---
// The saved Home Assistant token stays in the container: browsers only learn whether one is configured.
function publicConfig(config) {
  return { ...config, haToken: "", haTokenConfigured: !!config.haToken };
}
function readStoredConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8")) || {}; } catch { return {}; }
}

app.get("/api/config", (_req, res) => {
  res.set("Cache-Control", "no-store").json(publicConfig(readStoredConfig()));
});

app.put("/api/config", (req, res) => {
  try {
    const stored = readStoredConfig();
    const { haTokenConfigured, ...next } = req.body || {};
    // An empty token means "keep the saved one"; only a newly typed token replaces it
    if (!next.haToken) next.haToken = stored.haToken || "";
    createConfigBackup();
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2));
    res.json(publicConfig(next));
  } catch (err) {
    res.status(500).json({ error: "Failed to save config" });
  }
});

// Parents adjust chore reminders without access to the rest of the dashboard settings
app.put("/api/config/chore-reminders", (req, res) => {
  try {
    const stored = readStoredConfig();
    const body = req.body || {};
    const hour = (value, fallback) => (Number.isInteger(value) && value >= 0 && value <= 23 ? value : fallback);
    const current = stored.choreReminderConfig || {};
    const next = {
      ...current,
      enabled: !!body.enabled,
      weekdayHour: hour(body.weekdayHour, current.weekdayHour ?? 16),
      weekendHour: hour(body.weekendHour, current.weekendHour ?? 10),
      streakReminderHour: hour(body.streakReminderHour, current.streakReminderHour ?? 18),
      streakReminderEnabled: !!body.streakReminderEnabled,
      maxChoresInNotification: Math.max(1, Math.min(10, Number(body.maxChoresInNotification) || 3)),
      timezone: typeof body.timezone === "string" ? body.timezone.slice(0, 64) : current.timezone,
    };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify({ ...stored, choreReminderConfig: next }, null, 2));
    res.json(next);
  } catch (err) {
    res.status(500).json({ error: "Failed to save reminder settings" });
  }
});

// --- Config Backups API ---
app.get("/api/config/backups", (_req, res) => {
  res.json(listConfigBackups());
});

app.post("/api/config/backups/restore/:filename", (req, res) => {
  const filename = req.params.filename;
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return res.status(400).json({ error: "Invalid filename" });
  }
  const backupPath = path.join(CONFIG_BACKUP_DIR, filename);
  if (!fs.existsSync(backupPath)) {
    return res.status(404).json({ error: "Backup not found" });
  }
  try {
    // Backup current before restoring
    createConfigBackup();
    const content = fs.readFileSync(backupPath, "utf-8");
    // Validate JSON
    JSON.parse(content);
    fs.writeFileSync(CONFIG_PATH, content);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to restore backup" });
  }
});

// --- Photos API ---

// List all photos
function listGalleryPhotos() {
  const files = fs.readdirSync(PHOTOS_DIR).filter((f) => {
    const ext = path.extname(f).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg"].includes(ext)) return false;
    // Exclude chore proof photos and wallpapers from the gallery widget
    if (f.startsWith("chore_")) return false;
    if (f.startsWith("wallpaper_")) return false;
    return true;
  });
  return files.map((f) => {
    const stats = fs.statSync(path.join(PHOTOS_DIR, f));
    return {
      filename: f,
      url: `/api/photos/file/${encodeURIComponent(f)}`,
      thumbUrl: `/api/photos/thumb/${encodeURIComponent(f)}`,
      sizeBytes: stats.size,
      createdAt: stats.birthtimeMs || stats.ctimeMs,
    };
  });
}

app.get("/api/photos", (_req, res) => {
  try {
    res.json(listGalleryPhotos());
  } catch (err) {
    res.status(500).json({ error: "Failed to list photos" });
  }
});

// Serve full-size photo
app.get("/api/photos/file/:filename", (req, res) => {
  const filename = req.params.filename;
  // Sanitize: prevent directory traversal
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return res.status(400).json({ error: "Invalid filename" });
  }
  const filePath = path.join(PHOTOS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Photo not found" });
  }
  res.sendFile(filePath);
});

// Serve thumbnail (same as full file for now — can add sharp later for real thumbnails)
app.get("/api/photos/thumb/:filename", (req, res) => {
  const filename = req.params.filename;
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return res.status(400).json({ error: "Invalid filename" });
  }
  const filePath = path.join(PHOTOS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Photo not found" });
  }
  // Serve full file as thumbnail; add sharp-based resizing if needed
  res.sendFile(filePath);
});

// Upload photos (raw binary with multipart/form-data)
// Using a simple approach: read raw body chunks for each file
app.post("/api/photos/upload", (req, res) => {
  const contentType = req.headers["content-type"] || "";

  // Handle multipart manually or use a simple approach
  // We'll accept base64 JSON uploads for simplicity (converted client-side)
  // The client sends { files: [{ name: string, data: string (base64) }] }
  if (contentType.includes("application/json")) {
    try {
      const { files } = req.body;
      if (!Array.isArray(files) || files.length === 0) {
        return res.status(400).json({ error: "No files provided" });
      }
      if (files.length > 20) {
        return res.status(400).json({ error: "Maximum 20 files per upload" });
      }

      const uploaded = [];
      for (const file of files) {
        if (!file.name || !file.data) continue;

        // Validate extension
        const ext = path.extname(file.name).toLowerCase();
        if (![".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg"].includes(ext)) {
          continue;
        }

        // Validate base64 size (rough: base64 is ~4/3 of binary, limit ~20MB per file)
        if (file.data.length > 28_000_000) continue;

        // Generate unique filename
        const id = crypto.randomBytes(8).toString("hex");
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const filename = `${id}_${safeName}`;
        const filePath = path.join(PHOTOS_DIR, filename);

        // Strip data URL prefix if present
        const base64Data = file.data.replace(/^data:image\/\w+;base64,/, "");
        fs.writeFileSync(filePath, Buffer.from(base64Data, "base64"));

        uploaded.push({
          filename,
          url: `/api/photos/file/${encodeURIComponent(filename)}`,
          thumbUrl: `/api/photos/thumb/${encodeURIComponent(filename)}`,
        });
      }

      res.json({ uploaded });
    } catch (err) {
      res.status(500).json({ error: "Upload failed" });
    }
  } else {
    res.status(400).json({ error: "Content-Type must be application/json" });
  }
});

// Delete a photo
app.delete("/api/photos/:filename", (req, res) => {
  const filename = req.params.filename;
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return res.status(400).json({ error: "Invalid filename" });
  }
  const filePath = path.join(PHOTOS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Photo not found" });
  }
  try {
    fs.unlinkSync(filePath);
    // Also remove thumb if exists
    const thumbPath = path.join(THUMBS_DIR, filename);
    if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete photo" });
  }
});

// --- RSS Proxy ---
app.get("/api/rss", async (req, res) => {
  const feedUrl = req.query.url;
  if (!feedUrl) return res.status(400).json({ error: "Missing url parameter" });
  try {
    const response = await fetch(feedUrl, {
      headers: { "User-Agent": "HomeDash/1.0" },
    });
    if (!response.ok) return res.status(response.status).json({ error: `Upstream ${response.status}` });
    const text = await response.text();
    res.set("Content-Type", "application/xml; charset=utf-8");
    res.send(text);
  } catch (err) {
    res.status(502).json({ error: "Failed to fetch feed" });
  }
});

// ── Shared routes: the web app and MCP agent tools run the same handlers ──
const sharedRoutes = new Map();
function route(method, routePath, handler) {
  sharedRoutes.set(`${method} ${routePath}`, handler);
  app[method](routePath, handler);
}
function callRoute(method, routePath, { params = {}, body = {} } = {}) {
  const handler = sharedRoutes.get(`${method} ${routePath}`);
  if (!handler) return Promise.resolve({ status: 404, body: { error: "Unknown action" } });
  return new Promise((resolve, reject) => {
    let status = 200;
    const res = { status(code) { status = code; return res; }, json(payload) { resolve({ status, body: payload }); return res; }, set() { return res; } };
    try { Promise.resolve(handler({ params, body, query: {}, headers: {} }, res)).catch(reject); } catch (err) { reject(err); }
  });
}

// --- Chores API ---

// Get all chores data
route("get", "/api/chores", (_req, res) => {
  res.json(readChores());
});

// --- Kids CRUD ---
route("post", "/api/chores/kids", (req, res) => {
  const data = readChores();
  const kid = { id: uid(), ...req.body };
  data.kids.push(kid);
  writeChores(data);
  res.json(kid);
});

route("put", "/api/chores/kids/:id", (req, res) => {
  const data = readChores();
  const idx = data.kids.findIndex((k) => k.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Kid not found" });
  data.kids[idx] = { ...data.kids[idx], ...req.body };
  writeChores(data);
  res.json(data.kids[idx]);
});

route("delete", "/api/chores/kids/:id", (req, res) => {
  const data = readChores();
  data.kids = data.kids.filter((k) => k.id !== req.params.id);
  writeChores(data);
  res.json({ success: true });
});

// --- Chores CRUD ---
route("post", "/api/chores/chores", (req, res) => {
  const data = readChores();
  const chore = { id: uid(), createdAt: new Date().toISOString(), ...req.body };
  data.chores.push(chore);
  writeChores(data);

  // Notify kids about new chore if enabled
  const settings = data.settings || {};
  if (settings.notifyKidOnNewChore !== false) {
    sendPush("kid", {
      title: "📋 New Chore Added!",
      body: `${chore.icon || "🧹"} ${chore.title} (${chore.points || 0}pts)`,
      url: "/kids",
      tag: `new-chore-${chore.id}`,
    });
  }

  res.json(chore);
});

route("put", "/api/chores/chores/:id", (req, res) => {
  const data = readChores();
  const idx = data.chores.findIndex((c) => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Chore not found" });
  data.chores[idx] = { ...data.chores[idx], ...req.body };
  writeChores(data);
  res.json(data.chores[idx]);
});

route("delete", "/api/chores/chores/:id", (req, res) => {
  const data = readChores();
  data.chores = data.chores.filter((c) => c.id !== req.params.id);
  writeChores(data);
  res.json({ success: true });
});

// --- Chore Logs ---
route("post", "/api/chores/logs", (req, res) => {
  const data = readChores();
  data.settings = data.settings || {};

  // Calculate streak bonus multiplier for this kid
  const kidLogs = data.logs.filter((l) => l.kidId === req.body.kidId && !l.undoneAt);
  const choreDatesForStreak = new Set(kidLogs.map((l) => new Date(l.completedAt).toDateString()));
  let kidStreak = 0;
  const todayDate = new Date();
  for (let i = 0; i < 365; i++) {
    const d = new Date(todayDate.getTime() - i * 86400000);
    if (choreDatesForStreak.has(d.toDateString())) kidStreak++;
    else if (i > 0) break;
  }
  // If today has no chores yet, the current completion counts as day 1
  if (!choreDatesForStreak.has(todayDate.toDateString())) kidStreak++;

  let bonusMultiplier = 1;
  const streakBonuses = (data.settings.streakBonuses || []).sort((a, b) => b.daysRequired - a.daysRequired);
  for (const sb of streakBonuses) {
    if (kidStreak >= sb.daysRequired) { bonusMultiplier = sb.multiplier; break; }
  }

  // Calculate early bonus
  let earlyBonusEarned = 0;
  const chore = data.chores.find((c) => c.id === req.body.choreId);
  if (chore && chore.deadline && chore.earlyBonus) {
    const [dh, dm] = chore.deadline.split(":").map(Number);
    const deadlineMinutes = dh * 60 + dm;
    const nowMinutes = todayDate.getHours() * 60 + todayDate.getMinutes();
    if (nowMinutes <= deadlineMinutes) {
      earlyBonusEarned = chore.earlyBonus;
    }
  }

  const log = {
    id: uid(),
    choreId: req.body.choreId,
    kidId: req.body.kidId,
    completedAt: todayDate.toISOString(),
    photoUrl: req.body.photoUrl || null,
    approved: false,
    approvedAt: null,
    undoneAt: null,
    bonusMultiplier: bonusMultiplier > 1 ? bonusMultiplier : undefined,
    earlyBonusEarned: earlyBonusEarned > 0 ? earlyBonusEarned : undefined,
  };
  data.logs.push(log);

  // Check badges
  const allKidLogs = data.logs.filter((l) => l.kidId === log.kidId && !l.undoneAt);
  const totalChores = allKidLogs.length;
  const choreMap = {};
  (data.chores || []).forEach((c) => { choreMap[c.id] = c; });
  const totalPoints = allKidLogs.reduce((s, l) => {
    const base = choreMap[l.choreId]?.points || 0;
    const mult = l.bonusMultiplier || 1;
    const early = l.earlyBonusEarned || 0;
    return s + (base * mult) + early;
  }, 0);

  // Simple streak calc
  const choreDates = new Set(allKidLogs.map((l) => new Date(l.completedAt).toDateString()));
  let streak = 0;
  const today = new Date();
  for (let i = 0; i < 365; i++) {
    const d = new Date(today.getTime() - i * 86400000);
    if (choreDates.has(d.toDateString())) streak++;
    else if (i > 0) break;
  }

  const existingBadgeIds = new Set((data.kidBadges || []).filter((kb) => kb.kidId === log.kidId).map((kb) => kb.badgeId));
  for (const badge of data.badges || []) {
    if (existingBadgeIds.has(badge.id)) continue;
    let earned = false;
    if (badge.condition.type === "total_chores" && totalChores >= badge.condition.value) earned = true;
    if (badge.condition.type === "total_points" && totalPoints >= badge.condition.value) earned = true;
    if (badge.condition.type === "streak_days" && streak >= badge.condition.value) earned = true;
    if (earned) {
      data.kidBadges = data.kidBadges || [];
      data.kidBadges.push({ kidId: log.kidId, badgeId: badge.id, earnedAt: new Date().toISOString() });
    }
  }


  // Notify parent about chore completion (check setting)
  const notifySettings = data.settings || {};
  if (notifySettings.notifyParentOnComplete !== false) {
    const kid = (data.kids || []).find((k) => k.id === req.body.kidId);
    const kidName = kid ? kid.name : "A kid";
    if (chore && chore.requireApproval) {
      sendPush("parent", {
        title: "📋 Needs Approval",
        body: `${kidName} completed: ${chore.title}${log.photoUrl ? " (with photo)" : ""}`,
        url: "/parent",
        tag: `approval-${log.id}`,
      });
    } else if (chore) {
      sendPush("parent", {
        title: "✅ Chore Done!",
        body: `${kidName} completed: ${chore.title}`,
        url: "/parent",
        tag: `done-${log.id}`,
      });
    }
  }

  writeChores(data);
  res.json(log);
});

route("put", "/api/chores/logs/:id/undo", (req, res) => {
  const data = readChores();
  const log = data.logs.find((l) => l.id === req.params.id);
  if (!log) return res.status(404).json({ error: "Log not found" });
  if (req.actor && req.actor.role === "kid" && log.kidId !== req.actor.kidId) return res.status(403).json({ error: "This device can only undo its own chores." });
  log.undoneAt = new Date().toISOString();
  writeChores(data);
  res.json(log);
});

route("delete", "/api/chores/logs/:id", (req, res) => {
  const data = readChores();
  const idx = data.logs.findIndex((l) => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Log not found" });
  data.logs.splice(idx, 1);
  writeChores(data);
  res.json({ ok: true });
});

route("put", "/api/chores/logs/:id/approve", (req, res) => {
  const data = readChores();
  const log = data.logs.find((l) => l.id === req.params.id);
  if (!log) return res.status(404).json({ error: "Log not found" });
  log.approved = true;
  log.approvedAt = new Date().toISOString();
  writeChores(data);
  res.json(log);
});

// --- Rewards ---
route("post", "/api/chores/rewards", (req, res) => {
  const data = readChores();
  const reward = { id: uid(), ...req.body };
  data.rewards = data.rewards || [];
  data.rewards.push(reward);
  writeChores(data);
  res.json(reward);
});

route("put", "/api/chores/rewards/:id", (req, res) => {
  const data = readChores();
  data.rewards = data.rewards || [];
  const idx = data.rewards.findIndex((r) => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Reward not found" });
  data.rewards[idx] = { ...data.rewards[idx], ...req.body };
  writeChores(data);
  res.json(data.rewards[idx]);
});

route("delete", "/api/chores/rewards/:id", (req, res) => {
  const data = readChores();
  data.rewards = (data.rewards || []).filter((r) => r.id !== req.params.id);
  writeChores(data);
  res.json({ success: true });
});

route("post", "/api/chores/rewards/claim", (req, res) => {
  const data = readChores();
  const reward = (data.rewards || []).find((r) => r.id === req.body.rewardId);
  if (!reward) return res.status(404).json({ error: "Reward not found" });

  // Same points rules as the app: bonuses, early bonus, submission points and grades
  data.rewardClaims = data.rewardClaims || [];
  const available = kidPoints(data, req.body.kidId).available;

  if (available < reward.pointsCost) return res.status(400).json({ error: "Not enough points" });

  const claim = { id: uid(), kidId: req.body.kidId, rewardId: req.body.rewardId, claimedAt: new Date().toISOString() };
  data.rewardClaims.push(claim);
  writeChores(data);

  // Notify parents
  const kid = (data.kids || []).find((k) => k.id === req.body.kidId);
  const kidName = kid ? kid.name : "A kid";
  sendPush("parent", {
    title: "🎁 Reward Claimed",
    body: `${kidName} claimed: ${reward.title} (${reward.pointsCost}pts)`,
    url: "/parent",
    tag: `reward-${claim.id}`,
  });

  res.json(claim);
});

// --- Settings ---
route("put", "/api/chores/settings", (req, res) => {
  const data = readChores();
  data.settings = { ...(data.settings || {}), ...req.body };
  writeChores(data);
  res.json(data.settings);
});




// --- Chore Submissions ---
route("post", "/api/chores/submissions", (req, res) => {
  const data = readChores();
  data.submissions = data.submissions || [];
  const submission = {
    id: uid(),
    kidId: req.body.kidId,
    title: (req.body.title || "").trim().slice(0, 200),
    note: (req.body.note || "").trim().slice(0, 500) || undefined,
    photoUrl: req.body.photoUrl || undefined,
    points: Math.max(1, Math.min(50, Number(req.body.points) || 5)),
    submittedAt: new Date().toISOString(),
    status: "pending",
  };
  data.submissions.push(submission);
  writeChores(data);

  // Notify parents
  const kid = (data.kids || []).find((k) => k.id === req.body.kidId);
  const kidName = kid ? kid.name : "A kid";
  sendPush("parent", {
    title: "📤 New Submission",
    body: `${kidName} submitted: ${submission.title} (${submission.points}pts)`,
    url: "/parent",
    tag: `submission-${submission.id}`,
  });

  res.json(submission);
});

route("put", "/api/chores/submissions/:id/approve", (req, res) => {
  const data = readChores();
  data.submissions = data.submissions || [];
  const sub = data.submissions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ error: "Submission not found" });
  // Parent assigns points on approval
  const assignedPoints = parseInt(req.body.points) || sub.points || 5;
  sub.points = assignedPoints;
  sub.status = "approved";
  sub.reviewedAt = new Date().toISOString();

  // Create a log entry for the approved submission
  const log = {
    id: uid(),
    choreId: `submission_${sub.id}`,
    kidId: sub.kidId,
    completedAt: sub.submittedAt,
    photoUrl: sub.photoUrl || null,
    approved: true,
    approvedAt: new Date().toISOString(),
    undoneAt: null,
    points: assignedPoints,
  };
  data.logs.push(log);
  writeChores(data);

  // Notify kid
  sendPush("kid", {
    title: "✅ Approved!",
    body: `"${sub.title}" was approved! +${sub.points}pts`,
    url: "/kids",
    tag: `approved-${sub.id}`,
  }, sub.kidId);

  res.json(sub);
});

route("put", "/api/chores/submissions/:id/reject", (req, res) => {
  const data = readChores();
  data.submissions = data.submissions || [];
  const sub = data.submissions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ error: "Submission not found" });
  sub.status = "rejected";
  sub.reviewedAt = new Date().toISOString();
  sub.rejectionReason = (req.body.reason || "").trim().slice(0, 300) || undefined;
  writeChores(data);

  // Notify kid
  sendPush("kid", {
    title: "❌ Not Approved",
    body: `"${sub.title}" was not approved${sub.rejectionReason ? `: ${sub.rejectionReason}` : ""}`,
    url: "/kids",
    tag: `rejected-${sub.id}`,
  }, sub.kidId);

  res.json(sub);
});


// --- Grades API ---
route("post", "/api/chores/grades", (req, res) => {
  const data = readChores();
  data.grades = data.grades || [];
  const grade = {
    id: uid(),
    kidId: req.body.kidId,
    type: req.body.type || "exam",
    subject: (req.body.subject || "").trim(),
    grade: (req.body.grade || "").trim(),
    term: (req.body.term || "").trim() || undefined,
    date: req.body.date || new Date().toISOString().split("T")[0],
    pointsAwarded: Number(req.body.pointsAwarded) || 0,
    autoAwarded: !!req.body.autoAwarded,
    createdAt: new Date().toISOString(),
  };
  data.grades.push(grade);

  // If points awarded, create a log entry for point tracking
  if (grade.pointsAwarded > 0) {
    const log = {
      id: uid(),
      choreId: `grade_${grade.id}`,
      kidId: grade.kidId,
      completedAt: grade.createdAt,
      photoUrl: null,
      approved: true,
      approvedAt: grade.createdAt,
      undoneAt: null,
    };
    data.logs.push(log);
    // Also create a virtual chore entry so points resolve
    data.chores.push({
      id: `grade_${grade.id}`,
      title: `📝 ${grade.type === "term" ? "Term" : "Exam"}: ${grade.subject} (${grade.grade})`,
      icon: "📝",
      points: grade.pointsAwarded,
      difficulty: 0,
      timeOfDay: "anytime",
      recurrence: { type: "once" },
      requirePhoto: false,
      requireApproval: false,
      paused: true, // hidden from chore lists
      createdAt: grade.createdAt,
    });
  }

  // Check grade badges
  const allKidGrades = (data.grades || []).filter((g) => g.kidId === grade.kidId);
  const totalGrades = allKidGrades.length;
  const totalGradePoints = allKidGrades.reduce((s, g) => s + (g.pointsAwarded || 0), 0);
  const existingBadgeIds = new Set((data.kidBadges || []).filter((kb) => kb.kidId === grade.kidId).map((kb) => kb.badgeId));
  for (const badge of data.badges || []) {
    if (existingBadgeIds.has(badge.id)) continue;
    let earned = false;
    if (badge.condition.type === "total_grades" && totalGrades >= badge.condition.value) earned = true;
    if (badge.condition.type === "grade_points" && totalGradePoints >= badge.condition.value) earned = true;
    if (earned) {
      data.kidBadges = data.kidBadges || [];
      data.kidBadges.push({ kidId: grade.kidId, badgeId: badge.id, earnedAt: new Date().toISOString() });
    }
  }

  writeChores(data);

  const kid = (data.kids || []).find((k) => k.id === grade.kidId);
  const kidName = kid ? kid.name : "A kid";
  if (grade.pointsAwarded > 0) {
    sendPush("kid", {
      title: "📝 Grade Recorded!",
      body: `${grade.subject}: ${grade.grade} (+${grade.pointsAwarded}pts)`,
      url: "/kids",
      tag: `grade-${grade.id}`,
    }, grade.kidId);
  }

  res.json(grade);
});

route("put", "/api/chores/grades/:id", (req, res) => {
  const data = readChores();
  data.grades = data.grades || [];
  const idx = data.grades.findIndex((g) => g.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Grade not found" });
  data.grades[idx] = { ...data.grades[idx], ...req.body };
  writeChores(data);
  res.json(data.grades[idx]);
});

route("delete", "/api/chores/grades/:id", (req, res) => {
  const data = readChores();
  data.grades = (data.grades || []).filter((g) => g.id !== req.params.id);
  // Also remove associated virtual chore and log
  const gradeChoreId = `grade_${req.params.id}`;
  data.chores = data.chores.filter((c) => c.id !== gradeChoreId);
  data.logs = data.logs.filter((l) => l.choreId !== gradeChoreId);
  writeChores(data);
  res.json({ success: true });
});

// --- Grade Submissions API ---
route("post", "/api/chores/grade-submissions", (req, res) => {
  const data = readChores();
  data.gradeSubmissions = data.gradeSubmissions || [];
  const sub = {
    id: uid(),
    kidId: req.body.kidId,
    type: req.body.type || "exam",
    subject: (req.body.subject || "").trim().slice(0, 100),
    grade: (req.body.grade || "").trim().slice(0, 20),
    term: (req.body.term || "").trim().slice(0, 50) || undefined,
    date: req.body.date || new Date().toISOString().split("T")[0],
    photoUrl: req.body.photoUrl || undefined,
    submittedAt: new Date().toISOString(),
    status: "pending",
  };
  data.gradeSubmissions.push(sub);
  writeChores(data);

  const kid = (data.kids || []).find((k) => k.id === sub.kidId);
  const kidName = kid ? kid.name : "A kid";
  sendPush("parent", {
    title: "📝 Grade Submitted",
    body: `${kidName} submitted: ${sub.subject} - ${sub.grade}`,
    url: "/parent",
    tag: `grade-sub-${sub.id}`,
  });

  res.json(sub);
});

route("put", "/api/chores/grade-submissions/:id/approve", (req, res) => {
  const data = readChores();
  data.gradeSubmissions = data.gradeSubmissions || [];
  const sub = data.gradeSubmissions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ error: "Grade submission not found" });

  const pointsAwarded = Number(req.body.pointsAwarded) || 0;
  sub.status = "approved";
  sub.reviewedAt = new Date().toISOString();
  sub.pointsAwarded = pointsAwarded;

  // Create an actual grade entry
  data.grades = data.grades || [];
  const grade = {
    id: uid(),
    kidId: sub.kidId,
    type: sub.type,
    subject: sub.subject,
    grade: sub.grade,
    term: sub.term,
    date: sub.date,
    pointsAwarded: pointsAwarded,
    autoAwarded: false,
    createdAt: new Date().toISOString(),
  };
  data.grades.push(grade);

  // Create point log if points awarded
  if (pointsAwarded > 0) {
    const log = {
      id: uid(),
      choreId: `grade_${grade.id}`,
      kidId: sub.kidId,
      completedAt: grade.createdAt,
      photoUrl: sub.photoUrl || null,
      approved: true,
      approvedAt: grade.createdAt,
      undoneAt: null,
    };
    data.logs.push(log);
    data.chores.push({
      id: `grade_${grade.id}`,
      title: `📝 ${sub.type === "term" ? "Term" : "Exam"}: ${sub.subject} (${sub.grade})`,
      icon: "📝",
      points: pointsAwarded,
      difficulty: 0,
      timeOfDay: "anytime",
      recurrence: { type: "once" },
      requirePhoto: false,
      requireApproval: false,
      paused: true,
      createdAt: grade.createdAt,
    });
  }

  // Check grade badges
  const allKidGrades2 = (data.grades || []).filter((g) => g.kidId === sub.kidId);
  const totalGrades2 = allKidGrades2.length;
  const totalGradePoints2 = allKidGrades2.reduce((s, g) => s + (g.pointsAwarded || 0), 0);
  const existingBadgeIds2 = new Set((data.kidBadges || []).filter((kb) => kb.kidId === sub.kidId).map((kb) => kb.badgeId));
  for (const badge of data.badges || []) {
    if (existingBadgeIds2.has(badge.id)) continue;
    let earned = false;
    if (badge.condition.type === "total_grades" && totalGrades2 >= badge.condition.value) earned = true;
    if (badge.condition.type === "grade_points" && totalGradePoints2 >= badge.condition.value) earned = true;
    if (earned) {
      data.kidBadges = data.kidBadges || [];
      data.kidBadges.push({ kidId: sub.kidId, badgeId: badge.id, earnedAt: new Date().toISOString() });
    }
  }

  writeChores(data);

  sendPush("kid", {
    title: "📝 Grade Approved!",
    body: `${sub.subject}: ${sub.grade}${pointsAwarded > 0 ? ` (+${pointsAwarded}pts)` : ""}`,
    url: "/kids",
    tag: `grade-approved-${sub.id}`,
  }, sub.kidId);

  res.json(sub);
});

route("put", "/api/chores/grade-submissions/:id/reject", (req, res) => {
  const data = readChores();
  data.gradeSubmissions = data.gradeSubmissions || [];
  const sub = data.gradeSubmissions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ error: "Grade submission not found" });
  sub.status = "rejected";
  sub.reviewedAt = new Date().toISOString();
  sub.rejectionReason = (req.body.reason || "").trim().slice(0, 300) || undefined;
  writeChores(data);

  sendPush("kid", {
    title: "❌ Grade Not Approved",
    body: `${sub.subject}: ${sub.grade}${sub.rejectionReason ? ` - ${sub.rejectionReason}` : ""}`,
    url: "/kids",
    tag: `grade-rejected-${sub.id}`,
  }, sub.kidId);

  res.json(sub);
});

// --- Push Notification API ---
app.get("/api/push/vapid-public-key", (_req, res) => {
  res.json({ publicKey: vapidKeys.publicKey });
});

app.post("/api/push/subscribe", (req, res) => {
  const { subscription, role, kidId } = req.body;
  if (!subscription || !subscription.endpoint) return res.status(400).json({ error: "Invalid subscription" });
  const subs = readPushSubs();
  // Remove existing sub with same endpoint
  const filtered = subs.filter((s) => s.subscription.endpoint !== subscription.endpoint);
  filtered.push({ subscription, role: role || "parent", kidId: kidId || null, createdAt: new Date().toISOString() });
  writePushSubs(filtered);
  res.json({ success: true });
});

app.post("/api/push/unsubscribe", (req, res) => {
  const { endpoint } = req.body;
  if (!endpoint) return res.status(400).json({ error: "Missing endpoint" });
  const subs = readPushSubs();
  writePushSubs(subs.filter((s) => s.subscription.endpoint !== endpoint));
  res.json({ success: true });
});

route("post", "/api/push/test", (req, res) => {
  const { role } = req.body;
  sendPush(role || "parent", {
    title: "🔔 Test Notification",
    body: "Push notifications are working!",
    url: role === "kid" ? "/kids" : "/parent",
  });
  res.json({ success: true });
});

// ── HA WebSocket Proxy ──
// Server-side connection to Home Assistant, relaying state to browser clients

let haWs = null;
let haStatesCache = new Map();
let haWsConnected = false;
let haReconnectTimeout = null;
let haReconnectAttempts = 0;
let haCmdId = 1;
const browserClients = new Set();

function getHAConfig() {
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
    return { haUrl: cfg.haUrl || "", haToken: cfg.haToken || "" };
  } catch { return { haUrl: "", haToken: "" }; }
}

function getHAWsUrl(haUrl) {
  const url = haUrl.replace(/\/$/, "");
  if (url.startsWith("https://")) return url.replace("https://", "wss://") + "/api/websocket";
  return url.replace("http://", "ws://") + "/api/websocket";
}

function broadcastToBrowsers(msg) {
  const data = JSON.stringify(msg);
  for (const client of browserClients) {
    if (client.readyState === WebSocket.OPEN) {
      try { client.send(data); } catch {}
    }
  }
}

function connectToHA() {
  const { haUrl, haToken } = getHAConfig();
  if (!haUrl || !haToken) {
    console.log("[HA Proxy] No HA config, skipping connection");
    haWsConnected = false;
    broadcastToBrowsers({ type: "ha_connection", state: "unconfigured" });
    return;
  }

  if (haWs) {
    haWs.onclose = null;
    haWs.onerror = null;
    haWs.onmessage = null;
    haWs.close();
    haWs = null;
  }

  const wsUrl = getHAWsUrl(haUrl);
  console.log("[HA Proxy] Connecting to", wsUrl);
  broadcastToBrowsers({ type: "ha_connection", state: "connecting" });

  try {
    haWs = new WebSocket(wsUrl);

    haWs.on("open", () => {
      console.log("[HA Proxy] Connection opened");
    });

    haWs.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        handleHAMessage(msg, haToken);
      } catch (err) {
        console.warn("[HA Proxy] Failed to parse message:", err);
      }
    });

    haWs.on("error", (err) => {
      console.warn("[HA Proxy] WebSocket error:", err.message);
    });

    haWs.on("close", (code, reason) => {
      console.log("[HA Proxy] Connection closed:", code, reason?.toString());
      haWsConnected = false;
      haWs = null;
      broadcastToBrowsers({ type: "ha_connection", state: "disconnected" });
      scheduleHAReconnect();
    });
  } catch (err) {
    console.error("[HA Proxy] Failed to create WebSocket:", err);
    haWsConnected = false;
    scheduleHAReconnect();
  }
}

function handleHAMessage(msg, token) {
  switch (msg.type) {
    case "auth_required":
      haWs.send(JSON.stringify({ type: "auth", access_token: token }));
      break;

    case "auth_ok":
      console.log("[HA Proxy] Authenticated, HA version:", msg.ha_version);
      haWsConnected = true;
      haReconnectAttempts = 0;
      broadcastToBrowsers({ type: "ha_connection", state: "connected" });
      const getStatesId = haCmdId++;
      haWs.send(JSON.stringify({ id: getStatesId, type: "get_states" }));
      const subscribeId = haCmdId++;
      haWs.send(JSON.stringify({ id: subscribeId, type: "subscribe_events", event_type: "state_changed" }));
      break;

    case "auth_invalid":
      console.error("[HA Proxy] Authentication failed:", msg.message);
      haWsConnected = false;
      broadcastToBrowsers({ type: "ha_connection", state: "auth_invalid" });
      break;

    case "result":
      if (msg.success && Array.isArray(msg.result)) {
        haStatesCache = new Map();
        for (const state of msg.result) {
          haStatesCache.set(state.entity_id, state);
        }
        console.log(`[HA Proxy] Loaded ${haStatesCache.size} states`);
        broadcastToBrowsers({ type: "ha_states_bulk", states: msg.result });
      }
      break;

    case "event":
      if (msg.event?.event_type === "state_changed") {
        const { entity_id, new_state } = msg.event.data;
        if (new_state) {
          haStatesCache.set(entity_id, new_state);
          broadcastToBrowsers({ type: "ha_state_changed", entity_id, state: new_state });
        } else {
          haStatesCache.delete(entity_id);
          broadcastToBrowsers({ type: "ha_state_removed", entity_id });
        }
      }
      break;

    case "pong":
      break;
  }
}

function scheduleHAReconnect() {
  if (haReconnectTimeout) clearTimeout(haReconnectTimeout);
  const delay = Math.min(1000 * Math.pow(2, haReconnectAttempts), 30000);
  haReconnectAttempts++;
  console.log(`[HA Proxy] Reconnecting in ${delay}ms (attempt ${haReconnectAttempts})`);
  haReconnectTimeout = setTimeout(connectToHA, delay);
}

// HA keepalive
setInterval(() => {
  if (haWs && haWs.readyState === WebSocket.OPEN) {
    haWs.send(JSON.stringify({ id: haCmdId++, type: "ping" }));
  }
}, 30000);

// ── MCP: agent access (off unless MCP_API_TOKEN is set; own key, never returns stored credentials) ──
app.all("/mcp", createMcpHandler(() => ({
  callRoute,
  readChores,
  readConfig: () => JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8")),
  writeConfig: (next) => { createConfigBackup(); fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2)); },
  getHAStates: () => ({ connected: haWsConnected, states: Array.from(haStatesCache.values()) }),
  getTibberHomes: () => {
    if (!process.env.TIBBER_API_TOKEN) throw new Error("Tibber is not set up: add TIBBER_API_TOKEN to the container.");
    return fetchTibberHomeData();
  },
  listPhotos: listGalleryPhotos,
}), process.env));

// ── HA REST Proxy (must be before static/SPA fallback) ──
app.all("/api/ha/*", async (req, res) => {
  const { haUrl, haToken } = getHAConfig();
  if (!haUrl || !haToken) {
    return res.status(503).json({ error: "Home Assistant not configured" });
  }

  const haPath = req.originalUrl.replace(/^\/api\/ha/, "");
  // If the path already starts with /api (e.g. /api/image/serve/...), don't double it
  const apiPrefix = haPath.startsWith("/api") ? "" : "/api";
  const targetUrl = `${haUrl.replace(/\/$/, "")}${apiPrefix}${haPath}`;

  try {
    const fetchOptions = {
      method: req.method,
      headers: {
        "Authorization": `Bearer ${haToken}`,
        "Content-Type": "application/json",
      },
    };
    if (req.method !== "GET" && req.method !== "HEAD" && req.body) {
      fetchOptions.body = JSON.stringify(req.body);
    }

    const haRes = await fetch(targetUrl, fetchOptions);
    const contentType = haRes.headers.get("content-type") || "application/json";
    res.status(haRes.status).set("Content-Type", contentType);

    if (contentType.includes("application/json")) {
      const data = await haRes.json();
      res.json(data);
    } else {
      const buffer = await haRes.arrayBuffer();
      res.send(Buffer.from(buffer));
    }
  } catch (err) {
    console.error("[HA Proxy] REST proxy error:", err.message);
    res.status(502).json({ error: "Failed to reach Home Assistant" });
  }
});

app.get("/api/ha-states", (_req, res) => {
  res.json({
    connected: haWsConnected,
    states: Array.from(haStatesCache.values()),
  });
});

app.use(express.static("/usr/share/nginx/html"));

// SPA fallback — inject correct manifest for parent vs kids PWA
app.get("*", (req, res) => {
  const htmlPath = "/usr/share/nginx/html/index.html";
  const isParent = req.path.startsWith("/parent");
  const isKids = req.path.startsWith("/kids");
  const isMobile = req.path.startsWith("/mobile");
  
  try {
    let html = fs.readFileSync(htmlPath, "utf-8");
    if (isParent) {
      html = html.replace('href="/manifest-dashboard.json"', 'href="/manifest-parent.json"');
      html = html.replace('href="/favicon.png"', 'href="/icon-parent.png"');
      html = html.replace('content="HomeDash"', 'content="HomeDash Parent"');
      html = html.replace('<title>HomeDash</title>', '<title>HomeDash Parent</title>');
    } else if (isKids) {
      html = html.replace('href="/manifest-dashboard.json"', 'href="/manifest-kids.json"');
      html = html.replace('href="/favicon.png"', 'href="/icon-kids.png"');
      html = html.replace('content="HomeDash"', 'content="HomeDash Kids"');
      html = html.replace('<title>HomeDash</title>', '<title>HomeDash Kids</title>');
    } else if (isMobile) {
      html = html.replace('href="/manifest-dashboard.json"', 'href="/manifest-mobile.json"');
      html = html.replace('href="/favicon.png"', 'href="/icon-mobile.png"');
      html = html.replace('content="HomeDash"', 'content="HomeDash Mobile"');
      html = html.replace('<title>HomeDash</title>', '<title>HomeDash Mobile</title>');
    }
    res.set("Content-Type", "text/html");
    res.send(html);
  } catch {
    res.sendFile(htmlPath);
  }
});

// ── Daily chore reminder scheduler ──
function scheduleDailyReminder() {
  const check = () => {
    // Read reminder config from dashboard config
    let reminderConfig = { enabled: false, weekdayHour: 16, weekendHour: 10, maxChoresInNotification: 3, timezone: "Europe/Stockholm" };
    try {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
      if (cfg.choreReminderConfig) reminderConfig = { ...reminderConfig, ...cfg.choreReminderConfig };
    } catch {}

    if (!reminderConfig.enabled) return;

    // Use configured timezone to get local time
    const tz = reminderConfig.timezone || "Europe/Stockholm";
    const now = new Date();
    let localHour, localMinute, localDay;
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hour: "numeric", minute: "numeric", weekday: "short", hour12: false,
      }).formatToParts(now);
      localHour = parseInt(parts.find(p => p.type === "hour")?.value || "0");
      localMinute = parseInt(parts.find(p => p.type === "minute")?.value || "0");
      const dayName = parts.find(p => p.type === "weekday")?.value || "";
      // Map short weekday to day number (0=Sun)
      const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      localDay = dayMap[dayName] ?? now.getDay();
    } catch {
      // Fallback to UTC if timezone is invalid
      localHour = now.getHours();
      localMinute = now.getMinutes();
      localDay = now.getDay();
    }
    const isWeekend = localDay === 0 || localDay === 6;
    const targetHour = isWeekend ? reminderConfig.weekendHour : reminderConfig.weekdayHour;

    if (localHour === targetHour && localMinute === 0) {
      const data = readChores();
      if (data.kids && data.kids.length > 0) {
        const todayDay = localDay; // 0=Sun, 1=Mon, …6=Sat
        const activeChores = (data.chores || []).filter((c) => {
          if (c.paused) return false;
          const rec = c.recurrence || {};
          const type = rec.type || c.frequency || "";
          if (type === "daily") return true;
          if (type === "weekly" && rec.weekdays && rec.weekdays.includes(todayDay)) return true;
          if (type === "interval") return true; // interval chores are always relevant
          if (type === "once") {
            // Only include if not yet completed
            const done = (data.logs || []).some((l) => l.choreId === c.id && !l.undoneAt);
            return !done;
          }
          return false;
        });

        if (activeChores.length > 0) {
          const maxShow = reminderConfig.maxChoresInNotification || 3;
          const choreNames = activeChores.slice(0, maxShow).map((c) => c.title).join(", ");
          const extra = activeChores.length > maxShow ? ` +${activeChores.length - maxShow} more` : "";
          console.log(`[PUSH] Sending daily chore reminder to kids (${activeChores.length} chores, tz=${tz}, localHour=${localHour})`);
          sendPush("kid", {
            title: "⏰ Time for chores!",
            body: `Today: ${choreNames}${extra}`,
            tag: `chore-reminder-${now.toISOString().slice(0, 10)}`,
            url: "/kids",
          });
        }
      }
    }

    // ── Streak reminder ──
    const streakEnabled = reminderConfig.streakReminderEnabled || false;
    const streakHour = reminderConfig.streakReminderHour ?? 18;
    if (streakEnabled && localHour === streakHour && localMinute === 0) {
      const data = readChores();
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      for (const kid of (data.kids || [])) {
        // Check if kid has a streak (at least 2 days)
        const kidLogs = (data.logs || []).filter((l) => l.kidId === kid.id && !l.undoneAt && !l.choreId.startsWith("grade_"));
        const dates = new Set(kidLogs.map((l) => {
          const d = new Date(l.completedAt);
          return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        }));

        // Calculate streak (excluding today)
        let streak = 0;
        for (let i = 1; i < 365; i++) {
          const checkDate = new Date(today.getTime() - i * 86400000);
          const key = `${checkDate.getFullYear()}-${checkDate.getMonth()}-${checkDate.getDate()}`;
          if (dates.has(key)) streak++;
          else break;
        }

        if (streak < 2) continue; // Only remind if they have a real streak

        // Check if they've done anything today
        const todayKey = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
        if (dates.has(todayKey)) continue; // Already did a chore today

        console.log(`[PUSH] Streak reminder for ${kid.name} (${streak}-day streak)`);
        sendPush("kid", {
          title: `🔥 Don't break your ${streak}-day streak!`,
          body: `You haven't done any chores today. Keep it going, ${kid.name}!`,
          tag: `streak-reminder-${kid.id}-${now.toISOString().slice(0, 10)}`,
          url: "/kids",
        }, kid.id);
      }
    }
  };

  // Align to the start of each minute to avoid drift-based misses
  const nowMs = Date.now();
  const msUntilNextMinute = 60_000 - (nowMs % 60_000) + 500; // +500ms buffer into the new minute
  setTimeout(() => {
    check(); // Run at the first aligned minute
    setInterval(check, 60_000); // Then every 60s
  }, msUntilNextMinute);
  console.log(`[SCHEDULER] Daily chore reminder scheduler active (first check in ${Math.round(msUntilNextMinute / 1000)}s)`);
}




// ── Start Server with WebSocket support ──
const server = http.createServer(app);
const wss = new WebSocket.Server({
  server, path: "/ws",
  verifyClient: (info, done) => (access.allowUpgrade(info.req) ? done(true) : done(false, 401, "Sign in to continue")),
});

// Drop live connections whose sign-in or device link has been revoked
setInterval(() => {
  for (const client of browserClients) {
    if (client.hdRequest && !access.allowUpgrade(client.hdRequest)) client.close(4401, "Signed out");
  }
}, 60_000);

wss.on("connection", (ws, req) => {
  ws.hdRequest = req;
  browserClients.add(ws);
  console.log(`[WS Relay] Browser connected (${browserClients.size} total)`);

  // Send current connection state
  ws.send(JSON.stringify({
    type: "ha_connection",
    state: haWsConnected ? "connected" : "disconnected",
  }));

  // Send all cached states immediately
  if (haStatesCache.size > 0) {
    ws.send(JSON.stringify({
      type: "ha_states_bulk",
      states: Array.from(haStatesCache.values()),
    }));
  }

  ws.on("close", () => {
    browserClients.delete(ws);
    console.log(`[WS Relay] Browser disconnected (${browserClients.size} total)`);
  });

  ws.on("error", () => {
    browserClients.delete(ws);
  });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  scheduleDailyReminder();
  connectToHA();

  // Re-connect to HA when config changes
  let lastHaUrl = "";
  let lastHaToken = "";
  setInterval(() => {
    const { haUrl, haToken } = getHAConfig();
    if (haUrl !== lastHaUrl || haToken !== lastHaToken) {
      lastHaUrl = haUrl;
      lastHaToken = haToken;
      console.log("[HA Proxy] Config changed, reconnecting...");
      haReconnectAttempts = 0;
      connectToHA();
    }
  }, 5000);
});
