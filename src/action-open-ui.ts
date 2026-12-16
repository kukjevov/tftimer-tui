/**
 * Action entrypoint: open the TFTimer TUI pane.
 * Called by Herdr for the `open-ui` action / keybinding.
 * Opens the manifest `ui` pane entrypoint (in a new tab) and renames both the
 * pane and the tab to "tftimer".
 */
import { spawn, spawnSync } from "node:child_process";
import { buildOpenArgs, parseOpenedPane, refocusCommand } from "./herdr";

const herdr = process.env.HERDR_BIN_PATH ?? "herdr";
const pluginId = process.env.HERDR_PLUGIN_ID ?? "community.tftimer";

const open = spawnSync(herdr, buildOpenArgs(pluginId, true), { encoding: "utf8" });
if (open.stderr) process.stderr.write(open.stderr);

// Rename the freshly opened pane and its tab to "tftimer" (non-fatal on failure).
try {
  const { paneId, tabId } = parseOpenedPane(open.stdout || "{}");
  if (paneId) {
    spawnSync(herdr, ["pane", "rename", paneId, "tftimer"], { stdio: "ignore" });
  }
  // The pane is opened in a new tab (`--placement tab`), so name the tab too.
  if (tabId) {
    spawnSync(herdr, ["tab", "rename", tabId, "tftimer"], { stdio: "ignore" });
    // Workaround (herdr 0.9.4/0.9.5): when triggered by a keybinding, `--focus` updates the
    // server's focus but the client keeps showing the old tab. Re-focus from a detached process.
    spawn("sh", ["-c", refocusCommand(herdr, tabId)], {
      detached: true,
      stdio: "ignore",
    }).unref();
  }
} catch {
  /* non-fatal: pane still opens with its default label */
}

process.exit(open.status ?? 0);
