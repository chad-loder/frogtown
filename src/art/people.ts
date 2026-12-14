import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  IcosahedronGeometry,
  type InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from "three";
import { AIM, type BodyKind, FLIGHT, SMOKE, type Street } from "../core/street.ts";
import { type Brush, canvas } from "./brush.ts";
import { instances, modelPaint, show } from "./instances.ts";
import { FROG_SIZE, Model, MOVER_MODELS } from "./models.ts";
import { texture } from "./paint.ts";

/** Room for this many friends and police at once. */
const FRIENDS = 120;
const POLICE = 60;
const SHOTS = 8;
/** Signs lean back, so that they face the player. */
const LEAN = -0.62;
/** Every color but the green of the frog who is playing. */
const SKINS = [0xffa95c, 0x4fd0c4, 0xf5dc58, 0xb694f2, 0xf79ac0, 0x78b4f5].map((color) => new Color(color));
const [WHITE, RED, BLUE] = [0xffffff, 0xff2038, 0x2a5cff].map((color) => new Color(color)) as [Color, Color, Color];

const [SAFE, SEEN] = [new Color(0xb7ffa0), new Color(0xffe04a)];

interface Spot {
  readonly x: number;
  readonly z: number;
}

const matrix = new Matrix4();
const place = new Vector3();
const turn = new Quaternion();
const size = new Vector3(1, 1, 1);
const euler = new Euler();

function put(mesh: InstancedMesh, x: number, y: number, z: number, heading = 0, scale = 1, tilt = 0): void {
  if (mesh.count >= mesh.instanceMatrix.count) return;
  matrix.compose(place.set(x, y, z), turn.setFromEuler(euler.set(0, heading, tilt)), size.setScalar(scale));
  mesh.setMatrixAt(mesh.count++, matrix);
}

/**
 * A frog in black bloc: a black hoodie with the hood up and a bandana over the mouth. Eyes, cheeks and legs stay bare, so
 * that it is still a cute frog. The skin is a part of its own, because only that takes the color of the copy.
 */
function bloc(): { skin: BufferGeometry; clothes: BufferGeometry } {
  // Not quite black, or it would vanish on the street at night.
  const [cloth, fold, scarf, bare, dark] = [0x24222e, 0x3d3a4a, 0x15141b, 0xffffff, 0xc4c4d0];
  const skin = new Model().ball(0.52, 0.38, 0.66, bare, 0.24, 0.36, 0);
  const clothes = new Model()
    .ball(0.66, 0.42, 0.6, cloth, -0.1, 0.25, 0)
    .ball(0.46, 0.42, 0.62, fold, 0.08, 0.38, 0)
    .ball(0.3, 0.14, 0.24, fold, 0.28, 0.52, 0)
    .ball(0.32, 0.3, 0.64, scarf, 0.42, 0.29, 0);
  for (const side of [-1, 1]) {
    skin
      .ball(0.28, 0.28, 0.28, bare, 0.27, 0.52, side * 0.21)
      .box(0.2, 0.07, 0.16, dark, -0.2, 0.06, side * 0.52, 0, side * 0.3)
      .box(0.22, 0.07, 0.15, dark, 0.36, 0.06, side * 0.4, 0, side * -0.4);
    clothes
      .ball(0.46, 0.24, 0.24, cloth, -0.18, 0.2, side * 0.36)
      .ball(0.3, 0.16, 0.16, cloth, 0.2, 0.18, side * 0.34)
      .ball(0.24, 0.2, 0.24, 0xffffff, 0.31, 0.61, side * 0.22)
      .ball(0.13, 0.1, 0.13, 0x101014, 0.34, 0.7, side * 0.22);
  }
  return { skin: skin.build(), clothes: clothes.build() };
}

/** A pig in riot gear, from the front (+x): snout, ears out of the helmet, and a launcher if `armed`. */
function officer(armed: boolean, uniform: number): BufferGeometry {
  const [black, pink, rosy, hole] = [0x14161f, 0xffa6b8, 0xff7f9c, 0x8a2f4a];
  const model = new Model()
    .ball(0.62, 0.62, 0.72, uniform, -0.04, 0.46, 0)
    .box(0.12, 0.05, 0.12, rosy, -0.38, 0.5, 0, 0.6)
    .ball(0.56, 0.5, 0.6, pink, 0.08, 0.94, 0)
    .ball(0.5, 0.36, 0.58, uniform, -0.06, 1.08, 0)
    .box(0.06, 0.07, 0.5, 0xa8dcff, 0.17, 1.2, 0, 0.5)
    .add(new CylinderGeometry(0.15, 0.17, 0.2, 10), rosy, 0.38, 0.95, 0, 0, -1.15);
  for (const side of [-1, 1]) {
    model
      .box(0.24, 0.2, 0.2, black, 0, 0.1, side * 0.17)
      .box(0.05, 0.06, 0.05, hole, 0.48, 1, side * 0.06)
      .ball(0.1, 0.12, 0.1, 0xffffff, 0.28, 1.1, side * 0.16)
      .ball(0.06, 0.07, 0.06, 0x101014, 0.32, 1.13, side * 0.16)
      .add(new ConeGeometry(0.13, 0.26, 4), rosy, 0.02, 1.22, side * 0.29, side * 0.75)
      .ball(0.18, 0.16, 0.16, pink, armed ? 0.2 : 0.34, 0.6, side * 0.3);
  }
  if (armed) model.box(0.62, 0.1, 0.1, 0xff7a1a, 0.36, 0.66, 0.2);
  return model.build();
}

/** Something on a stick, held up by a friend. Built flat to the player, whichever way the friend looks. */
function held(fill: (model: Model) => Model): BufferGeometry {
  return fill(new Model().box(0.045, 0.75, 0.045, 0x8a6a48, 0, 0.5, 0)).build();
}

const mexico = (): BufferGeometry =>
  held((model) => {
    [0x0a7d4b, 0xf6f3ea, 0xd8203a].forEach((color, i) => model.add(new PlaneGeometry(0.31, 0.56), color, 0.16 + i * 0.31, 1.08, 0.03, LEAN));
    // The eagle, as far as anyone can tell from up here.
    return model.ball(0.14, 0.14, 0.05, 0x8a5a2a, 0.47, 1.09, 0.06);
  });

const trans = (): BufferGeometry =>
  held((model) => {
    [0x5fd3f3, 0xf7a8c4, 0xffffff, 0xf7a8c4, 0x5fd3f3].forEach((color, i) => {
      const up = (2 - i) * 0.116;
      model.add(new PlaneGeometry(0.92, 0.118), color, 0.47, 1.08 + up * Math.cos(LEAN), 0.03 + up * Math.sin(LEAN), LEAN);
    });
    return model;
  });

function umbrella(): BufferGeometry {
  const model = new Model().box(0.04, 0.6, 0.04, 0x3a3444, 0, 0.7, 0);
  const colors = [0xff3d5a, 0xff9a3d, 0xffe04a, 0x4fc46a, 0x3f8cff, 0x9a5cff];
  colors.forEach((color, i) => {
    model.add(new ConeGeometry(0.58, 0.28, 2, 1, true, (i / 6) * Math.PI * 2, Math.PI / 3), color, 0, 1.12, 0);
  });
  return model.build();
}

/** What the cardboard signs say. Two short lines each. */
const SIGNS = [["TRANS", "RIGHTS"], ["HOPS", "NOT COPS"], ["ICE OUT", "OF LA"], ["LET THEM", "HOP"], ["FROGS", "NOT HOGS"], ["NO PIGS IN", "OUR POND"]] as const;
const CARDS = ["#f9b8d4", "#fff3b8", "#ffffff", "#9fe3f5", "#c9f29b", "#ffc98a"] as const;

/** Each fills a square of the same picture as the signs, and is stretched to a flag. */
const FLAGS: readonly ((g: Brush) => void)[] = [
  // Red and black, with a circled A.
  (g) => {
    g.fillStyle = "#d81e35";
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#0d0c12";
    g.beginPath();
    g.moveTo(256, 0);
    g.lineTo(256, 256);
    g.lineTo(0, 256);
    g.fill();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 19;
    g.beginPath();
    g.ellipse(128, 128, 62, 88, 0, 0, 7);
    g.moveTo(80, 222);
    g.lineTo(128, 24);
    g.lineTo(176, 222);
    g.moveTo(52, 152);
    g.lineTo(204, 152);
    g.stroke();
  },
  // The Iron Front's three arrows, pointing down and to the left.
  (g) => {
    g.fillStyle = "#c4142c";
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 17;
    for (const x of [-58, 0, 58]) {
      g.beginPath();
      g.moveTo(x + 178, 34 + x * 0.5 + 10);
      g.lineTo(x + 84, 178 + x * 0.5);
      g.moveTo(x + 80, 124 + x * 0.5);
      g.lineTo(x + 78, 186 + x * 0.5);
      g.lineTo(x + 130, 178 + x * 0.5);
      g.stroke();
    }
  },
];
/** Squares across and down in that picture. */
const [ACROSS, DOWN] = [2, 4];

function paintSigns(): MeshBasicMaterial {
  const g = canvas(ACROSS * 256, DOWN * 256);
  g.textAlign = "center";
  g.textBaseline = "middle";
  SIGNS.forEach((lines, i) => {
    const [x, y] = [(i % 2) * 256, Math.floor(i / 2) * 256];
    g.fillStyle = CARDS[i] as string;
    g.fillRect(x, y, 256, 256);
    g.fillStyle = "#1a1030";
    lines.forEach((line, j) => {
      g.font = "110px marker";
      const fit = Math.min(1, 232 / g.measureText(line).width);
      g.font = `${110 * fit}px marker`;
      g.fillText(line, x + 128, y + 76 + j * 104);
    });
  });
  FLAGS.forEach((paint, i) => {
    const cell = SIGNS.length + i;
    g.save();
    g.translate((cell % ACROSS) * 256, Math.floor(cell / ACROSS) * 256);
    g.beginPath();
    g.rect(0, 0, 256, 256);
    g.clip();
    paint(g);
    g.restore();
  });
  return new MeshBasicMaterial({ map: texture(g.canvas), side: DoubleSide });
}

function paintShield(): MeshLambertMaterial {
  const g = canvas(128, 128);
  g.fillStyle = "rgb(176 222 255 / 62%)";
  g.beginPath();
  g.roundRect(3, 3, 122, 122, 16);
  g.fill();
  g.strokeStyle = "rgb(235 248 255 / 95%)";
  g.lineWidth = 6;
  g.stroke();
  g.fillStyle = "#11162b";
  g.fillRect(8, 44, 112, 36);
  g.fillStyle = "#ffffff";
  g.font = "900 27px Helvetica, Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("POLICE", 64, 63, 104);
  return new MeshLambertMaterial({ map: texture(g.canvas), transparent: true, emissive: 0x445566 });
}

function paintGlow(): MeshBasicMaterial {
  const g = canvas(64, 64);
  const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "rgb(255 255 255 / 70%)");
  glow.addColorStop(1, "rgb(255 255 255 / 0%)");
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  return new MeshBasicMaterial({ map: texture(g.canvas), transparent: true, depthWrite: false, blending: AdditiveBlending });
}

/** Points up the street, flat on the ground. */
function chevron(): BufferGeometry {
  const shape = new Shape([[-0.3, -0.12], [0, 0.18], [0.3, -0.12], [0.3, 0.06], [0, 0.36], [-0.3, 0.06]].map(([x, y]) => new Vector2(x, y)));
  return new ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

const flat = (material: { color: number; opacity: number }): MeshBasicMaterial =>
  new MeshBasicMaterial({ ...material, transparent: true, depthWrite: false });

/** Draws everyone on the street. Call `update` once per frame. */
export class People {
  readonly group = new Group();
  readonly #meshes: InstancedMesh[] = [];
  readonly #friends: InstancedMesh;
  readonly #clothes: InstancedMesh;
  /** What a friend can carry, each made of one or two parts. */
  readonly #held: InstancedMesh[][];
  readonly #umbrella: InstancedMesh;
  readonly #police: Record<BodyKind, InstancedMesh>;
  readonly #shields = this.#add(new PlaneGeometry(0.9, 0.98).rotateX(-0.45).rotateY(Math.PI / 2), POLICE, paintShield());
  readonly #glows = this.#add(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2), 48, paintGlow(), true);
  readonly #rounds = this.#add(new CylinderGeometry(0.1, 0.1, 0.34, 7).rotateZ(Math.PI / 2), SHOTS, new MeshBasicMaterial({ color: 0xffe25a }));
  readonly #cans = this.#add(new CylinderGeometry(0.12, 0.12, 0.36, 7), SHOTS, new MeshLambertMaterial({ color: 0xdfe4ea }));
  /** Under the frog who is playing: bright in the open, faint while nobody can pick it out. */
  readonly #spot = this.#add(new RingGeometry(0.56, 0.68, 32).rotateX(-Math.PI / 2), 1, flat({ color: 0xffffff, opacity: 0.95 }));
  readonly #path = this.#add(chevron(), 24, flat({ color: 0xb7ffa0, opacity: 0.9 }));
  readonly #smoke = this.#add(new IcosahedronGeometry(0.5, 1), SHOTS * 7, flat({ color: 0xe9e4f2, opacity: 0.5 }));

  constructor() {
    const { skin, clothes } = bloc();
    this.#friends = this.#add(skin, FRIENDS, modelPaint(), true);
    this.#clothes = this.#add(clothes, FRIENDS);
    const signs = paintSigns();
    const cut = (shape: BufferGeometry, cell: number): InstancedMesh => {
      const uv = shape.getAttribute("uv");
      for (let corner = 0; corner < uv.count; corner++) {
        const down = DOWN - 1 - Math.floor(cell / ACROSS);
        uv.setXY(corner, (uv.getX(corner) + (cell % ACROSS)) / ACROSS, (uv.getY(corner) + down) / DOWN);
      }
      return this.#add(shape, FRIENDS, signs);
    };
    const cards = SIGNS.map((_, i) => cut(new PlaneGeometry(0.7, 0.7).rotateX(LEAN).translate(0.1, 1.08, -0.34), i));
    const pole = this.#add(held((model) => model), FRIENDS);
    const flags = FLAGS.map((_, i) => cut(new PlaneGeometry(0.96, 0.66).rotateX(LEAN).translate(0.48, 1.08, 0.03), SIGNS.length + i));
    // Flags come up more often than any one sign.
    const [flag, pride, shade] = [mexico(), trans(), umbrella()].map((shape) => this.#add(shape, FRIENDS)) as [InstancedMesh, InstancedMesh, InstancedMesh];
    const [black, arrows] = flags.map((cloth) => [pole, cloth]) as [InstancedMesh[], InstancedMesh[]];
    // In this order, one for every seventh friend: a handful, not a forest.
    this.#umbrella = shade;
    this.#held = [[flag], [pride], black, [cards[0] as InstancedMesh], arrows, [flag], [cards[1] as InstancedMesh], [pride], [shade], [cards[2] as InstancedMesh], [flag], [cards[3] as InstancedMesh], [cards[4] as InstancedMesh], [cards[5] as InstancedMesh]];
    const [plain, armed] = [this.#add(officer(false, 0x2b3a6e), POLICE), this.#add(officer(true, 0x2b3a6e), POLICE)];
    this.#police = {
      shield: plain,
      officer: plain,
      gunner: armed,
      arrest: plain,
      car: this.#add(MOVER_MODELS.cruiser(), 8),
    };
  }

  #add(shape: BufferGeometry, count: number, paint: Material = modelPaint(), tinted = false): InstancedMesh {
    const mesh = instances(shape, count, paint, tinted);
    this.#meshes.push(mesh);
    this.group.add(mesh);
    return mesh;
  }

  /** Red and blue light on the ground, taking turns. Also for cars that only stand there. Call after `begin`. */
  flash(x: number, row: number, time: number): void {
    for (const side of [-1, 1]) {
      const index = this.#glows.count;
      if (Math.sin(time * 9 + row) * side < 0 || index >= 48) continue;
      put(this.#glows, x + side * 0.6, 0.04, -row);
      this.#glows.setColorAt(index, side < 0 ? RED : BLUE);
    }
  }

  begin(): void {
    for (const mesh of this.#meshes) mesh.count = 0;
  }

  update(street: Street, player: Spot | null, time: number, from: number, to: number): void {
    const paint = this.#spot.material as MeshBasicMaterial;
    paint.color.copy(street.covered ? SAFE : SEEN).lerp(RED, street.grip);
    paint.opacity = street.covered ? 0.45 : 0.95;
    if (player) put(this.#spot, player.x, 0.06, player.z, 0, street.covered ? 1 : 1.08 + Math.sin(time * 7) * 0.06);
    if (player && street.path) {
      const { x, from: first, to: last } = street.path;
      for (let row = first; row <= last; row++) put(this.#path, x, 0.05, -row, 0, 0.75 + 0.25 * Math.sin(time * 10 - row * 1.1));
    }
    street.friends.forEach((friend, i) => {
      if (friend.row < from || friend.row > to) return;
      const index = this.#friends.count;
      // Nobody at a demonstration stands still.
      const bounce = friend.hop ? 0 : Math.abs(Math.sin(time * 5 + friend.look)) * 0.12;
      // Now and then one looks back at those behind it, and at the player.
      const turned = !friend.hop && Math.floor(time / 2.5 + friend.look * 31) % 6 === 0;
      for (const part of [this.#friends, this.#clothes]) {
        const heading = turned ? -Math.PI / 2 : friend.facing;
        put(part, friend.x, 0.02 + friend.height + bounce, -friend.row, heading, FROG_SIZE * (0.84 + friend.look * 0.14));
      }
      this.#friends.setColorAt(index, SKINS[Math.floor(friend.look * 97) % SKINS.length] ?? WHITE);
      if (friend.strain !== null) {
        // It shakes more and more, until it gives in.
        const shake = Math.sin(time * 38 + i * 2) * 0.22 * friend.strain ** 2;
        put(this.#umbrella, friend.x + shake * 0.4, friend.height - 0.25 - friend.strain * 0.15, -friend.row - 0.5 + friend.strain * 0.2, i, 1.12, shake);
        return;
      }
      const carries = i % 7 === 4 ? this.#held[Math.floor(i / 7) % this.#held.length] : null;
      for (const part of carries ?? []) put(part, friend.x + 0.12, friend.height + bounce, -friend.row, 0, 1, Math.sin(time * 3 + i * 1.7) * 0.12);
    });
    for (const body of street.bodies) {
      if (!body.active || body.row < from || body.row > to) continue;
      const { kind, x, row, facing } = body;
      const step = kind === "car" ? 0 : Math.abs(Math.sin(time * 9 + x * 5)) * (kind === "arrest" ? 0.1 : 0.03);
      put(this.#police[kind], x, step, -row, facing);
      if (kind === "shield") put(this.#shields, x + Math.cos(facing) * 0.56, 0.56 + step, -row - Math.sin(facing) * 0.56, facing);
      if (kind === "car") this.flash(x, row, time);
    }
    for (const shot of street.shots) if (shot.active) this.#shot(shot, time);
  }

  #shot(shot: Street["shots"][number], time: number): void {
    const heading = Math.atan2(shot.toRow - shot.fromRow, shot.toX - shot.fromX);
    if (shot.kind === "round") {
      if (shot.t < AIM) {
        // It swells in the muzzle first, so there is time to see who fires, and where.
        const out = 0.55;
        put(this.#rounds, shot.fromX + Math.cos(heading) * out, 0.6, -shot.fromRow - Math.sin(heading) * out, heading, 0.4 + (shot.t / AIM) * 1.1);
      } else put(this.#rounds, shot.x, 0.5, -shot.row, heading);
      return;
    }
    const t = shot.t / FLIGHT;
    if (t < 1) {
      put(this.#cans, shot.x, 0.6 + 4 * t * (1 - t) * 3.2, -shot.row, time * 9, 1, time * 14);
      return;
    }
    const age = (shot.t - FLIGHT) / SMOKE;
    for (let i = 0; i < 7; i++) {
      const [angle, out] = [i * 2.4, (0.2 + age * 0.75) * (i ? 1 : 0)];
      put(this.#smoke, shot.toX + Math.cos(angle) * out, 0.25 + age * 0.6, -shot.toRow + Math.sin(angle) * out, i, Math.max(0.01, (0.5 + age) * (1 - age)));
    }
  }

  finish(): void {
    for (const mesh of this.#meshes) show(mesh);
  }
}
