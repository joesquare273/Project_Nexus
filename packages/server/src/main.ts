// Starts the game server: `npm run server` (PORT sets the port, 8787 by default).
// If the client has been built (npm run build -w @nexus/client), it's served too.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { accountsFromEnv } from './accounts.ts';
import { liveStoreFromEnv } from './live.ts';
import { errorDetails, log, startLog } from './log.ts';
import { startServer } from './server.ts';

// Settings (Supabase keys) from the project's .env file, which git ignores.
const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

// The log: the terminal and logs/server.log (connections, disconnects, errors, stuck bots).
const logFile = fileURLToPath(new URL('../../../logs/server.log', import.meta.url));
startLog({ file: logFile, console: true });
// An unexpected error is logged; the server keeps running so the other games go on.
process.on('uncaughtException', (e) => log('uncaught-exception', errorDetails(e)));
process.on('unhandledRejection', (e) => log('unhandled-rejection', errorDetails(e)));

const port = Number(process.env.PORT ?? 8787);
const staticDir = fileURLToPath(new URL('../../client/dist', import.meta.url));
const accounts = accountsFromEnv();
// Running tables and draft events are saved in the same Supabase project (live.ts).
const live = liveStoreFromEnv();
const server = await startServer({ port, staticDir, accounts, live });
console.log(`Project Nexus game server on port ${server.port} (WebSocket at /ws).`);
console.log(accounts ? 'Accounts: on (Supabase).' : 'Accounts: off (no SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env); guest play only.');
console.log(live ? 'Running games: saved across restarts (Supabase).' : 'Running games: kept in memory only (lost on a restart).');

// A deploy or Render's sleep stops the server with SIGTERM (Ctrl+C is SIGINT):
// every running game is saved first. If saving hangs, it stops anyway.
let stopping = false;
const stop = (signal: string) => {
  if (stopping) return;
  stopping = true;
  log('server-stop', { signal });
  setTimeout(() => process.exit(0), 20_000).unref();
  void server.shutdown().catch((e) => log('shutdown-failed', errorDetails(e))).finally(() => process.exit(0));
};
process.on('SIGTERM', () => stop('SIGTERM'));
process.on('SIGINT', () => stop('SIGINT'));
console.log(`Server log: ${logFile} (recent entries at /api/debug/log from this computer).`);
log('server-start', { port: server.port, accounts: !!accounts });
