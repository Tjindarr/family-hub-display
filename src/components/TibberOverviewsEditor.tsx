import { useQuery } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import ColorPicker from "@/components/ColorPicker";
import EntityAutocomplete from "@/components/EntityAutocomplete";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { DashboardConfig, TibberOverviewConfig } from "@/lib/config";
import { tibberRequest } from "@/lib/tibber";
import { DEFAULT_TIBBER_OVERVIEW_SECTIONS, TIBBER_OVERVIEW_SECTIONS, TIBBER_SECTION_LABELS, tibberOverviewSections, type TibberOverviewSection } from "@/lib/tibber-overview";

const HINTS: Partial<Record<TibberOverviewSection, string>> = {
  today: "Live with Pulse, otherwise the hours Tibber has reported",
  live: "Needs a working Tibber Pulse or Watty",
  solar: "What your meter sends to the grid, not total panel output",
  battery: "Read from two Home Assistant sensors",
};
const clamp = (value: number, min: number, max: number, fallback: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : fallback));

/** Shared by the main and mobile settings so both offer identical options. */
export default function TibberOverviewsEditor({ widgets, onChange, config }: {
  widgets: TibberOverviewConfig[]; onChange: (widgets: TibberOverviewConfig[]) => void; config: DashboardConfig;
}) {
  const homes = useQuery<{ id: string; name: string }[]>({
    queryKey: ["tibber-homes"],
    queryFn: ({ signal }) => tibberRequest("homes", signal),
    enabled: false, retry: false,
  });
  const update = (index: number, patch: Partial<TibberOverviewConfig>) => onChange(widgets.map((w, i) => i === index ? { ...w, ...patch } : w));
  return <div className="space-y-2">
    <p className="text-xs text-muted-foreground">Everything Tibber reports for your home in sections you switch on or off. Uses the same <code>TIBBER_API_TOKEN</code> container variable as the Tibber widget.</p>
    <Button size="sm" variant="outline" disabled={homes.isFetching} onClick={() => homes.refetch()}>Load Tibber homes</Button>
    {homes.error && <p role="alert" className="text-xs text-muted-foreground">{homes.error.message}</p>}
    {widgets.map((widget, index) => {
      const enabled = tibberOverviewSections(widget);
      const rows = [...enabled, ...TIBBER_OVERVIEW_SECTIONS.filter((s) => !enabled.includes(s))];
      const setSections = (sections: TibberOverviewSection[], extra: Partial<TibberOverviewConfig> = {}) => update(index, { sections, ...extra });
      const toggle = (section: TibberOverviewSection, on: boolean) => setSections(on ? [...enabled, section] : enabled.filter((s) => s !== section), on && section === "live" ? { usePulse: true } : {});
      const move = (section: TibberOverviewSection, dir: -1 | 1) => {
        const i = enabled.indexOf(section); const j = i + dir;
        if (i < 0 || j < 0 || j >= enabled.length) return;
        const next = [...enabled]; [next[i], next[j]] = [next[j], next[i]];
        setSections(next);
      };
      return <div key={widget.id} className="space-y-2 p-2 rounded bg-muted/30 border border-border/40">
        <div className="flex items-center gap-2">
          <Input aria-label="Tibber Overview label" className="h-7 text-xs" value={widget.label} onChange={(e) => update(index, { label: e.target.value })} />
          <Button aria-label={`Remove Tibber Overview ${widget.label}`} size="icon" variant="ghost" onClick={() => onChange(widgets.filter((_, i) => i !== index))}><Icon icon="mdi:trash-can-outline" className="w-4 h-4" /></Button>
        </div>
        {!!homes.data?.length && <Select value={widget.homeId} onValueChange={(homeId) => update(index, { homeId })}>
          <SelectTrigger aria-label="Select Tibber home" className="h-7 text-xs"><SelectValue placeholder="Select Tibber home" /></SelectTrigger>
          <SelectContent>{homes.data.map((home) => <SelectItem key={home.id} value={home.id}>{home.name}</SelectItem>)}</SelectContent>
        </Select>}
        <label className="block text-xs">Tibber home ID<Input aria-label="Tibber Overview home ID" className="h-7 text-xs mt-1" value={widget.homeId} placeholder="Select above or enter your home ID" onChange={(e) => update(index, { homeId: e.target.value.trim() })} /></label>

        <fieldset className="space-y-1">
          <legend className="text-xs text-muted-foreground mb-1">Sections (switched-on sections show in this order)</legend>
          {rows.map((section) => {
            const on = enabled.includes(section); const position = enabled.indexOf(section);
            return <div key={section} className="flex items-center gap-2 rounded bg-background/40 px-2 py-1 min-w-0">
              <Switch aria-label={`Show ${TIBBER_SECTION_LABELS[section]}`} checked={on} onCheckedChange={(v) => toggle(section, v)} />
              <div className="flex-1 min-w-0 text-xs"><div className="break-words">{TIBBER_SECTION_LABELS[section]}</div>{HINTS[section] && <div className="text-[11px] text-muted-foreground break-words">{HINTS[section]}</div>}</div>
              {on && <>
                <Button aria-label={`Move ${TIBBER_SECTION_LABELS[section]} up`} size="icon" variant="ghost" className="h-6 w-6 shrink-0" disabled={position === 0} onClick={() => move(section, -1)}><Icon icon="mdi:chevron-up" className="w-4 h-4" /></Button>
                <Button aria-label={`Move ${TIBBER_SECTION_LABELS[section]} down`} size="icon" variant="ghost" className="h-6 w-6 shrink-0" disabled={position === enabled.length - 1} onClick={() => move(section, 1)}><Icon icon="mdi:chevron-down" className="w-4 h-4" /></Button>
              </>}
            </div>;
          })}
        </fieldset>

        <div className="flex gap-3 flex-wrap items-center">
          <label className="text-xs flex items-center gap-2"><Switch aria-label="Use Tibber Pulse live readings" checked={!!widget.usePulse} onCheckedChange={(usePulse) => update(index, { usePulse, ...(usePulse ? {} : { sections: enabled.filter((s) => s !== "live") }) })} />Tibber Pulse (live readings)</label>
          <label className="text-xs flex items-center gap-2"><Switch aria-label="Show phase currents and voltages" checked={!!widget.showPhases} disabled={!widget.usePulse} onCheckedChange={(showPhases) => update(index, { showPhases })} />Current and voltage per phase</label>
          <label className="text-xs flex items-center gap-2"><Switch aria-label="Tibber Overview demo data" checked={!!widget.demoMode} onCheckedChange={(demoMode) => update(index, { demoMode })} />Demo data</label>
        </div>
        <p className="text-[11px] text-muted-foreground">With Pulse on, Today and Solar export use live figures. If the Pulse is offline the live parts say so and everything else keeps working.</p>

        <div className="flex gap-3 flex-wrap items-end">
          <label className="text-xs">Price chart
            <Select value={widget.priceResolution || "hourly"} onValueChange={(v) => update(index, { priceResolution: v as "quarter" | "hourly" })}>
              <SelectTrigger aria-label="Price chart resolution" className="h-7 w-32 text-xs mt-1"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="hourly">Per hour</SelectItem><SelectItem value="quarter">Per quarter-hour</SelectItem></SelectContent>
            </Select>
          </label>
          <label className="text-xs">Chart height (px)<Input aria-label="Tibber Overview chart height" type="number" min={60} max={300} className="h-7 w-24 text-xs mt-1" value={widget.chartHeight || 110} onChange={(e) => update(index, { chartHeight: clamp(Number(e.target.value), 60, 300, 110) })} /></label>
          <label className="text-xs">Cheapest time (1–6 h)<Input aria-label="Cheapest time length in hours" type="number" min={1} max={6} className="h-7 w-24 text-xs mt-1" value={widget.cheapestHours || 2} onChange={(e) => update(index, { cheapestHours: clamp(Math.trunc(Number(e.target.value)), 1, 6, 2) })} /></label>
          <label className="text-xs">Value font size (px)<Input aria-label="Tibber Overview value font size" type="number" min={8} max={48} className="h-7 w-24 text-xs mt-1" placeholder="Default" value={widget.valueFontSize ?? ""} onChange={(e) => update(index, { valueFontSize: e.target.value === "" ? undefined : clamp(Number(e.target.value), 8, 48, 18) })} /></label>
          <label className="text-xs flex items-center gap-2 h-7"><Switch aria-label="Include tomorrow's prices" checked={widget.includeTomorrow !== false} onCheckedChange={(includeTomorrow) => update(index, { includeTomorrow })} />Include tomorrow</label>
        </div>

        {enabled.includes("battery") && <div className="space-y-2 rounded bg-background/40 p-2">
          <p className="text-xs text-muted-foreground">Battery sensors from Home Assistant (Tibber's access token has no battery information).</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-xs min-w-0">Charge level (%)<EntityAutocomplete value={widget.batterySocEntity || ""} onChange={(v) => update(index, { batterySocEntity: v || undefined })} config={config} domainFilter="sensor" /></label>
            <label className="text-xs min-w-0">Battery power (W)<EntityAutocomplete value={widget.batteryPowerEntity || ""} onChange={(v) => update(index, { batteryPowerEntity: v || undefined })} config={config} domainFilter="sensor" /></label>
          </div>
          <label className="text-xs block">A positive power value means
            <Select value={widget.batteryPowerSign || "discharge_positive"} onValueChange={(v) => update(index, { batteryPowerSign: v as TibberOverviewConfig["batteryPowerSign"] })}>
              <SelectTrigger aria-label="Battery power direction" className="h-7 w-40 text-xs mt-1"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="discharge_positive">Discharging</SelectItem><SelectItem value="charge_positive">Charging</SelectItem></SelectContent>
            </Select>
          </label>
        </div>}

        <div className="grid grid-cols-2 gap-2">
          {([["priceColor", "Price color"], ["usageColor", "Usage color"], ["costColor", "Cost color"], ["exportColor", "Export color"]] as const).map(([field, label]) => <fieldset key={field} className="min-w-0">
            <legend className="text-xs text-muted-foreground mb-1">{label}</legend>
            <ColorPicker value={widget[field] || ""} placeholder="Theme default" onChange={(color) => update(index, { [field]: color || undefined })} />
          </fieldset>)}
        </div>
        <p className="text-[11px] text-muted-foreground">Tibber's cost excludes grid fees, so it is not your full bill. Late or missing readings show a dash and are never estimated.</p>
      </div>;
    })}
    <Button size="sm" variant="outline" onClick={() => onChange([...widgets, { id: `to_${Date.now()}`, label: "Tibber Overview", homeId: "", sections: [...DEFAULT_TIBBER_OVERVIEW_SECTIONS], cheapestHours: 2, chartHeight: 110 }])}><Icon icon="mdi:plus" className="w-4 h-4 mr-1" />Add Tibber Overview</Button>
  </div>;
}
