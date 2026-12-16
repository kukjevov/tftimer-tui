import { S } from "../../strings";
import type { Key } from "../../term";
import type { App, Screen } from "../app";

/** Stub: replaced by its own task. */
export class PickerScreen implements Screen {
  constructor(private readonly app: App) {}

  render(_w: number, _h: number): string[] {
    return [`[${S.selectPlayers}]`];
  }

  help(): string {
    return S.helpPicker;
  }

  async onKey(k: Key): Promise<void> {
    if (k.name === "escape") await this.app.navigate("home");
    else if (k.name === "q") this.app.quit();
  }
}
