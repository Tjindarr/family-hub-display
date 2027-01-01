import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ConfigPanel from "./ConfigPanel";
import { DEFAULT_CONFIG } from "@/lib/config";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe("settings draft session", () => {
  it("keeps draft edits across navigation and discards them only when confirmed", () => {
    const save = vi.fn();
    render(<MemoryRouter initialEntries={["/?settingsTab=connection"]}><QueryClientProvider client={new QueryClient()}>
      <ConfigPanel config={DEFAULT_CONFIG} onSave={save} />
    </QueryClientProvider></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Dashboard settings" }));
    const input = screen.getByPlaceholderText("http://192.168.1.x:8123");
    fireEvent.change(input, { target: { value: "http://draft.local:8123" } });
    fireEvent.mouseDown(screen.getByRole("tab", { name: "General" }), { button: 0, ctrlKey: false });
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Connection" }), { button: 0, ctrlKey: false });
    expect(screen.getByPlaceholderText("http://192.168.1.x:8123")).toHaveValue("http://draft.local:8123");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("dialog", { name: "Dashboard Settings" })).toBeInTheDocument();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Dashboard settings" }));
    expect(screen.getByPlaceholderText("http://192.168.1.x:8123")).toHaveValue(DEFAULT_CONFIG.haUrl);
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });
});