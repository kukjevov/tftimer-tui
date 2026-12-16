import { TftimerApi } from "./api";
import { loadConfig } from "./config";
import { fileFavorites } from "./favorites";
import { SessionService } from "./session";
import { Terminal, guardTerminal } from "./term";
import { App } from "./ui/app";

async function main(): Promise<void> {
  const config = loadConfig();
  const api = new TftimerApi({ server: config.server, apiKey: config.apiKey });
  const term = new Terminal();
  guardTerminal(() => term.stop());
  const session = new SessionService(api);
  await new App({ config, api, session, favorites: fileFavorites(), term }).run();
}

main().catch((e) => {
  process.stderr.write(String((e as Error)?.message ?? e) + "\n");
  process.exit(1);
});
