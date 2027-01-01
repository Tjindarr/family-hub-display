import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { HAState, TibberOverviewConfig } from "@/lib/config";
import type { ResolvedFontSizes } from "@/lib/fontSizes";
import { resolveEntityValue } from "@/lib/entity-resolver";
import {
  tibberOverviewSections, type TibberOverview, type TibberOverviewSection, type TibberLive,
  cheapestWindow, demoTibberLive, demoTibberOverview, fetchTibberLive, fetchTibberOverview, hourlyPrices, localDate,
  monthComparison, previousDate, priceStats, sumProduction, todayTotals,
} from "@/lib/tibber-overview";

const LEVELS: Record<string, { label: string; color: string }> = {
  VERY_CHEAP: { label: "Very cheap", color: "hsl(142 65% 48%)" },
  CHEAP: { label: "Cheap", color: "hsl(142 50% 55%)" },
  NORMAL: { label: "Normal", color: "hsl(var(--muted-foreground))" },
  EXPENSIVE: { label: "Expensive", color: "hsl(32 95% 55%)" },
  VERY_EXPENSIVE: { label: "Very expensive", color: "hsl(var(--destructive))" },
};

const fmt = (v: number | null | undefined, digits = 0) => v == null ? "—" : v.toLocaleString("sv-SE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const power = (w: number | null | undefined) => w == null ? { value: "—", unit: "W" } : Math.abs(w) >= 1000 ? { value: fmt(w / 1000, 2), unit: "kW" } : { value: fmt(w), unit: "W" };

const Sizes = createContext({ label: 10, body: 14, value: 18 });

function Value({ children, unit, color }: { children: ReactNode; unit?: string; color?: string }) {
  const size = useContext(Sizes);
  return <span className="font-mono font-semibold tabular-nums whitespace-nowrap leading-tight" style={{ fontSize: size.value, color }}>
    {children}{unit && <span className="font-normal" style={{ fontSize: "max(8px, 0.6em)" }}> {unit}</span>}
  </span>;
}
function Stat({ label, children }: { label: string; children: ReactNode }) {
  const size = useContext(Sizes);
  return <div className="min-w-0"><div className="text-muted-foreground truncate">{label}</div><div className="font-mono tabular-nums break-words" style={{ fontSize: size.body }}>{children}</div></div>;
}
function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  const size = useContext(Sizes);
  return <section aria-label={title} data-section={id} className="min-w-0 shrink-0 px-1">
    <div className="flex items-baseline justify-between gap-2 text-muted-foreground" style={{ fontSize: size.label }}><h4 className="uppercase tracking-wide truncate">{title}</h4>{note && <span className="truncate">{note}</span>}</div>
    {children}
  </section>;
}
function Empty({ children }: { children: ReactNode }) {
  const size = useContext(Sizes);
  return <p className="text-muted-foreground" style={{ fontSize: size.body }}>{children}</p>;
}

export default function TibberOverviewWidget({ config, demoMode = false, fontSizes, getState }: {
  config: TibberOverviewConfig; demoMode?: boolean; fontSizes?: ResolvedFontSizes; getState?: (entityId: string) => HAState | undefined;
}) {
  const demo = demoMode || !!config.demoMode;
  const fs = fontSizes || { label: 10, heading: 12, body: 14, value: 18 };
  const sections = tibberOverviewSections(config);
  const has = (s: TibberOverviewSection) => sections.includes(s);
  const usePulse = !!config.usePulse;
  const needsTibber = sections.some((s) => s !== "battery");
  const priceColor = config.priceColor || "hsl(var(--primary))";
  const usageColor = config.usageColor || "hsl(var(--primary))";
  const costColor = config.costColor || "hsl(var(--muted-foreground))";
  const exportColor = config.exportColor || "hsl(45 95% 55%)";
  const chartHeight = Math.min(300, Math.max(60, config.chartHeight || 110));
  const valueSize = config.valueFontSize ?? fs.value;
  const axisTick = { fill: "hsl(var(--muted-foreground))", fontSize: fs.label };
  const tooltipStyle = { background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: fs.label };

  const overviewQuery = useQuery({
    queryKey: ["tibber-overview", config.homeId, has("solar")],
    queryFn: ({ signal }) => fetchTibberOverview(config.homeId, has("solar"), signal),
    enabled: !demo && !!config.homeId && needsTibber,
    staleTime: 5 * 60_000, refetchInterval: 5 * 60_000, retry: false,
  });
  const liveQuery = useQuery({
    queryKey: ["tibber-live", config.homeId],
    queryFn: ({ signal }) => fetchTibberLive(config.homeId, signal),
    enabled: !demo && !!config.homeId && usePulse && (has("live") || has("today") || has("solar")),
    refetchInterval: 5000, retry: false,
  });
  const data: TibberOverview | undefined = demo ? demoTibberOverview() : overviewQuery.data;
  const live: TibberLive | undefined = demo ? (usePulse ? demoTibberLive() : undefined) : liveQuery.data;
  const reading = usePulse ? live?.reading ?? null : null;
  const error = !demo && needsTibber && !config.homeId ? "Select a Tibber home in widget settings." : overviewQuery.error?.message;

  const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("sv-SE", { timeZone: data?.timeZone, hour: "2-digit", minute: "2-digit" });
  const monthName = (key: string) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString("sv-SE", { month: "short" }).replace(".", "");

  const render: Record<TibberOverviewSection, () => ReactNode> = {
    price: () => {
      const level = LEVELS[data!.current?.level || ""];
      return <Section key="price" id="price" title="Price now">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <Value unit={`${data!.currency}/kWh`} color={priceColor}>{fmt(data!.current?.total, 3)}</Value>
          {level && <span className="inline-flex items-center gap-1.5 whitespace-nowrap" style={{ fontSize: fs.body }}><span aria-hidden className="inline-block w-2 h-2 rounded-full" style={{ background: level.color }} />{level.label}</span>}
        </div>
        <div className="text-muted-foreground" style={{ fontSize: fs.label }}>Energy {fmt(data!.current?.energy, 3)} · Tax {fmt(data!.current?.tax, 3)}</div>
      </Section>;
    },
    priceChart: () => {
      const tomorrow = config.includeTomorrow !== false;
      const source = config.priceResolution === "quarter" ? data!.prices : hourlyPrices(data!.prices);
      const points = source.filter((p) => tomorrow || p.startsAt.startsWith(data!.today));
      const now = [...points].reverse().find((p) => Date.parse(p.startsAt) <= Date.now());
      const stats = priceStats(data!.prices, data!.today);
      const window = has("cheapest") ? cheapestWindow(data!.prices, config.cheapestHours || 2) : null;
      const inWindow = window ? points.filter((p) => Date.parse(p.startsAt) >= Date.parse(window.startsAt) && Date.parse(p.startsAt) < Date.parse(window.endsAt)) : [];
      const hasTomorrow = points.some((p) => !p.startsAt.startsWith(data!.today));
      return <Section key="priceChart" id="priceChart" title={hasTomorrow ? "Prices today and tomorrow" : "Prices today"} note={tomorrow && !hasTomorrow ? "Tomorrow not published yet" : undefined}>
        {points.length ? <div role="img" aria-label={`${demo ? "Demo data: " : ""}Electricity price per ${config.priceResolution === "quarter" ? "quarter-hour" : "hour"} in ${data!.currency}/kWh`} style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
              <XAxis dataKey="startsAt" tickFormatter={(v: string) => v.slice(11, 13)} tick={axisTick} axisLine={false} tickLine={false} minTickGap={14} height={fs.label + 10} />
              <YAxis width={30} tick={axisTick} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `${String(v).slice(0, 10)} ${String(v).slice(11, 16)}`} formatter={(v: number) => [`${fmt(v, 3)} ${data!.currency}/kWh`, "Price"]} />
              {inWindow.length > 0 && <ReferenceArea x1={inWindow[0].startsAt} x2={inWindow[inWindow.length - 1].startsAt} fill="hsl(142 65% 48%)" fillOpacity={0.18} />}
              <Area type="stepAfter" dataKey="total" stroke={priceColor} fill={priceColor} fillOpacity={0.2} strokeWidth={1.5} isAnimationActive={false} connectNulls={false} />
              {now && <ReferenceLine x={now.startsAt} stroke="hsl(var(--foreground))" strokeDasharray="2 2" />}
            </AreaChart>
          </ResponsiveContainer>
        </div> : <Empty>Tibber has not published prices for today yet.</Empty>}
        {stats && <div className="grid grid-cols-3 gap-2 mt-1" style={{ fontSize: fs.label }}>
          <Stat label="Low today">{fmt(stats.min, 3)}</Stat><Stat label="Average">{fmt(stats.average, 3)}</Stat><Stat label="High today">{fmt(stats.max, 3)}</Stat>
        </div>}
      </Section>;
    },
    cheapest: () => {
      const hours = Math.min(6, Math.max(1, config.cheapestHours || 2));
      const window = cheapestWindow(data!.prices, hours);
      const day = window && localDate(data!.timeZone, new Date(window.startsAt)) !== data!.today ? " tomorrow" : "";
      return <Section key="cheapest" id="cheapest" title={`Cheapest ${hours} h ahead`}>
        {window ? <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <Value color="hsl(142 65% 48%)">{timeOf(window.startsAt)}–{timeOf(window.endsAt)}<span className="font-normal" style={{ fontSize: "max(8px, 0.6em)" }}>{day}</span></Value>
          <span className="font-mono tabular-nums whitespace-nowrap" style={{ fontSize: fs.body }}>{fmt(window.average, 3)} {data!.currency}/kWh</span>
        </div> : <Empty>Not enough published prices ahead.</Empty>}
      </Section>;
    },
    today: () => {
      const totals = todayTotals(data!, reading);
      return <Section key="today" id="today" title="Today" note={totals.source === "live" ? "Live" : "Reported so far"}>
        <div className="flex flex-wrap items-baseline gap-x-4"><Value unit="kWh" color={usageColor}>{fmt(totals.consumption, 1)}</Value><Value unit={data!.currency} color={costColor}>{fmt(totals.cost, 2)}</Value></div>
      </Section>;
    },
    hourly: () => {
      const yesterday = previousDate(data!.today);
      const find = (date: string, hour: string) => data!.hours.find((h) => h.key === `${date}T${hour}`)?.consumption ?? null;
      const rows = Array.from({ length: 24 }, (_, h) => { const hour = String(h).padStart(2, "0"); return { hour, today: find(data!.today, hour), yesterday: find(yesterday, hour) }; });
      return <Section key="hourly" id="hourly" title="Usage per hour" note="Today and yesterday (kWh)">
        <div role="img" aria-label={`${demo ? "Demo data: " : ""}Electricity used per hour today and yesterday in kWh`} style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barGap={0}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
              <XAxis dataKey="hour" tick={axisTick} axisLine={false} tickLine={false} minTickGap={10} height={fs.label + 10} />
              <YAxis width={30} tick={axisTick} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.3)" }} contentStyle={tooltipStyle} labelFormatter={(h) => `${h}:00`} formatter={(v: number, name: string) => [`${fmt(v, 2)} kWh`, name]} />
              <Bar dataKey="yesterday" name="Yesterday" fill="hsl(var(--muted-foreground) / 0.45)" isAnimationActive={false} />
              <Bar dataKey="today" name="Today" fill={usageColor} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Section>;
    },
    month: () => {
      const { current, previous } = monthComparison(data!.days, data!.today);
      return <Section key="month" id="month" title="This month">
        <div className="flex flex-wrap items-baseline gap-x-4"><Value unit="kWh" color={usageColor}>{fmt(current.consumption)}</Value><Value unit={data!.currency} color={costColor}>{fmt(current.cost)}</Value></div>
        <div className="grid grid-cols-3 gap-2 mt-1" style={{ fontSize: fs.label }}>
          <Stat label="Per day">{fmt(current.averagePerDay, 1)} kWh</Stat><Stat label="Last month">{fmt(previous.consumption)} kWh</Stat><Stat label="Last month cost">{fmt(previous.cost)} {data!.currency}</Stat>
        </div>
      </Section>;
    },
    months: () => {
      const rows = data!.months.filter((m) => m.key < data!.today.slice(0, 7)).slice(-12);
      return <Section key="months" id="months" title="Last 12 months" note={`kWh and ${data!.currency}`}>
        {rows.length ? <div role="img" aria-label={`${demo ? "Demo data: " : ""}Electricity used and cost per month`} style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
              <XAxis dataKey="key" tickFormatter={monthName} tick={axisTick} axisLine={false} tickLine={false} minTickGap={6} height={fs.label + 10} />
              <YAxis yAxisId="usage" width={30} tick={{ ...axisTick, fill: usageColor }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="cost" orientation="right" width={30} tick={{ ...axisTick, fill: costColor }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.3)" }} contentStyle={tooltipStyle} formatter={(v: number, name: string) => [fmt(v), name]} />
              <Bar yAxisId="usage" dataKey="consumption" name="Usage (kWh)" fill={usageColor} radius={[2, 2, 0, 0]} isAnimationActive={false} />
              <Line yAxisId="cost" dataKey="cost" name={`Cost (${data!.currency})`} stroke={costColor} strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div> : <Empty>Tibber has no monthly readings for this home yet.</Empty>}
      </Section>;
    },
    live: () => {
      if (!usePulse) return <Section key="live" id="live" title="Live power"><Empty>Switch on Pulse in this widget's settings.</Empty></Section>;
      if (!reading) {
        const connecting = !liveQuery.error && (live?.available ?? null) === null;
        return <Section key="live" id="live" title="Live power"><Empty>{connecting ? "Connecting to Pulse…" : "Live readings unavailable"}</Empty></Section>;
      }
      const now = power(reading.power);
      const phases = [1, 2, 3].map((n) => ({ n, current: (reading as any)[`currentL${n}`] as number | null, voltage: (reading as any)[`voltagePhase${n}`] as number | null }));
      return <Section key="live" id="live" title="Live power" note={reading.signalStrength != null ? `Signal ${fmt(reading.signalStrength)} dB` : undefined}>
        <Value unit={now.unit} color={usageColor}>{now.value}</Value>
        <div className="grid grid-cols-3 gap-2 mt-1" style={{ fontSize: fs.label }}>
          {([["Lowest today", reading.minPower], ["Average", reading.averagePower], ["Peak today", reading.maxPower]] as const).map(([label, w]) => { const p = power(w); return <Stat key={label} label={label}>{p.value} {p.unit}</Stat>; })}
        </div>
        {config.showPhases && <div className="grid grid-cols-3 gap-2 mt-1" style={{ fontSize: fs.label }}>
          {phases.map((p) => <Stat key={p.n} label={`Phase ${p.n}`}>{fmt(p.current, 1)} A · {fmt(p.voltage)} V</Stat>)}
        </div>}
      </Section>;
    },
    solar: () => {
      const days = data!.productionDays || [];
      const month = data!.today.slice(0, 7);
      const thisMonth = sumProduction(days.filter((d) => d.key.startsWith(month)));
      const chart = days.slice(-14);
      const hasHistory = days.some((d) => d.production !== null);
      const nowExport = power(reading?.powerProduction);
      if (!reading && !hasHistory) return <Section key="solar" id="solar" title="Exported to grid"><Empty>Tibber reports no exported energy for this home.</Empty></Section>;
      return <Section key="solar" id="solar" title="Exported to grid">
        <div className="grid grid-cols-3 gap-2" style={{ fontSize: fs.label }}>
          {reading && <><Stat label="Now">{nowExport.value} {nowExport.unit}</Stat><Stat label="Today">{fmt(reading.accumulatedProduction, 1)} kWh</Stat><Stat label="Earned today">{fmt(reading.accumulatedReward, 2)} {data!.currency}</Stat></>}
          {hasHistory && <><Stat label="This month">{fmt(thisMonth.production)} kWh</Stat><Stat label="Earned">{fmt(thisMonth.profit)} {data!.currency}</Stat></>}
        </div>
        {hasHistory && <div role="img" aria-label={`${demo ? "Demo data: " : ""}Electricity exported to the grid per day in kWh`} className="mt-1" style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
              <XAxis dataKey="key" tickFormatter={(d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`} tick={axisTick} axisLine={false} tickLine={false} minTickGap={10} height={fs.label + 10} />
              <YAxis width={30} tick={axisTick} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.3)" }} contentStyle={tooltipStyle} formatter={(v: number) => [`${fmt(v, 1)} kWh`, "Exported"]} />
              <Bar dataKey="production" name="Exported" fill={exportColor} radius={[2, 2, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>}
      </Section>;
    },
    battery: () => {
      const read = (ref?: string) => {
        if (!ref || !getState) return null;
        const { value } = resolveEntityValue(ref, getState);
        const n = value === null || value === "" ? NaN : Number(value);
        return Number.isFinite(n) ? n : null;
      };
      const soc = demo ? 68 : read(config.batterySocEntity);
      const raw = demo ? -1240 : read(config.batteryPowerEntity);
      // Normalised so a positive value means the battery is discharging.
      const flow = raw === null ? null : config.batteryPowerSign === "charge_positive" ? -raw : raw;
      const state = flow === null ? null : Math.abs(flow) < 20 ? "Idle" : flow < 0 ? "Charging" : "Discharging";
      const p = power(flow === null ? null : Math.abs(flow));
      if (!demo && !config.batterySocEntity && !config.batteryPowerEntity) return <Section key="battery" id="battery" title="Battery"><Empty>Choose the battery sensors in this widget's settings.</Empty></Section>;
      return <Section key="battery" id="battery" title="Battery" note={state ? `${state}${state === "Idle" ? "" : ` ${p.value} ${p.unit}`}` : undefined}>
        <div className="flex items-center gap-2">
          <Icon icon={state === "Charging" ? "mdi:battery-charging" : "mdi:battery"} className="shrink-0" style={{ width: valueSize, height: valueSize }} aria-hidden />
          <Value unit="%">{fmt(soc)}</Value>
          <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden" role="progressbar" aria-label="Battery charge" aria-valuemin={0} aria-valuemax={100} aria-valuenow={soc ?? undefined}>
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, soc ?? 0))}%`, background: usageColor }} />
          </div>
        </div>
      </Section>;
    },
    home: () => {
      const i = data!.info;
      return <Section key="home" id="home" title="Home details">
        <div className="grid grid-cols-2 gap-x-2 gap-y-1" style={{ fontSize: fs.label }}>
          <Stat label="Grid company">{i.gridCompany || "—"}</Stat><Stat label="Price area">{i.priceArea || "—"}</Stat>
          <Stat label="Main fuse">{i.mainFuse ? `${i.mainFuse} A` : "—"}</Stat><Stat label="Estimated per year">{fmt(i.estimatedAnnual)} kWh</Stat>
        </div>
      </Section>;
    },
  };

  return (
    <Sizes.Provider value={{ label: fs.label, body: fs.body, value: valueSize }}>
    <section aria-label={config.label || "Tibber Overview"} data-testid={`tibberoverview-${config.id}`} className="widget-card h-full flex flex-col gap-2 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-1" style={{ fontSize: fs.label }}>
      {error && <p role="alert" className="text-muted-foreground p-2">{error}</p>}
      {overviewQuery.isLoading && !demo && <p role="status" className="p-2 text-muted-foreground">Loading Tibber data…</p>}
      {!sections.length && <p className="p-2 text-muted-foreground">Switch on at least one section in this widget's settings.</p>}
      {sections.map((s) => s === "battery" || data ? render[s]() : null)}
    </section>
    </Sizes.Provider>
  );
}
