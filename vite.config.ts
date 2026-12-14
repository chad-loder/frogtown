import { appendFile, mkdir, readFile } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";

const build = { id: process.env.GITHUB_SHA?.slice(0, 7) ?? "local", time: Date.now() };

/** Lets an open page notice that a newer build is live. See src/debug.ts. */
const version: Plugin = {
  name: "version",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify(build) });
  },
};

const LARGEST_REPORT = 20_000;

/** Where pages may write, and the file it ends up in. */
const REPORTS = { "/__profile": ".profile/runs.jsonl", "/__log": ".profile/log.jsonl", "/__paint": ".profile/paint.jsonl" };

/**
 * Collects the measurements (src/profile/profiler.ts) and errors (scripts/phone-log.js) of every phone and browser that
 * plays from here.
 */
const profiles: Plugin = {
  name: "profiles",
  apply: "serve",
  transformIndexHtml: async () => [{ tag: "script", children: await readFile("scripts/phone-log.js", "utf8"), injectTo: "head-prepend" }],
  configureServer(server) {
    for (const [path, file] of Object.entries(REPORTS)) server.middlewares.use(path, async (request, response) => {
      const answer = (status: number): void => void response.writeHead(status).end();
      // This type makes browsers ask first, so other websites cannot write here.
      if (request.method !== "POST" || request.headers["content-type"] !== "application/json") return answer(400);
      try {
        let body = "";
        for await (const chunk of request) {
          body += chunk;
          if (body.length > LARGEST_REPORT) return answer(413);
        }
        const report = JSON.stringify(JSON.parse(body));
        await mkdir(".profile", { recursive: true });
        await appendFile(file, `${report}\n`);
        answer(204);
      } catch {
        answer(400);
      }
    });
  },
};

export default defineConfig(({ mode }) => ({
  // Relative URLs, so the build also works under the /<repo>/ path of GitHub Pages.
  base: "./",
  define: { __BUILD__: JSON.stringify(build), __PROFILE__: JSON.stringify(mode !== "production") },
  plugins: [version, profiles],
  worker: { format: "es" },
  // three.js alone is over the default limit.
  build: { chunkSizeWarningLimit: 800, reportCompressedSize: false },
  // references/ holds local, untracked copies of other games: keep the dev server out of them.
  optimizeDeps: { entries: ["index.html"] },
  server: {
    // Lets a phone on the same Wi-Fi use this Mac's name, which stays the same when its address changes.
    allowedHosts: [".local"],
    // Warnings and errors of a phone show up in this terminal.
    forwardConsole: true,
    watch: { ignored: ["**/references/**", "**/.profile/**"] },
  },
}));
