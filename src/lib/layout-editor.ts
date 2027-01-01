import type { WidgetLayout } from "./config-types";

export interface EditorLayout {
  widgetOrder: string[];
  widgetLayouts: Record<string, WidgetLayout>;
  gridColumns: number;
  rowColumns: Record<number, number>;
}
export interface LayoutHistory {
  past: EditorLayout[];
  present: EditorLayout;
  future: EditorLayout[];
}
export type LayoutHistoryAction =
  | { type: "reset"; value: EditorLayout }
  | { type: "change"; value: EditorLayout }
  | { type: "undo" | "redo" };

export function layoutHistoryReducer(state: LayoutHistory, action: LayoutHistoryAction): LayoutHistory {
  if (action.type === "reset") return { past: [], present: action.value, future: [] };
  if (action.type === "change") {
    if (JSON.stringify(state.present) === JSON.stringify(action.value)) return state;
    return { past: [...state.past, state.present].slice(-60), present: action.value, future: [] };
  }
  if (action.type === "undo") {
    if (!state.past.length) return state;
    return { past: state.past.slice(0, -1), present: state.past[state.past.length - 1], future: [state.present, ...state.future] };
  }
  if (!state.future.length) return state;
  return { past: [...state.past, state.present], present: state.future[0], future: state.future.slice(1) };
}

/** Joining or moving a group is a single reversible edit. Groups always share a row. */
export function changeWidgetLayout(state: EditorLayout, id: string, patch: Partial<WidgetLayout>): EditorLayout {
  if (!state.widgetLayouts[id]) return state;
  const layouts = { ...state.widgetLayouts };
  const current = layouts[id];
  const next = { ...current, ...patch };
  if (patch.widgetGroup) {
    const lead = state.widgetOrder.find(w => w !== id && layouts[w]?.widgetGroup === patch.widgetGroup);
    if (lead) next.row = layouts[lead].row;
  }
  layouts[id] = next;
  if (patch.row !== undefined && current.widgetGroup && patch.widgetGroup === undefined) {
    for (const member of state.widgetOrder) {
      if (layouts[member]?.widgetGroup === current.widgetGroup) layouts[member] = { ...layouts[member], row: next.row };
    }
  }
  return { ...state, widgetLayouts: layouts };
}

/** Drop onto a card or an empty row, carrying every group member together. */
export function moveLayoutWidget(state: EditorLayout, activeId: string, targetId: string): EditorLayout {
  if (!state.widgetLayouts[activeId] || activeId === targetId) return state;
  const group = state.widgetLayouts[activeId].widgetGroup;
  const moving = state.widgetOrder.filter(id => id === activeId || (group && state.widgetLayouts[id]?.widgetGroup === group));
  if (moving.includes(targetId)) return state;
  const isRow = targetId.startsWith("row:");
  const row = isRow ? Number(targetId.slice(4)) : state.widgetLayouts[targetId]?.row;
  if (!Number.isInteger(row) || row < 1) return state;
  const remaining = state.widgetOrder.filter(id => !moving.includes(id));
  let index = remaining.length;
  if (!isRow) {
    const targetGroup = state.widgetLayouts[targetId]?.widgetGroup;
    const targets = remaining.filter(id => id === targetId || (targetGroup && state.widgetLayouts[id]?.widgetGroup === targetGroup));
    index = remaining.indexOf(targets[0]);
    if (state.widgetOrder.indexOf(activeId) < state.widgetOrder.indexOf(targetId)) index += targets.length;
  }
  const layouts = { ...state.widgetLayouts };
  for (const id of moving) layouts[id] = { ...layouts[id], row };
  return { ...state, widgetOrder: [...remaining.slice(0, index), ...moving, ...remaining.slice(index)], widgetLayouts: layouts };
}
