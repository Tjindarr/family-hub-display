import { describe, expect, it } from "vitest";
import { isChoreWidgetEnabled } from "./chore-widget-visibility";

describe("Chores widget visibility", () => {
  it("hides the widget without disabling the chores app", () => {
    const config = { enableChores: true, choreWidgetConfig: { enabled: false } };
    expect(isChoreWidgetEnabled(config)).toBe(false);
    expect(config.enableChores).toBe(true);
  });
  it("shows the widget when its switch is on", () => {
    expect(isChoreWidgetEnabled({ enableChores: true, choreWidgetConfig: { enabled: true } })).toBe(true);
  });
  it("preserves visibility for older configurations without a widget switch", () => {
    expect(isChoreWidgetEnabled({ enableChores: true })).toBe(true);
  });
  it("keeps unconfigured widgets off", () => {
    expect(isChoreWidgetEnabled({})).toBe(false);
  });
  it("honors a mobile-specific off switch over the enabled chores app", () => {
    const main = { enableChores: true, choreWidgetConfig: { enabled: true } };
    const mobile = { ...main, choreWidgetConfig: { enabled: false } };
    expect(isChoreWidgetEnabled(main)).toBe(true);
    expect(isChoreWidgetEnabled(mobile)).toBe(false);
  });
});