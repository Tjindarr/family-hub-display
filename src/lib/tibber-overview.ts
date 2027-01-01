// Pure helpers for the Tibber Overview widget. Tibber timestamps carry the home's UTC offset,
// so the first 10 characters are the local date and characters 11–13 the local hour.
import { tibberRequest } from "@/lib/tibber";

export const TIBBER_OVERVIEW_SECTIONS = ["price", "priceChart", "cheapest", "today", "hourly", "month", "months", "live", "solar", "battery", "home"] as const;
export type TibberOverviewSection = typeof TIBBER_OVERVIEW_SECTIONS[number];
export const DEFAULT_TIBBER_OVERVIEW_SECTIONS: TibberOverviewSection[] = ["price", "priceChart", "cheapest", "today", "hourly", "month"];
export const TIBBER_SECTION_LABELS: Record<TibberOverviewSection, string> = {
  price: "Price now", priceChart: "Prices today and tomorrow", cheapest: "Cheapest time", today: "Today", hourly: "Hourly usage",
  month: "This month", months: "Months", live: "Live power (Pulse)", solar: "Solar export", battery: "Battery", home: "Home details",
};

/** Enabled sections in display order; unknown names from older or hand-edited settings are dropped. */
export function tibberOverviewSections(config: { sections?: string[] }): TibberOverviewSection[] {
  const known = new Set<string>(TIBBER_OVERVIEW_SECTIONS);
  return (config.sections || DEFAULT_TIBBER_OVERVIEW_SECTIONS).filter((s): s is TibberOverviewSection => known.has(s));
}

export interface TibberPrice { startsAt: string; total: number | null; energy: number | null; tax: number | null; level?: string }
export interface TibberUsage { key: string; consumption: number | null; cost: number | null }
export interface TibberProduction { key: string; production: number | null; profit: number | null }
export interface TibberLiveReading {
  timestamp?: string; power?: number | null; accumulatedConsumption?: number | null; accumulatedCost?: number | null;
  accumulatedProduction?: number | null; accumulatedReward?: number | null; accumulatedConsumptionLastHour?: number | null;
  minPower?: number | null; averagePower?: number | null; maxPower?: number | null; powerProduction?: number | null;
  voltagePhase1?: number | null; voltagePhase2?: number | null; voltagePhase3?: number | null;
  currentL1?: number | null; currentL2?: number | null; currentL3?: number | null; signalStrength?: number | null; currency?: string | null;
}
export interface TibberLive { available: boolean | null; connected: boolean; reading: TibberLiveReading | null }
export interface TibberOverview {
  homeName: string; currency: string; timeZone: string; today: string; liveAvailable: boolean;
  current: TibberPrice | null; prices: TibberPrice[];
  /** Hourly readings, keyed "YYYY-MM-DDTHH". */
  hours: TibberUsage[];
  /** Daily readings, keyed "YYYY-MM-DD". */
  days: TibberUsage[];
  /** Monthly readings, keyed "YYYY-MM". */
  months: TibberUsage[];
  productionDays: TibberProduction[] | null; productionMonths: TibberProduction[] | null;
  info: { gridCompany?: string; priceArea?: string; mainFuse?: number; estimatedAnnual?: number };
}

const num = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;

export function localDate(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function previousDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function normalizeTibberOverview(home: any, now = new Date()): TibberOverview {
  const price = (p: any): TibberPrice => ({ startsAt: p.startsAt, total: num(p.total), energy: num(p.energy), tax: num(p.tax), level: p.level || undefined });
  const info = home.currentSubscription?.priceInfo || {};
  const prices = [...(info.today || []), ...(info.tomorrow || [])].filter((p: any) => typeof p?.startsAt === "string").map(price)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const usage = (nodes: any[] | undefined, length: number): TibberUsage[] => (nodes || []).filter((n) => typeof n?.from === "string")
    .map((n) => ({ key: n.from.slice(0, length), consumption: num(n.consumption), cost: num(n.cost) }));
  const production = (nodes: any[] | undefined, length: number): TibberProduction[] | null => Array.isArray(nodes)
    ? nodes.filter((n) => typeof n?.from === "string").map((n) => ({ key: n.from.slice(0, length), production: num(n.production), profit: num(n.profit) })) : null;
  const all = [...(home.daily?.nodes || []), ...(home.hourly?.nodes || []), ...(home.monthly?.nodes || [])];
  const meter = home.meteringPointData || {};
  return {
    homeName: home.appNickname || home.address?.address1 || "Tibber home",
    currency: info.current?.currency || all.find((n: any) => n?.currency)?.currency || "",
    timeZone: home.timeZone || "Europe/Stockholm",
    today: localDate(home.timeZone || "Europe/Stockholm", now),
    liveAvailable: !!home.features?.realTimeConsumptionEnabled,
    current: info.current?.startsAt ? price(info.current) : null,
    prices,
    hours: usage(home.hourly?.nodes, 13), days: usage(home.daily?.nodes, 10), months: usage(home.monthly?.nodes, 7),
    productionDays: production(home.productionDaily?.nodes, 10), productionMonths: production(home.productionMonthly?.nodes, 7),
    info: { gridCompany: meter.gridCompany || undefined, priceArea: meter.priceAreaCode || undefined, mainFuse: num(home.mainFuseSize) ?? undefined, estimatedAnnual: num(meter.estimatedAnnualConsumption) ?? undefined },
  };
}

/** Lowest, average and highest total price of one local date; null when Tibber has published none. */
export function priceStats(prices: TibberPrice[], date: string) {
  const values = prices.filter((p) => p.startsAt.startsWith(date)).map((p) => p.total).filter((v): v is number => v !== null);
  if (!values.length) return null;
  return { min: Math.min(...values), max: Math.max(...values), average: values.reduce((a, b) => a + b, 0) / values.length };
}

/** Average quarter-hour prices into one price per local hour. */
export function hourlyPrices(prices: TibberPrice[]): TibberPrice[] {
  const groups = new Map<string, TibberPrice[]>();
  prices.forEach((p) => { const key = p.startsAt.slice(0, 13); groups.set(key, [...(groups.get(key) || []), p]); });
  const avg = (items: TibberPrice[], field: "total" | "energy" | "tax") => {
    const values = items.map((p) => p[field]).filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  };
  return [...groups.values()].map((items) => ({ startsAt: items[0].startsAt, total: avg(items, "total"), energy: avg(items, "energy"), tax: avg(items, "tax"), level: items[0].level }));
}

function slotMinutes(prices: TibberPrice[]): number {
  for (let i = 1; i < prices.length; i++) {
    const gap = (Date.parse(prices[i].startsAt) - Date.parse(prices[i - 1].startsAt)) / 60_000;
    if (gap > 0) return gap;
  }
  return 60;
}

/**
 * The cheapest uninterrupted period of `hours` among prices that have not ended yet.
 * The period in progress counts as "now"; gaps and missing prices never form part of a period.
 */
export function cheapestWindow(prices: TibberPrice[], hours: number, now = new Date()) {
  const slot = slotMinutes(prices) * 60_000;
  const size = Math.max(1, Math.round((hours * 3_600_000) / slot));
  const upcoming = prices.filter((p) => Date.parse(p.startsAt) + slot > now.getTime());
  let best: { startsAt: string; endsAt: string; average: number } | null = null;
  for (let i = 0; i + size <= upcoming.length; i++) {
    const window = upcoming.slice(i, i + size);
    const start = Date.parse(window[0].startsAt);
    if (window.some((p, j) => p.total === null || Date.parse(p.startsAt) !== start + j * slot)) continue;
    const average = window.reduce((sum, p) => sum + (p.total as number), 0) / size;
    if (!best || average < best.average - 1e-9) best = { startsAt: window[0].startsAt, endsAt: new Date(start + size * slot).toISOString(), average };
  }
  return best;
}

export function sumUsage(items: TibberUsage[]) {
  const sum = (field: "consumption" | "cost") => {
    const values = items.map((i) => i[field]).filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  return { consumption: sum("consumption"), cost: sum("cost"), reported: items.filter((i) => i.consumption !== null).length };
}

/** Today so far: the Pulse's running totals when a live reading exists, otherwise the hours Tibber has reported. */
export function todayTotals(overview: TibberOverview, live?: TibberLiveReading | null) {
  if (live && num(live.accumulatedConsumption) !== null) {
    return { consumption: num(live.accumulatedConsumption), cost: num(live.accumulatedCost), source: "live" as const };
  }
  const totals = sumUsage(overview.hours.filter((h) => h.key.startsWith(overview.today)));
  return { consumption: totals.consumption, cost: totals.cost, source: "reported" as const };
}

/** This month and last month from daily readings; the daily average only counts days with a reading. */
export function monthComparison(days: TibberUsage[], today: string) {
  const summary = (month: string) => {
    const totals = sumUsage(days.filter((d) => d.key.startsWith(month)));
    return { month, consumption: totals.consumption, cost: totals.cost, averagePerDay: totals.consumption !== null && totals.reported ? totals.consumption / totals.reported : null };
  };
  const month = today.slice(0, 7);
  return { current: summary(month), previous: summary(previousMonth(month)) };
}

export function sumProduction(items: TibberProduction[]) {
  const sum = (field: "production" | "profit") => {
    const values = items.map((i) => i[field]).filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  return { production: sum("production"), profit: sum("profit") };
}

export function demoTibberLive(now = new Date()): TibberLive {
  const wave = Math.sin(now.getTime() / 20_000);
  return { available: true, connected: true, reading: {
    timestamp: now.toISOString(), power: Math.round(1850 + wave * 420), accumulatedConsumption: 14.62, accumulatedCost: 12.48,
    accumulatedProduction: 3.4, accumulatedReward: 1.92, minPower: 310, averagePower: 1240, maxPower: 6420, powerProduction: Math.max(0, Math.round(380 + wave * 300)),
    voltagePhase1: 231.4, voltagePhase2: 229.8, voltagePhase3: 232.1, currentL1: 4.2, currentL2: 2.6, currentL3: 1.4, signalStrength: -62, currency: "SEK",
  } };
}

export function demoTibberOverview(now = new Date()): TibberOverview {
  const today = localDate("Europe/Stockholm", now);
  const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
  const priceAt = (hour: number, shift: number) => round(0.62 + 0.38 * Math.sin(((hour - 14 + shift) / 24) * 2 * Math.PI) + 0.34 * Math.exp(-((hour - 18) ** 2) / 6) + 0.22 * Math.exp(-((hour - 8) ** 2) / 4), 4);
  const level = (v: number) => v < 0.45 ? "VERY_CHEAP" : v < 0.65 ? "CHEAP" : v < 0.95 ? "NORMAL" : v < 1.2 ? "EXPENSIVE" : "VERY_EXPENSIVE";
  const zone = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Stockholm", timeZoneName: "longOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value || "";
  const offset = /[+-]\d{2}:\d{2}/.exec(zone)?.[0] || "+01:00";
  const tomorrow = new Date(`${today}T12:00:00Z`); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const prices: TibberPrice[] = [today, tomorrow.toISOString().slice(0, 10)].flatMap((date, dayIndex) => Array.from({ length: 96 }, (_, q) => {
    const hour = q / 4; const total = priceAt(hour, dayIndex * 1.5);
    return { startsAt: `${date}T${String(Math.floor(hour)).padStart(2, "0")}:${String((q % 4) * 15).padStart(2, "0")}:00.000${offset}`, total, energy: round(total * 0.58, 4), tax: round(total * 0.42, 4), level: level(total) };
  }));
  const current = [...prices].reverse().find((p) => Date.parse(p.startsAt) <= now.getTime()) || prices[0];
  const currentHour = Number(current.startsAt.slice(11, 13));
  const yesterday = previousDate(today);
  const hourUse = (hour: number, seed: number) => round(0.45 + 0.5 * Math.exp(-((hour - 7.5) ** 2) / 5) + 1.1 * Math.exp(-((hour - 18.5) ** 2) / 7) + 0.12 * Math.sin(hour * seed), 2);
  const hours: TibberUsage[] = [
    ...Array.from({ length: 24 }, (_, h) => ({ key: `${yesterday}T${String(h).padStart(2, "0")}`, consumption: hourUse(h, 1.3), cost: round(hourUse(h, 1.3) * priceAt(h, -1.5)) })),
    ...Array.from({ length: currentHour }, (_, h) => ({ key: `${today}T${String(h).padStart(2, "0")}`, consumption: hourUse(h, 1.9), cost: round(hourUse(h, 1.9) * priceAt(h, 0)) })),
  ];
  const days: TibberUsage[] = []; const productionDays: TibberProduction[] = [];
  // Starts at today so "This month" has figures even on the 1st.
  let date = today;
  for (let i = 0; i < 62; i++) {
    const index = Number(date.slice(8));
    const consumption = round(18 + 9 * (1 + Math.sin(index * 1.7)) + (index % 3) * 4, 1);
    days.unshift({ key: date, consumption, cost: round(consumption * (0.65 + (index % 5) * 0.18)) });
    const production = round(2 + 3 * (1 + Math.sin(index * 0.9)), 1);
    productionDays.unshift({ key: date, production, profit: round(production * 0.55) });
    date = previousDate(date);
  }
  const months: TibberUsage[] = []; const productionMonths: TibberProduction[] = [];
  let month = today.slice(0, 7);
  for (let i = 0; i < 12; i++) {
    month = previousMonth(month);
    const m = Number(month.slice(5));
    const consumption = Math.round(620 + 360 * Math.cos(((m - 1) / 12) * 2 * Math.PI));
    months.unshift({ key: month, consumption, cost: Math.round(consumption * (0.78 + 0.2 * Math.cos(((m - 1) / 12) * 2 * Math.PI))) });
    const production = Math.round(150 - 130 * Math.cos(((m - 1) / 12) * 2 * Math.PI));
    productionMonths.unshift({ key: month, production, profit: Math.round(production * 0.55) });
  }
  return {
    homeName: "Demo home", currency: "SEK", timeZone: "Europe/Stockholm", today, liveAvailable: true, current, prices, hours, days, months, productionDays, productionMonths,
    info: { gridCompany: "Demo Elnät AB", priceArea: "SE3", mainFuse: 20, estimatedAnnual: 14200 },
  };
}

export async function fetchTibberOverview(homeId: string, withProduction: boolean, signal?: AbortSignal): Promise<TibberOverview> {
  return normalizeTibberOverview(await tibberRequest(`homes/${encodeURIComponent(homeId)}/overview${withProduction ? "?production=1" : ""}`, signal));
}

export async function fetchTibberLive(homeId: string, signal?: AbortSignal): Promise<TibberLive> {
  return tibberRequest(`homes/${encodeURIComponent(homeId)}/live`, signal);
}
