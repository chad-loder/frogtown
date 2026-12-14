/**
 * Times the painting of a level in a hidden Chrome, and prints it next to the run before and the last run of each phone
 * that opened /bench.html on the dev server. `pnpm bench [label]`
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";

const BROWSERS = ["Google Chrome", "Google Chrome Canary", "Chromium", "Microsoft Edge"].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`);
const PATIENCE = 120_000;
const log = new URL("../.profile/paint.jsonl", import.meta.url);

interface Run {
  time: string;
  browser: string;
  label: string;
  total: number;
  steps: Record<string, { first: number; usual: number }>;
  costs: Record<string, Record<string, number>>;
}
const read = (): Run[] => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : []);
const device = ({ browser }: Run): string => ["iPhone", "iPad", "Android", "HeadlessChrome", "Chrome", "AppleWebKit"].find((name) => browser.includes(name)) ?? "other";

const browser = process.env.CHROME ?? BROWSERS.find((path) => existsSync(path));
if (!browser) throw new Error("No Chrome found. Set CHROME to its path.");
const before = read().length;
const server = await createServer({ server: { port: 5199, host: "127.0.0.1" }, logLevel: "error" });
await server.listen();
const label = encodeURIComponent(process.argv[2] ?? "");
const chrome = spawn(browser, [
  "--headless=new", "--no-first-run", `--user-data-dir=${mkdtempSync(join(tmpdir(), "bench-"))}`, `http://127.0.0.1:${server.config.server.port}/bench.html?label=${label}`,
], { stdio: "ignore" });
const end = Date.now() + PATIENCE;
while (read().length === before && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 300));
chrome.kill();
await server.close();
const runs = read();
if (runs.length === before) throw new Error("Chrome did not finish in time.");

const last = new Map<string, Run[]>();
for (const run of runs) last.set(device(run), [...(last.get(device(run)) ?? []), run].slice(-2));
for (const [name, pair] of last) {
  const [now, earlier] = [pair.at(-1) as Run, pair.length > 1 ? pair[0] : undefined];
  console.log(`\n${name}, ${now.time.slice(0, 16)} ${now.label}: ${now.total} ms${earlier ? `, was ${earlier.total} ms ${earlier.label}` : ""}`);
  console.table(Object.fromEntries(Object.entries(now.steps).map(([step, { first, usual }]) => [step, { first, usual, "was first": earlier?.steps[step]?.first, "was usual": earlier?.steps[step]?.usual }])));
  console.log("saved when leaving out, ms:", now.costs);
}
process.exit();
