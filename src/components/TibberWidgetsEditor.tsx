import { useQuery } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import ColorPicker from "@/components/ColorPicker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { TibberWidgetConfig } from "@/lib/config";
import { clampTibberDays, tibberRequest } from "@/lib/tibber";

export default function TibberWidgetsEditor({ widgets, onChange, dashboardToken }: {
  widgets: TibberWidgetConfig[]; onChange: (widgets: TibberWidgetConfig[]) => void; dashboardToken: string;
}) {
  const homes = useQuery<{ id: string; name: string }[]>({
    queryKey: ["tibber-homes", dashboardToken],
    queryFn: ({ signal }) => tibberRequest("homes", dashboardToken, signal),
    enabled: false, retry: false,
  });
  const update = (index: number, patch: Partial<TibberWidgetConfig>) => onChange(widgets.map((w, i) => i === index ? { ...w, ...patch } : w));
  return <div className="space-y-2">
    <p className="text-xs text-muted-foreground">Direct Tibber prices and daily usage/cost. On Unraid, add the container variable <code>TIBBER_API_TOKEN</code> with your personal access token from <a href="https://developer.tibber.com" target="_blank" rel="noopener noreferrer" className="text-primary underline">Tibber Developer</a>, then restart the container. Never paste the token into a home ID or shared settings. Save your Home Assistant connection first; it authorizes access to this server.</p>
    <Button size="sm" variant="outline" disabled={!dashboardToken || homes.isFetching} onClick={() => homes.refetch()}>Load Tibber homes</Button>
    {homes.error && <p role="alert" className="text-xs text-muted-foreground">{homes.error.message}</p>}
    {widgets.map((widget, index) => <div key={widget.id} className="space-y-2 p-2 rounded bg-muted/30 border border-border/40">
      <div className="flex items-center gap-2">
        <Input aria-label="Tibber widget label" className="h-7 text-xs" value={widget.label} onChange={(e) => update(index, { label: e.target.value })} />
        <Button aria-label={`Remove Tibber widget ${widget.label}`} size="icon" variant="ghost" onClick={() => onChange(widgets.filter((_, i) => i !== index))}><Icon icon="mdi:trash-can-outline" className="w-4 h-4" /></Button>
      </div>
      {!!homes.data?.length && <Select value={widget.homeId} onValueChange={(homeId) => update(index, { homeId })}>
        <SelectTrigger aria-label="Select Tibber home" className="h-7 text-xs"><SelectValue placeholder="Select Tibber home" /></SelectTrigger>
        <SelectContent>{homes.data.map((home) => <SelectItem key={home.id} value={home.id}>{home.name}</SelectItem>)}</SelectContent>
      </Select>}
      <label className="block text-xs">Tibber home ID<Input aria-label="Tibber home ID" className="h-7 text-xs mt-1" value={widget.homeId} placeholder="Select above or enter your home ID" onChange={(e) => update(index, { homeId: e.target.value.trim() })} /></label>
      <div className="flex gap-3 flex-wrap">
        <label className="text-xs">Days back (2–30)<Input aria-label="Tibber days back" type="number" min={2} max={30} className="h-7 w-24 text-xs mt-1" value={widget.days} onChange={(e) => update(index, { days: clampTibberDays(Number(e.target.value)) })} /></label>
        <label className="text-xs">Chart height (px)<Input aria-label="Tibber chart height" type="number" min={80} max={400} className="h-7 w-24 text-xs mt-1" value={widget.chartHeight || 150} onChange={(e) => update(index, { chartHeight: Math.min(400, Math.max(80, Number(e.target.value) || 150)) })} /></label>
        <label className="text-xs flex items-center gap-2"><Switch aria-label="Tibber demo data" checked={!!widget.demoMode} onCheckedChange={(demoMode) => update(index, { demoMode })} />Demo data</label>
        <label className="text-xs flex items-center gap-2"><Switch aria-label="Show Tibber current price" checked={widget.showCurrentPrice !== false} onCheckedChange={(showCurrentPrice) => update(index, { showCurrentPrice })} />Show current price</label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {([
          ["currentPriceColor", "Current price color"],
          ["consumptionColor", "Usage bars color"],
          ["costColor", "Cost line color"],
          ["monthCostColor", "Monthly totals color"],
        ] as const).map(([field, label]) => <fieldset key={field} className="min-w-0">
          <legend className="text-xs text-muted-foreground mb-1">{label}</legend>
          <ColorPicker value={widget[field] || ""} placeholder="Theme default" onChange={(color) => update(index, { [field]: color || undefined })} />
        </fieldset>)}
      </div>
      <p className="text-[11px] text-muted-foreground">Clear a color to use the theme default. Monthly totals match the current price color when left blank.</p>
      <div className="flex gap-3 flex-wrap">
        {([
          ["currentPriceFontSize", "Current price font size"],
          ["monthFontSize", "Monthly totals font size"],
        ] as const).map(([field, label]) => <label key={field} className="text-xs">{label} (px)<Input aria-label={`Tibber ${label.toLowerCase()}`} type="number" min={8} max={48} className="h-7 w-24 text-xs mt-1" placeholder="Default" value={widget[field] ?? ""} onChange={(e) => update(index, { [field]: e.target.value === "" ? undefined : Math.min(48, Math.max(8, Number(e.target.value) || 18)) })} /></label>)}
      </div>
      <div className="flex gap-3 flex-wrap items-center">
        <label className="text-xs">Day/month font size (px)<Input aria-label="Tibber day/month font size" type="number" min={8} max={32} className="h-7 w-24 text-xs mt-1" placeholder="Default" value={widget.dateFontSize ?? ""} onChange={(e) => update(index, { dateFontSize: e.target.value === "" ? undefined : Math.min(32, Math.max(8, Number(e.target.value) || 10)) })} /></label>
        <label className="text-xs flex items-center gap-2"><Switch aria-label="Tibber bold day/month labels" checked={!!widget.dateBold} onCheckedChange={(dateBold) => update(index, { dateBold })} />Bold day/month labels</label>
      </div>
      <p className="text-[11px] text-muted-foreground">Daily usage bars and a cost line show complete days before today. The top-right summary always covers this calendar month, resetting on the 1st. Delayed readings stay blank.</p>
    </div>)}
    <Button size="sm" variant="outline" onClick={() => onChange([...widgets, { id: `tb_${Date.now()}`, label: "Tibber", homeId: "", days: 7, chartHeight: 150 }])}><Icon icon="mdi:plus" className="w-4 h-4 mr-1" />Add Tibber widget</Button>
  </div>;
}