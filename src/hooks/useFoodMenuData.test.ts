import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { DEFAULT_CONFIG } from "@/lib/config";
import { useFoodMenuData } from "./useDashboardData";

const client = vi.hoisted(() => ({ getState: vi.fn(), getCalendarEvents: vi.fn() }));
vi.mock("@/lib/ha-api", () => ({ createHAClient: () => client }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

function testConfig() {
  return { ...DEFAULT_CONFIG, haUrl: "http://home.invalid", haTokenConfigured: true, foodMenuConfig: {
    ...DEFAULT_CONFIG.foodMenuConfig, source: "calendar" as const, calendarEntity: "calendar.north", schoolName: "North",
    secondSchool: { name: "South", source: "skolmaten" as const, calendarEntity: "", skolmatenEntity: "sensor.south" },
  } };
}
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

describe("school menu loading", () => {
  it("loads a calendar and a Skolmaten sensor independently into the same day", async () => {
    client.getCalendarEvents.mockResolvedValue([{ start: { date: today() }, summary: "Pasta" }]);
    client.getState.mockResolvedValue({ attributes: { calendar: { [today()]: [{ dish: "Soup" }] } } });
    const { result } = renderHook(() => useFoodMenuData(testConfig()));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(client.getState).toHaveBeenCalledWith("sensor.south");
    expect(client.getCalendarEvents.mock.calls[0][0]).toBe("calendar.north");
    expect(result.current.menuDays[0].schools).toEqual([{ name: "North", meals: ["Pasta"] }, { name: "South", meals: ["Soup"] }]);
  });
  it("leaves school names blank when the settings leave them empty", async () => {
    client.getCalendarEvents.mockResolvedValue([{ start: { date: today() }, summary: "Pasta" }]);
    client.getState.mockResolvedValue({ attributes: { calendar: { [today()]: [{ dish: "Soup" }] } } });
    const config = testConfig();
    config.foodMenuConfig = { ...config.foodMenuConfig, schoolName: "   ", secondSchool: { ...config.foodMenuConfig.secondSchool!, name: "" } };
    const { result } = renderHook(() => useFoodMenuData(config));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.menuDays[0].schools).toEqual([{ name: "", meals: ["Pasta"] }, { name: "", meals: ["Soup"] }]);
  });
  it("keeps the first school visible when the second school request fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    client.getCalendarEvents.mockResolvedValue([{ start: { date: today() }, summary: "Pasta" }]);
    client.getState.mockRejectedValue(new Error("School sensor unavailable"));
    const { result } = renderHook(() => useFoodMenuData(testConfig()));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.menuDays[0].schools).toEqual([{ name: "North", meals: ["Pasta"] }, { name: "South", meals: [] }]);
  });
});