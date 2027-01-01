import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DashboardEditOverlay from "./DashboardEditOverlay";
import { DEFAULT_CONFIG } from "@/lib/config";
afterEach(cleanup);
function setup() {
  const onSave = vi.fn();
  render(<DashboardEditOverlay allWidgetIds={["weather", "calendar"]} config={{ ...DEFAULT_CONFIG, widgetLayouts: {}, widgetOrder: ["weather", "calendar"] }}
    onSave={onSave} renderWidget={id => <div>{id} preview</div>} getColSpan={() => 1} getRow={() => 1} getRowSpan={() => 1} gridColumns={4} isMobile={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));
  return onSave;
}
describe("layout editor session", () => {
  it("keeps widget names independent when different widget types share an instance id", () => {
    render(<DashboardEditOverlay allWidgetIds={["action_one", "tibber_one"]}
      config={{ ...DEFAULT_CONFIG, actionWidgets: [{ id: "one", label: "Lights", columns: 1, buttons: [] }], tibberWidgets: [{ id: "one", label: "House energy", homeId: "", days: 7 }] }}
      onSave={vi.fn()} renderWidget={() => null} getColSpan={() => 1} getRow={() => 1} getRowSpan={() => 1} gridColumns={4} isMobile={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));
    expect(screen.getByRole("button", { name: "Edit Lights" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit House energy" })).toBeInTheDocument();
  });
  it("keeps edits local until save and supports undo/redo from the controls", () => {
    const save = setup();
    expect(screen.getByRole("button", { name: "Save Layout" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Edit Weather" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase width" }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByLabelText("Width value")).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "Save Layout" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(screen.getByLabelText("Width value")).toHaveTextContent("2");
    fireEvent.click(screen.getByRole("button", { name: "Save Layout" }));
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][0].widgetLayouts.weather.colSpan).toBe(2);
    expect(screen.queryByRole("dialog", { name: "Layout editor" })).not.toBeInTheDocument();
  });
  it("asks before discarding and resets the next editing session", () => {
    const save = setup();
    fireEvent.click(screen.getByRole("button", { name: "Edit Weather" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase row" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Row value")).toHaveTextContent("2");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Edit Weather" }));
    expect(screen.getByLabelText("Row value")).toHaveTextContent("1");
  });
});
