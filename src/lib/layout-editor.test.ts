import { describe, it, expect } from "vitest";
import { changeWidgetLayout, layoutHistoryReducer, moveLayoutWidget, type EditorLayout } from "./layout-editor";
const base = (): EditorLayout => ({
  widgetOrder: ["a", "b", "c", "d"], gridColumns: 4, rowColumns: {},
  widgetLayouts: { a: { colSpan: 1, row: 1, rowSpan: 1, widgetGroup: "A" }, b: { colSpan: 1, row: 1, rowSpan: 1, widgetGroup: "A" }, c: { colSpan: 2, row: 2, rowSpan: 1 }, d: { colSpan: 1, row: 2, rowSpan: 1 } },
});
describe("layout editor", () => {
  it("undoes and redoes the complete layout, including columns and row overrides", () => {
    const initial = base();
    const changed = { ...changeWidgetLayout(initial, "c", { colSpan: 3 }), gridColumns: 6, rowColumns: { 2: 3 } };
    const history = layoutHistoryReducer({ past: [], present: initial, future: [] }, { type: "change", value: changed });
    const undo = layoutHistoryReducer(history, { type: "undo" });
    expect(undo.present).toEqual(initial);
    expect(layoutHistoryReducer(undo, { type: "redo" }).present).toEqual(changed);
  });
  it("clears redo after a new edit and ignores edits that change nothing", () => {
    const initial = base(); const start = { past: [], present: initial, future: [] };
    expect(layoutHistoryReducer(start, { type: "change", value: base() })).toBe(start);
    const edited = layoutHistoryReducer(start, { type: "change", value: changeWidgetLayout(initial, "c", { rowSpan: 2 }) });
    const undo = layoutHistoryReducer(edited, { type: "undo" });
    expect(layoutHistoryReducer(undo, { type: "change", value: { ...initial, gridColumns: 2 } }).future).toEqual([]);
  });
  it("moves grouped widgets together to a different row in one undoable step", () => {
    const initial = base(); const moved = moveLayoutWidget(initial, "a", "d");
    expect(moved.widgetOrder).toEqual(["c", "d", "a", "b"]);
    expect([moved.widgetLayouts.a.row, moved.widgetLayouts.b.row]).toEqual([2, 2]);
    expect(initial.widgetLayouts.a.row).toBe(1);
  });
  it("allows dropping into an empty row", () => {
    const moved = moveLayoutWidget(base(), "c", "row:3");
    expect(moved.widgetLayouts.c.row).toBe(3);
    expect(moved.widgetOrder).toEqual(["a", "b", "d", "c"]);
  });
  it("joins the existing group row and allows ungrouping a member without changing its peers", () => {
    const joined = changeWidgetLayout(base(), "c", { widgetGroup: "A" });
    expect(joined.widgetLayouts.c.row).toBe(1);
    const ungrouped = changeWidgetLayout(joined, "b", { widgetGroup: "" });
    expect(ungrouped.widgetLayouts.b.widgetGroup).toBe("");
    expect(ungrouped.widgetLayouts.a.widgetGroup).toBe("A");
  });
  it("keeps a group together when its row is changed in the panel", () => {
    const moved = changeWidgetLayout(base(), "b", { row: 4 });
    expect([moved.widgetLayouts.a.row, moved.widgetLayouts.b.row]).toEqual([4, 4]);
  });
  it("does not split a target group when reordering", () => {
    expect(moveLayoutWidget(base(), "d", "b").widgetOrder).toEqual(["d", "a", "b", "c"]);
    expect(moveLayoutWidget(base(), "a", "b")).toEqual(base());
  });
});
