export interface TibberDay {
  date: string;
  consumption: number | null;
  cost: number | null;
}

export interface TibberData {
  homeName: string;
  currency: string;
  currentPrice: number | null;
  priceStartsAt?: string;
  days: TibberDay[];
  monthDays: TibberDay[];
  month: string;
}

export function clampTibberDays(value: number): number {
  return Number.isFinite(value) ? Math.min(30, Math.max(2, Math.trunc(value))) : 7;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function normalizeTibberHome(home: any, requestedDays: number, now = new Date()): TibberData {
  const count = clampTibberDays(requestedDays);
  const timeZone = home.timeZone || "Europe/Stockholm";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const month = today.slice(0, 7);
  const reportedByDate = new Map<string, any>((home.consumption?.nodes || [])
    .filter((node: any) => typeof node?.from === "string" && Date.parse(node.from) <= now.getTime())
    .map((node: any) => [node.from.slice(0, 10), node]));
  const monthDays: TibberDay[] = [];
  for (let day = 1; day <= Number(part("day")); day++) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const node = reportedByDate.get(date);
    monthDays.push({ date, consumption: numberOrNull(node?.consumption), cost: numberOrNull(node?.cost) });
  }
  const byDate = new Map<string, any>((home.consumption?.nodes || [])
    .filter((node: any) => typeof node?.from === "string" && (!node.to || Date.parse(node.to) <= now.getTime()))
    .map((node: any) => [node.from.slice(0, 10), node]));
  const days: TibberDay[] = [];
  // Calendar arithmetic in UTC avoids changing a day into 23/25 hours at DST boundaries.
  for (let back = count; back >= 1; back--) {
    const day = new Date(`${today}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() - back);
    const date = day.toISOString().slice(0, 10);
    const node = byDate.get(date);
    days.push({ date, consumption: numberOrNull(node?.consumption), cost: numberOrNull(node?.cost) });
  }
  const price = home.currentSubscription?.priceInfo?.current;
  const currency = price?.currency || (home.consumption?.nodes || []).find((n: any) => n?.currency)?.currency || "";
  return {
    homeName: home.appNickname || home.address?.address1 || "Tibber home",
    currency,
    currentPrice: numberOrNull(price?.total),
    priceStartsAt: price?.startsAt,
    days,
    monthDays,
    month,
  };
}

export function tibberTotals(days: TibberDay[]) {
  const sum = (key: "consumption" | "cost") => {
    const available = days.map((d) => d[key]).filter((v): v is number => v !== null);
    return available.length ? available.reduce((a, b) => a + b, 0) : null;
  };
  return { consumption: sum("consumption"), cost: sum("cost"), incomplete: days.some((d) => d.consumption === null || d.cost === null) };
}

export function demoTibberData(requestedDays: number, now = new Date()): TibberData {
  const data = normalizeTibberHome({ timeZone: "Europe/Stockholm", appNickname: "Demo home" }, requestedDays, now);
  const sample = (day: TibberDay) => {
    const index = Number(day.date.slice(8));
    const consumption = Math.round((18 + 9 * (1 + Math.sin(index * 1.7)) + (index % 3) * 4) * 10) / 10;
    return { ...day, consumption, cost: Math.round(consumption * (0.65 + (index % 5) * 0.18) * 100) / 100 };
  };
  return {
    ...data, currency: "SEK", currentPrice: 0.87,
    days: data.days.map(sample),
    monthDays: data.monthDays.map(sample),
  };
}

export async function tibberRequest(path: string, dashboardToken: string, signal?: AbortSignal) {
  const response = await fetch(`/api/tibber/${path}`, {
    headers: { Authorization: `Bearer ${dashboardToken}` }, signal,
  });
  if (!(response.headers.get("content-type") || "").includes("application/json")) {
    throw new Error("Direct Tibber data requires the updated HomeDash Docker server. Use demo data in the preview.");
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Unable to load Tibber data.");
  return body;
}