// Runs a command with PITECO_EDITION=lite on every platform (npm scripts dev:lite and build:lite).
//
//   node scripts/lite/run-lite.mjs vite [args]
//
// Only `vite` is accepted: this file exists so the Lite frontend never depends on a shell's way of setting variables.
import { spawnSync } from "node:child_process";
import process from "node:process";

const [command, ...args] = process.argv.slice(2);
if (command !== "vite") {
  console.error("usage: node scripts/lite/run-lite.mjs vite [args]");
  process.exit(2);
}
const result = spawnSync("npx", ["vite", ...args], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, PITECO_EDITION: "lite" },
});
process.exit(result.status ?? 1);
