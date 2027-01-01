// Access protection for the HomeDash Docker server: owner/parent sign-in, linked kid devices and wall displays.
// Off until HOMEDASH_OWNER_PASSWORD is set; all state lives in /data/access.json. No secret is ever logged or returned.
const crypto = require("crypto");
const fs = require("fs");

const COOKIE = "homedash_session";
const OWNER_MIN = 12;
const PERSON_MIN = 8;
const PERSON_SESSION_MS = 90 * 24 * 60 * 60_000;
const CODE_MS = 10 * 60_000;
const TOUCH_MS = 10 * 60_000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MIN15 = 15 * 60_000;
const HOUR = 60 * 60_000;

const OWNER = ["owner"];
const STAFF = ["owner", "parent"];
const VIEW = ["owner", "parent", "display"];
const CHORE = ["owner", "parent", "kid"];
const ANY = ["owner", "parent", "kid", "display"];
const PUBLIC = "public";

// First match wins; any other /api path is owner-only.
const RULES = [
  ["GET", "/api/auth/session", PUBLIC],
  ["POST", "/api/auth/login", PUBLIC],
  ["POST", "/api/auth/link", PUBLIC],
  ["POST", "/api/auth/logout", PUBLIC],
  ["POST", "/api/auth/password", ["parent"], { pending: true }],
  ["GET", "/api/auth/access", STAFF],
  ["POST", "/api/auth/codes", STAFF],
  ["PUT", "/api/auth/sessions/:id", STAFF],
  ["DELETE", "/api/auth/sessions/:id", STAFF],

  ["GET", "/api/config", VIEW],
  ["PUT", "/api/config/chore-reminders", STAFF],

  ["GET", "/api/photos", VIEW],
  ["GET", "/api/photos/file/:name", ANY],
  ["GET", "/api/photos/thumb/:name", ANY],
  ["POST", "/api/photos/upload", CHORE, { kidUpload: true }],
  ["DELETE", "/api/photos/:name", STAFF],
  ["GET", "/api/rss", VIEW],

  ["GET", "/api/chores", ANY],
  ["POST", "/api/chores/logs", CHORE, { kidBody: ["choreId", "photoUrl"] }],
  ["PUT", "/api/chores/logs/:id/undo", CHORE],
  ["POST", "/api/chores/rewards/claim", CHORE, { kidBody: ["rewardId"] }],
  ["POST", "/api/chores/submissions", CHORE, { kidBody: ["title", "note", "photoUrl", "points"] }],
  ["POST", "/api/chores/grade-submissions", CHORE, { kidBody: ["type", "subject", "grade", "term", "date", "photoUrl"] }],
  ["*", "/api/chores/*", STAFF],

  ["GET", "/api/push/vapid-public-key", CHORE],
  ["POST", "/api/push/subscribe", CHORE, { kidPush: true }],
  ["POST", "/api/push/unsubscribe", CHORE],
  ["POST", "/api/push/test", STAFF],

  ["GET", "/api/tibber/*", VIEW],
  ["GET", "/api/ha-states", VIEW],
  ["GET", "/api/ha/*", VIEW],
  // Read-only Home Assistant lookups that happen to use POST
  ["POST", "/api/ha/services/weather/get_forecasts", VIEW],
  ["POST", "/api/ha/services/calendar/get_events", VIEW],
  ["*", "/api/ha/*", STAFF],
].map(([method, pattern, roles, options]) => ({
  method, roles, options: options || {},
  test: new RegExp("^" + pattern.replace(/[.]/g, "\\.").replace(/:[a-z]+/g, "[^/]+").replace(/\*/g, ".*") + "$"),
}));

function ruleFor(method, path) {
  return RULES.find((r) => (r.method === "*" || r.method === method) && r.test.test(path)) || { roles: OWNER, options: {} };
}

const sha = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");
const sameText = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const hashPassword = (password, salt) => crypto.scryptSync(String(password), salt, 64).toString("hex");
const randomId = () => crypto.randomBytes(8).toString("hex");

function randomFrom(alphabet, length) {
  let out = "";
  while (out.length < length) {
    const byte = crypto.randomBytes(1)[0];
    if (byte < 256 - (256 % alphabet.length)) out += alphabet[byte % alphabet.length];
  }
  return out;
}

function fileStore(filePath) {
  return {
    read() { try { return JSON.parse(fs.readFileSync(filePath, "utf-8")); } catch { return null; } },
    write(data) {
      const tmp = `${filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, filePath);
    },
  };
}

function readCookie(header) {
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === COOKIE) return part.slice(index + 1).trim();
  }
  return "";
}

function createAccess({ filePath, store, env = process.env, now = () => Date.now(), kidExists = () => true } = {}) {
  const db = store || fileStore(filePath);
  const state = { parents: [], sessions: [], codes: [], attempts: {}, ...(db.read() || {}) };
  const save = () => db.write(state);

  function status() {
    const password = env.HOMEDASH_OWNER_PASSWORD || "";
    return { enabled: password.length > 0, misconfigured: password.length > 0 && password.length < OWNER_MIN };
  }
  const ownerVersion = () => sha(`owner:${env.HOMEDASH_OWNER_PASSWORD || ""}`);

  // ── Attempt limits: counted before the secret is looked at ──
  function take(key, limit, windowMs) {
    const entry = state.attempts[key];
    const fresh = !entry || entry.start < now() - windowMs;
    state.attempts[key] = fresh ? { count: 1, start: now() } : { count: entry.count + 1, start: entry.start };
    for (const [k, v] of Object.entries(state.attempts)) if (v.start < now() - 24 * HOUR) delete state.attempts[k];
    save();
    return state.attempts[key].count <= limit;
  }
  function clearAttempts(...keys) { for (const key of keys) delete state.attempts[key]; }

  // ── Sessions ──
  function actorOf(session) {
    if (session.kind === "person") {
      if (session.lastUsedAt + PERSON_SESSION_MS < now()) return null;
      if (session.role === "owner") {
        return !status().misconfigured && session.version === ownerVersion() ? { role: "owner", id: "owner", name: "Owner" } : null;
      }
      const parent = state.parents.find((p) => p.id === session.subjectId);
      if (!parent || parent.version !== session.version) return null;
      return { role: "parent", id: parent.id, name: parent.name, mustChangePassword: !!parent.mustChange };
    }
    if (session.role === "kid") return kidExists(session.kidId) ? { role: "kid", id: session.id, name: session.name, kidId: session.kidId } : null;
    if (session.role === "display") return { role: "display", id: session.id, name: session.name };
    return null;
  }

  function resolve(cookieHeader) {
    const token = readCookie(cookieHeader);
    if (!token || !status().enabled) return null;
    const tokenHash = sha(token);
    const session = state.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) return null;
    const actor = actorOf(session);
    if (!actor) {
      state.sessions = state.sessions.filter((s) => s !== session);
      save();
      return null;
    }
    if (session.lastUsedAt < now() - TOUCH_MS) { session.lastUsedAt = now(); save(); }
    return { actor, session };
  }

  function createSession(fields) {
    const token = crypto.randomBytes(32).toString("base64url");
    const session = { id: randomId(), tokenHash: sha(token), createdAt: now(), lastUsedAt: now(), ...fields };
    state.sessions.push(session);
    save();
    return { token, session };
  }

  function login({ username, password, address, label }) {
    const name = String(username || "").trim().toLowerCase();
    const parent = state.parents.find((p) => p.username === name);
    const id = name === "owner" ? "owner" : parent ? parent.id : `unknown:${name.slice(0, 40)}`;
    const keys = [`person:${id}:${address}`, `person:${id}`];
    if (!take(keys[0], 5, MIN15) || !take(keys[1], 50, HOUR)) {
      return { status: 429, error: "Too many attempts. Wait 15 minutes and try again." };
    }
    let fields = null;
    const typed = String(password || "");
    if (name === "owner") {
      if (!status().misconfigured && sameText(typed, env.HOMEDASH_OWNER_PASSWORD || "")) fields = { kind: "person", role: "owner", subjectId: "owner", version: ownerVersion() };
    } else {
      // Hash even for unknown names so both failures take the same time
      const expected = parent ? parent.hash : hashPassword("unknown", "0".repeat(32));
      const actual = hashPassword(typed, parent ? parent.salt : "0".repeat(32));
      if (crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected)) && parent) {
        fields = { kind: "person", role: "parent", subjectId: parent.id, version: parent.version };
      }
    }
    if (!fields) return { status: 401, error: "Wrong name or password." };
    clearAttempts(...keys);
    const created = createSession({ ...fields, label });
    return { status: 200, token: created.token, actor: actorOf(created.session) };
  }

  function changePassword({ actor, sessionId, current, next, address }) {
    const parent = state.parents.find((p) => p.id === actor.id);
    if (!parent) return { status: 403, error: "Only parents change their password here." };
    if (!take(`person:${parent.id}:${address}`, 5, MIN15) || !take(`person:${parent.id}`, 50, HOUR)) {
      return { status: 429, error: "Too many attempts. Wait 15 minutes and try again." };
    }
    const actual = hashPassword(String(current || ""), parent.salt);
    if (!crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(parent.hash))) return { status: 401, error: "The current password is wrong." };
    const fresh = String(next || "");
    if (fresh.length < PERSON_MIN) return { status: 400, error: `Choose a password of at least ${PERSON_MIN} characters.` };
    if (fresh === String(current)) return { status: 400, error: "Choose a password different from the current one." };
    parent.salt = crypto.randomBytes(16).toString("hex");
    parent.hash = hashPassword(fresh, parent.salt);
    parent.mustChange = false;
    parent.version += 1;
    // Keep this session, end every other one of this parent
    state.sessions = state.sessions.filter((s) => s.subjectId !== parent.id || s.id === sessionId);
    const own = state.sessions.find((s) => s.id === sessionId);
    if (own) own.version = parent.version;
    save();
    return { status: 200 };
  }

  // ── People ──
  const publicParent = (p) => ({ id: p.id, name: p.name, username: p.username, mustChangePassword: !!p.mustChange });
  function setStartingPassword(parent) {
    const password = randomFrom("abcdefghjkmnpqrstuvwxyz23456789", 12);
    parent.salt = crypto.randomBytes(16).toString("hex");
    parent.hash = hashPassword(password, parent.salt);
    parent.mustChange = true;
    parent.version = (parent.version || 0) + 1;
    state.sessions = state.sessions.filter((s) => s.subjectId !== parent.id);
    clearAttempts(...Object.keys(state.attempts).filter((k) => k.startsWith(`person:${parent.id}`)));
    return password;
  }
  function addParent({ name, username }) {
    const cleanName = String(name || "").trim().slice(0, 60);
    const cleanUser = String(username || "").trim().toLowerCase();
    if (!cleanName) return { status: 400, error: "Enter a name." };
    if (!/^[a-z0-9._-]{2,32}$/.test(cleanUser) || cleanUser === "owner") return { status: 400, error: "Use 2-32 letters, digits, dots or dashes for the sign-in name (not \"owner\")." };
    if (state.parents.some((p) => p.username === cleanUser)) return { status: 409, error: "That sign-in name is already in use." };
    const parent = { id: randomId(), name: cleanName, username: cleanUser, version: 0 };
    const password = setStartingPassword(parent);
    state.parents.push(parent);
    save();
    return { status: 200, parent: publicParent(parent), password };
  }
  function resetParent(id) {
    const parent = state.parents.find((p) => p.id === id);
    if (!parent) return { status: 404, error: "Parent not found." };
    const password = setStartingPassword(parent);
    save();
    return { status: 200, parent: publicParent(parent), password };
  }
  function removeParent(id) {
    state.parents = state.parents.filter((p) => p.id !== id);
    state.sessions = state.sessions.filter((s) => s.subjectId !== id);
    save();
    return { status: 200 };
  }

  // ── Linking devices with a one-time code ──
  function createCode({ type, kidId, name }, actor) {
    if (type !== "kid" && type !== "display") return { status: 400, error: "Choose a kid device or a wall display." };
    if (type === "display" && actor.role !== "owner") return { status: 403, error: "Only the owner links wall displays." };
    if (type === "kid" && !kidExists(kidId)) return { status: 400, error: "Choose which child this device belongs to." };
    state.codes = state.codes.filter((c) => c.expiresAt > now()).slice(-19);
    const code = randomFrom(CODE_ALPHABET, 8);
    const expiresAt = now() + CODE_MS;
    state.codes.push({ hash: sha(code), type, kidId: type === "kid" ? kidId : undefined, name: String(name || "").trim().slice(0, 60) || (type === "kid" ? "Kid device" : "Wall display"), expiresAt });
    save();
    return { status: 200, code, expiresAt };
  }
  function redeemCode({ code, address, label }) {
    const keys = [`code:${address}`, "code"];
    if (!take(keys[0], 10, MIN15) || !take(keys[1], 300, HOUR)) return { status: 429, error: "Too many attempts. Wait 15 minutes and try again." };
    const hash = sha(String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
    const found = state.codes.find((c) => c.hash === hash && c.expiresAt > now());
    if (!found) return { status: 401, error: "That code is wrong or has expired. Ask for a new one." };
    state.codes = state.codes.filter((c) => c !== found);
    clearAttempts(keys[0]);
    const created = createSession({ kind: "device", role: found.type, kidId: found.kidId, name: found.name, label });
    return { status: 200, token: created.token, actor: actorOf(created.session) };
  }

  // ── Overview and revoking ──
  function overview(actor, currentSessionId) {
    const view = (s) => ({ id: s.id, name: s.name, label: s.label, createdAt: s.createdAt, lastUsedAt: s.lastUsedAt, current: s.id === currentSessionId });
    const devices = state.sessions.filter((s) => s.kind === "device" && (actor.role === "owner" || s.role === "kid"))
      .map((s) => ({ ...view(s), type: s.role, kidId: s.kidId }));
    if (actor.role !== "owner") return { devices };
    return {
      devices,
      parents: state.parents.map(publicParent),
      sessions: state.sessions.filter((s) => s.kind === "person").map((s) => {
        const who = actorOf(s);
        return { ...view(s), role: s.role, name: who ? who.name : "Signed out" };
      }),
    };
  }
  function findManaged(id, actor) {
    const session = state.sessions.find((s) => s.id === id);
    if (!session) return null;
    if (actor.role !== "owner" && !(session.kind === "device" && session.role === "kid")) return null;
    return session;
  }
  function renameDevice(id, name, actor) {
    const session = findManaged(id, actor);
    if (!session || session.kind !== "device") return { status: 404, error: "Device not found." };
    session.name = String(name || "").trim().slice(0, 60) || session.name;
    save();
    return { status: 200 };
  }
  function revoke(id, actor) {
    const session = findManaged(id, actor);
    if (!session) return { status: 404, error: "Not found." };
    state.sessions = state.sessions.filter((s) => s !== session);
    save();
    return { status: 200 };
  }
  function logout(sessionId) {
    const session = state.sessions.find((s) => s.id === sessionId);
    // A linked device stays linked until a parent or the owner revokes it
    if (session && session.kind === "person") { state.sessions = state.sessions.filter((s) => s !== session); save(); }
  }

  // ── Request checks ──
  function sameOrigin(req) {
    if (req.headers["sec-fetch-site"] === "same-origin") return true;
    try {
      const host = new URL(req.headers.origin).host;
      return host === req.headers.host || host === req.headers["x-forwarded-host"];
    } catch { return false; }
  }

  /** Express middleware: decides who is acting and whether they may call this endpoint. */
  function guard(req, res, next) {
    const path = req.path;
    if (!path.startsWith("/api/")) return next();
    if (!status().enabled) return next();
    const method = req.method === "HEAD" ? "GET" : req.method;
    if (method !== "GET" && !sameOrigin(req)) return res.status(403).json({ error: "Request refused: it did not come from this dashboard.", code: "forbidden" });
    const found = resolve(req.headers.cookie);
    req.actor = found ? found.actor : null;
    req.sessionId = found ? found.session.id : null;
    const rule = ruleFor(method, path);
    if (rule.roles === PUBLIC) return next();
    if (!req.actor) return res.status(401).json({ error: "Sign in to continue.", code: "signed_out" });
    if (req.actor.mustChangePassword && !rule.options.pending) return res.status(403).json({ error: "Choose your own password first.", code: "password_change_required" });
    if (!rule.roles.includes(req.actor.role)) return res.status(403).json({ error: "This device is not allowed to do that.", code: "forbidden" });
    if (req.actor.role === "kid") {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      // A kid device always acts as its own child, whatever the request says
      if (rule.options.kidBody) {
        req.body = { kidId: req.actor.kidId };
        for (const key of rule.options.kidBody) if (body[key] !== undefined) req.body[key] = body[key];
      }
      if (rule.options.kidPush) req.body = { subscription: body.subscription, role: "kid", kidId: req.actor.kidId };
      if (rule.options.kidUpload) {
        const files = Array.isArray(body.files) ? body.files.slice(0, 1) : [];
        if (!files.length || !/^chore_\d{1,16}\.(jpe?g|png|webp)$/i.test(String(files[0].name || ""))) {
          return res.status(403).json({ error: "This device can only add chore photos.", code: "forbidden" });
        }
        req.body = { files };
      }
    }
    next();
  }

  /** Live connection: sensor data only for signed-in people and displays, and only from this dashboard's own pages. */
  function allowUpgrade(req) {
    if (!status().enabled) return true;
    const found = resolve(req.headers.cookie);
    return !!found && VIEW.includes(found.actor.role) && !found.actor.mustChangePassword && sameOrigin(req);
  }

  function cookie(req, token) {
    const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
    const life = token ? 400 * 24 * 60 * 60 : 0;
    return `${COOKIE}=${token || ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${life}${secure ? "; Secure" : ""}`;
  }

  /** Sign-in, linking and access management endpoints. The guard has already checked roles. */
  function mount(app) {
    const address = (req) => (req.socket && req.socket.remoteAddress) || "none";
    const label = (req) => String(req.headers["user-agent"] || "").slice(0, 160);
    const reply = (res, result) => {
      const { status: code, ...body } = result;
      res.set("Cache-Control", "no-store").status(code).json(code === 200 ? { ok: true, ...body } : body);
    };
    const off = (res) => res.status(409).json({ error: "Access protection is off. Add HOMEDASH_OWNER_PASSWORD to the container to turn it on." });
    const started = (req, res, result) => {
      if (result.status !== 200) return reply(res, result);
      res.set("Set-Cookie", cookie(req, result.token));
      reply(res, { status: 200, actor: result.actor });
    };

    app.get("/api/auth/session", (req, res) => {
      res.set("Cache-Control", "no-store").json({ ...status(), actor: req.actor || null });
    });
    app.post("/api/auth/login", (req, res) => {
      if (!status().enabled) return off(res);
      started(req, res, login({ username: req.body.username, password: req.body.password, address: address(req), label: label(req) }));
    });
    app.post("/api/auth/link", (req, res) => {
      if (!status().enabled) return off(res);
      started(req, res, redeemCode({ code: req.body.code, address: address(req), label: label(req) }));
    });
    app.post("/api/auth/logout", (req, res) => {
      if (req.sessionId) logout(req.sessionId);
      if (!req.actor || req.actor.role === "owner" || req.actor.role === "parent") res.set("Set-Cookie", cookie(req, ""));
      reply(res, { status: 200 });
    });
    const managed = (handler) => (req, res) => (status().enabled ? reply(res, handler(req)) : off(res));
    app.post("/api/auth/password", managed((req) => changePassword({ actor: req.actor, sessionId: req.sessionId, current: req.body.current, next: req.body.next, address: address(req) })));
    app.get("/api/auth/access", managed((req) => ({ status: 200, ...overview(req.actor, req.sessionId) })));
    app.post("/api/auth/parents", managed((req) => addParent(req.body)));
    app.post("/api/auth/parents/:id/reset", managed((req) => resetParent(req.params.id)));
    app.delete("/api/auth/parents/:id", managed((req) => removeParent(req.params.id)));
    app.post("/api/auth/codes", managed((req) => createCode(req.body, req.actor)));
    app.put("/api/auth/sessions/:id", managed((req) => renameDevice(req.params.id, req.body.name, req.actor)));
    app.delete("/api/auth/sessions/:id", managed((req) => revoke(req.params.id, req.actor)));
  }

  return { status, guard, mount, allowUpgrade, resolve, login, changePassword, addParent, resetParent, removeParent, createCode, redeemCode, overview, renameDevice, revoke, logout };
}

module.exports = { createAccess, ruleFor, COOKIE, OWNER_MIN, PERSON_MIN };
