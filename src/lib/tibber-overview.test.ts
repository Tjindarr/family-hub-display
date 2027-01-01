import { describe, expect, it } from "vitest";
import { cheapestWindow, demoTibberOverview, hourlyPrices, monthComparison, normalizeTibberOverview, priceStats, tibberOverviewSections, todayTotals, type TibberPrice } from "./tibber-overview";

const price = (startsAt: string, total: number | null): TibberPrice => ({ startsAt, total, energy: null, tax: null });
const hourly = (date: string, totals: (number | null)[]) => totals.map((t, h) => price(`${date}T${String(h).padStart(2, "0")}:00:00.000+01:00`, t));

describe("Tibber Overview calculations", () => {
  it("finds the cheapest uninterrupted period among prices from now on", () => {
    const prices = hourly("2027-01-01", [0.1, 0.1, 0.9, 0.8, 0.3, 0.2, 0.7, 0.6]);
    // 03:30 local: the 00–02 bargain is over; the hour in progress (03) still counts.
    const window = cheapestWindow(prices, 2, new Date("2027-01-01T03:30:00+01:00"));
    expect(window?.startsAt).toBe("2027-01-01T04:00:00.000+01:00");
    expect(new Date(window!.endsAt).getTime()).toBe(Date.parse("2027-01-01T06:00:00+01:00"));
    expect(window?.average).toBeCloseTo(0.25);
  });
  it("includes tomorrow once published and measures quarter-hour prices in hours", () => {
    const quarters = [0.8, 0.8, 0.8, 0.8, 0.2, 0.2, 0.2, 0.2, 0.9, 0.9].map((t, q) => price(new Date(Date.parse("2027-01-01T23:00:00+01:00") + q * 900_000).toISOString(), t));
    const window = cheapestWindow(quarters, 1, new Date("2027-01-01T22:00:00+01:00"));
    expect(Date.parse(window!.startsAt)).toBe(Date.parse("2027-01-02T00:00:00+01:00"));
    expect(window?.average).toBeCloseTo(0.2);
  });
  it("never builds a period across a gap, a missing price or too few prices", () => {
    const now = new Date("2027-01-01T00:00:00+01:00");
    const gap = [price("2027-01-01T00:00:00+01:00", 0.1), price("2027-01-01T01:00:00+01:00", 0.9), price("2027-01-01T03:00:00+01:00", 0.1), price("2027-01-01T04:00:00+01:00", 0.5)];
    expect(cheapestWindow(gap, 2, now)?.startsAt).toBe("2027-01-01T03:00:00+01:00");
    expect(cheapestWindow(hourly("2027-01-01", [0.1, null, 0.2]), 2, now)).toBeNull();
    expect(cheapestWindow(hourly("2027-01-01", [0.1]), 2, now)).toBeNull();
  });
  it("reports today's lowest, average and highest price without tomorrow's", () => {
    const prices = [...hourly("2027-01-01", [0.4, 0.8, 1.2]), ...hourly("2027-01-02", [0.1, 5])];
    expect(priceStats(prices, "2027-01-01")).toEqual({ min: 0.4, max: 1.2, average: expect.closeTo(0.8) });
    expect(priceStats(prices, "2027-01-03")).toBeNull();
  });
  it("averages quarter-hours into hourly prices", () => {
    const quarters = [0.2, 0.4, 0.6, 0.8].map((t, q) => price(`2027-01-01T05:${String(q * 15).padStart(2, "0")}:00.000+01:00`, t));
    expect(hourlyPrices(quarters)).toEqual([expect.objectContaining({ startsAt: "2027-01-01T05:00:00.000+01:00", total: expect.closeTo(0.5) })]);
  });
  it("uses the Pulse's running totals for today when live, otherwise only reported hours", () => {
    const overview = normalizeTibberOverview({ timeZone: "Europe/Stockholm", hourly: { nodes: [
      { from: "2026-12-31T23:00:00.000+01:00", consumption: 9, cost: 9 },
      { from: "2027-01-01T00:00:00.000+01:00", consumption: 1.5, cost: 1 },
      { from: "2027-01-01T01:00:00.000+01:00", consumption: 0.5, cost: 0.25 },
    ] } }, new Date("2027-01-01T12:00:00Z"));
    expect(todayTotals(overview)).toEqual({ consumption: 2, cost: 1.25, source: "reported" });
    expect(todayTotals(overview, { accumulatedConsumption: 7.5, accumulatedCost: 6 })).toEqual({ consumption: 7.5, cost: 6, source: "live" });
  });
  it("shows no reading rather than zero when Tibber has reported nothing today", () => {
    const overview = normalizeTibberOverview({ timeZone: "Europe/Stockholm" }, new Date("2027-01-01T12:00:00Z"));
    expect(todayTotals(overview)).toEqual({ consumption: null, cost: null, source: "reported" });
    expect(overview.productionDays).toBeNull();
    expect(overview.liveAvailable).toBe(false);
  });
  it("compares this month with last month and resets on the 1st, across a year change", () => {
    const days = [
      { key: "2026-11-30", consumption: 99, cost: 99 },
      { key: "2026-12-01", consumption: 20, cost: 10 }, { key: "2026-12-02", consumption: 30, cost: 20 },
      { key: "2027-01-01", consumption: 8, cost: 4 }, { key: "2027-01-02", consumption: null, cost: null },
    ];
    const result = monthComparison(days, "2027-01-02");
    expect(result.current).toEqual({ month: "2027-01", consumption: 8, cost: 4, averagePerDay: 8 });
    expect(result.previous).toEqual({ month: "2026-12", consumption: 50, cost: 30, averagePerDay: 25 });
    expect(monthComparison(days, "2027-02-01").current).toEqual({ month: "2027-02", consumption: null, cost: null, averagePerDay: null });
  });
  it("drops unknown section names and keeps the chosen order", () => {
    expect(tibberOverviewSections({ sections: ["home", "bogus", "price"] })).toEqual(["home", "price"]);
    expect(tibberOverviewSections({})).toContain("priceChart");
  });
  it("has demo data for every section", () => {
    const demo = demoTibberOverview(new Date("2027-01-01T12:00:00Z"));
    expect(demo.prices).toHaveLength(192);
    expect(demo.current?.total).not.toBeNull();
    expect(cheapestWindow(demo.prices, 2, new Date("2027-01-01T12:00:00Z"))).not.toBeNull();
    expect(demo.months).toHaveLength(12);
    expect(demo.productionDays?.length).toBeGreaterThan(14);
    expect(monthComparison(demo.days, demo.today).previous.consumption).toBeGreaterThan(0);
  });
});
