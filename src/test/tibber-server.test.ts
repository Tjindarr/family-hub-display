// Exercise the existing Docker server's Tibber handlers without starting its HA/push schedulers.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { timingSafeEqual } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

function harness(token = "test-tibber-token") {
  const routes = new Map<string, Function>();
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { viewer: { homes: [{ id: "home-1", appNickname: "Test home", consumption: { nodes: [] } }] } } }) });
  const source = readFileSync("server.js", "utf8").split("// ── Tibber API")[1].split("// --- Config API ---")[0];
  runInNewContext("// ── Tibber API" + source, {
    app: { get: (path: string, handler: Function) => routes.set(path, handler) },
    getHAConfig: () => ({ haToken: "test-dashboard-token" }),
    crypto: { timingSafeEqual }, Buffer, process: { env: { TIBBER_API_TOKEN: token } }, fetch,
    AbortSignal: { timeout: () => undefined },
  });
  async function call(path: string, options: any = {}) {
    const res = { code: 200, body: undefined as any, status(code: number) { this.code = code; return this; }, json(body: any) { this.body = body; return this; }, set() { return this; } };
    await routes.get(path)!({ headers: { authorization: "Bearer test-dashboard-token" }, params: { homeId: "home-1" }, query: { days: "7" }, ...options }, res);
    return res;
  }
  return { call, fetch };
}

describe("Docker Tibber API", () => {
  it("rejects unauthenticated callers before contacting Tibber", async () => {
    const { call, fetch } = harness();
    const result = await call("/api/tibber/homes", { headers: {} });
    expect(result.code).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
    expect((await call("/api/tibber/homes", { headers: { authorization: "é".repeat(27) } })).code).toBe(401);
  });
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