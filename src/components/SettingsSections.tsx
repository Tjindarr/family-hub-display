import { Children, cloneElement, isValidElement, type ReactNode, type ReactElement } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "@iconify/react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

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
          <button key={title} onClick={() => update(sectionKey, title)}
            className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 p-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {title}<Icon icon="mdi:chevron-right" className="h-5 w-5 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
      {filtered.length === 0 && <div className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
        No matching sections. <Button variant="link" size="sm" onClick={() => update(searchKey, "")}>Clear search</Button>
      </div>}
    </div>
  );
}