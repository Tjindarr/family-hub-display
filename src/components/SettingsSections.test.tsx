import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SettingsSections from "./SettingsSections";

afterEach(cleanup);
describe("focused settings navigation", () => {
  it("mounts only the chosen editor, and returns to the catalog", () => {
    const mounted = vi.fn();
    function Editor({ title }: { title: string }) { mounted(title); return <input aria-label={title} />; }
    render(<MemoryRouter><SettingsSections scope="test" label="Widget types">
      <Editor title="Tibber" /><Editor title="Weather" />
    </SettingsSections></MemoryRouter>);
    expect(mounted).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tibber" }));
    expect(screen.getByRole("textbox", { name: "Tibber" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Weather" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All widget types" }));
    expect(screen.queryByRole("textbox", { name: "Tibber" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Weather" })).toBeInTheDocument();
  });
  it("filters section names without searching private field values", () => {
    render(<MemoryRouter><SettingsSections scope="test" label="General settings">
      <section><h3>Theme</h3><input value="private-value" readOnly /></section>
      <section><h3>Wallpaper</h3></section>
    </SettingsSections></MemoryRouter>);
    fireEvent.change(screen.getByRole("textbox", { name: "Search general settings" }), { target: { value: "WALL" } });
    expect(screen.getByRole("button", { name: "Wallpaper" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Theme" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Search general settings" }), { target: { value: "private-value" } });
    expect(screen.getByText("No matching sections.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("button", { name: "Theme" })).toBeInTheDocument();
  });
});