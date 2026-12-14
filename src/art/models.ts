import {
  BoxGeometry,
  type BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  TorusGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Mover, MOVERS, type Prop } from "../core/movers.ts";
import { BANK, FOOT, RIM } from "./channel.ts";

/** Takes the color of the instance it is drawn with. */
const TINT = 0xffffff;

/** Builds one low-poly shape out of colored parts. Facing: +x is the front, y is up. */
export class Model {
  readonly #parts: BufferGeometry[] = [];

  add(shape: BufferGeometry, color: number, x: number, y: number, z: number, turnX = 0, turnZ = 0, turnY = 0): this {
    const part = shape.index ? shape.toNonIndexed() : shape;
    part.deleteAttribute("uv");
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turnY);
    turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), turnZ));
    turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), turnX));
    part.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), turn, new Vector3(1, 1, 1)));
    const { r, g, b } = new Color(color);
    const colors = Array.from({ length: part.getAttribute("position").count }, () => [r, g, b]).flat();
    part.setAttribute("color", new Float32BufferAttribute(colors, 3));
    this.#parts.push(part);
    return this;
  }

  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, turnZ = 0, turnY = 0): this {
    return this.add(new BoxGeometry(w, h, d), color, x, y, z, 0, turnZ, turnY);
  }

  ball(w: number, h: number, d: number, color: number, x: number, y: number, z: number): this {
    return this.add(new IcosahedronGeometry(0.5, 1).scale(w, h, d), color, x, y, z);
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.#parts);
    merged.computeVertexNormals();
    return merged;
  }
}

const GLASS = 0x1c2233;
const RUBBER = 0x141318;

function wheels(model: Model, length: number): Model {
  for (const x of [-length * 0.32, length * 0.32]) {
    for (const z of [-0.36, 0.36]) model.add(new CylinderGeometry(0.15, 0.15, 0.12, 8), RUBBER, x, 0.15, z, Math.PI / 2);
  }
  return model;
}

function lights(model: Model, length: number, y: number): Model {
  for (const z of [-0.27, 0.27]) {
    model.box(0.05, 0.09, 0.16, 0xfff3c4, length / 2, y, z).box(0.05, 0.09, 0.16, 0xff2a3c, -length / 2, y, z);
  }
  return model;
}

function sedan(): BufferGeometry {
  const model = new Model()
    .box(1.9, 0.26, 0.8, TINT, 0, 0.3, 0)
    .box(0.98, 0.24, 0.66, GLASS, -0.08, 0.53, 0)
    .box(0.7, 0.06, 0.62, TINT, -0.1, 0.67, 0);
  return lights(wheels(model, 1.9), 1.9, 0.33).build();
}

function pickup(): BufferGeometry {
  const model = new Model()
    .box(2.2, 0.24, 0.8, TINT, 0, 0.33, 0)
    .box(0.72, 0.32, 0.7, GLASS, 0.25, 0.58, 0)
    .box(0.54, 0.07, 0.68, TINT, 0.22, 0.76, 0)
    .box(0.9, 0.04, 0.6, 0x2a272e, -0.58, 0.46, 0)
    .box(0.96, 0.16, 0.07, TINT, -0.58, 0.53, 0.36)
    .box(0.96, 0.16, 0.07, TINT, -0.58, 0.53, -0.36)
    // Gardener's load.
    .ball(0.5, 0.3, 0.46, 0x5f8a3a, -0.7, 0.56, 0.02)
    .box(0.7, 0.04, 0.05, 0xb98a52, -0.5, 0.68, 0.2, 0.1, 0.2);
  return lights(wheels(model, 2.2), 2.2, 0.36).build();
}

/** Black and white, with a light bar. */
function cruiser(): BufferGeometry {
  const model = new Model()
    .box(2.7, 0.3, 0.84, 0x17181f, 0, 0.34, 0)
    .box(0.95, 0.31, 0.86, 0xf2f2f2, 0, 0.34, 0)
    .box(1.3, 0.26, 0.7, GLASS, -0.1, 0.6, 0)
    .box(0.95, 0.07, 0.68, 0xf2f2f2, -0.12, 0.76, 0)
    .box(0.16, 0.1, 0.3, 0xff1f3d, 0, 0.84, 0.17)
    .box(0.16, 0.1, 0.3, 0x2460ff, 0, 0.84, -0.17);
  return lights(wheels(model, 2.7), 2.7, 0.38).build();
}

/** Low in the water, mouth a little open. */
function gator(length: number): BufferGeometry {
  const [skin, dark, belly] = [0x6f8f2f, 0x47611f, 0xcfc98a];
  const model = new Model()
    .ball(1.25, 0.34, 0.6, skin, -0.1, 0.08, 0)
    .box(0.42, 0.2, 0.42, skin, length / 2 - 0.72, 0.12, 0)
    .box(0.6, 0.07, 0.3, skin, length / 2 - 0.3, 0.2, 0, 0.14)
    .box(0.56, 0.06, 0.28, belly, length / 2 - 0.3, 0.05, 0)
    .box(0.4, 0.2, 0.34, skin, -0.78, 0.08, 0)
    .box(0.42, 0.14, 0.2, skin, -1.08, 0.07, 0.04, 0, 0.2);
  for (let i = 0; i < 7; i++) model.add(new ConeGeometry(0.07, 0.14, 4), dark, 0.42 - i * 0.22, i < 5 ? 0.27 : 0.22, 0);
  for (const side of [-1, 1]) {
    model
      .ball(0.15, 0.16, 0.14, 0xffd23f, length / 2 - 0.62, 0.27, side * 0.14)
      .ball(0.06, 0.12, 0.06, 0x14140c, length / 2 - 0.57, 0.31, side * 0.15)
      .box(0.14, 0.06, 0.36, dark, 0.3, 0.02, side * 0.34, 0, side * 0.5)
      .box(0.14, 0.06, 0.36, dark, -0.5, 0.02, side * 0.32, 0, side * -0.5);
    for (let i = 0; i < 4; i++) {
      model.add(new ConeGeometry(0.03, 0.08, 4), 0xffffff, length / 2 - 0.1 - i * 0.12, 0.13, side * 0.13, Math.PI);
    }
  }
  return model.build();
}

/** The alligator's upper jaw on its own, hinged at 0, for when it opens wide. */
export function jaw(): BufferGeometry {
  const model = new Model()
    .box(0.68, 0.08, 0.34, 0x6f8f2f, 0.32, 0.04, 0)
    .box(0.64, 0.03, 0.28, 0xe8687a, 0.32, -0.01, 0)
    .box(0.12, 0.07, 0.2, 0x47611f, 0.6, 0.1, 0);
  for (let i = 0; i < 5; i++) {
    for (const side of [-1, 1]) model.add(new ConeGeometry(0.035, 0.13, 4), 0xffffff, 0.1 + i * 0.13, -0.07, side * 0.14, Math.PI);
  }
  return model.build();
}

/** An engine and three freight cars, each a different faded color. */
function train(length: number): BufferGeometry {
  const model = new Model();
  const car = length / 4;
  for (let i = 0; i < 4; i++) {
    const x = length / 2 - (i + 0.5) * car;
    model.box(car - 0.5, 0.16, 0.6, 0x1b1a20, x, 0.2, 0);
    if (i < 3) model.box(0.5, 0.08, 0.1, 0x1b1a20, x - car / 2, 0.22, 0);
    if (i === 0) {
      model
        .box(car - 0.25, 0.55, 0.8, 0xe9a41f, x, 0.55, 0)
        .box(0.75, 0.32, 0.78, 0x23335c, x + 0.5, 0.98, 0)
        .box(0.1, 0.16, 0.6, 0x9fd8ee, x + 0.9, 1, 0)
        .box(0.9, 0.1, 0.3, 0x3a3a44, x - 0.6, 0.87, 0)
        .box(0.3, 0.2, 0.82, 0xd8312f, x + car / 2 - 0.3, 0.42, 0)
        .box(0.06, 0.14, 0.2, 0xfff6c8, x + car / 2 - 0.1, 0.72, 0);
      continue;
    }
    const color = [0x9c3b2e, 0x3f6f78, 0x7a5a8c][i - 1] as number;
    model.box(car - 0.25, 0.85, 0.82, color, x, 0.7, 0);
    for (let rib = -2; rib <= 2; rib++) model.box(0.06, 0.04, 0.84, 0x2a2228, x + rib * 0.5, 1.13, 0);
    model.box(0.7, 0.4, 0.03, 0xf0e6d8, x + 0.3, 0.75, 0.42).box(0.5, 0.03, 0.4, 0xff5fae, x - 0.4, 1.14, 0.05, 0, 0.4);
  }
  return model.build();
}

/** The post of a railroad signal; its two lamps are drawn apart so they can flash. */
export function signal(): BufferGeometry {
  return new Model()
    .box(0.09, 1.2, 0.09, 0xd9d9df, 0, 0.6, 0)
    .box(0.62, 0.1, 0.06, 0xf4f4f6, 0, 1.2, 0.02, 0.6)
    .box(0.62, 0.1, 0.06, 0xf4f4f6, 0, 1.2, 0.02, -0.6)
    .box(0.56, 0.06, 0.1, 0x25242b, 0, 0.88, 0)
    .build();
}

/** A fallen palm trunk, which the river really does carry after a storm. */
function trunk(length: number): BufferGeometry {
  const model = new Model();
  const rings = Math.round(length / 0.28);
  for (let i = 0; i < rings; i++) {
    const x = (i + 0.5) * (length / rings) - length / 2;
    const radius = i % 2 ? 0.3 : 0.34;
    model.add(new CylinderGeometry(radius, radius * 0.9, length / rings, 7), i % 2 ? 0x7d5a42 : 0x9a7355, x, 0.1, 0, 0, Math.PI / 2);
  }
  for (let i = 0; i < 5; i++) {
    const angle = -0.9 + i * 0.45;
    model.box(0.75, 0.04, 0.13, i % 2 ? 0x6f9440 : 0x8fae4a, length / 2 - 0.1, 0.3, Math.sin(angle) * 0.3, 0.12, -angle);
  }
  return model.build();
}

/** A couch on its back. */
function couch(length: number): BufferGeometry {
  return new Model()
    .box(length, 0.26, 0.9, 0xb0446e, 0, 0.04, 0)
    .box(length * 0.4, 0.16, 0.6, 0xd2598a, -length * 0.21, 0.23, 0.08)
    .box(length * 0.4, 0.16, 0.6, 0xd2598a, length * 0.21, 0.23, 0.08)
    .box(length, 0.34, 0.2, 0x93365a, 0, 0.2, -0.36)
    .box(0.22, 0.32, 0.9, 0x93365a, -length / 2 + 0.11, 0.18, 0)
    .box(0.22, 0.32, 0.9, 0x93365a, length / 2 - 0.11, 0.18, 0)
    .build();
}

// The tilted camera makes tall things lean up the screen. These two stand a little nearer, so they look centered in
// their lane and it is plain that the whole lane is blocked.

/** A concrete highway barrier. */
function barrier(): BufferGeometry {
  return new Model()
    .box(1, 0.2, 0.74, 0xb5a99c, 0, 0.1, 0.05)
    .box(1, 0.42, 0.4, 0xdad0c2, 0, 0.4, 0.05)
    .box(0.3, 0.12, 0.42, 0xff7a2e, -0.24, 0.5, 0.05)
    .box(0.3, 0.12, 0.42, 0xff7a2e, 0.26, 0.5, 0.05)
    .build();
}

/** Chain-link on a concrete footing, with barbed wire along the top. */
function fence(): BufferGeometry {
  const z = 0.2;
  const model = new Model()
    .box(1, 0.18, 0.42, 0xa79c92, 0, 0.09, z)
    .box(0.1, 1.1, 0.1, 0x8f95a3, -0.46, 0.55, z)
    .box(1, 0.07, 0.07, 0xc9ced8, 0, 1.02, z);
  for (let i = 0; i < 6; i++) {
    model.box(0.03, 1.1, 0.03, 0xc3c8d2, -0.4 + i * 0.16, 0.5, z, 0.5).box(0.03, 1.1, 0.03, 0xc3c8d2, -0.4 + i * 0.16, 0.5, z, -0.5);
    model.box(0.12, 0.03, 0.2, 0xe5e8ee, -0.4 + i * 0.16, 1.14, z, 0.5, 0.6);
  }
  return model.build();
}

/** Cattails. */
function reeds(): BufferGeometry {
  const model = new Model().ball(0.9, 0.16, 0.7, 0x5d6b3a, 0, 0.04, 0);
  for (let i = 0; i < 15; i++) {
    const angle = i * 2.4;
    const out = 0.09 * Math.sqrt(i);
    const [x, z] = [Math.cos(angle) * out * 1.2, Math.sin(angle) * out * 0.85];
    const height = 0.7 + ((i * 7) % 5) * 0.1;
    model.add(new ConeGeometry(0.055, height, 3), [0x7d9a48, 0x96b055, 0x64823f][i % 3] as number, x, height / 2, z, z * 0.7, -x * 0.7);
    if (i % 4 === 0) model.add(new CylinderGeometry(0.05, 0.05, 0.24, 5), 0x6e4022, x * 1.3, height + 0.08, z * 1.3);
  }
  return model.build();
}

function willow(): BufferGeometry {
  const model = new Model()
    .add(new CylinderGeometry(0.07, 0.12, 0.9, 5), 0x6b5140, 0, 0.45, 0, 0, 0.12)
    .ball(0.95, 0.5, 0.82, 0x6f8f45, 0, 1.05, 0)
    .ball(0.55, 0.42, 0.5, 0x8fae58, 0.16, 1.28, 0.08);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const length = 0.5 + (i % 3) * 0.12;
    model.add(new ConeGeometry(0.1, length, 4), i % 2 ? 0x86a552 : 0x5f7d3e, Math.cos(angle) * 0.44, 0.92 - length / 3, Math.sin(angle) * 0.38, Math.PI);
  }
  return model.build();
}

function boulder(): BufferGeometry {
  return new Model()
    .ball(0.92, 0.72, 0.78, 0xa79c8d, 0, 0.24, 0)
    .ball(0.44, 0.36, 0.4, 0x8b8279, 0.27, 0.12, 0.28)
    .ball(0.5, 0.12, 0.36, 0x75874a, -0.08, 0.57, -0.04)
    .build();
}

/** A shopping cart on its side of the river, with weeds in it. */
function cart(): BufferGeometry {
  const [wire, red] = [0xc6ccd6, 0xd8312f];
  const model = new Model();
  for (const y of [0.3, 0.5, 0.7]) {
    for (const z of [-0.29, 0.29]) model.box(0.84, 0.035, 0.035, wire, 0, y, z);
    for (const x of [-0.42, 0.42]) model.box(0.035, 0.035, 0.6, wire, x, y, 0);
  }
  for (let i = 0; i < 5; i++) {
    for (const z of [-0.29, 0.29]) model.box(0.03, 0.44, 0.03, wire, -0.4 + i * 0.2, 0.5, z);
    model.box(0.03, 0.03, 0.58, wire, -0.4 + i * 0.2, 0.28, 0);
  }
  model.box(0.07, 0.07, 0.66, red, -0.54, 0.78, 0).ball(0.5, 0.3, 0.4, 0x6d8a43, 0.08, 0.42, 0).ball(0.24, 0.24, 0.24, 0x8fae58, 0.2, 0.6, 0.06);
  for (const x of [-0.32, 0.32]) for (const z of [-0.24, 0.24]) model.add(new CylinderGeometry(0.08, 0.08, 0.06, 7), RUBBER, x, 0.08, z, Math.PI / 2);
  return model.build().rotateY(0.3);
}

/** Yellow police tape between two posts, sagging a little. */
function tape(): BufferGeometry {
  const model = new Model();
  for (const x of [-0.5, 0.5]) model.box(0.09, 0.8, 0.09, 0xe9edf2, x, 0.4, 0).box(0.26, 0.06, 0.26, 0x2a2732, x, 0.03, 0);
  for (const y of [0.42, 0.7]) {
    for (let i = 0; i < 8; i++) {
      const x = -0.44 + i * 0.125;
      const sag = y - (0.25 - x * x) * 0.16;
      model.box(0.127, 0.13, 0.03, 0xffe14a, x, sag, 0);
      // Too small to read, and nothing like the stripes around deadly ground.
      if (i % 2) model.box(0.08, 0.04, 0.05, 0x1a1722, x, sag, 0);
    }
  }
  return model.build();
}

/** A concrete box of agaves. */
function planter(): BufferGeometry {
  const model = new Model().box(0.86, 0.36, 0.94, 0xcdbcae, 0, 0.18, 0).box(0.7, 0.06, 0.8, 0x4a3a34, 0, 0.37, 0);
  for (let i = 0; i < 11; i++) {
    const angle = i * 2.4;
    model.add(new ConeGeometry(0.07, 0.6, 4), i % 2 ? 0x6fa08a : 0x8fbfa0, Math.cos(angle) * 0.15, 0.6, Math.sin(angle) * 0.15, Math.sin(angle) * 0.75, -Math.cos(angle) * 0.75);
  }
  return model.build();
}

/** Road work that has been there for years: an orange and white barrier with two cones. */
function cone(): BufferGeometry {
  const model = new Model();
  for (let i = 0; i < 4; i++) model.box(0.22, 0.24, 0.07, i % 2 ? 0xf7f3ea : 0xff6a1f, -0.33 + i * 0.22, 0.6, 0);
  for (const x of [-0.36, 0.36]) model.box(0.06, 0.72, 0.4, 0xe9edf2, x, 0.36, 0);
  for (const x of [-0.2, 0.24]) {
    model.box(0.3, 0.04, 0.3, 0x1f1c26, x, 0.02, 0.34).add(new ConeGeometry(0.12, 0.42, 8), 0xff6a1f, x, 0.24, 0.34).add(new CylinderGeometry(0.075, 0.09, 0.09, 8), 0xf7f3ea, x, 0.26, 0.34);
  }
  return model.build();
}

/** One column of a joint that has come apart: steel teeth over the dark, flat enough to drive over. */
export function tornJoint(): BufferGeometry {
  const model = new Model().add(new PlaneGeometry(1.01, 0.8).rotateX(-Math.PI / 2), 0x08060d, 0, 0, 0);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      // The teeth of one side point between those of the other.
      const x = -0.4 + i * 0.25 + (side > 0 ? 0.125 : 0);
      if (x < 0.46) model.box(0.1, 0.02, 0.22, 0xaeb6c4, x, 0.005, side * 0.29);
      model.box(0.126, 0.02, 0.11, 0xffc21a, -0.437 + i * 0.25, 0.008, side * 0.45).box(0.126, 0.02, 0.11, 0x17141c, -0.312 + i * 0.25, 0.008, side * 0.45);
    }
  }
  return model.build();
}

export const PROP_MODELS: Record<Prop, () => BufferGeometry> = { barrier, fence, reeds, willow, boulder, cart, tape, squad: cruiser, planter, cone };

export const MOVER_MODELS: Record<Mover, () => BufferGeometry> = {
  sedan,
  pickup,
  cruiser,
  couch: () => couch(MOVERS.couch),
  train: () => train(MOVERS.train),
  gator: () => gator(MOVERS.gator),
  trunk: () => trunk(MOVERS.trunk),
};

/** Faces +x like everything else. */
/** How big the living frog is drawn. */
export const FROG_SIZE = 0.92;

export function frog(skin = 0x63d13e, dark = 0x3f9f2c): BufferGeometry {
  const model = new Model()
    .ball(0.78, 0.4, 0.62, skin, 0, 0.26, 0)
    .ball(0.46, 0.34, 0.54, skin, 0.27, 0.32, 0)
    .box(0.5, 0.03, 0.08, 0xb8f25c, -0.02, 0.46, 0);
  for (const side of [-1, 1]) {
    model
      .ball(0.2, 0.22, 0.2, skin, 0.34, 0.5, side * 0.18)
      .ball(0.13, 0.13, 0.13, 0xffffff, 0.4, 0.55, side * 0.19)
      .ball(0.08, 0.08, 0.08, 0x101014, 0.45, 0.58, side * 0.19)
      .ball(0.44, 0.22, 0.2, dark, -0.2, 0.2, side * 0.34)
      .box(0.34, 0.06, 0.16, dark, -0.12, 0.05, side * 0.46, 0, side * 0.3)
      .box(0.22, 0.06, 0.14, dark, 0.34, 0.05, side * 0.34, 0, side * -0.4);
  }
  return model.build();
}

const BONE = 0xf4ecd0;
const OLD_BONE = 0xc9c98a;
const SOCKET = 0x14180c;

/** Adds a frog's skull with its nose toward +x: wide, flat, and mostly eye sockets. */
function addSkull(model: Model, x: number): Model {
  model.ball(0.5, 0.26, 0.56, BONE, x, 0.1, 0).box(0.16, 0.12, 0.34, BONE, x + 0.23, 0.07, 0);
  for (const side of [-1, 1]) {
    model.ball(0.2, 0.12, 0.2, SOCKET, x + 0.06, 0.2, side * 0.15).box(0.03, 0.03, 0.04, SOCKET, x + 0.27, 0.13, side * 0.06);
  }
  return model;
}

export function skull(): BufferGeometry {
  return addSkull(new Model(), 0).build();
}

/** What the acid leaves of a frog, with one arm stretched out in front of it. */
export function skeleton(): BufferGeometry {
  const model = addSkull(new Model(), 0.2).box(0.62, 0.07, 0.07, OLD_BONE, -0.28, 0.06, 0);
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) model.box(0.06, 0.06, 0.24 - i * 0.04, BONE, -0.14 - i * 0.14, 0.07, side * 0.15, 0, side * 0.3);
  }
  // The arm that nearly made it.
  model.box(0.34, 0.07, 0.07, BONE, 0.16, 0.08, 0.38, 0, 0.25).box(0.34, 0.07, 0.07, BONE, 0.46, 0.1, 0.38, 0, -0.25);
  for (const turn of [-0.5, 0, 0.5]) model.box(0.16, 0.05, 0.04, BONE, 0.68, 0.1, 0.42 - turn * 0.14, 0, turn);
  return model.build();
}

export function palm(): BufferGeometry {
  const model = new Model();
  for (let i = 0; i < 7; i++) {
    model.add(new CylinderGeometry(0.13, 0.17, 0.95, 6), i % 2 ? 0x6b4a4c : 0x7d5752, i * i * 0.012, 0.45 + i * 0.9, 0);
  }
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    model.box(1.3, 0.05, 0.34, i % 2 ? 0x3f7d4e : 0x57965a, 0.5 + c * 0.6, 6.55, -s * 0.6, 0.15, angle);
    model.box(1, 0.05, 0.2, i % 2 ? 0x35694a : 0x4a8653, 0.5 + c * 1.6, 6.35, -s * 1.6, -0.5, angle);
  }
  return model.build();
}

export function shrub(): BufferGeometry {
  return new Model()
    .ball(1.1, 0.8, 1, 0x4d7a45, 0, 0.3, 0)
    .ball(0.8, 0.7, 0.8, 0x679350, 0.45, 0.3, 0.3)
    .add(new ConeGeometry(0.2, 0.9, 5), 0x8fae5a, -0.35, 0.7, 0.2)
    .build();
}

export type TunnelKind = "road" | "rail" | "sludge";

/** How steep the channel's walls are. */
const SLOPE = Math.atan2(BANK, RIM - FOOT);
const ARCH = 0.43;
const RIM_COLOR: Record<TunnelKind, number> = { road: 0xd2c5b4, rail: 0x8d8a94, sludge: 0x8a5230 };

/** The steel frame that carries a freeway sign across the channel. */
export function gantry(): BufferGeometry {
  const [steel, dark] = [0xaab0bd, 0x7d8290];
  const model = new Model();
  for (const y of [1.9, 2.4]) model.box(9.4, 0.09, 0.09, steel, 0, y, 0);
  for (let i = -8; i <= 8; i++) model.box(0.05, 0.7, 0.05, dark, i * 0.56, 2.15, 0, i % 2 ? 0.7 : -0.7);
  for (const side of [-1, 1]) model.box(0.2, 2.6, 0.2, steel, side * 4.5, 1.3, 0);
  return model.build();
}

/** An arched opening lying in the right-hand wall, seen from above; turned around for the left. */
export function tunnel(kind: TunnelKind): BufferGeometry {
  const rim = RIM_COLOR[kind];
  const deep = kind === "rail" ? 0.75 : 0.5;
  const dark = 0x0a0710;
  const model = new Model()
    .add(new PlaneGeometry(deep + 0.1, ARCH * 2).rotateX(-Math.PI / 2), dark, deep / 2 - 0.05, 0.03, 0)
    .add(new CircleGeometry(ARCH, 14, 0, Math.PI).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), dark, deep, 0.03, 0)
    .add(new TorusGeometry(ARCH, 0.065, 5, 12, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2), rim, deep, 0.04, 0);
  for (const side of [-1, 1]) model.box(deep + 0.1, 0.13, 0.12, rim, deep / 2 - 0.05, 0.04, side * ARCH);
  if (kind === "rail") {
    // A clearance bar. Red and white, because yellow and black stripes mean deadly ground.
    for (let i = 0; i < 5; i++) model.box(0.13, 0.08, 0.17, i % 2 ? 0xf4efe6 : 0xd8312f, deep - 0.02, 0.12, (i - 2) * 0.17);
  }
  if (kind === "sludge") {
    // What is left of a grate, and what ate it.
    for (const [z, length] of [[-0.26, 0.3], [-0.09, 0.16], [0.09, 0.38], [0.26, 0.2]] as const) {
      model.box(length, 0.05, 0.05, 0xa8623a, deep + ARCH * 0.82 - length / 2, 0.08, z);
    }
    for (const [z, length] of [[-0.43, 0.3], [0.43, 0.44]] as const) model.box(length, 0.15, 0.08, 0x9fc21a, length / 2, 0.05, z);
  }
  return model.build().rotateZ(SLOPE).translate(FOOT, 0, 0);
}
