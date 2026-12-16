import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface Config {
  server: string;
  apiKey?: string;
  qrDir: string;
  configPath: string;
}

const DEFAULT_SERVER = "https://tftimer.win";

/** $TFTIMER_TUI_CONFIG_FILE → $XDG_CONFIG_HOME/tftimer-tui/config.yaml → ~/.config/tftimer-tui/config.yaml */
export function resolveConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.TFTIMER_TUI_CONFIG_FILE) return env.TFTIMER_TUI_CONFIG_FILE;
  return join(configDir(env), "config.yaml");
}

/** $XDG_CONFIG_HOME/tftimer-tui | $HOME/.config/tftimer-tui */
export function configDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.XDG_CONFIG_HOME) return join(env.XDG_CONFIG_HOME, "tftimer-tui");
  return join(homeOf(env), ".config", "tftimer-tui");
}

/** $XDG_DATA_HOME/tftimer-tui/qr | $HOME/.local/share/tftimer-tui/qr */
export function defaultQrDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.XDG_DATA_HOME) return join(env.XDG_DATA_HOME, "tftimer-tui", "qr");
  return join(homeOf(env), ".local", "share", "tftimer-tui", "qr");
}

/** Expands a leading "~" or "~/" only. */
export function expandHome(p: string, env: NodeJS.ProcessEnv = process.env): string {
  if (p === "~") return homeOf(env);
  if (p.startsWith("~/")) return join(homeOf(env), p.slice(2));
  return p;
}

/**
 * Tiny parser for the flat `key: value` YAML subset.
 * Supports quoted strings, booleans, numbers, comments and blank lines.
 * This intentionally avoids a YAML dependency (zero runtime deps).
 */
export function parseFlatYaml(text: string): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\t/g, "  ");
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    if (!key || key.includes(" ")) continue;
    let value = line.slice(idx + 1).trim();
    // strip trailing inline comment when not inside quotes
    if (!/^["']/.test(value)) {
      const hash = value.indexOf(" #");
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    if (value === "") continue;
    if (/^".*"$/.test(value) || /^'.*'$/.test(value)) {
      out[key] = value.slice(1, -1);
      continue;
    }
    if (/^(true|false)$/i.test(value)) {
      out[key] = /^true$/i.test(value);
      continue;
    }
    if (/^-?\d+(\.\d+)?$/.test(value)) {
      out[key] = Number(value);
      continue;
    }
    out[key] = value;
  }
  return out;
}

/** Never throws: a missing file or key simply leaves the defaults in place. API key is optional. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const configPath = resolveConfigPath(env);
  const raw: Record<string, string | number | boolean> = {};
  if (existsSync(configPath)) {
    Object.assign(raw, parseFlatYaml(readFileSync(configPath, "utf8")));
  }

  // Env overrides always win.
  const server = str(env.TFTIMER_SERVER) ?? str(raw["server"]) ?? DEFAULT_SERVER;
  const apiKey = str(env.TFTIMER_API_KEY) ?? str(raw["api_key"]);
  const qrDir = expandHome(str(env.TFTIMER_QR_DIR) ?? str(raw["qr_dir"]) ?? defaultQrDir(env), env);

  return {
    server: server.replace(/\/+$/, ""),
    apiKey,
    qrDir,
    configPath,
  };
}

function str(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  return s === "" ? undefined : s;
}

function homeOf(env: NodeJS.ProcessEnv): string {
  return env.HOME ?? homedir();
}
