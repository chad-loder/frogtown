import { WebGLRenderer } from "three";
import { loadFonts } from "./art/fonts.ts";
import { Latest } from "./async/latest.ts";
import { Sounds } from "./audio/sounds.ts";
import { BadgeToast } from "./badges.ts";
import { Badges } from "./core/badges.ts";
import { AdaptiveResolution } from "./core/resolution.ts";
import { tally } from "./core/score.ts";
import type { World } from "./core/world.ts";
import { DebugPanel, debugging, reloadOnNewBuild } from "./debug.ts";
import { Game, type Stage } from "./game.ts";
import { listen } from "./input.ts";
import { LEVELS, placeLevel } from "./levels/index.ts";
import { Lobby } from "./lobby.ts";
import { type Loaded, loadScene, playScene, showGoal } from "./story/story.ts";
import { profiler } from "./profile/profiler.ts";
import { loadBadges, loadBest, saveBadges, saveBest } from "./storage.ts";

/** Seconds of joy at the finish before the lobby opens. */
const CELEBRATION = 2.4;

const canvas = document.querySelector("canvas") as HTMLCanvasElement;
const panel = debugging ? new DebugPanel(document.querySelector("output") as HTMLOutputElement) : null;
if (debugging) reloadOnNewBuild();
// For the lobby. The worker that paints the walls loads its own.
void loadFonts();

/** One for all levels: phones allow only a few, and are slow to hand them back. */
const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
// Reading these makes the page wait for the graphics chip, so only while developing.
renderer.debug.checkShaderErrors = import.meta.env.DEV;
const sounds = new Sounds();
const resolution = new AdaptiveResolution(Math.min(devicePixelRatio, 2), 1);
const badges = new Badges(loadBadges());
const toast = new BadgeToast(document.querySelector("#badge") as HTMLElement);
const best = loadBest();

const stage: Stage = {
  renderer,
  sounds,
  size: () => ({ width: canvas.clientWidth, height: canvas.clientHeight, scale: resolution.scale }),
  onTick(world: World) {
    for (const badge of badges.check(world)) {
      saveBadges(badges.earned);
      toast.show(badge);
      sounds.play("badge");
    }
  },
};

const loader = new Latest<{ game: Game; scene: Loaded | null; after: Loaded | null; dispose: () => void }>();
/** The level in memory, if any. It is played once the lobby closes. */
let game: Game | null = null;
let playing = false;
/** The scene before it, until it has been seen. */
let intro: Loaded | null = null;
/** The scene after it. */
let outro: Loaded | null = null;
const seen = new Set<number>();
let picked = 0;

async function prepare(index: number): Promise<void> {
  // Reports on the old level, so before that is gone.
  if (__PROFILE__) profiler.level(LEVELS[index]?.name ?? "");
  // The old level goes first, so a phone never has to hold two.
  game?.dispose();
  game = null;
  picked = index;
  lobby.loading(index, best);
  const level = LEVELS[index];
  if (!level) return;
  try {
    const loaded = await loader.load(async (signal) => {
      const { default: file } = await level.load();
      signal.throwIfAborted();
      const placed = placeLevel(file, index);
      // The story goes on without a scene that fails to load.
      const scene = seen.has(index) ? null : await loadScene(placed.intro).catch(() => null);
      const after = await loadScene(placed.outro).catch(() => null);
      signal.throwIfAborted();
      const made = await Game.load(placed, stage, signal);
      return { game: made, scene, after, dispose: () => made.dispose() };
    });
    // Null when another level was picked meanwhile.
    if (!loaded) return;
    ({ game, scene: intro, after: outro } = loaded);
    lobby.ready();
  } catch (error) {
    console.error(error);
    lobby.failed();
  }
}

async function begin(): Promise<void> {
  const started = game;
  if (!started) return;
  const scene = intro;
  intro = null;
  seen.add(picked);
  const over = scene && playScene(scene, sounds);
  lobby.close();
  await over;
  playing = true;
  showGoal(started.world.level);
}

const lobby = new Lobby({
  pick: (index) => {
    if (index !== picked) void prepare(index);
  },
  play: () => void begin(),
});

async function finish({ world }: Game): Promise<void> {
  playing = false;
  const level = LEVELS[picked];
  if (!level) return;
  const { lines, total } = tally(world.result);
  const record = total > (best[level.id] ?? -1);
  if (record) {
    best[level.id] = total;
    saveBest(best);
  }
  const scene = outro;
  outro = null;
  if (scene) await playScene(scene, sounds);
  lobby.open({ level: level.name, lines, total, record }, badges.earned);
  void prepare(Math.min(picked + 1, LEVELS.length - 1));
}

lobby.open(null, badges.earned);
// Carry on with the first level that is not cleared yet.
const next = LEVELS.findIndex(({ id }) => best[id] === undefined);
// While developing, /?level=streets goes straight to a level.
const asked = import.meta.env.DEV ? LEVELS.findIndex(({ id }) => id === new URLSearchParams(location.search).get("level")) : -1;
void prepare(Math.max(0, asked >= 0 ? asked : next));

let resized = false;
new ResizeObserver(() => {
  resized = true;
}).observe(canvas);
listen(canvas, () => (playing ? game : null));
if (__PROFILE__) profiler.start(renderer);

let last = performance.now();

renderer.setAnimationLoop((now) => {
  const elapsed = Math.max(0, now - last) / 1000;
  last = now;
  if (!playing || !game) return;
  // Resizing clears the canvas, so it happens here, right before drawing.
  if (resolution.sample(elapsed) || resized) {
    resized = false;
    const { width, height, scale } = stage.size();
    game.view.resize(width, height, scale);
  }
  game.frame(elapsed);
  if (__PROFILE__) profiler.frame(elapsed * 1000, now);
  const { world } = game;
  panel?.frame(
    now,
    elapsed,
    () =>
      `${renderer.info.render.calls} draws, ${resolution.scale.toFixed(2)}x\n` +
      `row ${world.furthest}, deaths ${world.deaths}\n` +
      `sound ${sounds.state}`,
  );
  if (world.finishedFor > CELEBRATION) void finish(game);
});
