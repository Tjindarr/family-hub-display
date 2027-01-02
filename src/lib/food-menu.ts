import type { FoodMenuConfig } from "./config-types";

export interface SchoolMenu { name: string; meals: string[] }
export interface FoodMenuDay { date: string; meals: string[]; schools?: SchoolMenu[] }

export function hasFoodMenu(config?: FoodMenuConfig): boolean {
  return !!(config?.calendarEntity || config?.skolmatenEntity || config?.secondSchool?.calendarEntity || config?.secondSchool?.skolmatenEntity);
}

/** Join by calendar date, not array position, so missing days never mix schools. */
export function mergeSchoolMenus(first: FoodMenuDay[], second: FoodMenuDay[], names: [string, string], limit: number): FoodMenuDay[] {
  const dates = [...new Set([...first, ...second].map(day => day.date))].sort().slice(0, limit);
  return dates.map(date => {
    const schools = [first, second].map((days, i) => ({ name: names[i], meals: days.find(day => day.date === date)?.meals || [] }));
    return { date, meals: schools.flatMap(school => school.meals), schools };
  });
}