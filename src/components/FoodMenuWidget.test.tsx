import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FoodMenuWidget from "./FoodMenuWidget";

const days = [
  { date: "2027-01-04", meals: ["Pasta", "Soup"], schools: [{ name: "North", meals: ["Pasta"] }, { name: "South", meals: ["Soup"] }] },
  { date: "2027-01-05", meals: ["Fish", "Bread"], schools: [{ name: "North", meals: ["Fish"] }, { name: "South", meals: ["Bread"] }] },
];

describe("school names in the menu", () => {
  it("shows each school name once, on the top day", () => {
    render(<FoodMenuWidget days={days} loading={false} showTitle={false} />);
    expect(screen.getAllByText("North")).toHaveLength(1);
    expect(screen.getAllByText("South")).toHaveLength(1);
  });
  it("shows no school name when the settings leave it blank", () => {
    const blank = days.map(day => ({ ...day, schools: day.schools!.map(school => ({ ...school, name: "   " })) }));
    render(<FoodMenuWidget days={blank} loading={false} showTitle={false} />);
    expect(screen.queryByText("North")).toBeNull();
    expect(screen.queryByText("South")).toBeNull();
    expect(screen.getAllByText("Pasta")).toHaveLength(1);
  });
});
