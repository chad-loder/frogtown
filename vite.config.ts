import { defineConfig, type Plugin } from "vite";

const build = { id: process.env.GITHUB_SHA?.slice(0, 7) ?? "local", time: Date.now() };

/** Lets an open page notice that a newer build is live. See src/debug.ts. */
const version: Plugin = {
  name: "version",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify(build) });
  },
};

export default defineConfig({
  // Relative URLs, so the build also works under the /<repo>/ path of GitHub Pages.
  base: "./",
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [version],
  // three.js alone is over the default limit.
  build: { chunkSizeWarningLimit: 800, reportCompressedSize: false },
  // references/ holds local, untracked copies of other games: keep the dev server out of them.
  optimizeDeps: { entries: ["index.html"] },
  server: {
    // Lets a phone on the same Wi-Fi use this Mac's name, which stays the same when its address changes.
    allowedHosts: [".local"],
    watch: { ignored: ["**/references/**"] },
  },
});
