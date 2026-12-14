import type { Hand } from "./fonts.ts";
import { addBlotches, addGrit, type Brush, type Canvas, canvas } from "./brush.ts";
import { Random } from "./random.ts";
import { SHOPS, TAGS } from "./words.ts";

/** Each wall panel covers this many rows of the channel. */
export const PANEL_ROWS = 16;
export const PANELS = 3;
const WIDTH = 2048;
const HEIGHT = 512;

const OLD_INK = ["#5d5a66", "#6d5560", "#4e6270", "#75695a", "#58705f"];
/** The city never matches the gray it painted last time. */
const BUFF = ["#a9a294", "#b9b1a2", "#979a98", "#c2b7a1", "#8f8c86", "#b4aca6"];

function tag(g: Brush, random: Random, size: number, ink: string, alpha: number, y: number): void {
  g.save();
  g.translate(random.between(0, WIDTH), y);
  g.rotate(random.between(-0.16, 0.12));
  g.scale(random.between(0.75, 1.15), 1);
  g.globalAlpha = alpha;
  g.font = `${size}px ${random.pick<Hand>(["marker", "handstyle", "handstyle", "blackletter"])}`;
  g.fillStyle = ink;
  g.fillText(random.pick(TAGS), 0, 0);
  if (random.next() < 0.3) g.fillRect(0, size * 0.16, size * random.between(1, 3), Math.max(2, size * 0.05));
  g.restore();
}

function buff(g: Brush, random: Random, x: number, y: number, width: number, height: number): void {
  g.fillStyle = random.pick(BUFF);
  g.globalAlpha = random.between(0.82, 0.96);
  // Roller passes never line up.
  for (let top = 0; top < height; top += 34) {
    g.fillRect(x + random.between(-16, 16), y + top, width + random.between(-16, 16), 36);
  }
  g.globalAlpha = 1;
}

function concrete(g: Brush, random: Random): void {
  g.fillStyle = "#b5aa9c";
  g.fillRect(0, 0, WIDTH, HEIGHT);
  for (let x = 0; x < WIDTH; x += 256) {
    g.fillStyle = `rgb(${random.next() < 0.5 ? "90 80 80" : "235 225 210"} / ${random.between(2, 12)}%)`;
    g.fillRect(x, 0, 256, HEIGHT);
  }
  addBlotches(g, 0.55, 3);
}

/** Dirt and rust that water carried down the slope, then the joints between slabs. */
function weather(g: Brush, random: Random): void {
  for (let i = 0; i < 46; i++) {
    const rust = random.next() < 0.25;
    const length = random.between(90, HEIGHT);
    const run = g.createLinearGradient(0, 0, 0, length);
    const ink = rust ? "122 58 28" : "46 40 44";
    run.addColorStop(0, `rgb(${ink} / ${rust ? 40 : 34}%)`);
    run.addColorStop(1, `rgb(${ink} / 0%)`);
    g.fillStyle = run;
    g.fillRect(random.between(0, WIDTH), 0, random.between(4, 34), length);
  }
  const damp = g.createLinearGradient(0, HEIGHT * 0.8, 0, HEIGHT);
  damp.addColorStop(0, "rgb(40 38 48 / 0%)");
  damp.addColorStop(1, "rgb(40 38 48 / 60%)");
  g.fillStyle = damp;
  g.fillRect(0, HEIGHT * 0.8, WIDTH, HEIGHT * 0.2);
  g.fillStyle = "rgb(40 34 38 / 50%)";
  for (let x = 0; x < WIDTH; x += 256) g.fillRect(x, 0, 4, HEIGHT);
  g.fillRect(0, 168, WIDTH, 3);
  g.fillStyle = "#cfc4b2";
  g.fillRect(0, 0, WIDTH, 14);
}

/** Closed shops along a downtown street: roll-down shutters between brick piers, over a strip of sidewalk. */
export function paintShops(panel: number, seed: number): Canvas {
  const g = canvas(WIDTH, HEIGHT);
  const random = new Random(seed * 100 + panel + 50);
  g.fillStyle = "#8a5348";
  g.fillRect(0, 0, WIDTH, HEIGHT);
  g.fillStyle = "rgb(52 28 34 / 45%)";
  for (let y = 0; y < HEIGHT; y += 16) {
    g.fillRect(0, y, WIDTH, 2);
    for (let x = (y / 16) % 2 ? 0 : 22; x < WIDTH; x += 44) g.fillRect(x, y, 2, 16);
  }
  const floor = HEIGHT - 56;
  for (let x = 24; x < WIDTH - 200; ) {
    const width = random.pick([230, 290, 360]);
    const top = random.between(150, 190);
    const paint = random.pick(["#8f98a8", "#7a8f9c", "#a39a8c", "#5d7f8f", "#93788f"]);
    g.fillStyle = "#241d2c";
    g.fillRect(x - 8, top - 8, width + 16, floor - top + 8);
    for (let y = top; y < floor; y += 13) {
      g.fillStyle = paint;
      g.fillRect(x, y, width, 12);
      g.fillStyle = "rgb(255 255 255 / 20%)";
      g.fillRect(x, y, width, 3);
      g.fillStyle = "rgb(16 12 26 / 38%)";
      g.fillRect(x, y + 10, width, 3);
    }
    g.fillStyle = random.pick(["#d1345b", "#2f9c95", "#e8a33d", "#5a3d9a"]);
    g.fillRect(x - 14, top - 70, width + 28, 56);
    g.fillStyle = "#fff6e0";
    g.font = "44px marker";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(random.pick(SHOPS), x + width / 2, top - 41, width);
    x += width + random.between(50, 110);
  }
  g.textAlign = "start";
  g.textBaseline = "alphabetic";
  for (let i = 0; i < 14; i++) tag(g, random, random.between(30, 70), random.pick(OLD_INK), random.between(0.35, 0.6), random.between(230, floor - 10));
  addBlotches(g, 0.35, 2);
  g.fillStyle = "#a39ba6";
  g.fillRect(0, floor, WIDTH, 56);
  g.fillStyle = "#d8483e";
  g.fillRect(0, HEIGHT - 12, WIDTH, 12);
  g.fillStyle = "rgb(40 34 48 / 60%)";
  for (let x = 0; x < WIDTH; x += 128) g.fillRect(x, floor, 3, 56);
  addGrit(g, 0.35);
  return g.canvas;
}

/** The wall under the graffiti: old, faded and painted over, so nobody notices that it repeats. The rest is in stickers.ts. The top of the picture is the top of the slope. */
export function paintWall(panel: number, seed: number): Canvas {
  const g = canvas(WIDTH, HEIGHT);
  const random = new Random(seed * 100 + panel);
  const reach = (): number => random.between(240, HEIGHT - 30);

  concrete(g, random);
  for (let i = 0; i < 22; i++) tag(g, random, random.between(30, 80), random.pick(OLD_INK), random.between(0.15, 0.35), reach());
  for (let i = 0; i < 8; i++) {
    buff(g, random, random.between(0, WIDTH), random.between(210, 330), random.between(160, 380), random.between(90, 180));
  }
  weather(g, random);
  addBlotches(g, 0.3, 1.5);
  addGrit(g, 0.35);
  return g.canvas;
}
