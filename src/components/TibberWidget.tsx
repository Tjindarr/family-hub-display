import { useQuery } from "@tanstack/react-query";
import { ComposedChart, Bar, Line, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TibberWidgetConfig } from "@/lib/config";
import type { ResolvedFontSizes } from "@/lib/fontSizes";
import { clampTibberDays, demoTibberData, normalizeTibberHome, tibberRequest, tibberTotals } from "@/lib/tibber";

export default function TibberWidget({ config, dashboardToken, demoMode = false, fontSizes }: {
  config: TibberWidgetConfig; dashboardToken: string; demoMode?: boolean; fontSizes?: ResolvedFontSizes;
}) {
  const demo = demoMode || config.demoMode;
  const days = clampTibberDays(config.days);
  const fs = fontSizes || { label: 10, heading: 12, body: 14, value: 18 };
  const consumptionColor = config.consumptionColor || "hsl(var(--primary))";
  const costColor = config.costColor || "hsl(var(--muted-foreground))";
  const dateFontSize = config.dateFontSize || fs.label;
  const defaultValueSize = `clamp(12px, 5cqw, ${fs.value}px)`;
  const currentPriceStyle = { fontSize: config.currentPriceFontSize ?? defaultValueSize, color: config.currentPriceColor };
  const monthStyle = { fontSize: config.monthFontSize ?? defaultValueSize, color: config.monthCostColor || config.currentPriceColor };
  const unitStyle = { fontSize: "max(8px, 0.6em)", fontWeight: 400 };
  const query = useQuery({
    queryKey: ["tibber-data", config.homeId, days, dashboardToken],
    queryFn: async ({ signal }) => normalizeTibberHome(await tibberRequest(`homes/${encodeURIComponent(config.homeId)}/data?days=${days}`, dashboardToken, signal), days),
    enabled: !demo && !!config.homeId && !!dashboardToken,
    staleTime: 5 * 60_000, refetchInterval: 5 * 60_000, retry: false,
  });
  const data = demo ? demoTibberData(days) : query.data;
  const monthTotals = data ? tibberTotals(data.monthDays) : null;
  const format = (v: number | null | undefined, digits = 2) => v == null ? "—" : v.toLocaleString("sv-SE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const error = !config.homeId && !demo ? "Select a Tibber home in widget settings." : !dashboardToken && !demo ? "Save your Home Assistant connection first to authorize direct Tibber requests." : query.error?.message;
  return (
    <section aria-label={config.label || "Tibber"} data-testid={`tibber-${config.id}`} className="widget-card h-full flex flex-col min-h-0 min-w-0 overflow-hidden p-1" style={{ fontSize: fs.label, containerType: "inline-size" }}>
      {error && <p role="alert" className="text-muted-foreground p-2">{error}</p>}
      {query.isLoading && !demo && <p role="status" className="p-2 text-muted-foreground">Loading Tibber data…</p>}
      {data && <>
        <div className="flex flex-wrap shrink-0 items-baseline justify-between gap-x-3 gap-y-1 px-1 mb-1">
          {config.showCurrentPrice !== false && <div className="shrink-0" aria-label="Current price">
            <div className="font-mono font-semibold tabular-nums leading-tight whitespace-nowrap text-primary" style={currentPriceStyle}>{format(data.currentPrice, 3)} <span style={unitStyle}>{data.currency}/kWh</span></div>
          </div>}
          <div className="text-right ml-auto min-w-0" aria-label={`This month (${data.month})${monthTotals?.incomplete ? " · partial data" : ""}`} title={`This month (${data.month})${monthTotals?.incomplete ? " · partial data" : ""}`}>
            <div className="font-mono font-semibold tabular-nums leading-tight text-primary flex flex-wrap items-baseline justify-end gap-y-1" style={{ ...monthStyle, columnGap: "0.6em" }}><span className="whitespace-nowrap">{format(monthTotals?.consumption, 0)} <span style={unitStyle}>kWh</span></span><span className="whitespace-nowrap">{format(monthTotals?.cost, 0)} <span style={unitStyle}>{data.currency}</span></span></div>
          </div>
        </div>
        <div role="img" aria-label={`${demo ? "Demo data: " : ""}Daily electricity consumption in kWh and cost in ${data.currency} for the last ${days} complete days`} className="w-full flex-auto min-h-0 min-w-0" style={{ height: config.chartHeight || 150 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data.days} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
              <XAxis dataKey="date" tickFormatter={(date) => `${date.slice(8, 10)}/${date.slice(5, 7)}`} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: dateFontSize, fontWeight: config.dateBold ? 700 : 400 }} axisLine={false} tickLine={false} minTickGap={12} height={Math.max(20, dateFontSize + 10)} />
              <YAxis yAxisId="usage" width={32} tick={{ fill: consumptionColor, fontSize: fs.label }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="cost" orientation="right" width={32} tick={{ fill: costColor, fontSize: fs.label }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.3)" }} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: fs.label }} labelFormatter={(date) => String(date)} formatter={(value: number, name: string) => [format(value), name]} />
              <Bar yAxisId="usage" dataKey="consumption" name="Usage (kWh)" fill={consumptionColor} radius={[2, 2, 0, 0]} isAnimationActive={false} />
              <Line yAxisId="cost" dataKey="cost" name={`Cost (${data.currency})`} stroke={costColor} strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </>}
    </section>
  );
}