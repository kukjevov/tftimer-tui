import { S } from "../../strings";
import type { Key } from "../../term";
import type { App, Screen } from "../app";

/** Stub: replaced by its own task. */
export class LiveScreen implements Screen {
  constructor(private readonly app: App) {}

  render(_w: number, _h: number): string[] {
    return [`[${S.liveSession(this.app.live?.sessionId ?? 0)}]`];
  }

  help(): string {
    return S.helpLive;
  }

  async onKey(k: Key): Promise<void> {
    if (k.name === "escape") await this.app.navigate("home");
    else if (k.name === "q") this.app.quit();
  }
}
