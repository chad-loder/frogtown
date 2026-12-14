import {

  type BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  type InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import type { Avenue } from "../core/avenue.ts";
import { MOVERS } from "../core/movers.ts";
import { instances, modelPaint, show } from "./instances.ts";
import { frog, Model } from "./models.ts";


/** How far below the road the river is, and how far the view reaches to each side. */
const DEPTH = 5;
const WIDE = 70;
/** Rows before the start and past the finish that can come into view. */
const [BEFORE, BEYOND] = [18, 34];

/** What lies under the bridge, as [share of its length, color]. From above: yards, rails, concrete, river, and back. */
const BELOW = [
  [0.1, 0x6b5f6e], [0.16, 0x4c4655], [0.05, 0xa99aa0], [0.12, 0xbfaea6], [0.17, 0x2c6f86], [0.12, 0xb5a49e], [0.05, 0xa99aa0], [0.13, 0x4c4655], [0.1, 0x75666f],
] as const;

/** Everything about a bridge that never moves, as one shape: railings with lamps, and what is below. */
function scenery(length: number): BufferGeometry {
  const model = new Model();
  const total = length + BEFORE + BEYOND;
  const middle = -(length + BEYOND - BEFORE) / 2;
  for (const side of [-1, 1]) {
    const x = side * 4.12;
    model.box(0.3, 0.16, total, 0xd9c6b2, x, 0.08, middle).box(0.34, 0.12, total, 0xeadac6, x, 0.72, middle);
    for (let row = -BEFORE; row < length + BEYOND; row += 1) {
      model.box(0.16, 0.5, 0.2, row % 2 ? 0xcab6a4 : 0xd9c6b2, x, 0.42, -row);
      if (row % 12 === 0) {
        model.box(0.5, 1, 0.5, 0xd9c6b2, x, 0.5, -row).box(0.1, 1.9, 0.1, 0x3d4a48, x, 1.9, -row);
        // Two lanterns, as on the old viaducts.
        for (const out of [-0.3, 0.3]) model.box(0.5, 0.06, 0.06, 0x3d4a48, x + out / 2, 2.7, -row).ball(0.3, 0.36, 0.3, 0xfff0c4, x + out, 2.52, -row);
      }
    }
    // The edge of the deck, so the bridge has a side.
    model.box(0.2, 0.9, total, 0x9a8794, side * 4.35, -0.45, middle);
  }
  let row = -BEFORE;
  for (const [share, color] of BELOW) {
    const deep = share * total;
    const z = -(row + deep / 2);
    const water = color === 0x2c6f86;
    model.box(WIDE, 0.1, deep, color, 0, water ? -DEPTH - 0.3 : -DEPTH, z);
    if (color === 0x4c4655) {
      for (let track = 1.2; track < deep - 1; track += 2.6) {
        for (const rail of [-0.4, 0.4]) model.box(WIDE, 0.12, 0.09, 0xb9b3c4, 0, -DEPTH + 0.16, -(row + track + rail));
        for (let x = -WIDE / 2; x < WIDE / 2; x += 1) if (Math.abs(x) > 4) model.box(0.22, 0.06, 1.3, 0x6e5548, x, -DEPTH + 0.08, -(row + track));
      }
    }
    if (water) for (let i = 0; i < 26; i++) model.box(3 + (i % 4), 0.04, 0.12, i % 3 ? 0x56a3b4 : 0xff9c9c, ((i * 17) % 60) - 30, -DEPTH - 0.22, -(row + 0.6 + ((i * 7) % 10) * (deep / 11)));
    row += deep;
  }
  return model.build();
}

/** A strip of soft light on the road ahead of a car, so whoever is in its way knows before it comes into view. */
function beam(): MeshBasicMaterial {
  const canvas = new OffscreenCanvas(64, 128);
  const g = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
  const fade = g.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, "rgb(255 244 200 / 0%)");
  fade.addColorStop(1, "rgb(255 244 200 / 85%)");
  g.fillStyle = fade;
  g.moveTo(0, 0);
  g.lineTo(64, 0);
  g.lineTo(48, 128);
  g.lineTo(16, 128);
  g.fill();
  const map = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
  map.colorSpace = SRGBColorSpace;
  return new MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}
const BEAM = 4.6;

const UMBRELLA = [0xe23b3b, 0xf58a1f, 0xffd23f, 0x3fae4a, 0x25a7e0, 0x2f5fd0, 0x9a6ad6, 0xff5fae];

/** The cart: diamond plate, a glass case of fruit on ice, one big wheel, and the umbrella everybody looks for. */
function cart(): BufferGeometry {
  const model = new Model();
  const [steel, shine] = [0xaeb6c2, 0xdfe5ec];
  model.box(1.5, 0.5, 0.8, steel, 0, 0.5, 0).box(1.6, 0.06, 0.9, shine, 0, 0.77, 0);
  for (let i = 0; i < 18; i++) model.box(0.1, 0.05, 0.02, shine, -0.66 + (i % 6) * 0.26, 0.36 + Math.floor(i / 6) * 0.13, 0.41, i % 2 ? 0.7 : -0.7);
  model.box(0.9, 0.3, 0.03, 0xffb52e, -0.1, 0.52, 0.42);
  for (const z of [-0.44, 0.44]) model.add(new CylinderGeometry(0.28, 0.28, 0.12, 14), 0x17151c, 0.45, 0.28, z, Math.PI / 2).add(new CylinderGeometry(0.14, 0.14, 0.14, 10), 0xf4f4f4, 0.45, 0.28, z, Math.PI / 2);
  model.box(0.08, 0.2, 0.5, 0x3a3844, -0.6, 0.1, 0).box(0.3, 0.05, 0.05, shine, 0.9, 0.7, 0.3).box(0.3, 0.05, 0.05, shine, 0.9, 0.7, -0.3).box(0.05, 0.05, 0.7, shine, 1.05, 0.7, 0);
  // On ice: peeled watermelons, stacks of piña, papaya and melon, mangos.
  model.box(1.44, 0.12, 0.74, 0xeaf6ff, 0, 0.85, 0);
  for (const [x, z] of [[-0.42, 0.1], [0.3, 0.12]] as const) model.ball(0.26, 0.42, 0.26, 0xf0364a, x, 1.06, z);
  for (let i = 0; i < 3; i++) {
    model.add(new CylinderGeometry(0.11, 0.11, 0.1, 9), 0xffd21f, -0.12, 0.96 + i * 0.12, 0.14);
    model.add(new CylinderGeometry(0.11, 0.11, 0.1, 9), 0xff8a2a, 0.07, 0.96 + i * 0.12, 0.14);
    model.add(new CylinderGeometry(0.1, 0.1, 0.1, 9), 0xfff0d0, 0.56, 0.96 + i * 0.12, 0.12);
    model.ball(0.17, 0.2, 0.17, i % 2 ? 0x6fae3a : 0xffb03a, -0.62, 0.98 + i * 0.1, -0.15 + i * 0.12);
  }
  for (const x of [-0.72, 0.72]) for (const z of [-0.36, 0.36]) model.box(0.03, 0.55, 0.03, shine, x, 1.08, z);
  model.box(0.5, 0.04, 0.8, shine, -0.46, 1.36, 0).box(0.1, 0.24, 0.1, 0xd8232f, -0.55, 1.5, 0.1).box(0.1, 0.2, 0.1, 0x5fbf3a, -0.38, 1.48, 0.16);
  // The umbrella, off to one side so the fruit still shows from above.
  model.add(new CylinderGeometry(0.03, 0.03, 2.3, 6), 0xf2f2f2, 0.3, 1.5, -0.9);
  for (let i = 0; i < 8; i++) {
    const wedge = new ConeGeometry(1.15, 0.5, 4, 1, true, (i * Math.PI) / 4, Math.PI / 4);
    model.add(wedge, UMBRELLA[i] as number, 0.3, 2.55, -1.5);
  }
  // Guatemala: sky, white, sky, with a little green and gold for the quetzal and its wreath.
  model.box(0.04, 1.5, 0.04, 0xe9e4d6, -0.68, 1.3, 0.3);
  for (const [i, color] of [0x4997d0, 0xffffff, 0x4997d0].entries()) model.add(new PlaneGeometry(0.34, 0.66).rotateX(-0.9), color, -0.87 - i * 0.34, 1.95, 0.3);
  model.ball(0.14, 0.05, 0.16, 0x2f9c4a, -1.21, 1.99, 0.3).ball(0.06, 0.05, 0.06, 0xd8232f, -1.21, 2.02, 0.32);
  return model.build();
}

/** The vendor: a brown-green frog with a straw hat, an apron and a braid of many colors. */
function vendor(): BufferGeometry {
  const extra = new Model().box(0.5, 0.08, 0.5, 0xf6f2ea, 0.2, 0.44, 0);
  for (let i = 0; i < 5; i++) extra.box(0.06, 0.1, 0.5, [0xe23b6b, 0xffd23f, 0x2f9c95, 0x7a4fd0, 0xf58a1f][i] as number, 0.02 + i * 0.07, 0.46, 0);
  extra.add(new CylinderGeometry(0.34, 0.34, 0.04, 14), 0xf0d48a, -0.12, 0.62, 0).add(new CylinderGeometry(0.2, 0.24, 0.18, 12), 0xf0d48a, -0.12, 0.72, 0).add(new CylinderGeometry(0.245, 0.245, 0.06, 12), 0xd1345b, -0.12, 0.66, 0);
  const body = frog(0x7fae4a, 0x55803a);
  const [a, b] = [body, extra.build()];
  const merged = a.clone();
  for (const name of ["position", "normal", "color"]) {
    const all = new Float32Array([...(a.getAttribute(name).array as Float32Array), ...(b.getAttribute(name).array as Float32Array)]);
    merged.setAttribute(name, new Float32BufferAttribute(all, 3));
  }
  return merged;
}

const matrix = new Matrix4();

/** The bridge, its traffic's lights, and who waits at the far end of it. */
export class Overpass {
  readonly group = new Group();
  readonly #beams: InstancedMesh;
  /** Bounces over the place to get to. */
  readonly #arrow = new Mesh(new ConeGeometry(0.28, 0.5, 4).rotateX(Math.PI), new MeshBasicMaterial({ color: 0xffe25a }));

  constructor(length: number, cars: number) {
    const paint = modelPaint();
    const stand = new Mesh(cart(), modelPaint({ side: 2 }));
    stand.position.set(3.1, 0.02, -(length + 2.15));
    stand.scale.setScalar(1.22);
    // Tilted toward the camera, or all there is to see is the umbrella.
    stand.rotation.x = 0.32;
    const who = new Mesh(vendor(), paint);
    // Right behind the last place to hop to, looking at whoever comes.
    who.position.set(3, 0.02, -(length + 0.98));
    who.rotation.y = -Math.PI / 2;
    this.#arrow.position.set(3, 0, -length + 0.55);
    this.#beams = instances(new PlaneGeometry(0.95, BEAM).rotateX(-Math.PI / 2), Math.max(1, cars), beam());
    this.group.add(new Mesh(scenery(length), paint), stand, who, this.#arrow, this.#beams);
  }

  update(avenue: Avenue, time: number, from: number, to: number): void {
    this.#arrow.position.y = 0.6 + Math.abs(Math.sin(time * 4)) * 0.4;
    let count = 0;
    for (const car of avenue.cars) {
      const way = Math.sign(car.speed);
      const at = avenue.rowOf(car, time);
      if (at < from - BEAM || at > to + BEAM) continue;
      // Turned with the car, around the car.
      const turn = Math.atan2(avenue.xAt(car, at + 0.5) - avenue.xAt(car, at - 0.5), 1);
      const ahead = way * (MOVERS[car.kind] / 2 + BEAM / 2);
      matrix.makeRotationY((way > 0 ? 0 : Math.PI) - turn).setPosition(avenue.xAt(car, at) + Math.sin(turn) * ahead, 0.03, -(at + Math.cos(turn) * ahead));
      this.#beams.setMatrixAt(count++, matrix);
    }
    show(this.#beams, count);
  }
}
