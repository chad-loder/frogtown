import {
  type BufferGeometry,
  Group,
  IcosahedronGeometry,
  type InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
} from "three";
import { HALF_COLUMNS, type Lane, ROWS } from "../core/world.ts";
import { FOOT } from "./channel.ts";
import { instances, modelPaint, show } from "./instances.ts";
import { skeleton, skull } from "./models.ts";
import { canvas } from "./brush.ts";
import { texture } from "./paint.ts";
import { Random } from "./random.ts";

const STRIPE_WIDTH = 0.2;
/** From the middle of a row to the middle of the stripes beyond its edge. */
const STRIPE_AWAY = 0.5 + STRIPE_WIDTH / 2;
const BUBBLES = 5;
const WISPS = 2;

const matrix = new Matrix4();

/** Worn yellow and black stripes, one column long. They mean one thing: the ground past here kills. */
function paintStripes(): MeshLambertMaterial {
  const g = canvas(128, 32);
  const random = new Random(31);
  g.fillStyle = "#17131a";
  g.fillRect(0, 0, 128, 32);
  g.fillStyle = "#ffd21f";
  for (let x = -64; x < 128; x += 64) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 32, 32);
    g.lineTo(x + 64, 0);
    g.lineTo(x + 32, 0);
    g.fill();
  }
  // Eaten away in places.
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 16; i++) {
    g.beginPath();
    g.arc(random.between(4, 124), random.pick([0, 32]), random.between(1, 5), 0, 7);
    g.fill();
  }
  return new MeshLambertMaterial({ map: texture(g.canvas), transparent: true, depthWrite: false });
}

function paintSteam(): MeshBasicMaterial {
  const g = canvas(64, 64);
  const puff = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  puff.addColorStop(0, "rgb(214 240 140 / 55%)");
  puff.addColorStop(1, "rgb(214 240 140 / 0%)");
  g.fillStyle = puff;
  g.fillRect(0, 0, 64, 64);
  return new MeshBasicMaterial({ map: texture(g.canvas), transparent: true, depthWrite: false });
}

/** Everything that says "this ground kills you". Call `begin`, then one call per deadly row, then `finish`. */
export class Hazards {
  readonly group = new Group();
  readonly #stripes: InstancedMesh;
  readonly #bubbles: InstancedMesh;
  readonly #steam: InstancedMesh;
  readonly #skeletons: InstancedMesh;
  readonly #skulls: InstancedMesh;

  constructor() {
    const add = (shape: BufferGeometry, paint: Material, count: number): InstancedMesh => {
      const mesh = instances(shape, count, paint);
      this.group.add(mesh);
      return mesh;
    };
    const bone = modelPaint();
    const acid = new MeshLambertMaterial({ color: 0x9fc21a, emissive: 0x3d5200, flatShading: true });
    this.#stripes = add(new PlaneGeometry(1, STRIPE_WIDTH).rotateX(-Math.PI / 2), paintStripes(), ROWS * 24);
    this.#bubbles = add(new IcosahedronGeometry(1, 1), acid, ROWS * BUBBLES);
    this.#skeletons = add(skeleton(), bone, ROWS);
    this.#skulls = add(skull(), bone, ROWS);
    this.#steam = add(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), paintSteam(), ROWS * WISPS);
  }

  begin(): void {
    for (const mesh of this.#all()) mesh.count = 0;
  }

  finish(): void {
    for (const mesh of this.#all()) show(mesh);
  }

  *#all(): Iterable<InstancedMesh> {
    yield this.#stripes;
    yield this.#bubbles;
    yield this.#steam;
    yield this.#skeletons;
    yield this.#skulls;
  }

  #put(mesh: InstancedMesh): void {
    mesh.setMatrixAt(mesh.count++, matrix);
  }

  #stripe(x: number, z: number, turned = false): void {
    if (turned) matrix.makeRotationY(Math.PI / 2);
    else matrix.identity();
    matrix.setPosition(x, 0.022, z);
    this.#put(this.#stripes);
  }

  /** `nearShore` and `farShore` say whether the acid ends on that side of this row. */
  acid(row: number, time: number, nearShore: boolean, farShore: boolean): void {
    const z = -row;
    const random = new Random(row + 900);
    for (let x = -FOOT; x <= FOOT; x++) {
      if (nearShore) this.#stripe(x, z + STRIPE_AWAY);
      if (farShore) this.#stripe(x, z - STRIPE_AWAY);
    }

    // Slow and fat: each swells for a while, bursts, and comes up again somewhere else.
    for (let i = 0; i < BUBBLES; i++) {
      const life = random.between(1.6, 3);
      const turns = time / life + random.next();
      const age = turns % 1;
      const spot = new Random(row * 31 + i * 7 + Math.floor(turns) * 101);
      const [x, dz, size] = [spot.between(-3.8, 3.8), spot.between(-0.36, 0.36), spot.between(0.09, 0.21)];
      const swell = age < 0.9 ? (age / 0.9) ** 0.6 : 1.3;
      const tall = age < 0.9 ? 0.8 : 0.8 * (1 - (age - 0.9) / 0.1);
      matrix.makeScale(size * swell, size * swell * tall, size * swell).setPosition(x, 0, z + dz);
      this.#put(this.#bubbles);
    }

    for (let i = 0; i < WISPS; i++) {
      const turns = time / random.between(2.4, 3.6) + random.next();
      const age = turns % 1;
      const spot = new Random(row * 17 + i * 5 + Math.floor(turns) * 89);
      const size = (0.5 + age * 0.9) * Math.sin(age * Math.PI);
      matrix.makeScale(size, 1, size * 1.2).setPosition(spot.between(-3.4, 3.4) + age * 0.5, 0.5 + age * 0.9, z - age * 0.5);
      this.#put(this.#steam);
    }

    // They stay put by the shore, so nobody takes them for something to ride.
    const bob = Math.sin(time * 1.1 + row) * 0.015;
    const side = random.next() < 0.5 ? -1 : 1;
    if (nearShore) {
      matrix.makeRotationY(-Math.PI / 2 + side * 0.35).setPosition(side * random.between(1.6, 2.9), bob - 0.03, z - 0.02);
      this.#put(this.#skeletons);
    } else if (farShore) {
      matrix.makeRotationY(-Math.PI / 2 - side * 0.4).setPosition(side * random.between(1.4, 2.9), bob - 0.02, z - 0.2);
      this.#put(this.#skulls);
    }
  }

  /** Stripes along every edge of a hole. */
  chasm(lane: Lane): void {
    for (let i = 0; i < lane.blocks.length; i++) {
      if (lane.blocks[i] !== "_") continue;
      const x = i - HALF_COLUMNS;
      for (const side of [-1, 1]) {
        this.#stripe(x, -lane.row + side * STRIPE_AWAY);
        if (lane.blocks[i + side] === ".") this.#stripe(x + side * STRIPE_AWAY, -lane.row, true);
      }
    }
  }
}
