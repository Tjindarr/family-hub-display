import type { DashboardConfig, FoodMenuConfig } from "@/lib/config";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import EntityAutocomplete from "@/components/EntityAutocomplete";

export default function FoodMenuSchoolsEditor({ value, onChange, config }: { value: FoodMenuConfig; onChange: (value: FoodMenuConfig) => void; config: DashboardConfig }) {
  const second = value.secondSchool;
  return <div className="space-y-3 min-w-0">
    <label className="block text-xs text-muted-foreground">School name<Input aria-label="School name" value={value.schoolName || ""} placeholder="School 1" onChange={e => onChange({ ...value, schoolName: e.target.value })} className="mt-1 bg-muted" /></label>
    <div className="flex items-center gap-2"><Switch aria-label="Show a second school" checked={!!second} onCheckedChange={enabled => onChange({ ...value, secondSchool: enabled ? { name: "", source: "skolmaten", calendarEntity: "", skolmatenEntity: "" } : undefined })} /><Label>Show a second school</Label></div>
    {second && <div className="rounded-lg bg-muted/30 p-2 space-y-2 min-w-0">
      <label className="block text-xs text-muted-foreground">Second school name<Input aria-label="Second school name" value={second.name} placeholder="School 2" onChange={e => onChange({ ...value, secondSchool: { ...second, name: e.target.value } })} className="mt-1 bg-muted" /></label>
      <label className="block text-xs text-muted-foreground">Second school source<select aria-label="Second school source" value={second.source} onChange={e => onChange({ ...value, secondSchool: { ...second, source: e.target.value as "calendar" | "skolmaten" } })} className="mt-1 w-full rounded-md bg-muted border border-border p-2 text-xs text-foreground"><option value="calendar">Calendar Entity</option><option value="skolmaten">Skolmaten Sensor</option></select></label>
      <Label className="text-xs text-muted-foreground">Second school entity</Label>
      <EntityAutocomplete value={second.source === "calendar" ? second.calendarEntity : second.skolmatenEntity} onChange={entity => onChange({ ...value, secondSchool: { ...second, [second.source === "calendar" ? "calendarEntity" : "skolmatenEntity"]: entity } })} config={config} domainFilter={second.source === "calendar" ? "calendar" : "sensor"} placeholder={second.source === "calendar" ? "calendar.second_school" : "sensor.second_school"} />
      <label className="block text-xs text-muted-foreground">School arrangement<select aria-label="School arrangement" value={value.schoolLayout || "together"} onChange={e => onChange({ ...value, schoolLayout: e.target.value as "together" | "columns" })} className="mt-1 w-full rounded-md bg-muted border border-border p-2 text-xs text-foreground"><option value="together">Together under each day</option><option value="columns">Separate school columns</option></select></label>
    </div>}
    <label className="block text-xs text-muted-foreground">Menu density<select aria-label="Menu density" value={value.displayMode === "menu" ? "normal" : value.displayMode || "compact"} onChange={e => onChange({ ...value, displayMode: e.target.value as FoodMenuConfig["displayMode"] })} className="mt-1 w-full rounded-md bg-muted border border-border p-2 text-xs text-foreground"><option value="normal">Normal</option><option value="compact">Compact</option><option value="more-compact">More compact</option></select></label>
    <p className="text-[11px] text-muted-foreground break-words">Normal gives meals more room. Compact uses tighter rows. More compact minimizes spacing without hiding meals.</p>
  </div>;
}