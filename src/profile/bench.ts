import { parseLevel } from "../levels/schema.ts";
/** The page of bench.html: shows what the worker measured, and sends it to the dev server. */
import channel from "../levels/channel.json";

const out = document.querySelector("pre") as HTMLPreElement;
const worker = new Worker(new URL("./bench.worker.ts", import.meta.url), { type: "module" });
worker.onerror = (event) => (out.textContent = `Failed: ${event.message}`);
worker.onmessage = async ({ data }) => {
  const label = new URLSearchParams(location.search).get("label") ?? "";
  const report = { time: new Date().toISOString(), browser: navigator.userAgent, label, ...data };
  out.textContent = JSON.stringify(data, null, 1);
  await fetch("/__paint", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report) });
  document.title = "done";
};
worker.postMessage(parseLevel(channel));
