// Put into the page by the dev server only, before everything else, because a phone has no console to look at.
// It reports how far loading got, also when the game's own code never started. Vite forwards everything after that.
(() => {
  const started = performance.now();
  const visit = Math.random().toString(36).slice(2, 6);
  const send = (kind, ...parts) => {
    const text = parts.map((part) => (part?.stack ? `${part}\n${part.stack}` : String(part))).join(" ").slice(0, 3000);
    const body = JSON.stringify({ visit, ms: Math.round(performance.now() - started), kind, text });
    fetch("/__log", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  };
  send("open", navigator.userAgent, `${innerWidth}x${innerHeight}`, matchMedia("(prefers-reduced-motion: reduce)").matches ? "reduced motion" : "full motion");
  addEventListener("error", (e) => send("error", e.message || `could not load ${e.target?.src ?? e.target?.href ?? "something"}`, e.filename ?? "", e.lineno ?? "", e.error ?? ""), true);
  // About 30 means Low Power Mode.
  let [frames, count] = [0, 0];
  const frame = () => (count++, requestAnimationFrame(frame));
  frame();
  setInterval(() => ([frames, count] = [count, 0]), 1000);
  for (const seconds of [2, 6, 15, 30, 45]) {
    setTimeout(() => {
      const loads = JSON.stringify(globalThis.profiler?.report().loads ?? "the game's code has not started");
      send("state", `${frames} fps`, document.querySelector(".play")?.textContent, loads, document.visibilityState);
    }, seconds * 1000);
  }
})();
