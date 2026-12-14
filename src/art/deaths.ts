import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  type InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MOVERS } from "../core/movers.ts";
import { moverX, type World } from "../core/world.ts";
import { BITES, THUD } from "../core/timing.ts";
import { instances, modelPaint, show } from "./instances.ts";
import { FROG_SIZE, jaw } from "./models.ts";
import { canvas } from "./brush.ts";
import { texture } from "./paint.ts";
import { Random } from "./random.ts";

const BLOOD = new Color(0xc01025);
const FLESH = new Color(0xe8384a);
const SLIME = new Color(0xb6ff2e);
const FOAM = new Color(0xeaf6f4);
const STEAM = new Color(0xd9f7a0);
const DUST = new Color(0xb59a86);
const WHITE = new Color(0xffffff);
const TOXIC = new Color(0x9dff3a);
const BLACK = new Color(0x000000);
const STAR = new Color(0xffe04a);

const BITS = 44;
const SMEARS = 8;
/** Seconds a smear stays fresh, and until it has dried up and gone. */
const FRESH = 3;
const GONE = 12;
const DRIED = new Color(0x6b4a3a);
const GRAVITY = 15;
/** How far a car drags the frog, in columns. */
const DRAG = 1.9;

const { clamp, smoothstep } = MathUtils;
const matrix = new Matrix4();
const UP = new Vector3(0, 1, 0);

/** The frog's own shape cut into pieces, each around its own middle and with something red inside. */
function dice(frog: BufferGeometry): { shape: BufferGeometry; from: Vector3 }[] {
  const at = frog.getAttribute("position");
  const color = frog.getAttribute("color");
  const pieces = Array.from({ length: 6 }, () => ({ position: [] as number[], color: [] as number[] }));
  for (let i = 0; i < at.count; i += 3) {
    const x = (at.getX(i) + at.getX(i + 1) + at.getX(i + 2)) / 3;
    const z = (at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2)) / 3;
    const piece = pieces[(x < -0.1 ? 0 : x < 0.2 ? 1 : 2) * 2 + (z < 0 ? 0 : 1)];
    for (let j = i; j < i + 3; j++) {
      piece?.position.push(at.getX(j), at.getY(j), at.getZ(j));
      piece?.color.push(color.getX(j), color.getY(j), color.getZ(j));
    }
  }
  return pieces.map((piece) => {
    const skin = new BufferGeometry();
    skin.setAttribute("position", new Float32BufferAttribute(piece.position, 3));
    skin.setAttribute("color", new Float32BufferAttribute(piece.color, 3));
    skin.computeVertexNormals();
    skin.computeBoundingBox();
    const from = (skin.boundingBox as NonNullable<typeof skin.boundingBox>).getCenter(new Vector3());
    skin.translate(-from.x, -from.y, -from.z);
    const meat = new IcosahedronGeometry(0.15, 0);
    meat.deleteAttribute("uv");
    const red = Array.from({ length: meat.getAttribute("position").count }, () => FLESH.toArray()).flat();
    meat.setAttribute("color", new Float32BufferAttribute(red, 3));
    return { shape: mergeGeometries([skin, meat]), from };
  });
}

/** A smear that starts at the left with a splat and runs out to the right, with tire tread in it. */
function paintSmear(): MeshBasicMaterial {
  const g = canvas(512, 192);
  const random = new Random(21);
  const reds = ["#c40f28", "#e01c38", "#a30c20", "#f02a48"];
  for (let i = 0; i < 170; i++) {
    const y = 96 + (random.next() + random.next() - 1) * 62;
    const length = random.between(160, 430) * (1 - Math.abs(y - 96) / 150);
    const run = g.createLinearGradient(70, 0, 70 + length, 0);
    run.addColorStop(0, random.pick(reds));
    run.addColorStop(0.65, random.pick(reds));
    run.addColorStop(1, "rgb(190 14 38 / 0%)");
    g.fillStyle = run;
    g.fillRect(70, y, length, random.between(2, 9));
  }
  for (const y of [66, 126]) {
    for (let x = 80; x < 440; x += 13) {
      g.fillStyle = `rgb(50 4 12 / ${70 - (x / 440) * 60}%)`;
      g.fillRect(x, y - 13, 6, 26);
    }
  }
  for (let i = 0; i < 70; i++) {
    const angle = random.between(0, Math.PI * 2);
    const away = random.between(0, 66) * random.next() ** 0.4;
    g.fillStyle = random.pick(reds);
    g.beginPath();
    g.arc(76 + Math.cos(angle) * away, 96 + Math.sin(angle) * away, random.between(3, 24) * (1 - away / 90), 0, 7);
    g.fill();
  }
  return new MeshBasicMaterial({ map: texture(g.canvas), transparent: true, depthWrite: false });
}

/** Lets the frog dissolve: `melt` goes from 0, untouched, to 1, gone. */
function meltable(material: MeshLambertMaterial): { value: number } {
  const melt = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMelt = melt;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLocal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLocal = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uMelt;\nvarying vec3 vLocal;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (uMelt > 0.0) {
          vec3 cell = floor(vLocal * 22.0);
          float n = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          // Holes eat their way down from the top.
          n = n * 0.6 + 0.4 * (1.0 - clamp(vLocal.y / 0.6, 0.0, 1.0));
          if (n < uMelt) discard;
          totalEmissiveRadiance += vec3(0.6, 1.0, 0.1) * smoothstep(0.22, 0.0, n - uMelt);
        }`,
      );
  };
  return melt;
}

interface Smear {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  born: number;
}

/** Draws how the frog dies. Everything is a function of the time since, so it looks the same at any frame rate. */
export class Deaths {
  readonly group = new Group();
  /** How far the camera is knocked about, in columns. */
  shake = 0;
  readonly #frog: Mesh<BufferGeometry, MeshLambertMaterial>;
  readonly #melt: { value: number };
  readonly #pieces: { mesh: Mesh; from: Vector3 }[];
  readonly #bits: InstancedMesh;
  readonly #eyes = new Group();
  readonly #jaw: Mesh;
  readonly #net = new Mesh(new IcosahedronGeometry(1, 2), new MeshBasicMaterial({ color: 0xf4f1ea, wireframe: true }));
  readonly #smears: Smear[];
  #death = 0;
  #random = new Random(0);

  constructor(frog: Mesh<BufferGeometry, MeshLambertMaterial>) {
    this.#frog = frog;
    this.#melt = meltable(frog.material);
    const meat = modelPaint({ side: DoubleSide });
    this.#pieces = dice(frog.geometry).map(({ shape, from }) => ({ mesh: new Mesh(shape, meat), from }));
    this.#bits = instances(new IcosahedronGeometry(0.5, 0), BITS, new MeshLambertMaterial({ flatShading: true }), true);
    for (const side of [-1, 1]) {
      const white = new Mesh(new IcosahedronGeometry(0.13, 1), new MeshLambertMaterial({ color: 0xffffff }));
      const pupil = new Mesh(new IcosahedronGeometry(0.06, 1), new MeshLambertMaterial({ color: 0x101014 }));
      white.position.set(side * 0.17, 0, 0);
      pupil.position.set(0, 0.09, 0.05);
      white.add(pupil);
      this.#eyes.add(white);
    }
    this.#jaw = new Mesh(jaw(), meat);
    const smear = paintSmear();
    const plane = new PlaneGeometry(1, 0.95).rotateX(-Math.PI / 2).translate(0.36, 0, 0);
    this.#smears = Array.from({ length: SMEARS }, () => ({ mesh: new Mesh(plane, smear.clone()), born: 0 }));
    for (const { mesh } of this.#smears) mesh.visible = false;
    this.group.add(...this.#pieces.map(({ mesh }) => mesh), this.#bits, this.#eyes, this.#jaw, this.#net, ...this.#smears.map(({ mesh }) => mesh));
    this.#hide();
  }

  #hide(): void {
    for (const { mesh } of this.#pieces) mesh.visible = false;
    show(this.#bits, 0);
    this.#eyes.visible = this.#jaw.visible = this.#net.visible = false;
    this.#frog.rotation.z = 0;
    this.#melt.value = 0;
    this.shake = 0;
    this.#frog.material.color.copy(WHITE);
  }

  /** `t` is the seconds since death. The frog arrives as it looked alive, and leaves as it looks now. */
  update(world: World, time: number, t: number): void {
    this.#hide();
    this.#dry(time);
    if (world.alive || !world.killer) return;
    this.#random = new Random(world.deaths);
    const { position } = this.#frog;
    const lane = world.lane(Math.round(world.frog.row));
    const direction = Math.sign(lane.speed) || 1;
    const fresh = this.#death !== world.deaths;
    this.#death = world.deaths;
    if (fresh && world.avenue) this.#smear(position.x, position.z, 1, time, ((Math.sign(world.avenue.cars.find(({ column }) => column === Math.round(world.frog.x))?.speed ?? 1) || 1) * Math.PI) / 2);
    if (lane.kind === "road" || lane.kind === "rail") {
      position.z = -lane.row;
      if (fresh) this.#smear(position.x, position.z, direction, time);
    }
    switch (world.killer) {
      case "sedan":
      case "pickup":
      case "cruiser":
        if (world.avenue) this.#runOver(t, world.avenue.cars.find(({ column }) => column === Math.round(world.frog.x))?.speed ?? 1, true);
        else this.#runOver(t, direction);
        break;
      case "train":
        this.#diced(t, direction);
        break;
      case "gator":
        this.#eaten(t, direction, moverX(lane, world.killerIndex, time), -lane.row);
        break;
      case "arrest":
        this.#netted(t);
        break;
      case "round":
        this.#knockedOut(t);
        break;
      case "chasm":
        this.#fall(t);
        break;
      default:
        this.#dissolve(t);
    }
    show(this.#bits);
  }

  #dry(time: number): void {
    for (const { mesh, born } of this.#smears) {
      const age = clamp((time - born - FRESH) / (GONE - FRESH), 0, 1);
      mesh.visible &&= age < 1;
      mesh.material.opacity = 1 - age;
      mesh.material.color.copy(WHITE).lerp(DRIED, Math.min(1, age * 1.6));
    }
  }

  #smear(x: number, z: number, direction: number, time: number, turn = direction > 0 ? 0 : Math.PI): void {
    const smear = this.#smears[this.#death % SMEARS] as Smear;
    const { mesh } = smear;
    smear.born = time;
    mesh.material.opacity = 1;
    mesh.material.color.copy(WHITE);
    mesh.position.set(x, 0.024 + (this.#death % SMEARS) * 0.0004, z);
    mesh.rotation.y = turn;
    mesh.scale.set(0.01, 1, 1);
    mesh.visible = true;
  }

  #stretchSmear(share: number, length: number): void {
    (this.#smears[this.#death % SMEARS] as Smear).mesh.scale.x = Math.max(0.5, share * length);
  }

  #bit(color: Color, x: number, y: number, z: number, size: number, flat = 1): void {
    if (size <= 0.001 || this.#bits.count >= BITS) return;
    const index = this.#bits.count++;
    this.#bits.setMatrixAt(index, matrix.makeScale(size, size * flat, size).setPosition(x, y, z));
    this.#bits.setColorAt(index, color);
  }

  /** Drops thrown up at `start`, which stay where they land. */
  #spray(t: number, start: number, count: number, color: Color, x: number, z: number, push: number, up: number): void {
    const random = this.#random;
    for (let i = 0; i < count; i++) {
      const [vx, vy, vz] = [push * random.between(0.2, 1.3) + random.between(-1.4, 1.4), random.between(0.4, 1) * up, random.between(-1.8, 1.8)];
      const size = random.between(0.06, 0.19);
      if (t < start) continue;
      const flight = Math.min(t - start, (2 * vy) / GRAVITY);
      const landed = t - start > flight;
      const y = Math.max(0.03, vy * flight - (GRAVITY / 2) * flight * flight);
      this.#bit(color, clamp(x + vx * flight, -3.9, 3.9), y, z + vz * flight, landed ? size * 1.5 : size, landed ? 0.2 : 1);
    }
  }

  /** Flat as a pancake, and dragged along by the wheels. */
  #runOver(t: number, speed: number, up = false): void {
    const direction = Math.sign(speed);
    const { position, scale, material } = this.#frog;
    const along = 1 - (1 - clamp(t / 0.4, 0, 1)) ** 3;
    const from = position.x;
    if (up) position.z -= direction * DRAG * along;
    else position.x = clamp(from + direction * DRAG * along, -3.6, 3.6);
    position.y = 0.035;
    scale.set(1.2, 0.07, 1.05);
    material.color.copy(WHITE).lerp(FLESH, 0.45 * along);
    this.#stretchSmear(along, (up ? DRAG * along : Math.abs(position.x - from)) / 0.72 + 0.5);
    this.#spray(t, 0, 26, BLOOD, from, position.z, up ? 0 : direction * 2.6, 4.4);
    this.shake = 0.16 * Math.exp(-t * 11) * Math.sin(t * 90);
  }

  #diced(t: number, direction: number): void {
    const random = this.#random;
    const { position, rotation } = this.#frog;
    this.#frog.visible = false;
    this.#pieces.forEach(({ mesh, from }, i) => {
      const start = from.clone().applyAxisAngle(UP, rotation.y).add(position);
      // Two by two: some over the train, some ahead of it, some off to the side.
      const [vx, vy, vz] = [direction * random.between(0.6, 3.4), random.between(5.6, 8.2), (i % 2 ? 1 : -1) * random.between(0.5, 2)];
      const flight = Math.min(t, (2 * vy) / GRAVITY);
      const bounce = clamp((t - flight) / 0.3, 0, 1);
      mesh.visible = true;
      mesh.position.set(
        clamp(start.x + vx * (flight + bounce * 0.12), -3.7, 3.7),
        Math.max(0.12, start.y + vy * flight - (GRAVITY / 2) * flight * flight) + Math.sin(bounce * Math.PI) * 0.3,
        start.z + vz * (flight + bounce * 0.12),
      );
      const spin = flight * random.between(6, 13) + bounce;
      mesh.rotation.set(spin, spin * 0.7 + rotation.y, spin * 0.4);
      mesh.scale.setScalar(1.05);
    });
    this.#stretchSmear(clamp(t / 0.25, 0, 1), 2.6);
    this.#spray(t, 0, 30, BLOOD, position.x, position.z, direction * 3, 7);
    this.shake = 0.3 * Math.exp(-t * 5) * Math.sin(t * 75);
  }

  /** Dragged into the mouth, bitten in half, then swallowed. */
  #eaten(t: number, direction: number, gatorX: number, z: number): void {
    const { position, scale } = this.#frog;
    const hinge = gatorX + direction * (MOVERS.gator / 2 - 0.62);
    const mouth = hinge + direction * 0.42;
    const pull = smoothstep(t, 0, BITES[0]);
    position.set(MathUtils.lerp(position.x, mouth, pull), 0.1 + Math.sin(pull * Math.PI) * 0.5, MathUtils.lerp(position.z, z, pull));
    const [first, second, third] = BITES;
    const left = t < first ? 1 : t < second ? 0.72 : t < third ? 0.42 : 0;
    this.#frog.visible = left > 0;
    // Still kicking.
    scale.setScalar(FROG_SIZE * left);
    if (t > first) this.#frog.rotation.y += Math.sin(t * 48) * 0.5;

    let open = 0;
    let previous = 0;
    for (const bite of BITES) {
      if (t >= previous && t < bite) open = Math.sin(((t - previous) / (bite - previous)) ** 0.6 * Math.PI * 0.62) * 1.25;
      previous = bite;
    }
    this.#jaw.visible = true;
    this.#jaw.position.set(hinge, 0.2, z);
    this.#jaw.rotation.set(0, direction > 0 ? 0 : Math.PI, open, "YXZ");
    this.#jaw.scale.setScalar(1.35);

    this.#spray(t, first, 13, BLOOD, mouth, z, 0, 3);
    this.#spray(t, second, 11, BLOOD, mouth, z, 0, 3.4);
    this.#spray(t, third, 8, FOAM, mouth, z, 0, 2.4);
    // A satisfied burp.
    for (let i = 0; i < 4; i++) {
      const age = clamp((t - 1 - i * 0.08) / 0.4, 0, 1);
      if (age > 0) this.#bit(TOXIC, mouth + direction * (0.2 + age * 0.5), 0.2 + age * 0.9, z + (i - 1.5) * 0.12, 0.2 * Math.sin(age * Math.PI));
    }
  }

  /** Melts from the top down, until only the eyes are left, and then not even those. */
  #dissolve(t: number): void {
    const random = this.#random;
    const { position, scale, material } = this.#frog;
    const share = clamp(t / 1.05, 0, 1);
    const wobble = Math.sin(t * 26) * 0.07 * (1 - share);
    scale.set(FROG_SIZE + share * 0.5 + wobble, Math.max(0.1, FROG_SIZE - share * 0.75), FROG_SIZE + share * 0.5 - wobble);
    position.y = 0.06 - share * 0.05;
    material.color.copy(WHITE).lerp(TOXIC, Math.min(1, share * 2));
    this.#melt.value = Math.max(0.001, share * 1.02);
    this.#frog.visible = share < 1;

    const sink = clamp((t - 1.1) / 0.3, 0, 1);
    this.#eyes.visible = t > 0.25 && sink < 1;
    this.#eyes.position.set(position.x, 0.42 - share * 0.26 + Math.sin(t * 8) * 0.03 - sink * 0.3, position.z - 0.15);
    this.#eyes.rotation.y = Math.sin(t * 9) * 0.35;
    this.#eyes.scale.setScalar((1 + share * 0.35) * (1 - sink));

    for (let i = 0; i < 26; i++) {
      const start = random.between(0, 1.1);
      const [dx, dz, size] = [random.between(-0.6, 0.6), random.between(-0.42, 0.42), random.between(0.1, 0.3)];
      const age = (t - start) / 0.38;
      if (age > 0 && age < 1) this.#bit(i % 3 ? SLIME : FLESH, position.x + dx, 0.05 + age * 0.12, position.z + dz, size * Math.sin(age * Math.PI));
    }
    for (let i = 0; i < 12; i++) {
      const start = random.between(0.1, 0.9);
      const [dx, sway] = [random.between(-0.35, 0.35), random.between(-0.5, 0.5)];
      const age = (t - start) / 0.6;
      if (age > 0 && age < 1) this.#bit(STEAM, position.x + dx + sway * age, 0.3 + age * 1.6, position.z, 0.24 * Math.sin(age * Math.PI));
    }
  }

  /** A net comes down, as in the opening. It struggles, but stays in one piece. */
  #netted(t: number): void {
    const { position, rotation, scale } = this.#frog;
    const down = clamp(t / 0.22, 0, 1);
    const fight = t > 0.22 ? Math.exp(-(t - 0.22) * 1.6) : 0;
    rotation.z = Math.sin(t * 31) * 0.25 * fight;
    rotation.y += Math.sin(t * 23) * 0.12 * fight;
    scale.set(FROG_SIZE, FROG_SIZE * (1 - 0.2 * down), FROG_SIZE);
    this.#net.visible = true;
    this.#net.position.set(position.x, 0.12 + (1 - down) * 2.4, position.z);
    this.#net.rotation.y = t < 0.22 ? t * 6 : 1.3 + Math.sin(t * 27) * 0.08 * fight;
    this.#net.scale.set(0.72, 0.72, 0.72).multiplyScalar(1 + (1 - down) * 0.5);
  }

  /** Knocked flat by a foam round, seeing stars. */
  #knockedOut(t: number): void {
    const { position, rotation, scale } = this.#frog;
    const slide = 1 - Math.exp(-t * 7);
    position.z += slide * 0.9;
    position.y = 0.06 + Math.max(0, Math.sin(Math.min(1, t * 3) * Math.PI)) * 0.5;
    rotation.y += slide * Math.PI * 2.4;
    const flat = clamp((t - 0.3) / 0.12, 0, 1);
    scale.set(FROG_SIZE * (1 + flat * 0.25), FROG_SIZE * (1 - flat * 0.55), FROG_SIZE * (1 + flat * 0.25));
    this.shake = Math.sin(t * 70) * 0.06 * Math.exp(-t * 9);
    for (let i = 0; i < 5; i++) {
      const angle = t * 5 + (i / 5) * Math.PI * 2;
      this.#bit(STAR, position.x + Math.cos(angle) * 0.55, 0.85, position.z + Math.sin(angle) * 0.4, 0.17 * flat);
    }
  }

  /** Seen from above, falling is getting smaller and darker. */
  #fall(t: number): void {
    const { position, scale, rotation, material } = this.#frog;
    const depth = 1 / (1 + (t * 3.4) ** 2 * 0.7);
    const size = t > THUD ? 0 : FROG_SIZE * depth;
    this.#frog.visible = size > 0;
    // Arms and legs out.
    const flail = Math.sin(t * 34) * 0.12;
    scale.set(size * (1.1 + flail), size, size * (1.1 - flail));
    position.y = 0.06;
    rotation.y += t * t * 5;
    material.color.copy(WHITE).lerp(BLACK, clamp(t / 1.3, 0, 0.85));
    const puff = clamp((t - THUD) / 0.3, 0, 1);
    if (puff > 0 && puff < 1) {
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        this.#bit(DUST, position.x + Math.cos(angle) * puff * 0.16, 0.06, position.z + Math.sin(angle) * puff * 0.16, 0.09 * (1 - puff), 0.4);
      }
    }
  }
}
