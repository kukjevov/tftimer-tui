/** Pure helpers for driving the herdr CLI from the plugin actions. */

export function buildOpenArgs(pluginId: string, focus: boolean): string[] {
  const args = ["plugin", "pane", "open", "--plugin", pluginId, "--entrypoint", "ui", "--placement", "tab"];
  if (focus) args.push("--focus");
  return args;
}

/** Extracts pane/tab ids from `herdr plugin pane open` JSON output; `{}` when unparsable. */
export function parseOpenedPane(stdout: string): { paneId?: string; tabId?: string } {
  try {
    const pane = JSON.parse(stdout)?.result?.plugin_pane?.pane;
    return { paneId: pane?.pane_id, tabId: pane?.tab_id };
  } catch {
    return {};
  }
}

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** Shell snippet that re-focuses a tab shortly after the action exited (herdr client redraw workaround). */
export function refocusCommand(herdr: string, tabId: string): string {
  return `sleep 0.3; ${q(herdr)} tab focus ${q(tabId)}`;
}
