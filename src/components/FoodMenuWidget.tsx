import { format, isToday, isTomorrow, parseISO } from "date-fns";
import { Icon } from "@iconify/react";
import type { ResolvedFontSizes } from "@/lib/fontSizes";
import type { FoodMenuStyleConfig, FoodMenuDisplayMode } from "@/lib/config";
import type { FoodMenuDay } from "@/lib/food-menu";
export type { FoodMenuDay } from "@/lib/food-menu";

interface FoodMenuWidgetProps {
  days: FoodMenuDay[];
  loading: boolean;
  fontSizes?: ResolvedFontSizes;
  displayMode?: FoodMenuDisplayMode;
  style?: FoodMenuStyleConfig;
  showTitle?: boolean;
  schoolLayout?: "together" | "columns";
}

function getDayLabel(date: string, short: boolean) {
  const parsed = parseISO(date);
  if (isToday(parsed)) return "Today";
  if (isTomorrow(parsed)) return "Tomorrow";
  return format(parsed, short ? "EEE" : "EEEE");
}

export default function FoodMenuWidget({ days, loading, fontSizes, displayMode = "compact", style, showTitle = true, schoolLayout = "together" }: FoodMenuWidgetProps) {
  const fs = fontSizes || { label: 10, heading: 12, body: 14, value: 18 };
  const s = style || {} as Partial<FoodMenuStyleConfig>;
  const normal = displayMode === "normal" || displayMode === "menu";
  const tight = displayMode === "more-compact";
  const daySize = s.dayFontSize || fs.heading;
  const dateSize = s.dateFontSize || fs.label;
  const mealSize = s.mealFontSize || (tight ? Math.max(11, fs.body - 1) : fs.body);
  return <section aria-label="School food menu" className="widget-card h-full min-h-0 min-w-0 flex flex-col overflow-hidden">
    {showTitle && <div className={`flex items-center gap-2 shrink-0 ${normal ? "mb-2" : "mb-1"}`}><Icon icon="mdi:silverware-fork-knife" className="h-4 w-4 text-primary" /><span className="font-semibold text-primary/80" style={{ fontSize: fs.heading }}>Menu</span></div>}
    {loading ? <div className="space-y-2">{[1, 2, 3].map(i => <div key={i} className="h-8 animate-pulse rounded bg-muted" />)}</div> : days.length === 0 ? <p className="text-muted-foreground" style={{ fontSize: fs.body }}>No meals planned</p> : <div className={`flex-1 min-h-0 overflow-y-auto min-w-0 ${normal ? "space-y-2" : tight ? "space-y-0.5" : "space-y-1"}`}>
      {days.map((day, dayIndex) => <article key={day.date} className={`min-w-0 rounded-lg ${isToday(parseISO(day.date)) ? "bg-primary/10" : "bg-muted/20"} ${normal ? "p-2" : tight ? "px-1 py-0.5" : "p-1"}`}>
        <div className={normal ? "min-w-0" : "flex items-start gap-2 min-w-0"}>
          <div className={`${normal ? "flex items-baseline gap-2 mb-1" : "shrink-0 w-20"} min-w-0`}>
            <span className="font-semibold text-primary/80 break-words" style={{ fontSize: daySize, color: s.dayColor || undefined, fontFamily: s.dayFont || undefined }}>{getDayLabel(day.date, tight)}</span>
            <span className={`${normal ? "" : "block"} text-muted-foreground`} style={{ fontSize: dateSize, color: s.dateColor || undefined }}>{format(parseISO(day.date), "d/M")}</span>
          </div>
          <div className={`flex-1 min-w-0 ${schoolLayout === "columns" && (day.schools?.length || 0) > 1 ? "grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))]" : normal ? "space-y-2" : tight ? "space-y-0.5" : "space-y-1"}`}>
            {(day.schools || [{ name: "", meals: day.meals }]).map((school, index) => <div key={index} className="min-w-0">
              {school.name.trim() && dayIndex === 0 && <div className="font-semibold text-muted-foreground break-words [overflow-wrap:anywhere]" style={{ fontSize: fs.label }}>{school.name}</div>}
              <div className="text-foreground break-words [overflow-wrap:anywhere]" style={{ fontSize: mealSize, color: s.mealColor || undefined, fontFamily: s.mealFont || undefined, lineHeight: tight ? 1.2 : normal ? 1.5 : 1.35 }}>
                {school.meals.length ? (tight ? school.meals.join(" · ") : school.meals.map((meal, i) => <div key={i}>{meal}</div>)) : <span className="text-muted-foreground">No menu available</span>}
              </div>
            </div>)}
          </div>
        </div>
      </article>)}
    </div>}
  </section>;
}
