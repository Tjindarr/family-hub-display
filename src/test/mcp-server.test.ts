// Exercise the Docker server's agent (MCP) tools against the real chore handlers, without /data, HA or push.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { getKidAvailablePoints } from "@/lib/chores-types";

const require = createRequire(import.meta.url);
const mcp = require("../../mcp-server.cjs");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const TOKEN = "a-long-agent-access-key-123";
const SECRET_CONFIG = {
  haUrl: "http://ha.local:8123", haToken: "ha-secret-token", theme: "glass",
  widgetOrder: ["tibber_1"], calendars: [{ name: "Family", apiKey: "cal-secret", password: "pw-secret" }],
};

function harness(options: { readOnly?: boolean } = {}) {
  let chores: any = {
    kids: [{ id: "kid-1", name: "Alex", avatar: "🙂", color: "1 1% 1%" }], chores: [{ id: "chore-1", title: "Dishes", points: 10 }],
    logs: [], badges: [], kidBadges: [], rewards: [{ id: "reward-1", title: "Movie", pointsCost: 15 }], rewardClaims: [],
    submissions: [{ id: "sub-1", kidId: "kid-1", title: "Washed the car", points: 5, submittedAt: "2026-12-30T10:00:00.000Z", status: "pending" }],
  };
  let config: any = structuredClone(SECRET_CONFIG);
  const writeConfig = vi.fn((next: any) => { config = next; });
  const sendPush = vi.fn();
  // Run the real chore routes from server.js with in-memory storage.
  const source = readFileSync("server.js", "utf8").split("// ── Shared routes")[1].split("// --- Push Notification API ---")[0];
  const sandbox: any = {
    app: { get() {}, post() {}, put() {}, delete() {} }, sendPush, kidPoints: mcp.kidPoints, console, Promise, Math, Date, Number, Set,
    readChores: () => structuredClone(chores), writeChores: (next: any) => { chores = structuredClone(next); },
    uid: (() => { let n = 0; return () => `id-${++n}`; })(),
  };
  runInNewContext("// ── Shared routes" + source + "\nthis.callRoute = callRoute;", sandbox);
  const deps = {
    callRoute: sandbox.callRoute, readChores: () => structuredClone(chores), readConfig: () => structuredClone(config), writeConfig,
    getHAStates: () => ({ connected: true, states: [
      { entity_id: "sensor.kitchen_temp", state: "21.5", attributes: { friendly_name: "Kitchen", unit_of_measurement: "°C" } },
      { entity_id: "camera.door", state: "idle", attributes: { friendly_name: "Door", access_token: "cam-secret", entity_picture: "/x?token=cam-secret" } },
    ] }),
    getTibberHomes: async () => [], listPhotos: () => [], readOnly: options.readOnly,
  };
  async function connect() {
    const server = mcp.createMcpServer(deps);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1.0.0" });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    const call = async (name: string, args: any = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const text = result.content[0].text;
      return { isError: !!result.isError, text, data: result.isError ? undefined : JSON.parse(text) };
    };
    return { client, call };
  }
  return { connect, writeConfig, sendPush, getChores: () => chores, getConfig: () => config };
}

describe("agent access key", () => {
  it("is completely off unless a long enough key is configured", () => {
    expect(mcp.authorizeMcp(`Bearer ${TOKEN}`, {})).toBe(404);
    expect(mcp.authorizeMcp("Bearer short", { MCP_API_TOKEN: "short" })).toBe(404);
  });
  it("requires the exact key", () => {
    const env = { MCP_API_TOKEN: TOKEN };
    expect(mcp.authorizeMcp(undefined, env)).toBe(401);
    expect(mcp.authorizeMcp("Bearer wrong-key-of-similar-length!", env)).toBe(401);
    expect(mcp.authorizeMcp(TOKEN, env)).toBe(401);
    expect(mcp.authorizeMcp("é".repeat(`Bearer ${TOKEN}`.length), env)).toBe(401);
    expect(mcp.authorizeMcp(`Bearer ${TOKEN}`, env)).toBe(200);
  });
});

describe("agent tools", () => {
  it("never returns stored credentials", async () => {
    const { connect } = harness();
    const { call } = await connect();
    const overview = await call("get_dashboard_settings");
    const all = await call("get_dashboard_settings", { sections: overview.data.sections.map((s: any) => s.name) });
    const cameras = await call("get_home_states", { domain: "camera", include_attributes: true });
    for (const text of [overview.text, all.text, cameras.text]) {
      for (const secret of ["ha-secret-token", "cal-secret", "pw-secret", "cam-secret"]) expect(text).not.toContain(secret);
    }
    expect(all.data.theme).toBe("glass");
    expect(all.data.calendars[0].name).toBe("Family");
  });

  it("offers no device control and hides every change tool when read-only", async () => {
    const names = async (readOnly: boolean) => (await (await harness({ readOnly }).connect()).client.listTools()).tools;
    const full = await names(false);
    const readOnly = await names(true);
    expect(full.some((t: any) => /service|turn_|toggle/.test(t.name))).toBe(false);
    expect(full.map((t: any) => t.name)).toContain("review_submission");
    expect(readOnly.length).toBeGreaterThan(5);
    expect(readOnly.every((t: any) => t.annotations.readOnlyHint === true)).toBe(true);
    expect(full.find((t: any) => t.name === "delete_chore").annotations.destructiveHint).toBe(true);
  });

  it("approving a submission awards the same points the app shows", async () => {
    const h = harness();
    const { call } = await h.connect();
    expect((await call("review_submission", { submission_id: "sub-1", decision: "approve", points: 20 })).isError).toBe(false);
    const c = h.getChores();
    const appPoints = getKidAvailablePoints("kid-1", c.logs, c.chores, c.rewardClaims, c.rewards, c.grades);
    expect(appPoints).toBe(20);
    const overview = await call("get_chores_overview");
    expect(overview.data.kids[0].points.available).toBe(20);
    expect((await call("review_submission", { submission_id: "sub-1", decision: "approve", points: 20 })).isError).toBe(true);
    expect(h.getChores().logs).toHaveLength(1);
  });

  it("lets a kid spend submission points on a reward, and refuses when short", async () => {
    const h = harness();
    const { call } = await h.connect();
    expect((await call("claim_reward", { reward_id: "reward-1", kid_id: "kid-1" })).text).toBe("Not enough points");
    await call("review_submission", { submission_id: "sub-1", decision: "approve", points: 20 });
    expect((await call("claim_reward", { reward_id: "reward-1", kid_id: "kid-1" })).isError).toBe(false);
    expect((await call("get_chores_overview")).data.kids[0].points).toMatchObject({ earned: 20, spent: 15, available: 5 });
    expect((await call("claim_reward", { reward_id: "reward-1", kid_id: "kid-1" })).isError).toBe(true);
  });

  it("completes chores through the app's handler and rejects unknown kids or chores", async () => {
    const h = harness();
    const { call } = await h.connect();
    expect((await call("complete_chore", { chore_id: "nope", kid_id: "kid-1" })).isError).toBe(true);
    expect((await call("complete_chore", { chore_id: "chore-1", kid_id: "nope" })).isError).toBe(true);
    const done = await call("complete_chore", { chore_id: "chore-1", kid_id: "kid-1" });
    expect(done.data.choreId).toBe("chore-1");
    expect(h.sendPush).toHaveBeenCalled();
    expect((await call("get_chores_overview")).data.kids[0].points.available).toBe(10);
  });

  it("backs settings changes with stored secrets intact and refuses connection changes", async () => {
    const h = harness();
    const { call } = await h.connect();
    expect((await call("update_dashboard_settings", { sections: { haToken: "stolen" } })).isError).toBe(true);
    expect((await call("update_dashboard_settings", { sections: { haUrl: "http://evil" } })).isError).toBe(true);
    expect(h.writeConfig).not.toHaveBeenCalled();
    const read = await call("get_dashboard_settings", { sections: ["calendars"] });
    read.data.calendars[0].name = "Renamed";
    expect((await call("update_dashboard_settings", { sections: { calendars: read.data.calendars, theme: "dark" } })).isError).toBe(false);
    expect(h.getConfig()).toMatchObject({ haToken: "ha-secret-token", theme: "dark", calendars: [{ name: "Renamed", apiKey: "cal-secret", password: "pw-secret" }] });
  });
});

describe("Tibber summary for agents", () => {
  it("sums the current month, keeps missing readings null and excludes the unfinished day", () => {
    const node = (day: string, month: string, kwh: number | null, cost: number | null) => ({ from: `2026-${month}-${day}T00:00:00.000+01:00`, to: new Date(new Date(`2026-${month}-${day}T00:00:00.000+01:00`).getTime() + 86400000).toISOString(), consumption: kwh, cost, currency: "SEK" });
    const result = mcp.summarizeTibberHome({ id: "h", timeZone: "Europe/Stockholm", consumption: { nodes: [node("30", "11", 9, 9), node("01", "12", 10, 20), node("02", "12", null, null), node("03", "12", 4, 8)] } }, 2, new Date("2026-12-03T12:00:00+01:00"));
    expect(result.monthToDate).toMatchObject({ month: "2026-12", kwh: 14, cost: 28, daysWithoutReadings: 1 });
    expect(result.days).toEqual([{ date: "2026-12-01", kwh: 10, cost: 20, currency: "SEK" }, { date: "2026-12-02", kwh: null, cost: null, currency: "SEK" }]);
  });
});
