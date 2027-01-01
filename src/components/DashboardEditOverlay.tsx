import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DndContext, DragOverlay, closestCenter, pointerWithin,
  KeyboardSensor, PointerSensor, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, useSortable, sortableKeyboardCoordinates, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { DashboardConfig, WidgetLayout } from "@/lib/config";
import { changeWidgetLayout, layoutHistoryReducer, moveLayoutWidget, type EditorLayout } from "@/lib/layout-editor";

const GROUPS = ["A", "B", "C", "D", "E", "F", "G", "H"];
interface LayoutSlice extends EditorLayout {
  rowHeights?: Record<number, number>;
  lockWidgetHeights?: boolean;
}
interface DashboardEditOverlayProps {
  allWidgetIds: string[];
  config: DashboardConfig;
  onSave: (updates: Partial<DashboardConfig> | Partial<LayoutSlice>) => void;
  renderWidget: (id: string) => React.ReactNode;
  getColSpan: (id: string) => number;
  getRow: (id: string) => number;
  getRowSpan: (id: string) => number;
  gridColumns: number;
  isMobile: boolean;
  slice?: LayoutSlice;
  label?: string;
}

const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const cards = hits.filter(hit => !String(hit.id).startsWith("row:"));
  if (cards.length) return cards;
  if (hits.length) return hits;
  return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(item => !String(item.id).startsWith("row:")) });
};

function LayoutRow({ row, columns, children, extra }: { row: number; columns: number; children: React.ReactNode; extra: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `row:${row}` });
  return (
    <section ref={setNodeRef} aria-label={`Layout row ${row}`} className={`min-w-0 rounded-lg border p-1 transition-colors ${isOver ? "border-primary bg-primary/10" : "border-border/60"}`}>
      <div className="flex items-center justify-between px-1 py-1 text-xs text-muted-foreground">
        <span className="font-medium">Row {row}</span>
        <span>{extra ? "Drop here to add a row" : `${columns} column${columns === 1 ? "" : "s"}`}</span>
      </div>
      <div className="grid min-w-0" style={{ gap: "5px", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, minHeight: extra ? 64 : 120 }}>
        {children}
      </div>
    </section>
  );
}

function SortableWidget({ id, name, members, layout, columns, selected, onSelect, getName, renderWidget }: {
  id: string; name: string; members: string[]; layout: WidgetLayout; columns: number;
  selected: string | null; onSelect: (id: string) => void; getName: (id: string) => string;
  renderWidget: (id: string) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver } = useSortable({ id });
  const isSelected = members.includes(selected ?? "");
  return (
    <div ref={setNodeRef} data-testid={`layout-card-${id}`} className={`min-w-0 relative rounded-lg border bg-card overflow-hidden ${isSelected || isOver ? "border-primary ring-1 ring-primary/40" : "border-border"}`}
      style={{ gridColumn: `span ${Math.min(layout.colSpan, columns)}`, gridRow: layout.rowSpan > 1 ? `span ${layout.rowSpan}` : undefined, transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.25 : 1 }}>
      <div className="flex items-center border-b border-border bg-secondary/60">
        <button ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Drag ${name}`} title="Drag to move. Or press Space, arrow keys, then Space."
          className="flex h-10 w-10 shrink-0 items-center justify-center touch-none cursor-grab active:cursor-grabbing text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Icon icon="mdi:drag" className="h-5 w-5" />
        </button>
        <button onClick={() => onSelect(id)} aria-label={`Edit ${name}`} aria-pressed={isSelected}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2 pr-2 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="truncate font-medium">{name}</span>
          <span className="shrink-0 text-muted-foreground">{layout.widgetGroup ? `Group ${layout.widgetGroup}` : `${layout.colSpan} × ${layout.rowSpan}`}</span>
        </button>
      </div>
      <div className="flex flex-col" style={{ minHeight: 110 }}>
        {members.map(member => (
          <div key={member} className="relative flex-1 min-h-0">
            {members.length > 1 && <button onClick={() => onSelect(member)} aria-label={`Select ${getName(member)} in group`} aria-pressed={selected === member}
              className={`relative z-10 block w-full truncate px-2 py-1.5 text-left text-xs border-b border-border/50 ${selected === member ? "text-primary bg-primary/10" : "text-muted-foreground bg-secondary/30"}`}>
              {getName(member)}
            </button>}
            <div className="pointer-events-none select-none p-1 overflow-hidden" aria-hidden="true">{renderWidget(member)}</div>
            <button className="absolute inset-0 top-8 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" tabIndex={-1} aria-label={`Select ${getName(member)} preview`} onClick={() => onSelect(member)} />
          </div>
        ))}
      </div>
    </div>
  );
}

function NumberControl({ label, value, min = 1, max, onChange, disabled = false }: { label: string; value: number; min?: number; max: number; onChange: (n: number) => void; disabled?: boolean }) {
  return <div className="flex items-center justify-between gap-2 py-1">
    <span className="text-sm">{label}</span>
    <div className="flex items-center gap-2">
      <Button variant="outline" size="icon" className="h-9 w-9" aria-label={`Decrease ${label.toLowerCase()}`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}><Icon icon="mdi:minus" className="h-4 w-4" /></Button>
      <span className="w-6 text-center text-sm tabular-nums" aria-label={`${label} value`}>{value}</span>
      <Button variant="outline" size="icon" className="h-9 w-9" aria-label={`Increase ${label.toLowerCase()}`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}><Icon icon="mdi:plus" className="h-4 w-4" /></Button>
    </div>
  </div>;
}

export default function DashboardEditOverlay({ allWidgetIds, config, onSave, renderWidget, getColSpan, getRow, getRowSpan, gridColumns, isMobile, slice, label }: DashboardEditOverlayProps) {
  const makeSource = (): EditorLayout => {
    const layouts = slice?.widgetLayouts ?? config.widgetLayouts ?? {};
    return {
      widgetOrder: [...allWidgetIds],
      widgetLayouts: { ...layouts, ...Object.fromEntries(allWidgetIds.map(id => [id, { colSpan: getColSpan(id), row: getRow(id), rowSpan: getRowSpan(id), ...layouts[id] }])) },
      gridColumns: slice?.gridColumns ?? config.gridColumns ?? gridColumns,
      rowColumns: { ...(slice?.rowColumns ?? config.rowColumns ?? {}) },
    };
  };
  const [editMode, setEditMode] = useState(false);
  const [history, dispatch] = useReducer(layoutHistoryReducer, undefined, () => ({ past: [], present: makeSource(), future: [] }));
  const state = history.present;
  const baseline = useRef(state);
  const [selected, setSelected] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [showRows, setShowRows] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const openButton = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(state) !== JSON.stringify(baseline.current);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const change = (value: EditorLayout) => dispatch({ type: "change", value });
  const requestCancel = () => dirty ? setConfirmCancel(true) : setEditMode(false);
  const getName = (id: string) => {
    const prefix = id.split("_")[0];
    const collectionKeys: Record<string, string> = { general: "generalSensors", sensorgrid: "sensorGrids", action: "actionWidgets", cameragrid: "cameraGrids", parcel: "parcelWidgets", tibber: "tibberWidgets", tibberoverview: "tibberOverviews", power: "powerFlows", energy: "energyFlows", rss: "rssFeeds", vehicle: "vehicles" };
    const key = collectionKeys[prefix];
    const collections = key ? [(config.mobileDashboard as any)?.[key], (config as any)[key]].filter(Array.isArray) : [];
    for (const collection of collections) {
      const item = collection.find((w: any) => w && typeof w === "object" && w.id && (id === w.id || id.endsWith(`_${w.id}`)));
      if (item && (item.label || item.name)) return item.label || item.name;
    }
    const friendly: Record<string, string> = { electricity: "Electricity prices", photos: "Photos", foodmenu: "Food menu", sensorgrid: "Sensor grid", cameragrid: "Camera grid", general: "Sensor", tibberoverview: "Tibber overview", power: "Power flow", energy: "Energy flow", temp: "Temperature", rss: "News", action: "Quick actions" };
    const text = friendly[prefix] ?? prefix.charAt(0).toUpperCase() + prefix.slice(1);
    const peers = state.widgetOrder.filter(w => w.split("_")[0] === prefix);
    return peers.length > 1 ? `${text} ${peers.indexOf(id) + 1}` : text;
  };
  useEffect(() => {
    if (!editMode) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    editor.current?.focus();
    return () => { document.body.style.overflow = overflow; };
  }, [editMode]);
  useEffect(() => {
    if (!editMode) return;
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); };
  }, [editMode, dirty]);
  useEffect(() => { if (!editMode) openButton.current?.focus(); }, [editMode]);
  useEffect(() => {
    if (!editMode) return;
    const shortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('[role="combobox"], [role="listbox"], input, textarea') || confirmCancel || active) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault(); dispatch({ type: event.shiftKey ? "redo" : "undo" });
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault(); dispatch({ type: "redo" });
      } else if (event.key === "Escape") {
        event.preventDefault(); if (dirty) setConfirmCancel(true); else setEditMode(false);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [editMode, dirty, confirmCancel, active]);
  const rows = useMemo(() => {
    const map = new Map<number, string[]>();
    state.widgetOrder.forEach(id => {
      const row = state.widgetLayouts[id].row;
      map.set(row, [...(map.get(row) ?? []), id]);
    });
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [state]);
  const sortableItems = state.widgetOrder.filter((id, index, order) => {
    const group = state.widgetLayouts[id].widgetGroup;
    return !group || !order.slice(0, index).some(w => state.widgetLayouts[w].widgetGroup === group);
  });
  const selectedLayout = selected ? state.widgetLayouts[selected] : undefined;
  const selectedGroup = selectedLayout?.widgetGroup;
  const groupLead = selectedGroup ? state.widgetOrder.find(id => state.widgetLayouts[id].widgetGroup === selectedGroup) : selected;
  const dimensionId = groupLead ?? selected;
  const dimensions = dimensionId ? state.widgetLayouts[dimensionId] : undefined;
  const selectedCols = selectedLayout ? (state.rowColumns[selectedLayout.row] ?? state.gridColumns) : state.gridColumns;
  const setLayout = (id: string, patch: Partial<WidgetLayout>) => change(changeWidgetLayout(state, id, patch));
  const finishDrag = ({ active: dragged, over }: DragEndEvent) => {
    setActive(null);
    if (!over) return;
    const moved = moveLayoutWidget(state, String(dragged.id), String(over.id));
    change(moved);
    setAnnouncement(`${getName(String(dragged.id))} moved to row ${moved.widgetLayouts[String(dragged.id)].row}.`);
  };

  if (!editMode) return <Button ref={openButton} variant="outline" size="sm" onClick={() => {
    const source = makeSource(); baseline.current = source; dispatch({ type: "reset", value: source });
    setSelected(null); setActive(null); setShowRows(false); setEditMode(true);
  }} className="gap-1.5 text-xs border-primary/30 text-primary hover:bg-primary/10"><Icon icon="mdi:pencil" className="h-3.5 w-3.5" />{label || "Edit Layout"}</Button>;

  return createPortal(
    <div ref={editor} role="dialog" aria-modal="true" aria-label="Layout editor" tabIndex={-1} className="fixed inset-0 z-[60] flex flex-col bg-background text-foreground outline-none">
      <header className="shrink-0 border-b border-border bg-card px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2"><Icon icon="mdi:view-dashboard-edit-outline" className="h-5 w-5 text-primary" /><h2 className="text-sm font-semibold">Edit Layout</h2><span role="status" className={`text-xs ${dirty ? "text-primary" : "text-muted-foreground"}`}>{dirty ? "Unsaved changes" : "No changes"}</span></div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Undo" title="Undo (Ctrl/⌘ Z)" disabled={!history.past.length || !!active} onClick={() => dispatch({ type: "undo" })}><Icon icon="mdi:undo" className="h-4 w-4" /></Button>
            <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Redo" title="Redo (Ctrl/⌘ Shift Z)" disabled={!history.future.length || !!active} onClick={() => dispatch({ type: "redo" })}><Icon icon="mdi:redo" className="h-4 w-4" /></Button>
            <Button variant="ghost" size="sm" onClick={requestCancel}>Cancel</Button>
            <Button size="sm" disabled={!dirty || !!active} onClick={() => { onSave(state); setEditMode(false); }}>Save Layout</Button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="hidden sm:inline">Select a widget to edit it. Drag its handle to move it between rows.</span>
          <div className="flex items-center gap-2"><span id="layout-columns-label">Columns</span><Select value={String(state.gridColumns)} onValueChange={v => change({ ...state, gridColumns: Number(v) })}><SelectTrigger aria-labelledby="layout-columns-label" className="h-9 w-16"><SelectValue /></SelectTrigger><SelectContent className="z-[80]">{[1, 2, 3, 4, 5, 6].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent></Select></div>
          <Button variant={showRows ? "secondary" : "ghost"} size="sm" aria-expanded={showRows} onClick={() => setShowRows(!showRows)} className="gap-2"><Icon icon="mdi:table-row" className="h-4 w-4" />Row Settings</Button>
          {isMobile && <span>Phone view stacks widgets; column sizes apply on wider screens.</span>}
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <main className="flex-1 min-w-0 min-h-0 overflow-auto p-1" aria-label="Layout preview">
          <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={event => { setActive(String(event.active.id)); setSelected(String(event.active.id)); }} onDragEnd={finishDrag} onDragCancel={() => setActive(null)}>
            <SortableContext items={sortableItems} strategy={rectSortingStrategy}>
              <div className="grid" style={{ gap: "5px" }}>
                {rows.map(([row, ids]) => {
                  const columns = isMobile ? 1 : state.rowColumns[row] ?? state.gridColumns;
                  const leads = ids.filter(id => sortableItems.includes(id));
                  return <LayoutRow key={row} row={row} columns={columns} extra={false}>{leads.map(id => {
                    const layout = state.widgetLayouts[id];
                    const members = layout.widgetGroup ? ids.filter(w => state.widgetLayouts[w].widgetGroup === layout.widgetGroup) : [id];
                    return <SortableWidget key={id} id={id} name={getName(id)} members={members} layout={layout} columns={columns} selected={selected} onSelect={setSelected} getName={getName} renderWidget={renderWidget} />;
                  })}</LayoutRow>;
                })}
                {!rows.length && <p className="p-4 text-sm text-muted-foreground">No widgets yet. Add widgets in Settings first.</p>}
                <LayoutRow row={(rows[rows.length - 1]?.[0] ?? 0) + 1} columns={1} extra>{null}</LayoutRow>
              </div>
            </SortableContext>
            <DragOverlay dropAnimation={{ duration: 180, easing: "ease-out" }}>{active && <div role="status" aria-label={`Moving ${getName(active)}`} className="flex items-center gap-2 rounded-lg border border-primary bg-card p-3 shadow-xl text-sm font-medium"><Icon icon="mdi:drag" className="h-5 w-5 text-primary" />{getName(active)}{state.widgetLayouts[active].widgetGroup && <span className="text-xs text-muted-foreground">Group {state.widgetLayouts[active].widgetGroup}</span>}</div>}</DragOverlay>
          </DndContext>
        </main>
        {(selectedLayout || showRows) && <aside aria-label="Widget controls" className="shrink-0 max-h-[46vh] md:max-h-none w-full md:w-72 overflow-y-auto border-t md:border-t-0 md:border-l border-border bg-card p-3">
          {selected && selectedLayout && dimensions && dimensionId && <>
            <div className="mb-2 flex items-center justify-between gap-2"><div className="min-w-0"><h3 className="text-sm font-semibold truncate">{getName(selected)}</h3><p className="text-xs text-muted-foreground truncate">{selected}</p></div><Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Close widget controls" onClick={() => setSelected(null)}><Icon icon="mdi:close" className="h-4 w-4" /></Button></div>
            {selectedGroup && <p className="mb-2 text-xs text-muted-foreground">Group {selectedGroup}: width, height and row apply to the stack. Change Group to move just this widget.</p>}
            <NumberControl label="Width" value={Math.min(dimensions.colSpan, selectedCols)} max={selectedCols} disabled={isMobile} onChange={n => setLayout(dimensionId, { colSpan: n })} />
            <NumberControl label="Height" value={dimensions.rowSpan} max={6} disabled={isMobile} onChange={n => setLayout(dimensionId, { rowSpan: n })} />
            <NumberControl label="Row" value={selectedLayout.row} max={Math.max(selectedLayout.row + 1, (rows[rows.length - 1]?.[0] ?? 0) + 1)} onChange={n => setLayout(selected, { row: n })} />
            <div className="mt-3 flex items-center justify-between gap-2"><span id="layout-group-label" className="text-sm">Group</span><Select value={selectedGroup || "none"} onValueChange={v => setLayout(selected, { widgetGroup: v === "none" ? "" : v })}><SelectTrigger aria-labelledby="layout-group-label" className="h-9 w-32"><SelectValue /></SelectTrigger><SelectContent className="z-[80]"><SelectItem value="none">No group</SelectItem>{GROUPS.map(g => <SelectItem key={g} value={g}>Group {g}</SelectItem>)}</SelectContent></Select></div>
            <p className="mt-2 text-xs text-muted-foreground">Widgets in the same group stack inside one card.</p>
          </>}
          {showRows && <div className={selectedLayout ? "mt-4 pt-3 border-t border-border" : ""}><h3 className="text-sm font-semibold">Columns per row</h3><p className="mt-1 mb-3 text-xs text-muted-foreground">Use the default or give a row its own column count.</p>{rows.map(([row]) => <div key={row} className="mb-2 flex items-center justify-between gap-2"><span id={`row-columns-${row}`} className="text-sm">Row {row}</span><Select value={String(state.rowColumns[row] ?? "default")} onValueChange={v => { const rowColumns = { ...state.rowColumns }; if (v === "default") delete rowColumns[row]; else rowColumns[row] = Number(v); change({ ...state, rowColumns }); }}><SelectTrigger aria-labelledby={`row-columns-${row}`} className="h-9 w-32"><SelectValue /></SelectTrigger><SelectContent className="z-[80]"><SelectItem value="default">Default ({state.gridColumns})</SelectItem>{[1, 2, 3, 4, 5, 6].map(n => <SelectItem key={n} value={String(n)}>{n} columns</SelectItem>)}</SelectContent></Select></div>)}</div>}
        </aside>}
      </div>
      <span className="sr-only" aria-live="polite">{announcement}</span>
      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}><AlertDialogContent className="z-[100]"><AlertDialogHeader><AlertDialogTitle>Discard layout changes?</AlertDialogTitle><AlertDialogDescription>Your saved layout will stay unchanged. You can keep editing or discard this session.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep editing</AlertDialogCancel><AlertDialogAction onClick={() => { setConfirmCancel(false); setEditMode(false); }}>Discard changes</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>, document.body,
  );
}
