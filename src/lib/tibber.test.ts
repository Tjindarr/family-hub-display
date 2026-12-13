import { describe, expect, it } from "vitest";
import { clampTibberDays, demoTibberData, normalizeTibberHome, tibberTotals } from "./tibber";

describe("Tibber history", () => {
  it("totals this month independently of the chart range and includes reported usage today", () => {
    const home = { timeZone: "Europe/Stockholm", consumption: { nodes: [
      { from: "2026-11-30T00:00:00+01:00", consumption: 999, cost: 999 },
      { from: "2026-12-01T00:00:00+01:00", consumption: 10, cost: 7 },
      { from: "2026-12-13T00:00:00+01:00", to: "2026-12-14T00:00:00+01:00", consumption: 5, cost: 2 },
    ] } };
    const now = new Date("2026-12-13T12:00:00Z");
    const short = normalizeTibberHome(home, 2, now);
    const long = normalizeTibberHome(home, 30, now);
    expect(short.monthDays).toHaveLength(13);
    expect(short.monthDays).toEqual(long.monthDays);
    expect(tibberTotals(short.monthDays)).toEqual({ consumption: 15, cost: 9, incomplete: true });
    expect(short.days.every((d) => d.consumption === null)).toBe(true);
  });
  it("resets monthly totals on the 1st in the home's time zone without carrying the previous month", () => {
    const home = { timeZone: "Europe/Stockholm", consumption: { nodes: [
      { from: "2026-12-31T00:00:00+01:00", consumption: 20, cost: 10 },
      { from: "2027-01-01T00:00:00+01:00", consumption: 2, cost: 1 },
    ] } };
    const data = normalizeTibberHome(home, 7, new Date("2026-12-31T23:30:00Z"));
    expect(data.month).toBe("2027-01");
    expect(data.monthDays).toEqual([{ date: "2027-01-01", consumption: 2, cost: 1 }]);
    expect(tibberTotals(data.monthDays)).toEqual({ consumption: 2, cost: 1, incomplete: false });
  });
  it("keeps unavailable monthly readings unknown rather than showing a fabricated zero", () => {
    const data = normalizeTibberHome({ timeZone: "Europe/Stockholm" }, 7, new Date("2027-01-01T12:00:00Z"));
    expect(tibberTotals(data.monthDays)).toEqual({ consumption: null, cost: null, incomplete: true });
  });
  it("gives demo month totals that do not change with the chart range", () => {
    const now = new Date("2026-12-31T12:00:00Z");
    expect(demoTibberData(2, now).monthDays).toHaveLength(31);
    expect(demoTibberData(2, now).monthDays).toEqual(demoTibberData(30, now).monthDays);
  });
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