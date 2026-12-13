import { useQuery } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TibberWidgetConfig } from "@/lib/config";
import type { ResolvedFontSizes } from "@/lib/fontSizes";
import { clampTibberDays, demoTibberData, normalizeTibberHome, tibberRequest, tibberTotals } from "@/lib/tibber";

export default function TibberWidget({ config, dashboardToken, demoMode = false, fontSizes }: {
  config: TibberWidgetConfig; dashboardToken: string; demoMode?: boolean; fontSizes?: ResolvedFontSizes;
}) {
  const demo = demoMode || config.demoMode;
  const days = clampTibberDays(config.days);
  const fs = fontSizes || { label: 10, heading: 12, body: 14, value: 18 };
  const query = useQuery({
    queryKey: ["tibber-data", config.homeId, days, dashboardToken],
    queryFn: async ({ signal }) => normalizeTibberHome(await tibberRequest(`homes/${encodeURIComponent(config.homeId)}/data?days=${days}`, dashboardToken, signal), days),
    enabled: !demo && !!config.homeId && !!dashboardToken,
    staleTime: 5 * 60_000, refetchInterval: 5 * 60_000, retry: false,
  });
  const data = demo ? demoTibberData(days) : query.data;
  const totals = data ? tibberTotals(data.days) : null;
  const format = (v: number | null | undefined, digits = 2) => v == null ? "—" : v.toLocaleString("sv-SE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const error = !config.homeId && !demo ? "Select a Tibber home in widget settings." : !dashboardToken && !demo ? "Save your Home Assistant connection first to authorize direct Tibber requests." : query.error?.message;
  return (
    <section aria-label={config.label || "Tibber"} data-testid={`tibber-${config.id}`} className="widget-card h-full flex flex-col min-h-0 p-1" style={{ fontSize: fs.label }}>
      <div className="flex items-center gap-2 text-muted-foreground mb-1">
        <Icon icon="mdi:lightning-bolt" className="w-4 h-4 text-primary" />
        <span className="uppercase tracking-wider font-medium">{config.label || "Tibber"}</span>
        {demo && <span className="ml-auto text-primary">Demo data</span>}
      </div>
      {error && <p role="alert" className="text-muted-foreground p-2">{error}</p>}
      {query.isLoading && !demo && <p role="status" className="p-2 text-muted-foreground">Loading Tibber data…</p>}
      {data && <>
        <div className="flex items-end justify-between gap-2 px-1 mb-2">
          <div>
            <div className="text-muted-foreground">Current price</div>
            <div className="font-mono font-semibold text-primary" style={{ fontSize: fs.value }}>{format(data.currentPrice, 3)} <span style={{ fontSize: fs.label }}>{data.currency}/kWh</span></div>
          </div>
          <div className="text-right">
            <div className="text-muted-foreground">Last {days} complete days{totals?.incomplete ? " · partial data" : ""}</div>
            <div className="font-mono" style={{ fontSize: fs.body }}>{format(totals?.consumption, 1)} kWh · {format(totals?.cost)} {data.currency}</div>
          </div>
        </div>
        <div role="img" aria-label={`Daily electricity consumption in kWh and cost in ${data.currency} for the last ${days} complete days`} className="w-full shrink-0" style={{ height: config.chartHeight || 150, minHeight: 80 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.days} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
              <XAxis dataKey="date" tickFormatter={(date) => `${date.slice(8, 10)}/${date.slice(5, 7)}`} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: fs.label }} axisLine={false} tickLine={false} minTickGap={12} height={20} />
              <YAxis yAxisId="usage" width={32} tick={{ fill: "hsl(var(--primary))", fontSize: fs.label }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="cost" orientation="right" width={32} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: fs.label }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.3)" }} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: fs.label }} labelFormatter={(date) => String(date)} formatter={(value: number, name: string) => [format(value), name]} />
              <Bar yAxisId="usage" dataKey="consumption" name="Usage (kWh)" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} isAnimationActive={false} />
              <Bar yAxisId="cost" dataKey="cost" name={`Cost (${data.currency})`} fill="hsl(var(--muted-foreground))" radius={[2, 2, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center justify-center gap-3 text-muted-foreground mt-1">
          <span className="text-primary">■ Usage (kWh), left axis</span><span>■ Cost ({data.currency}), right axis</span>
        </div>
        <p className="text-muted-foreground mt-1">{data.homeName} · Tibber energy cost, not your full electricity bill.</p>
        {totals?.incomplete && <p className="text-muted-foreground">Missing readings are left blank; totals include available readings only.</p>}
      </>}
    </section>
  );
}