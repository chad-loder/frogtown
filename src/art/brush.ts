import { Random } from "./random.ts";

/** Painting without three.js, so that it also runs in a worker, which has no page and only offscreen canvases. */
export type Canvas = HTMLCanvasElement | OffscreenCanvas;
export type Brush = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function canvas(width: number, height: number): Brush {
  if (typeof document === "undefined") return new OffscreenCanvas(width, height).getContext("2d") as Brush;
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  return element.getContext("2d") as Brush;
}

export const NOISE_SIZE = 256;

/** Soft cloudy noise in 0..255 that tiles in both directions. */
function cloudNoise(seed: number): Uint8ClampedArray {
  const random = new Random(seed);
  const sum = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  for (let cells = 4, strength = 1; cells <= 64; cells *= 2, strength *= 0.55) {
    const grid = Float32Array.from({ length: cells * cells }, () => random.next());
    // Columns and rows blend the same way, so that is worked out once instead of for every pixel.
    const next = Uint8Array.from({ length: NOISE_SIZE }, (_, x) => (Math.floor((x * cells) / NOISE_SIZE) + 1) % cells);
    const blend = Float64Array.from({ length: NOISE_SIZE }, (_, x) => {
      const u = (x * cells) / NOISE_SIZE - Math.floor((x * cells) / NOISE_SIZE);
      return u ** 2 * (3 - 2 * u);
    });
    const step = NOISE_SIZE / cells;
    for (let y = 0, i = 0; y < NOISE_SIZE; y++) {
      const [above, below, b] = [Math.floor(y / step) * cells, (next[y] as number) * cells, blend[y] as number];
      for (let x = 0; x < NOISE_SIZE; x++, i++) {
        const [left, right, a] = [Math.floor(x / step), next[x] as number, blend[x] as number];
        const top = (grid[above + left] as number) * (1 - a) + (grid[above + right] as number) * a;
        const bottom = (grid[below + left] as number) * (1 - a) + (grid[below + right] as number) * a;
        sum[i] = (sum[i] as number) + strength * (top * (1 - b) + bottom * b);
      }
    }
  }
  let low = Infinity;
  let high = -Infinity;
  for (const value of sum) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  // Plain loops here and below: `from` with a function is many times slower.
  const noise = new Uint8ClampedArray(sum.length);
  for (let i = 0; i < sum.length; i++) noise[i] = (((sum[i] as number) - low) / (high - low)) * 255;
  return noise;
}

/** The same noise in all four channels, for the shaders. */
export function noisePixels(): Uint8Array<ArrayBuffer> {
  const noise = cloudNoise(1);
  // Four equal bytes at once.
  const pixels = new Uint32Array(noise.length);
  for (let i = 0; i < noise.length; i++) pixels[i] = (noise[i] as number) * 0x01010101;
  return new Uint8Array(pixels.buffer);
}

let blotches: Canvas | null = null;
let grit: Canvas | null = null;

function grayTile(value: (i: number) => number): Canvas {
  const g = canvas(NOISE_SIZE, NOISE_SIZE);
  const image = g.createImageData(NOISE_SIZE, NOISE_SIZE);
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = image.data[i + 1] = image.data[i + 2] = value(i / 4);
    image.data[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return g.canvas;
}

/** Lays tiling gray noise over what is painted: "overlay" darkens and lightens, and so soaks paint into concrete. */
function overlay(g: Brush, tile: Canvas, scale: number, strength: number): void {
  g.save();
  g.globalCompositeOperation = "overlay";
  g.globalAlpha = strength;
  g.scale(scale, scale);
  g.fillStyle = g.createPattern(tile, "repeat") as CanvasPattern;
  g.fillRect(0, 0, g.canvas.width / scale, g.canvas.height / scale);
  g.restore();
}

export function addBlotches(g: Brush, strength: number, scale = 2): void {
  const noise = blotches ? null : cloudNoise(2);
  blotches ??= grayTile((i) => (noise as Uint8ClampedArray)[i] as number);
  overlay(g, blotches, scale, strength);
}

export function addGrit(g: Brush, strength: number): void {
  const random = new Random(3);
  grit ??= grayTile(() => 128 + (random.next() - 0.5) * 200);
  overlay(g, grit, 1, strength);
}

/** A crack that wanders from a point. */
export function crack(g: Brush, random: Random, x: number, y: number, length: number): void {
  let angle = random.between(0, Math.PI * 2);
  g.beginPath();
  g.moveTo(x, y);
  for (let walked = 0; walked < length; walked += 12) {
    angle += random.between(-0.7, 0.7);
    x += Math.cos(angle) * 12;
    y += Math.sin(angle) * 12;
    g.lineTo(x, y);
  }
  g.strokeStyle = "rgb(40 32 34 / 55%)";
  g.lineWidth = random.between(1, 2.5);
  g.stroke();
}
