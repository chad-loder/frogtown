import { FixedClock } from "./core/clock.ts";
import { AdaptiveResolution } from "./core/resolution.ts";
import { STEP, World } from "./core/world.ts";
import { DebugPanel, debugging, reloadOnNewBuild } from "./debug.ts";
import { listen } from "./input.ts";
import { View } from "./view.ts";

const canvas = document.querySelector("canvas") as HTMLCanvasElement;
const panel = debugging ? new DebugPanel(document.querySelector("output") as HTMLOutputElement) : null;
if (debugging) reloadOnNewBuild();

const world = new World(1);
const view = new View(canvas);
const clock = new FixedClock(STEP);
const resolution = new AdaptiveResolution(Math.min(devicePixelRatio, 2), 1);
const tick = (): void => world.step();

let resized = true;
new ResizeObserver(() => {
  resized = true;
}).observe(canvas);
listen(canvas, (dir) => world.hop(dir));

let last = performance.now();

view.renderer.setAnimationLoop((now) => {
  const elapsed = Math.max(0, now - last) / 1000;
  last = now;
  // Resizing clears the canvas, so it happens here, right before drawing.
  if (resolution.sample(elapsed) || resized) {
    resized = false;
    view.resize(canvas.clientWidth, canvas.clientHeight, resolution.scale);
  }
  const alpha = clock.advance(elapsed, tick);
  view.draw(world, alpha, elapsed);
  panel?.frame(
    now,
    elapsed,
    () =>
      `${view.renderer.info.render.calls} draws, ${resolution.scale.toFixed(2)}x\n` +
      `row ${world.furthest}, deaths ${world.deaths}`,
  );
});
