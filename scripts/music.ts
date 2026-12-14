/**
 * `node scripts/music.ts`, then open the address it prints: records the music of the levels into src/audio/music.
 * It needs ffmpeg and a copy of https://github.com/HighSierraLabs/Synthwave_City in references/.
 */
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { createServer } from "vite";

const ALL = ["velvet", "sunset", "obsidian", "ciao"];
/** Only the ones named on the command line, or all. */
const STATIONS = ALL.filter((station) => process.argv.length < 3 || process.argv.includes(station));
/** The instruments, which the game brings in one by one, some single sounds, and what is played when. */
const PARTS = ["base", "bass", "drums", "arp", "lead", "note", "crash", "fill", "riser", "track"];
const NAMES = STATIONS.flatMap((station) => PARTS.map((part) => `${station}/${part}`));
const MONO = /bass|drums|note|fill/;

const server = await createServer({
  configFile: false,
  // The copies in references/ are not ours to bundle.
  optimizeDeps: { noDiscovery: true },
  server: { port: 5199, strictPort: true, host: "localhost" },
  plugins: [{
    name: "record",
    configureServer({ middlewares }) {
      middlewares.use("/record", (request, response) => {
        const asked = new URL(request.url ?? "", "http://localhost").searchParams;
        const name = NAMES.find((one) => one === asked.get("name"));
        if (!name || request.method !== "POST" || request.headers["content-type"] !== "application/octet-stream") return void response.writeHead(400).end();
        if (name.endsWith("/track")) {
          request.pipe(createWriteStream(`src/audio/music/${name}.json`)).on("close", () => response.writeHead(204).end());
          return;
        }
        const ffmpeg = spawn("ffmpeg", [
          "-v", "error", "-y", "-f", "f32le", "-ar", String(Number(asked.get("rate"))), "-ac", "2", "-i", "-",
          "-ar", "32000", ...(MONO.test(name) ? ["-ac", "1", "-b:a", "48k"] : ["-b:a", "80k"]), `src/audio/music/${name}.mp3`,
        ], { stdio: ["pipe", "inherit", "inherit"] });
        request.pipe(ffmpeg.stdin);
        ffmpeg.on("close", (code) => {
          console.log(name, code ? "failed" : "recorded");
          response.writeHead(code ? 500 : 204).end();
        });
      });
    },
  }],
});
await server.listen();
console.log(`http://localhost:5199/scripts/music.html?stations=${STATIONS.join()}`);
