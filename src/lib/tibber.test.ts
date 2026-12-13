import { describe, expect, it } from "vitest";
import { clampTibberDays, demoTibberData, normalizeTibberHome, tibberTotals } from "./tibber";

describe("Tibber history", () => {
  it("limits the owner-selected range to 2–30 complete days", () => {
    expect(clampTibberDays(1)).toBe(2);
    expect(clampTibberDays(31)).toBe(30);
    expect(clampTibberDays(14)).toBe(14);
    expect(clampTibberDays(NaN)).toBe(7);
    expect(demoTibberData(30).days).toHaveLength(30);
  });
  it("uses the home's calendar day rather than the browser's time zone", () => {
    const data = normalizeTibberHome({ timeZone: "Europe/Stockholm" }, 2, new Date("2026-12-12T23:30:00Z"));
    expect(data.days.map((d) => d.date)).toEqual(["2026-12-11", "2026-12-12"]);
  });
  it("handles DST boundaries without losing or duplicating a calendar day", () => {
    const data = normalizeTibberHome({ timeZone: "Europe/Stockholm" }, 3, new Date("2026-03-30T10:00:00Z"));
    expect(data.days.map((d) => d.date)).toEqual(["2026-03-27", "2026-03-28", "2026-03-29"]);
  });
  it("uses Tibber's reported daily cost, never today's price multiplied by history", () => {
    const data = normalizeTibberHome({
      timeZone: "Europe/Stockholm", currentSubscription: { priceInfo: { current: { total: 2, currency: "SEK" } } },
      consumption: { nodes: [{ from: "2026-12-12T00:00:00+01:00", to: "2026-12-13T00:00:00+01:00", consumption: 10, cost: 7, currency: "SEK" }] },
    }, 2, new Date("2026-12-13T12:00:00Z"));
    expect(data.currentPrice).toBe(2);
    expect(data.days[1]).toEqual({ date: "2026-12-12", consumption: 10, cost: 7 });
    expect(tibberTotals(data.days)).toEqual({ consumption: 10, cost: 7, incomplete: true });
  });
  it("preserves zero readings and negative costs, leaving missing readings blank", () => {
    const data = normalizeTibberHome({ timeZone: "Europe/Stockholm", consumption: { nodes: [
      { from: "2026-12-11T00:00:00+01:00", consumption: 0, cost: 0 },
      { from: "2026-12-12T00:00:00+01:00", consumption: 5, cost: -1 },
    ] } }, 3, new Date("2026-12-13T12:00:00Z"));
    expect(data.days[0]).toEqual({ date: "2026-12-10", consumption: null, cost: null });
    expect(data.days[1].cost).toBe(0);
    expect(data.days[2].cost).toBe(-1);
    expect(tibberTotals(data.days).cost).toBe(-1);
    expect(tibberTotals([{ date: "2026-12-10", consumption: null, cost: null }]).cost).toBeNull();
  });
  it("excludes today's unfinished bucket", () => {
    const data = normalizeTibberHome({ timeZone: "Europe/Stockholm", consumption: { nodes: [
      { from: "2026-12-13T00:00:00+01:00", to: "2026-12-14T00:00:00+01:00", consumption: 99, cost: 50 },
    ] } }, 2, new Date("2026-12-13T12:00:00Z"));
    expect(data.days.every((d) => d.consumption === null)).toBe(true);
  });
});