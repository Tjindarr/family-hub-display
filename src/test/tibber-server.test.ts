// Exercise the existing Docker server's Tibber handlers without starting its HA/push schedulers.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

function harness(token = "test-tibber-token") {
  const routes = new Map<string, Function>();
  const sockets: any[] = [];
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { viewer: { homes: [{ id: "home-1", appNickname: "Test home", consumption: { nodes: [] } }] } } }) });
  const source = readFileSync("server.js", "utf8").split("// ── Tibber API")[1].split("// --- Config API ---")[0];
  runInNewContext("// ── Tibber API" + source, {
    app: { get: (path: string, handler: Function) => routes.set(path, handler) },
    Buffer, process: { env: { TIBBER_API_TOKEN: token } }, fetch,
    AbortSignal: { timeout: () => undefined },
    WebSocket: function (this: any, url: string, protocol: string) {
      this.url = url; this.protocol = protocol; this.readyState = 1; this.sent = []; this.handlers = {};
      this.on = (event: string, handler: Function) => { this.handlers[event] = handler; };
      this.send = (message: string) => this.sent.push(JSON.parse(message));
      this.terminate = () => { this.readyState = 3; };
      sockets.push(this);
    },
    setInterval: () => ({ unref() {} }), clearInterval: () => undefined,
  });
  async function call(path: string, options: any = {}) {
    const res = { code: 200, body: undefined as any, status(code: number) { this.code = code; return this; }, json(body: any) { this.body = body; return this; }, set() { return this; } };
    await routes.get(path)!({ headers: { authorization: "Bearer test-dashboard-token" }, params: { homeId: "home-1" }, query: { days: "7" }, ...options }, res);
    return res;
  }
  return { call, fetch, sockets };
}

describe("Docker Tibber API", () => {
  it("explains missing server credentials without leaking data", async () => {
    const { call, fetch } = harness("");
    expect((await call("/api/tibber/homes")).code).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("validates the 2–30 day range on the server", async () => {
    const { call, fetch } = harness();
    expect((await call("/api/tibber/homes/:homeId/data", { query: { days: "31" } })).code).toBe(400);
    expect((await call("/api/tibber/homes/:homeId/data", { query: { days: "1" } })).code).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("requests daily cost and quarter-hour prices, caches requests, and only returns the selected home", async () => {
    const { call, fetch } = harness();
    const result = await call("/api/tibber/homes/:homeId/data");
    expect(result.code).toBe(200);
    expect(result.body.id).toBe("home-1");
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("https://api.tibber.com/v1-beta/gql");
    const request = JSON.parse(options.body);
    expect(request.variables.last).toBe(32);
    expect(request.query).toContain("consumption(resolution: DAILY");
    expect(request.query).toContain("QUARTER_HOURLY");
    expect(request.query).toContain("cost currency");
    await call("/api/tibber/homes/:homeId/data");
    await call("/api/tibber/homes/:homeId/data", { query: { days: "2" } });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await call("/api/tibber/homes/:homeId/data", { params: { homeId: "other-home" } })).code).toBe(404);
  });
  it("handles GraphQL errors even when Tibber returns HTTP 200", async () => {
    const { call, fetch } = harness();
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ errors: [{ message: "private upstream detail" }] }) });
    const result = await call("/api/tibber/homes");
    expect(result.code).toBe(502);
    expect(result.body.error).not.toContain("private upstream detail");
  });
});
const viewer = (data: any) => ({ ok: true, json: async () => ({ data: { viewer: data } }) });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("Docker Tibber Overview API", () => {
  it("asks for prices, hourly, daily and monthly usage and returns only the chosen home", async () => {
    const { call, fetch } = harness();
    fetch.mockResolvedValueOnce(viewer({ home: { id: "home-1", timeZone: "Europe/Stockholm" } }));
    const result = await call("/api/tibber/homes/:homeId/overview", { query: {} });
    expect(result.code).toBe(200);
    expect(result.body.id).toBe("home-1");
    const request = JSON.parse(fetch.mock.calls[0][1].body);
    expect(request.variables).toEqual({ id: "home-1" });
    for (const part of ["today {", "tomorrow {", "resolution: HOURLY", "resolution: DAILY", "resolution: MONTHLY", "realTimeConsumptionEnabled"]) expect(request.query).toContain(part);
    expect(request.query).not.toContain("production(");
    expect(JSON.stringify(result.body)).not.toContain("test-tibber-token");
    await call("/api/tibber/homes/:homeId/overview", { query: {} });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("rejects a malformed home ID before calling Tibber", async () => {
    const { call, fetch } = harness();
    expect((await call("/api/tibber/homes/:homeId/overview", { params: { homeId: 'x") { id } }' }, query: {} })).code).toBe(400);
    expect((await call("/api/tibber/homes/:homeId/live", { params: { homeId: 'x"' } })).code).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("still returns prices and usage when the home reports no production", async () => {
    const { call, fetch } = harness();
    fetch.mockResolvedValueOnce(viewer({ home: { id: "home-1" } }));
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ errors: [{ message: "no production" }] }) });
    const result = await call("/api/tibber/homes/:homeId/overview", { query: { production: "1" } });
    expect(result.code).toBe(200);
    expect(result.body.productionDaily).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("reports live readings unavailable without opening a connection when the home has no working Pulse", async () => {
    const { call, fetch, sockets } = harness();
    fetch.mockResolvedValueOnce(viewer({ websocketSubscriptionUrl: "wss://live.example/sub", home: { features: { realTimeConsumptionEnabled: false } } }));
    expect((await call("/api/tibber/homes/:homeId/live")).body).toEqual({ available: null, connected: false, reading: null });
    await flush();
    expect((await call("/api/tibber/homes/:homeId/live")).body).toEqual({ available: false, connected: false, reading: null });
    expect(sockets).toHaveLength(0);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("subscribes once with the server token and serves the latest Pulse reading", async () => {
    const { call, fetch, sockets } = harness();
    fetch.mockResolvedValueOnce(viewer({ websocketSubscriptionUrl: "wss://live.example/sub", home: { features: { realTimeConsumptionEnabled: true } } }));
    await call("/api/tibber/homes/:homeId/live");
    await flush();
    await call("/api/tibber/homes/:homeId/live");
    expect(sockets).toHaveLength(1);
    const socket = sockets[0];
    expect([socket.url, socket.protocol]).toEqual(["wss://live.example/sub", "graphql-transport-ws"]);
    socket.handlers.open();
    expect(socket.sent[0]).toEqual({ type: "connection_init", payload: { token: "test-tibber-token" } });
    socket.handlers.message(JSON.stringify({ type: "connection_ack" }));
    expect(socket.sent[1].payload.query).toContain('liveMeasurement(homeId: "home-1")');
    socket.handlers.message(JSON.stringify({ type: "next", payload: { data: { liveMeasurement: { power: 1234, accumulatedConsumption: 5.5 } } } }));
    const result = await call("/api/tibber/homes/:homeId/live");
    expect(result.body).toEqual({ available: true, connected: true, reading: { power: 1234, accumulatedConsumption: 5.5 } });
    expect(JSON.stringify(result.body)).not.toContain("test-tibber-token");
    // A dropped connection is not retried immediately.
    socket.handlers.close();
    await call("/api/tibber/homes/:homeId/live");
    await flush();
    expect(sockets).toHaveLength(1);
  });
});
