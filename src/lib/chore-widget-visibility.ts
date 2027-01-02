/** An explicit widget switch wins; older configs fall back to the chores app switch. */
export function isChoreWidgetEnabled(config: {
  enableChores?: boolean;
  choreWidgetConfig?: { enabled?: boolean };
}): boolean {
  return config.choreWidgetConfig?.enabled ?? config.enableChores ?? false;
}