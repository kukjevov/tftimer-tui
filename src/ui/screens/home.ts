import { S } from "../../strings";
import { ansi, truncate, type Key } from "../../term";
import type { App, Intent, Screen } from "../app";

const INTENTS: (Intent | null)[] = ["start", "team-qr", "session-qr", null];

export class HomeScreen implements Screen {
  private index = 0;
  private readonly labels = [S.homeStart, S.homeTeamQr, S.homeSessionQr, S.quit];

  constructor(private readonly app: App) {}

  render(w: number, _h: number): string[] {
    const lines = [
      "",
      "  " + ansi.bold + S.appTitle + ansi.reset,
      "  " + ansi.gray + S.server(this.app.deps.config.server) + ansi.reset,
    ];
    if (!this.app.deps.api.hasKey) lines.push("  " + ansi.yellow + truncate(S.keyNeeded, Math.max(1, w - 4)) + ansi.reset);
    lines.push("");
    this.labels.forEach((l, i) => {
      lines.push(i === this.index ? "  " + ansi.reverse + ` ▸ ${l} ` + ansi.reset : `    ${l}`);
    });
    return lines;
  }

  help(): string {
    return S.helpHome;
  }

  async onKey(k: Key): Promise<void> {
    if (k.ctrl || k.meta) return;
    const n = this.labels.length;
    switch (k.name) {
      case "j":
      case "down":
        this.index = (this.index + 1) % n;
        break;
      case "k":
      case "up":
        this.index = (this.index + n - 1) % n;
        break;
      case "q":
        this.app.quit();
        break;
      case "return": {
        const intent = INTENTS[this.index];
        if (!intent) return this.app.quit();
        this.app.draft.intent = intent;
        await this.app.navigate("picker");
        break;
      }
    }
  }
}
