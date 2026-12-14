import { addBlotches, addGrit, type Brush, type Canvas, canvas, crack } from "./brush.ts";
import { DRAWINGS } from "./drawings.ts";
import { Random } from "./random.ts";
import { FLOOR } from "./words.ts";

/** The floor picture covers the channel's 8 columns and this many rows, then repeats. */
export const FLOOR_ROWS = 16;
const UNIT = 128;

function palmShadow(g: Brush, random: Random, x: number, y: number): void {
  g.save();
  g.translate(x, y);
  g.strokeStyle = g.fillStyle = "rgb(58 30 74 / 34%)";
  g.lineWidth = 15;
  g.beginPath();
  g.moveTo(UNIT * 8, 60);
  g.quadraticCurveTo(UNIT * 3, 46, 0, 0);
  g.stroke();
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2 + random.between(-0.15, 0.15);
    const length = random.between(120, 175);
    g.save();
    g.rotate(angle);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(length * 0.5, -34, length, 14);
    g.quadraticCurveTo(length * 0.5, 4, 0, 0);
    g.fill();
    g.restore();
  }
  g.restore();
}

/** Burnt rubber circles from a street takeover. */
function donut(g: Brush, random: Random, x: number, y: number): void {
  for (let i = 0; i < 9; i++) {
    g.strokeStyle = `rgb(26 22 28 / ${random.between(14, 34)}%)`;
    g.lineWidth = random.between(7, 15);
    g.beginPath();
    const start = random.between(0, 6);
    g.ellipse(x + random.between(-18, 18), y + random.between(-18, 18), random.between(95, 150), random.between(95, 150), 0, start, start + random.between(3, 6));
    g.stroke();
  }
}

export function paintFloor(seed: number): Canvas {
  const g = canvas(8 * UNIT, FLOOR_ROWS * UNIT);
  const { width, height } = g.canvas;
  const random = new Random(seed);
  g.fillStyle = "#aaa096";
  g.fillRect(0, 0, width, height);
  for (let y = 0; y < height; y += 2 * UNIT) {
    for (let x = 0; x < width; x += 2 * UNIT) {
      g.fillStyle = `rgb(${random.next() < 0.5 ? "70 62 70" : "240 228 212"} / ${random.between(2, 13)}%)`;
      g.fillRect(x, y, 2 * UNIT, 2 * UNIT);
    }
  }
  addBlotches(g, 0.6, 4);
  donut(g, random, width * 0.32, height * 0.3);
  donut(g, random, width * 0.7, height * 0.78);

  g.textAlign = "center";
  g.lineJoin = "round";
  FLOOR.forEach((text, i) => {
    g.save();
    g.translate(width / 2, height * (0.5 * i + 0.15));
    g.rotate(random.between(-0.05, 0.05));
    g.font = `${UNIT * 1.15}px ${i % 2 ? "handstyle" : "wild"}`;
    g.scale(Math.min(1.5, (width * 0.82) / g.measureText(text).width), 1);
    g.globalAlpha = 0.85;
    g.strokeStyle = "#221a30";
    g.lineWidth = 16;
    g.strokeText(text, 0, 0);
    g.fillStyle = i % 2 ? "#ffd23f" : "#ff5fae";
    g.fillText(text, 0, 0);
    g.restore();
  });

  g.fillStyle = "rgb(38 30 36 / 55%)";
  for (let y = 0; y < height; y += 2 * UNIT) g.fillRect(0, y, width, 4);
  for (let x = 2 * UNIT; x < width; x += 2 * UNIT) g.fillRect(x, 0, 3, height);
  for (let i = 0; i < 16; i++) crack(g, random, random.between(0, width), random.between(0, height), random.between(80, 380));
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgb(44 36 44 / ${random.between(6, 22)}%)`;
    g.beginPath();
    g.ellipse(random.between(0, width), random.between(0, height), random.between(8, 60), random.between(6, 30), random.between(0, 3), 0, 7);
    g.fill();
  }
  palmShadow(g, random, width * 0.28, height * 0.12);
  palmShadow(g, random, width * 0.16, height * 0.62);
  // Dirt and shade where the floor meets the walls.
  for (const [from, to] of [[0, UNIT], [width, width - UNIT]] as const) {
    const edge = g.createLinearGradient(from, 0, to, 0);
    edge.addColorStop(0, "rgb(44 34 46 / 60%)");
    edge.addColorStop(1, "rgb(44 34 46 / 0%)");
    g.fillStyle = edge;
    g.fillRect(Math.min(from, to), 0, UNIT, height);
  }
  addGrit(g, 0.4);
  return g.canvas;
}

/** What the river has washed together where it was never paved: sand, cobbles, moss and litter. */
export function paintIslands(seed: number): Canvas {
  const g = canvas(8 * UNIT, FLOOR_ROWS * UNIT);
  const { width, height } = g.canvas;
  const random = new Random(seed);
  g.fillStyle = "#a4937a";
  g.fillRect(0, 0, width, height);
  addBlotches(g, 0.6, 4);
  const blob = (x: number, y: number, size: number, flat: number, color: string): void => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, size, size * flat, random.between(0, 3), 0, 7);
    g.fill();
  };
  for (let i = 0; i < 70; i++) {
    const moss = random.pick(["86 108 48", "110 126 62", "62 84 50", "84 70 58"]);
    blob(random.between(0, width), random.between(0, height), random.between(24, 90), 0.5, `rgb(${moss} / ${random.between(14, 38)}%)`);
  }
  // From small to large, so that no pebble lies on top of a cobble.
  const stones = 1500;
  for (let i = 0; i < stones; i++) {
    const size = 4 + 22 * (i / stones) ** 5 + random.between(0, 5);
    const [x, y, flat] = [random.between(0, width), random.between(0, height), random.between(0.6, 0.9)];
    blob(x - 3, y + 4, size, flat, "rgb(52 42 44 / 45%)");
    blob(x, y, size, flat, random.pick(["#c9bda6", "#b3a692", "#9b9186", "#d8cdb8", "#8a8378", "#b59b84"]));
    if (size > 9) blob(x + size * 0.2, y - size * 0.22, size * 0.5, flat, "rgb(255 246 226 / 28%)");
  }
  addGrit(g, 0.4);
  return g.canvas;
}

/** The deck of a bridge: a sidewalk along each side, and two lanes each way with a raised strip in the middle. */
export function paintBridge(seed: number): Canvas {
  const g = canvas(8 * UNIT, FLOOR_ROWS * UNIT);
  const { width, height } = g.canvas;
  const random = new Random(seed);
  g.fillStyle = "#5d5a68";
  g.fillRect(0, 0, width, height);
  addBlotches(g, 0.5, 4);
  /** The middle of a column is at its whole number, its edges half a column away. */
  const at = (column: number): number => (column + 4) * UNIT;
  for (const x of [0, at(2.5)]) {
    g.fillStyle = "#b3a6a4";
    g.fillRect(x, 0, width - at(2.5), height);
    g.fillStyle = "rgb(70 60 72 / 45%)";
    for (let y = 0; y < height; y += UNIT) g.fillRect(x, y, width - at(2.5), 4);
  }
  g.fillStyle = "#e9dfcf";
  for (const x of [at(-2.5) - 8, at(2.5) - 4]) g.fillRect(x, 0, 12, height);
  g.fillStyle = "#8f8487";
  g.fillRect(at(-0.5), 0, UNIT, height);
  g.fillStyle = "#e0ad2f";
  for (const x of [at(-0.5) - 6, at(0.5) - 4]) g.fillRect(x, 0, 10, height);
  g.fillStyle = "rgb(240 238 230 / 80%)";
  for (const x of [at(-1.5), at(1.5)]) for (let y = 30; y < height; y += 256) g.fillRect(x - 5, y, 10, 120);
  // Arrows say which way each side goes.
  for (const [column, way] of [[-2, 1], [-1, 1], [1, -1], [2, -1]] as const) {
    g.save();
    g.translate(at(column), height * 0.45);
    g.scale(1, way);
    g.beginPath();
    for (const [x, y] of [[-8, -90], [8, -90], [8, 20], [34, 20], [0, 90], [-34, 20], [-8, 20]] as const) g.lineTo(x, y);
    g.fill();
    g.restore();
  }
  // There are no walls up here, so it is on the sidewalks.
  for (const [name, column, share, wide] of [["megaphone ranita", -3.2, 0.12, 165], ["no pigs", 3.2, 0.36, 140], ["flower ranita", 3.2, 0.82, 175], ["hops not cops", -3.2, 0.62, 180]] as const) {
    const { size, paint } = DRAWINGS[name];
    // On canvases of their own, because some cut holes into what they paint.
    const own = canvas(size[0], size[1]);
    paint(own);
    const high = (wide * size[1]) / size[0];
    g.save();
    g.globalAlpha = 0.9;
    g.translate(at(column), height * share);
    g.rotate(Math.sign(column) * 0.06);
    g.drawImage(own.canvas, -wide / 2, -high / 2, wide, high);
    g.restore();
  }
  // Expansion joints.
  for (const y of [height * 0.25, height * 0.75]) {
    g.fillStyle = "#2b2833";
    g.fillRect(0, y, width, 9);
  }
  for (let i = 0; i < 12; i++) crack(g, random, random.between(0, width), random.between(0, height), random.between(80, 300));
  addGrit(g, 0.4);
  return g.canvas;
}

/** A wide downtown street: worn lanes, a crossing, and letters as tall as a car, painted by the people who live here. */
export function paintStreet(seed: number): Canvas {
  const g = canvas(8 * UNIT, FLOOR_ROWS * UNIT);
  const { width, height } = g.canvas;
  const random = new Random(seed);
  g.fillStyle = "#6a6672";
  g.fillRect(0, 0, width, height);
  addBlotches(g, 0.6, 4);
  // Patches where somebody dug.
  for (let i = 0; i < 7; i++) {
    g.fillStyle = `rgb(${random.next() < 0.5 ? "48 44 54" : "128 122 130"} / 45%)`;
    g.fillRect(random.between(0, width - 200), random.between(0, height - 200), random.between(90, 300), random.between(90, 260));
  }
  for (const x of [0.27, 0.73]) {
    g.fillStyle = "rgb(236 234 226 / 70%)";
    for (let y = 40; y < height; y += 256) g.fillRect(width * x - 6, y, 12, 130);
  }
  g.fillStyle = "#d9a92e";
  for (const x of [-14, 6]) g.fillRect(width / 2 + x, 0, 8, height);
  g.fillStyle = "rgb(240 238 230 / 82%)";
  for (let x = 30; x < width; x += 124) g.fillRect(x, height * 0.06, 66, 190);
  donut(g, random, width * 0.7, height * 0.82);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  ["ABOLISH", "ICE"].forEach((word, i) => {
    g.save();
    g.translate(width / 2, height * (0.42 + i * 0.17));
    g.font = `${UNIT * 2.1}px bubble`;
    g.scale((width * 0.86) / Math.max(g.measureText(word).width, width * 0.62), 1);
    g.globalAlpha = 0.92;
    g.fillStyle = "#ffc928";
    g.fillText(word, 0, 0);
    g.restore();
  });
  for (let i = 0; i < 18; i++) crack(g, random, random.between(0, width), random.between(0, height), random.between(100, 420));
  for (let i = 0; i < 4; i++) {
    const [x, y] = [random.between(140, width - 140), random.between(100, height - 100)];
    g.fillStyle = "#4b4754";
    g.beginPath();
    g.arc(x, y, 44, 0, 7);
    g.fill();
    g.strokeStyle = "#85808e";
    g.lineWidth = 5;
    g.stroke();
  }
  // Flyers and confetti.
  for (let i = 0; i < 130; i++) {
    g.fillStyle = random.pick(["#f7a8c4", "#5fd3f3", "#ffffff", "#ffd23f", "#b7f04a"]);
    g.globalAlpha = random.between(0.5, 0.95);
    g.save();
    g.translate(random.between(0, width), random.between(0, height));
    g.rotate(random.between(0, 3));
    g.fillRect(0, 0, random.between(5, 17), random.between(5, 12));
    g.restore();
  }
  g.globalAlpha = 1;
  addGrit(g, 0.45);
  return g.canvas;
}

/** One lane of road, 8 columns wide. */
export function paintRoad(): Canvas {
  const g = canvas(1024, UNIT);
  const random = new Random(5);
  g.fillStyle = "#4a464f";
  g.fillRect(0, 0, 1024, UNIT);
  addBlotches(g, 0.5, 2);
  for (const y of [34, 88]) {
    g.fillStyle = "rgb(20 18 24 / 28%)";
    g.fillRect(0, y - 9, 1024, 18);
  }
  for (let i = 0; i < 6; i++) crack(g, random, random.between(0, 1024), random.between(0, UNIT), 160);
  g.fillStyle = "#d9b64a";
  for (let x = 20; x < 1024; x += 128) g.fillRect(x, 1, 70, 5);
  addGrit(g, 0.5);
  return g.canvas;
}

/** One row of railroad track on gravel, 8 columns wide. */
export function paintTrack(): Canvas {
  const g = canvas(1024, UNIT);
  const random = new Random(8);
  g.fillStyle = "#6f6569";
  g.fillRect(0, 0, 1024, UNIT);
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = random.pick(["#8d8285", "#544b52", "#a09392", "#3f3840"]);
    g.fillRect(random.between(0, 1024), random.between(0, UNIT), 5, 4);
  }
  for (let x = 8; x < 1024; x += 43) {
    g.fillStyle = random.pick(["#4d3429", "#5c4032", "#422d26"]);
    g.fillRect(x, 10, 21, 108);
  }
  for (const y of [32, 88]) {
    g.fillStyle = "#2a2329";
    g.fillRect(0, y, 1024, 12);
    g.fillStyle = "#e3dde4";
    g.fillRect(0, y + 2, 1024, 5);
  }
  addGrit(g, 0.4);
  return g.canvas;
}

/** One column of a hole in the concrete: the broken far wall on top, then nothing. */
export function paintChasm(): Canvas {
  const g = canvas(256, 256);
  const random = new Random(13);
  g.fillStyle = "#050309";
  g.fillRect(0, 0, 256, 256);
  const wall = g.createLinearGradient(0, 0, 0, 190);
  wall.addColorStop(0, "#8d7566");
  wall.addColorStop(0.16, "#5d4643");
  wall.addColorStop(0.5, "#2a1c2b");
  wall.addColorStop(1, "#050309");
  g.fillStyle = wall;
  g.fillRect(0, 0, 256, 190);
  for (let i = 0; i < 34; i++) {
    g.fillStyle = `rgb(${random.next() < 0.5 ? "20 12 22" : "170 140 120"} / ${random.between(6, 20)}%)`;
    g.fillRect(random.between(-20, 250), random.between(10, 120), random.between(10, 60), random.between(3, 14));
  }
  // Rebar sticking out of the edge.
  g.strokeStyle = "#7a4630";
  g.lineWidth = 5;
  for (const x of [44, 120, 205]) {
    g.beginPath();
    g.moveTo(x, 12);
    g.lineTo(x + random.between(-12, 12), random.between(44, 78));
    g.stroke();
  }
  // Ragged edges, the near one crumbling over the hole.
  g.fillStyle = "#c2b09f";
  for (let x = 0; x < 256; x += 16) {
    g.fillRect(x, 0, 17, random.between(5, 18));
    const height = random.between(6, 24);
    g.fillRect(x, 256 - height, 17, height);
  }
  addGrit(g, 0.3);
  return g.canvas;
}

/** The bridge seen from above: lanes run left to right. */
export function paintDeck(): Canvas {
  const g = canvas(2048, 384);
  const random = new Random(6);
  g.fillStyle = "#57525b";
  g.fillRect(0, 0, 2048, 384);
  addBlotches(g, 0.5, 3);
  g.fillStyle = "#b9ad9d";
  g.fillRect(0, 0, 2048, 44);
  g.fillRect(0, 340, 2048, 44);
  g.fillStyle = "#e0b840";
  g.fillRect(0, 184, 2048, 6);
  g.fillRect(0, 196, 2048, 6);
  g.fillStyle = "#e9e2d4";
  for (let x = 0; x < 2048; x += 120) {
    g.fillRect(x, 114, 60, 5);
    g.fillRect(x, 268, 60, 5);
  }
  donut(g, random, 1180, 200);
  for (let i = 0; i < 8; i++) crack(g, random, random.between(0, 2048), random.between(44, 340), 240);
  addGrit(g, 0.45);
  return g.canvas;
}

/** A green freeway sign. */
/** The green and white spade of a California state route, 100 pixels high around 0, 0. */
function shield(g: Brush, route: string): void {
  g.beginPath();
  g.moveTo(0, -50);
  g.bezierCurveTo(10, -36, 46, -22, 46, 10);
  g.bezierCurveTo(46, 34, 24, 46, 0, 46);
  g.bezierCurveTo(-24, 46, -46, 34, -46, 10);
  g.bezierCurveTo(-46, -22, -10, -36, 0, -50);
  g.lineWidth = 6;
  g.stroke();
  g.font = "700 60px Helvetica, Arial, sans-serif";
  g.fillText(route, 0, 12, 70);
}

/** Green street and freeway signs, one under the other. */
export function paintSigns(signs: readonly { name: string; route?: string | undefined }[]): Canvas {
  // A level without bridges still gets a picture, if an empty one.
  const g = canvas(512, 128 * Math.max(1, signs.length));
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const { name, route } of signs) {
    g.fillStyle = "#0b6b4a";
    g.fillRect(0, 0, 512, 128);
    g.strokeStyle = g.fillStyle = "#f3f5f0";
    g.lineWidth = 7;
    g.beginPath();
    g.roundRect(9, 9, 494, 110, 18);
    g.stroke();
    if (route) {
      g.save();
      g.translate(74, 64);
      g.scale(0.84, 0.84);
      shield(g, route);
      g.restore();
    }
    g.font = "700 76px Helvetica, Arial, sans-serif";
    g.fillText(name, route ? 308 : 256, 68, route ? 356 : 450);
    g.translate(0, 128);
  }
  return g.canvas;
}

/** The finish line, as wide as the channel. */
export function paintChecks(): Canvas {
  const g = canvas(1032, 120);
  for (let x = 0; x < 43; x++) {
    for (let y = 0; y < 5; y++) {
      g.fillStyle = (x + y) % 2 ? "#17131a" : "#f4efe6";
      g.fillRect(x * 24, y * 24, 24, 24);
    }
  }
  addGrit(g, 0.3);
  return g.canvas;
}
