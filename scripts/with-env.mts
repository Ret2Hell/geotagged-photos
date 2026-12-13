// Runs a command with .env.local loaded the way Next.js loads it, so Go tools
// see the same variables as the app: node scripts/with-env.mts go run ./cmd/x
import "../lib/load-env.ts";

import { spawnSync } from "node:child_process";

const [command, ...args] = process.argv.slice(2);
if (!command) {
    console.error("Usage: node scripts/with-env.mts <command> [args...]");
    process.exit(2);
}
const result = spawnSync(command, args, { stdio: "inherit" });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
