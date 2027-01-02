import { describe, expect, it } from "vitest";
import { hasFoodMenu, mergeSchoolMenus } from "./food-menu";
import { DEFAULT_CONFIG } from "./config";

describe("two-school menus", () => {
  it("keeps both schools' meals under the same day", () => {
    expect(mergeSchoolMenus([{ date: "2027-01-04", meals: ["Pasta"] }], [{ date: "2027-01-04", meals: ["Soup"] }], ["North", "South"], 5)[0].schools).toEqual([{ name: "North", meals: ["Pasta"] }, { name: "South", meals: ["Soup"] }]);
  });
  it("keeps a missing school day empty instead of using another day's meals", () => {
    const days = mergeSchoolMenus([{ date: "2027-01-04", meals: ["Pasta"] }], [{ date: "2027-01-05", meals: ["Soup"] }], ["North", "South"], 5);
    expect(days[0].schools[1].meals).toEqual([]);
    expect(days[1].schools[0].meals).toEqual([]);
  });
  it("sorts the shared dates and respects the chosen day count", () => {
    expect(mergeSchoolMenus([{ date: "2027-01-05", meals: ["Pasta"] }], [{ date: "2027-01-04", meals: ["Soup"] }], ["North", "South"], 1).map(d => d.date)).toEqual(["2027-01-04"]);
  });
  it("allows the second school to be the only configured source", () => {
    expect(hasFoodMenu({ ...DEFAULT_CONFIG.foodMenuConfig, calendarEntity: "", skolmatenEntity: "", secondSchool: { name: "South", source: "skolmaten", calendarEntity: "", skolmatenEntity: "sensor.south" } })).toBe(true);
  });
});