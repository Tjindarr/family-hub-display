// Exercise the Docker server's access protection (access.cjs) with in-memory storage and a fake clock.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { createAccess } = require("../../access.cjs");

const OWNER_PASSWORD = "a-long-owner-password";
const ORIGIN = { origin: "http://homedash.local", host: "homedash.local" };

function harness(env: Record<string, string> = { HOMEDASH_OWNER_PASSWORD: OWNER_PASSWORD }) {
  let saved: any = null;
  let time = 1_800_000_000_000;
  const kids = new Set(["kid-1", "kid-2"]);
  const access = createAccess({
    store: { read: () => saved, write: (data: any) => { saved = structuredClone(data); } },
    env, now: () => time, kidExists: (id: string) => kids.has(id),
  });
  /** Run the guard like Express would; returns the refusal, or the request that reached the handler. */
  function request(method: string, path: string, token?: string, body: any = {}, headers: Record<string, string> = ORIGIN) {
    const req: any = { method, path, body, headers: { ...headers, cookie: token ? `other=1; homedash_session=${token}` : "" } };
    const out: any = { code: 200, reached: false, req };
    const res = { status(code: number) { out.code = code; return res; }, json(payload: any) { out.body = payload; return res; }, set() { return res; } };
    access.guard(req, res, () => { out.reached = true; });
    return out;
  }
  const owner = () => access.login({ username: "Owner", password: OWNER_PASSWORD, address: "10.0.0.2", label: "test" }).token as string;
  function parent() {
    const added = access.addParent({ name: "Anna", username: "Anna" });
    const first = access.login({ username: "anna", password: added.password, address: "10.0.0.3", label: "test" });
    const session = access.resolve(`homedash_session=${first.token}`);
    access.changePassword({ actor: session.actor, sessionId: session.session.id, current: added.password, next: "annas-own-password", address: "10.0.0.3" });
    return { token: first.token as string, id: added.parent.id as string, startingPassword: added.password as string };
  }
  function device(type: "kid" | "display", kidId?: string) {
    const actor = access.resolve(`homedash_session=${owner()}`).actor;
    const { code } = access.createCode({ type, kidId, name: "Test device" }, actor);
    return { code, token: access.redeemCode({ code, address: "10.0.0.9", label: "test" }).token as string };
  }
  return { access, request, owner, parent, device, kids, advance: (ms: number) => { time += ms; }, stored: () => JSON.stringify(saved) };
}

describe("access protection", () => {
  it("stays off without an owner password, so updated installs keep working", () => {
    const { access, request } = harness({});
    expect(access.status()).toEqual({ enabled: false, misconfigured: false });
    expect(request("PUT", "/api/config").reached).toBe(true);
    expect(request("DELETE", "/api/chores/kids/kid-1", undefined, {}, {}).reached).toBe(true);
  });

  it("refuses an owner password shorter than 12 characters instead of opening up", () => {
    const { access, request } = harness({ HOMEDASH_OWNER_PASSWORD: "short" });
    expect(access.status()).toEqual({ enabled: true, misconfigured: true });
    expect(access.login({ username: "owner", password: "short", address: "a" }).status).toBe(401);
    expect(request("GET", "/api/config").code).toBe(401);
  });

  it("requires a sign-in or a linked device for household data", () => {
    const { request } = harness();
    for (const [method, path] of [["GET", "/api/config"], ["GET", "/api/chores"], ["GET", "/api/ha-states"], ["GET", "/api/ha/states"], ["GET", "/api/photos"],
      ["GET", "/api/photos/file/a.jpg"], ["GET", "/api/tibber/homes"], ["GET", "/api/rss"], ["POST", "/api/chores/logs"], ["PUT", "/api/config"], ["GET", "/api/anything-new"]]) {
      const result = request(method, path);
      expect([path, result.code, result.reached]).toEqual([path, 401, false]);
    }
    expect(request("GET", "/api/auth/session").reached).toBe(true);
    expect(request("GET", "/manifest-kids.json").reached).toBe(true);
  });

  it("gives each role only its own part of the dashboard", () => {
    const h = harness();
    const tokens = { owner: h.owner(), parent: h.parent().token, kid: h.device("kid", "kid-1").token, display: h.device("display").token };
    const allowed = (method: string, path: string) => Object.entries(tokens).filter(([, token]) => h.request(method, path, token, { files: [{ name: "chore_1.jpg" }] }).reached).map(([role]) => role);
    expect(allowed("PUT", "/api/config")).toEqual(["owner"]);
    expect(allowed("GET", "/api/config/backups")).toEqual(["owner"]);
    expect(allowed("POST", "/api/config/backups/restore/x.json")).toEqual(["owner"]);
    expect(allowed("POST", "/api/auth/parents")).toEqual(["owner"]);
    expect(allowed("GET", "/api/config")).toEqual(["owner", "parent", "display"]);
    expect(allowed("GET", "/api/ha/states")).toEqual(["owner", "parent", "display"]);
    expect(allowed("GET", "/api/tibber/homes/x/data")).toEqual(["owner", "parent", "display"]);
    // Turning devices on or off is not for wall displays or kid devices
    expect(allowed("POST", "/api/ha/services/light/toggle")).toEqual(["owner", "parent"]);
    expect(allowed("POST", "/api/ha/services/weather/get_forecasts")).toEqual(["owner", "parent", "display"]);
    expect(allowed("GET", "/api/chores")).toEqual(["owner", "parent", "kid", "display"]);
    expect(allowed("POST", "/api/chores/logs")).toEqual(["owner", "parent", "kid"]);
    expect(allowed("POST", "/api/chores/rewards/claim")).toEqual(["owner", "parent", "kid"]);
    for (const [method, path] of [["PUT", "/api/chores/logs/l1/approve"], ["PUT", "/api/chores/submissions/s1/approve"], ["POST", "/api/chores/grades"],
      ["PUT", "/api/chores/kids/kid-1"], ["DELETE", "/api/chores/logs/l1"], ["PUT", "/api/chores/settings"], ["POST", "/api/chores/rewards"], ["DELETE", "/api/photos/a.jpg"]]) {
      expect([path, allowed(method, path)]).toEqual([path, ["owner", "parent"]]);
    }
    expect(allowed("POST", "/api/photos/upload")).toEqual(["owner", "parent", "kid"]);
  });

  it("makes a kid device act only as its own child, whatever it sends", () => {
    const h = harness();
    const kid = h.device("kid", "kid-1").token;
    const log = h.request("POST", "/api/chores/logs", kid, { choreId: "c1", kidId: "kid-2", approved: true, points: 999 });
    expect(log.req.body).toEqual({ kidId: "kid-1", choreId: "c1" });
    expect(h.request("POST", "/api/chores/rewards/claim", kid, { rewardId: "r1", kidId: "kid-2" }).req.body).toEqual({ kidId: "kid-1", rewardId: "r1" });
    expect(h.request("POST", "/api/chores/submissions", kid, { kidId: "kid-2", title: "Car", status: "approved" }).req.body).toEqual({ kidId: "kid-1", title: "Car" });
    expect(h.request("POST", "/api/push/subscribe", kid, { subscription: { endpoint: "e" }, role: "parent", kidId: "kid-2" }).req.body).toEqual({ subscription: { endpoint: "e" }, role: "kid", kidId: "kid-1" });
    expect(h.request("POST", "/api/photos/upload", kid, { files: [{ name: "family.jpg", data: "x" }] }).code).toBe(403);
    expect(log.req.actor).toMatchObject({ role: "kid", kidId: "kid-1" });
    // The undo handler in server.js refuses another child's completion
    expect(readFileSync("server.js", "utf8")).toContain('req.actor.role === "kid" && log.kidId !== req.actor.kidId');
  });

  it("drops a kid device when its child is removed or a parent revokes it", () => {
    const h = harness();
    const kid = h.device("kid", "kid-1").token;
    const other = h.device("kid", "kid-2").token;
    const parentActor = h.access.resolve(`homedash_session=${h.parent().token}`).actor;
    const listed = h.access.overview(parentActor).devices;
    expect(listed.map((d: any) => d.kidId).sort()).toEqual(["kid-1", "kid-2"]);
    h.access.revoke(listed.find((d: any) => d.kidId === "kid-2").id, parentActor);
    expect(h.request("GET", "/api/chores", other).code).toBe(401);
    h.kids.delete("kid-1");
    expect(h.request("GET", "/api/chores", kid).code).toBe(401);
  });

  it("lets parents link kid devices but not wall displays or other people's sessions", () => {
    const h = harness();
    const ownerToken = h.owner();
    const display = h.device("display");
    const parentActor = h.access.resolve(`homedash_session=${h.parent().token}`).actor;
    expect(h.access.createCode({ type: "display", name: "x" }, parentActor).status).toBe(403);
    expect(h.access.createCode({ type: "kid", kidId: "nobody" }, parentActor).status).toBe(400);
    const overview = h.access.overview(parentActor);
    expect(overview.parents).toBeUndefined();
    expect(overview.devices).toEqual([]);
    const ownerSession = h.access.resolve(`homedash_session=${ownerToken}`).session.id;
    expect(h.access.revoke(ownerSession, parentActor).status).toBe(404);
    expect(h.request("GET", "/api/config", display.token).reached).toBe(true);
  });

  it("uses a link code once and only for 10 minutes", () => {
    const h = harness();
    const { code } = h.device("kid", "kid-1");
    expect(h.access.redeemCode({ code, address: "10.0.0.9" }).status).toBe(401);
    const actor = h.access.resolve(`homedash_session=${h.owner()}`).actor;
    const late = h.access.createCode({ type: "display", name: "Hall" }, actor).code;
    h.advance(10 * 60_000 + 1);
    expect(h.access.redeemCode({ code: late, address: "10.0.0.10" }).status).toBe(401);
    const spaced = h.access.createCode({ type: "display", name: "Hall" }, actor).code;
    expect(h.access.redeemCode({ code: ` ${spaced.slice(0, 4).toLowerCase()}-${spaced.slice(4)} `, address: "10.0.0.10" }).status).toBe(200);
  });

  it("limits guessing to 5 tries per 15 minutes, for passwords and codes alike", () => {
    const h = harness();
    for (let i = 0; i < 5; i++) expect(h.access.login({ username: "owner", password: "wrong", address: "1.1.1.1" }).status).toBe(401);
    expect(h.access.login({ username: "owner", password: OWNER_PASSWORD, address: "1.1.1.1" }).status).toBe(429);
    // Another address is not locked out by it, and the lock ends after the window
    expect(h.access.login({ username: "owner", password: OWNER_PASSWORD, address: "2.2.2.2" }).status).toBe(200);
    h.advance(15 * 60_000 + 1);
    expect(h.access.login({ username: "owner", password: OWNER_PASSWORD, address: "1.1.1.1" }).status).toBe(200);
    for (let i = 0; i < 10; i++) expect(h.access.redeemCode({ code: "AAAAAAAA", address: "3.3.3.3" }).status).toBe(401);
    expect(h.access.redeemCode({ code: "AAAAAAAA", address: "3.3.3.3" }).status).toBe(429);
    expect(h.access.login({ username: "nobody", password: "x", address: "4.4.4.4" }).error).toBe(h.access.login({ username: "owner", password: "x", address: "4.4.4.4" }).error);
  });

  it("makes a new parent replace the starting password before anything else", () => {
    const h = harness();
    const added = h.access.addParent({ name: "Bo", username: "bo" });
    const token = h.access.login({ username: "bo", password: added.password, address: "a" }).token;
    expect(h.request("GET", "/api/chores", token).body.code).toBe("password_change_required");
    expect(h.request("POST", "/api/auth/password", token).reached).toBe(true);
    const found = h.access.resolve(`homedash_session=${token}`);
    const change = (next: string) => h.access.changePassword({ actor: found.actor, sessionId: found.session.id, current: added.password, next, address: "a" }).status;
    expect(change("short")).toBe(400);
    expect(change(added.password)).toBe(400);
    expect(change("bos-own-password")).toBe(200);
    expect(h.request("GET", "/api/chores", token).reached).toBe(true);
    expect(h.access.login({ username: "bo", password: added.password, address: "b" }).status).toBe(401);
    expect(h.access.addParent({ name: "Owner", username: "owner" }).status).toBe(400);
    expect(h.access.addParent({ name: "Bo again", username: "BO" }).status).toBe(409);
  });

  it("ends sessions when a password changes, a parent is removed or the owner password is replaced", () => {
    const env = { HOMEDASH_OWNER_PASSWORD: OWNER_PASSWORD };
    const h = harness(env);
    const ownerToken = h.owner();
    const anna = h.parent();
    const second = h.access.login({ username: "anna", password: "annas-own-password", address: "c" }).token;
    expect(h.request("GET", "/api/chores", second).reached).toBe(true);
    h.access.resetParent(anna.id);
    expect(h.request("GET", "/api/chores", second).code).toBe(401);
    expect(h.request("GET", "/api/chores", anna.token).code).toBe(401);
    const third = h.access.login({ username: "anna", password: "annas-own-password", address: "d" });
    expect(third.status).toBe(401);
    h.access.removeParent(anna.id);
    env.HOMEDASH_OWNER_PASSWORD = "another-long-owner-password";
    expect(h.request("GET", "/api/config", ownerToken).code).toBe(401);
  });

  it("signs people out after 90 days without use, but keeps linked devices", () => {
    const h = harness();
    const ownerToken = h.owner();
    const display = h.device("display").token;
    h.advance(91 * 24 * 60 * 60_000);
    expect(h.request("GET", "/api/config", ownerToken).code).toBe(401);
    expect(h.request("GET", "/api/config", display).reached).toBe(true);
  });

  it("refuses changes that do not come from the dashboard's own pages", () => {
    const h = harness();
    const token = h.owner();
    expect(h.request("PUT", "/api/config", token, {}, { origin: "http://evil.example", host: "homedash.local" }).code).toBe(403);
    expect(h.request("PUT", "/api/config", token, {}, { host: "homedash.local" }).code).toBe(403);
    expect(h.request("PUT", "/api/config", token, {}, { "sec-fetch-site": "same-origin" }).reached).toBe(true);
    expect(h.access.allowUpgrade({ headers: { cookie: `homedash_session=${token}`, origin: "http://evil.example", host: "homedash.local" } })).toBe(false);
    expect(h.access.allowUpgrade({ headers: { cookie: `homedash_session=${token}`, ...ORIGIN } })).toBe(true);
    expect(h.access.allowUpgrade({ headers: { cookie: `homedash_session=${h.device("kid", "kid-1").token}`, ...ORIGIN } })).toBe(false);
  });

  it("never stores a password, session token or link code in readable form", () => {
    const h = harness();
    const ownerToken = h.owner();
    const anna = h.parent();
    const device = h.device("display");
    const stored = h.stored();
    for (const secret of [OWNER_PASSWORD, ownerToken, anna.token, anna.startingPassword, "annas-own-password", device.code, device.token]) {
      expect(stored).not.toContain(secret);
    }
  });
});

describe("dashboard settings sent to browsers", () => {
  it("never include the Home Assistant token, and saving without one keeps the stored token", () => {
    const source = readFileSync("server.js", "utf8");
    const block = source.split("// The saved Home Assistant token stays in the container")[1].split("// Parents adjust chore reminders")[0];
    let file = JSON.stringify({ haUrl: "http://ha.local:8123", haToken: "ha-secret-token", theme: "glass" });
    const routes = new Map<string, Function>();
    const app = { get: (p: string, h: Function) => routes.set(`GET ${p}`, h), put: (p: string, h: Function) => routes.set(`PUT ${p}`, h) };
    const fs = { readFileSync: () => file, writeFileSync: (_p: string, content: string) => { file = content; } };
    new Function("app", "fs", "CONFIG_PATH", "createConfigBackup", "//" + block)(app, fs, "/data/config.json", () => undefined);
    const call = (key: string, body?: any) => {
      let sent: any;
      const res = { set: () => res, status: () => res, json: (payload: any) => { sent = payload; return res; } };
      routes.get(key)!({ body }, res);
      return sent;
    };
    const shown = call("GET /api/config");
    expect(JSON.stringify(shown)).not.toContain("ha-secret-token");
    expect(shown).toMatchObject({ haToken: "", haTokenConfigured: true, theme: "glass" });
    const saved = call("PUT /api/config", { ...shown, theme: "dark" });
    expect(JSON.stringify(saved)).not.toContain("ha-secret-token");
    expect(JSON.parse(file)).toEqual({ haUrl: "http://ha.local:8123", haToken: "ha-secret-token", theme: "dark" });
    call("PUT /api/config", { ...shown, haToken: "new-token" });
    expect(JSON.parse(file).haToken).toBe("new-token");
  });
});
