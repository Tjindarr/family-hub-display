import { Children, cloneElement, isValidElement, type ReactNode, type ReactElement } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "@iconify/react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const CARD_DETAILS: Record<string, { icon: string; description: string }> = {
  "Theme": { icon: "mdi:palette-outline", description: "Choose the dashboard’s colors and visual style." },
  "Wallpaper": { icon: "mdi:wallpaper", description: "Set a background image, with blur and dimming." },
  "Date & Time Format": { icon: "mdi:calendar-clock-outline", description: "Choose how dates and times appear across widgets." },
  "Widget Overflow": { icon: "mdi:fit-to-screen-outline", description: "Keep widget content within its allocated height." },
  "HomeChores": { icon: "mdi:clipboard-check-outline", description: "Show chores, family scores and upcoming tasks." },
  "Help & Documentation": { icon: "mdi:help-circle-outline", description: "Find setup instructions and feature guides." },
  "Screen Blackout": { icon: "mdi:monitor-off", description: "Schedule when the dashboard screen goes dark." },
  "Import / Export Config": { icon: "mdi:swap-horizontal", description: "Save a copy of your settings or import a configuration." },
  "Config Backups": { icon: "mdi:backup-restore", description: "Restore one of the server’s recent settings backups." },
  "Temperature Sensors": { icon: "mdi:thermometer", description: "Display room temperatures and their recent history." },
  "Calendar": { icon: "mdi:calendar-month-outline", description: "Show upcoming events from your connected calendars." },
  "Weather": { icon: "mdi:weather-partly-cloudy", description: "Display current conditions and the weather forecast." },
  "Food Menu": { icon: "mdi:silverware-fork-knife", description: "Show daily meals from school menus or Home Assistant." },
  "Electricity Price": { icon: "mdi:lightning-bolt-outline", description: "Chart electricity prices, including your surcharge." },
  "Person Cards": { icon: "mdi:account-group-outline", description: "Show household members’ location and device status." },
  "General Sensors": { icon: "mdi:gauge", description: "Display sensor readings with optional history charts and actions." },
  "Sensor Grids": { icon: "mdi:view-grid-outline", description: "Combine several sensor readings in a compact, customizable grid." },
  "RSS News Feeds": { icon: "mdi:rss", description: "Cycle through headlines from your chosen news feeds." },
  "Notifications & Alerts": { icon: "mdi:bell-outline", description: "Show Home Assistant notifications and sensor-based alerts." },
  "Pollen Forecast": { icon: "mdi:flower-pollen-outline", description: "Display pollen levels and the forecast for coming days." },
  "Vehicles": { icon: "mdi:car-outline", description: "Display vehicle information from connected sensors." },
  "Action Widgets": { icon: "mdi:gesture-tap-button", description: "Add buttons to toggle devices, trigger services or open links." },
  "Camera Grids": { icon: "mdi:cctv", description: "Show camera snapshots with a refresh interval you choose." },
  "Parcels": { icon: "mdi:package-variant-closed", description: "Track incoming deliveries and their latest updates." },
  "Tibber": { icon: "mdi:chart-bar", description: "Show current electricity price, daily usage and monthly cost." },
  "Tibber Overview": { icon: "mdi:home-lightning-bolt-outline", description: "Prices ahead, cheapest time, usage history and optional live Pulse, solar and battery." },
  "Power Flow": { icon: "mdi:flash-outline", description: "Monitor device power use, top consumers and optional energy history." },
  "Energy Flow (Solar / Battery / Grid)": { icon: "mdi:solar-power-variant-outline", description: "See power moving between solar panels, battery, grid and home." },
  "Grid": { icon: "mdi:grid", description: "Set mobile grid columns and whether widget heights stay locked." },
  "Widgets on /mobile": { icon: "mdi:cellphone-cog", description: "Choose which widgets appear on mobile and change their order." },
  "Widget overrides": { icon: "mdi:tune-variant", description: "Customize mobile widgets without changing the main dashboard." },
  "Mobile-only widget types": { icon: "mdi:cellphone-plus", description: "Create independent widgets just for your mobile dashboard." },
};

function cardDetails(title: string, scope: string) {
  const normalized = title.replace(/^Mobile-only /, "");
  const key = normalized === "Persons" ? "Person Cards" : normalized === "RSS Feeds" ? "RSS News Feeds" : normalized;
  if (title === "HomeChores" && scope === "general") return { icon: "mdi:clipboard-check-outline", description: "Enable the family chores app and configure daily reminders." };
  return CARD_DETAILS[title] || CARD_DETAILS[key] || { icon: "mdi:tune", description: "Customize this section’s display and behavior." };
}

function heading(node: ReactNode): string {
  for (const child of Children.toArray(node)) {
    if (!isValidElement(child)) continue;
    const props = child.props as { children?: ReactNode; title?: string };
    if (props.title) return props.title;
    if (["h3", "h4"].includes(String(child.type))) return Children.toArray(props.children).filter(x => typeof x === "string").join("");
    const nested = heading(props.children);
    if (nested) return nested;
  }
  return "";
}

/** Only mount the selected editor; values remain owned by ConfigPanel. */
export default function SettingsSections({ children, scope, label }: { children: ReactNode; scope: string; label: string }) {
  const [params, setParams] = useSearchParams();
  const sectionKey = `settings-${scope}`;
  const searchKey = `${sectionKey}-search`;
  const query = params.get(searchKey) || "";
  const sections = Children.toArray(children).filter(isValidElement).map((node: ReactElement) => ({
    node, title: (node.props as { title?: string }).title || heading(node) || "Config Backups",
  }));
  const selected = sections.find(s => s.title === params.get(sectionKey));
  const filtered = sections.filter(s => s.title.toLowerCase().includes(query.trim().toLowerCase()));
  const update = (key: string, value: string) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });

  if (selected) return (
    <div className="space-y-4 min-w-0">
      <Button variant="ghost" size="sm" onClick={() => update(sectionKey, "")}>
        <Icon icon="mdi:arrow-left" className="mr-2 h-4 w-4" /> All {label.toLowerCase()}
      </Button>
      <div className="rounded-xl border border-border bg-muted/10 p-3 sm:p-4" key={selected.title}>
        {typeof selected.node.type === "string" ? selected.node : cloneElement(selected.node as ReactElement<{ defaultOpen?: boolean }>, { defaultOpen: true })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-semibold text-foreground">{label}</h3>
        <p className="text-xs text-muted-foreground mt-1">Choose a section to edit. Your changes stay here until you save.</p>
      </div>
      <div className="relative">
        <Icon icon="mdi:magnify" className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input aria-label={`Search ${label.toLowerCase()}`} placeholder={`Search ${label.toLowerCase()}…`} value={query}
          onChange={e => update(searchKey, e.target.value)} className="pl-9 bg-muted/30" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {filtered.map(({ title }) => (
          <button key={title} aria-label={title} onClick={() => update(sectionKey, title)}
            className="flex min-h-14 min-w-0 items-center justify-between gap-3 overflow-hidden rounded-lg border border-border/60 bg-muted/20 p-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted/50 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Icon icon={cardDetails(title, scope).icon} aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
              <span className="block leading-snug">{title}</span>
              <span className="mt-1 block text-xs font-normal leading-relaxed text-muted-foreground">{cardDetails(title, scope).description}</span>
            </span>
            <Icon icon="mdi:chevron-right" aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
      {filtered.length === 0 && <div className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
        No matching sections. <Button variant="link" size="sm" onClick={() => update(searchKey, "")}>Clear search</Button>
      </div>}
    </div>
  );
}