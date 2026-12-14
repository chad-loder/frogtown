import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  type Texture,
  TorusGeometry,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Placed, SLOPE } from "../core/graffiti.ts";
import { ROWS } from "../core/world.ts";
import type { Level } from "../levels/schema.ts";
import { FLOOR_ROWS } from "./ground.ts";
import { noiseTexture, texture } from "./paint.ts";
import type { Pictures } from "./pictures.ts";
import { DETAIL } from "./stickers.ts";
import { PANEL_ROWS, PANELS } from "./walls.ts";

/** The channel in cross-section: flat from the middle to FOOT, then sloping up to the bank at RIM. */
export const FOOT = 4;
export const RIM = 7.2;
export const BANK = 2.4;

interface Palette {
  sun: Color;
  shade: Color;
  haze: Color;
  bank: Color;
  /** The river where it is deep, and where it catches the light. */
  deep: Color;
  shallow: Color;
}

/** The sun is on the right: it lights the left wall and leaves the right one in shade. */
export const PALETTES: Record<Level["light"], Palette> = {
  /** An hour before sunset, over green water. */
  golden: {
    sun: new Color(0xffdfa6).multiplyScalar(1.5),
    shade: new Color(0x8a94c4),
    haze: new Color(0xffc488),
    bank: new Color(0x96915c),
    deep: new Color().setRGB(0.012, 0.07, 0.06),
    shallow: new Color().setRGB(0.07, 0.27, 0.17),
  },
  sunset: {
    sun: new Color(0xffc08a).multiplyScalar(1.45),
    shade: new Color(0x8a78c8),
    haze: new Color(0xff8a7a),
    bank: new Color(0xb98563),
    deep: new Color().setRGB(0.01, 0.1, 0.2),
    shallow: new Color().setRGB(0.03, 0.36, 0.46),
  },
  /** The last light, between sunset and night. */
  dusk: {
    sun: new Color(0xffa9a0).multiplyScalar(1.35),
    shade: new Color(0x8f86dc),
    haze: new Color(0xa65a96),
    bank: new Color(0x6b5f6e),
    deep: new Color().setRGB(0.01, 0.1, 0.2),
    shallow: new Color().setRGB(0.03, 0.36, 0.46),
  },
  /** Night downtown: pink signs on one side, cold street light on the other. */
  neon: {
    sun: new Color(0xff9ccb).multiplyScalar(1.25),
    shade: new Color(0x7b8cf0),
    haze: new Color(0x3a1d66),
    bank: new Color(0x4a3a66),
    deep: new Color().setRGB(0.01, 0.1, 0.2),
    shallow: new Color().setRGB(0.03, 0.36, 0.46),
  },
};

const BRIDGE_HEIGHT = 5;
const FLOOR_TILES = 4;
const PANELS_SHOWN = 5;

const uniforms = {
  uTime: { value: 0 },
  /** Where the two nearest bridges are along z, and half of how deep they are. */
  uBridges: { value: new Vector4(1e6, 1e6, 1, 1) },
  uSun: { value: new Color() },
  uShade: { value: new Color() },
  uHaze: { value: new Color() },
  uDeep: { value: new Color() },
  uShallow: { value: new Color() },
  uFog: { value: new Vector2(1, 2) },
  uNoise: { value: null as Texture | null },
  /** Where the frog is, and whether it is swimming. */
  uFrog: { value: new Vector3(0, 0, 0) },
};

const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  varying float vDepth;
  #ifdef FLOWS
    // Current, shore on the near side, shore on the far side, and whether it is toxic.
    attribute vec4 flow;
    varying vec4 vFlow;
  #endif
  #ifdef INKED
    // Color and strength. A negative color means the sticker has its own.
    attribute vec4 ink;
    varying vec4 vInk;
  #endif
  void main() {
    vec4 world = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      world = instanceMatrix * world;
    #endif
    #ifdef FLOWS
      vFlow = flow;
    #endif
    #ifdef INKED
      vInk = ink;
    #endif
    world = modelMatrix * world;
    vWorld = world.xyz;
    vUv = uv;
    vec4 view = viewMatrix * world;
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`;

const COMMON = /* glsl */ `
  uniform float uTime;
  uniform vec4 uBridges;
  uniform vec3 uSun;
  uniform vec3 uShade;
  uniform vec3 uHaze;
  uniform vec2 uFog;
  uniform sampler2D uNoise;
  varying vec3 vWorld;
  varying vec2 vUv;
  varying float vDepth;

  // 0 under a bridge, 1 in the open.
  float openSky() {
    vec2 away = abs(vec2(vWorld.z) - uBridges.xy) - uBridges.zw;
    return smoothstep(-0.1, 0.4, min(away.x, away.y));
  }
  // The sunset as still water would mirror it: gold on the left, pink, then violet.
  vec3 sunset(float x) {
    float t = clamp(x / 8.0 + 0.5, 0.0, 1.0);
    vec3 gold = vec3(1.0, 0.5, 0.16);
    vec3 pink = vec3(1.0, 0.2, 0.42);
    vec3 violet = vec3(0.38, 0.16, 0.75);
    return t < 0.5 ? mix(gold, pink, t * 2.0) : mix(pink, violet, t * 2.0 - 1.0);
  }
  void finish(vec3 color) {
    float far = clamp((vDepth - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
    gl_FragColor = vec4(mix(color, uHaze, far * 0.7), 1.0);
    #include <colorspace_fragment>
  }
`;

const WALL = /* glsl */ `
  uniform sampler2D map;
  void main() {
    vec3 light = vWorld.x < 0.0 ? uSun : uShade;
    light = mix(uShade * 0.5, light, openSky());
    finish(texture2D(map, vUv).rgb * light);
  }
`;

/** Graffiti lies on the wall and is lit like it. */
const GRAFFITI = /* glsl */ `
  uniform sampler2D map;
  varying vec4 vInk;
  void main() {
    vec4 paint = texture2D(map, vUv);
    // Worn away in patches that belong to the wall, so no two copies look alike.
    float worn = texture2D(uNoise, vec2(vWorld.z * 0.21, vWorld.y * 0.5)).r * 0.6 + texture2D(uNoise, vec2(vWorld.z, vWorld.y * 1.6) * 0.83).r * 0.4;
    float alpha = paint.a * vInk.a * smoothstep(0.2, 0.42, worn);
    if (alpha < 0.01) discard;
    vec3 color = vInk.r < 0.0 ? paint.rgb : vInk.rgb;
    // The joints between the slabs, and the dirt at the foot.
    color *= 1.0 - 0.45 * smoothstep(0.03, 0.015, abs(fract(vWorld.z * 0.5 + 0.5) - 0.5) * 2.0);
    color *= mix(0.6, 1.0, smoothstep(0.0, 0.5, vWorld.y));
    vec3 light = vWorld.x < 0.0 ? uSun : uShade;
    finish(color * mix(uShade * 0.5, light, openSky()));
    gl_FragColor.a = alpha;
  }
`;

const FLOOR = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 uShallow;
  void main() {
    vec2 p = vWorld.xz;
    float cloud = texture2D(uNoise, p * vec2(0.09, 0.05)).r;
    float open = openSky();
    float sunny = smoothstep(2.6, 0.9, p.x + (cloud - 0.5) * 0.5) * open;
    vec3 light = mix(uShade * mix(0.5, 1.0, open), uSun, sunny);
    vec3 color = texture2D(map, vUv).rgb * light;

    // The stream that always runs down the middle: dark wet concrete with long streaks of sky in it.
    float bend = p.x + sin(p.y * 0.21) * 0.45;
    #ifdef WILD
      // Islands only have puddles.
      float wet = smoothstep(0.6, 0.68, texture2D(uNoise, p * vec2(0.11, 0.17)).r) * 0.8;
    #else
      float wet = smoothstep(1.35, 0.75, abs(bend) + (cloud - 0.5) * 1.5);
    #endif
    float streak = texture2D(uNoise, vec2(p.x * 0.42, p.y * 0.035 + uTime * 0.045)).r;
    float ripple = texture2D(uNoise, vec2(p.x * 0.3, p.y * 0.16 + uTime * 0.16)).r;
    #ifdef WILD
      vec3 sky = uShallow * 1.6;
    #else
      vec3 sky = sunset(p.x);
    #endif
    vec3 water = color * 0.36 + sky * (0.1 + 0.85 * smoothstep(0.5, 0.78, streak * 0.65 + ripple * 0.35)) * mix(0.25, 1.0, open);
    color = mix(color, water, wet * 0.9);
    #ifndef WILD
      color += vec3(1.0, 0.85, 0.7) * wet * open * smoothstep(0.74, 0.82, ripple * 0.6 + streak * 0.4) * 0.8;
    #endif
    finish(color);
  }
`;

const WATER = /* glsl */ `
  varying vec4 vFlow;
  uniform vec3 uFrog;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  void main() {
    bool toxic = vFlow.w > 0.5;
    // The river runs toward the player, across all its rows alike, so they read as one body of water.
    vec2 p = vec2(vWorld.x - vFlow.x * uTime, vWorld.z - (toxic ? 0.0 : uTime * 0.7));
    float swell = texture2D(uNoise, p * vec2(0.055, 0.2)).r;
    float chop = texture2D(uNoise, p * vec2(0.13, 0.42) + vec2(0.0, uTime * 0.02)).r;
    float wave = swell * 0.55 + chop * 0.45;
    float open = mix(0.3, 1.0, openSky());
    vec3 color;
    if (toxic) {
      // Dark scum, split by glowing cracks that crawl and throb.
      float crawl = texture2D(uNoise, p * vec2(0.17, 0.3) + vec2(uTime * 0.018, uTime * -0.03)).r;
      float split = abs(chop * 0.55 + crawl * 0.45 - 0.5);
      float throb = 0.8 + 0.2 * sin(uTime * 2.2 + swell * 14.0);
      color = mix(vec3(0.012, 0.045, 0.012), vec3(0.07, 0.17, 0.015), smoothstep(0.3, 0.7, wave));
      color += vec3(0.3, 0.46, 0.0) * smoothstep(0.1, 0.0, split) * throb;
      color += vec3(0.75, 0.8, 0.05) * smoothstep(0.022, 0.0, split) * throb;
      // Rings left by small bubbles.
      vec2 cell = vWorld.xz * 1.6 + vec2(0.0, 0.3);
      vec2 id = floor(cell);
      float seed = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
      float age = fract(uTime * 0.5 + seed * 7.0);
      float reach = length(fract(cell) - 0.3 - 0.4 * vec2(seed, fract(seed * 9.0)));
      color += vec3(0.4, 0.55, 0.05) * smoothstep(0.05, 0.0, abs(reach - age * 0.24)) * (1.0 - age) * step(0.45, seed);
    } else {
      color = mix(uDeep, uShallow, wave);
      color = mix(color, sunset(vWorld.x), smoothstep(0.5, 0.74, wave) * 0.6 * open);
      color += vec3(1.0, 0.9, 0.75) * smoothstep(0.69, 0.75, wave) * open;
      // Rings around the swimming frog.
      float reach = distance(vWorld.xz, uFrog.xy);
      color += vec3(0.5, 0.7, 0.7) * uFrog.z * smoothstep(0.55, 1.0, sin(reach * 13.0 - uTime * 7.0)) * smoothstep(1.3, 0.35, reach);
    }
    float edge = min(vUv.y, 1.0 - vUv.y);
    float shore = vUv.y < 0.5 ? vFlow.y : vFlow.z;
    // A wandering shoreline for the river, a fizzing one for the sludge.
    float foam = toxic
      // Fizzing where it eats the concrete.
      ? smoothstep(0.2, 0.06, edge + (texture2D(uNoise, vWorld.xz * 0.9 + vec2(uTime * 0.11, uTime * 0.37)).r - 0.5) * 0.4) * shore
      : smoothstep(0.3, 0.16, edge + (chop - 0.5) * 0.9) * shore;
    #ifdef WILD
      // Silt instead of foam.
      vec3 rim = vec3(0.46, 0.4, 0.26);
    #else
      vec3 rim = vec3(0.95, 0.86, 0.84);
    #endif
    color = mix(color, (toxic ? vec3(0.95, 1.0, 0.35) : rim) * mix(0.5, 1.0, open), foam * 0.75);
    finish(color);
  }
`;

function material(fragment: string, map?: Texture, defines: Record<string, string> = {}): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: map ? { ...uniforms, map: { value: map } } : uniforms,
    vertexShader: VERTEX,
    fragmentShader: `${COMMON}${fragment}`,
    defines,
  });
}

/** One panel of sloped wall. Its lettering reads the right way up for someone standing in the channel. */
function wallShape(side: -1 | 1): BufferGeometry {
  // Text runs up the screen (toward -z) on the left wall and down it on the right.
  const start = (-side * PANEL_ROWS) / 2;
  const shape = new BufferGeometry();
  const corners = [
    [side * FOOT, 0, start],
    [side * FOOT, 0, -start],
    [side * RIM, BANK, -start],
    [side * RIM, BANK, start],
  ];
  shape.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
  shape.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  return shape;
}

type BridgePlan = Level["bridges"][number];

/** How deep each kind of bridge is, in rows. */
const BRIDGE_DEPTH: Record<BridgePlan["look"], number> = { arches: 4.4, truss: 2.4 };

/** White concrete arches that lean outward, as they do on the Sixth Street Viaduct. */
function arches(depth: number): BufferGeometry[] {
  const parts: BufferGeometry[] = [new BoxGeometry(24, 0.7, depth).translate(0, -0.36, 0)];
  for (const z of [-depth / 2, depth / 2]) {
    parts.push(new BoxGeometry(24, 0.5, 0.22).translate(0, 0.25, z));
    for (let x = -10; x <= 10; x += 2.5) parts.push(new BoxGeometry(0.34, 0.75, 0.34).translate(x, 0.37, z));
    const arch = new TorusGeometry(4.3, 0.17, 5, 18, Math.PI).scale(1, 0.55, 1);
    parts.push(arch.rotateX(Math.sign(z) * 0.55).translate(0, 0.2, z));
  }
  return parts;
}

/** The bike bridge at Taylor Yard: a long cage of orange steel, open at the top. */
function truss(depth: number): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const [bay, height] = [2, 1.5];
  for (const z of [-depth / 2, depth / 2]) {
    for (const y of [0, height]) parts.push(new BoxGeometry(24, 0.2, 0.2).translate(0, y, z));
    for (let x = -12; x < 12; x += bay) {
      parts.push(new BoxGeometry(0.15, height, 0.15).translate(x, height / 2, z));
      const lean = Math.atan2(height, bay) * (x < 0 ? 1 : -1);
      parts.push(new BoxGeometry(Math.hypot(bay, height), 0.12, 0.12).rotateZ(lean).translate(x + bay / 2, height / 2, z));
    }
  }
  for (let x = -12; x < 12; x += bay * 2) parts.push(new BoxGeometry(0.13, 0.13, depth).translate(x, height, 0));
  return parts;
}

class Bridge {
  readonly group = new Group();
  readonly row: number;
  readonly depth: number;
  readonly #materials: (MeshLambertMaterial | MeshBasicMaterial)[] = [];
  #opacity = 1;

  /** `sign` is the part of the picture with its name on it. */
  constructor({ row, look }: BridgePlan, deckPaint: Texture, signPaint: Texture, sign: { bottom: number; top: number }) {
    this.row = row;
    const depth = (this.depth = BRIDGE_DEPTH[look]);
    this.group.position.set(0, BRIDGE_HEIGHT, -row);
    const add = (shape: BufferGeometry, paint: MeshLambertMaterial | MeshBasicMaterial, x = 0, y = 0, z = 0): Mesh => {
      const mesh = new Mesh(shape, paint);
      mesh.position.set(x, y, z);
      this.group.add(mesh);
      this.#materials.push(paint);
      return mesh;
    };
    const steel = look === "truss";
    const road = steel ? { color: 0xb9aa9c } : { map: deckPaint };
    add(new PlaneGeometry(24, depth).rotateX(-Math.PI / 2), new MeshLambertMaterial({ ...road, transparent: true }));
    // One shape, so one draw call instead of twenty.
    const frame = mergeGeometries(steel ? truss(depth) : arches(depth));
    add(frame, new MeshLambertMaterial({ color: steel ? 0xf04e1c : 0xc7b49f, transparent: true }));
    const board = new PlaneGeometry(2.9, 0.72);
    const uv = board.getAttribute("uv");
    // The first two corners are the upper ones.
    for (let corner = 0; corner < 4; corner++) uv.setY(corner, corner < 2 ? sign.top : sign.bottom);
    add(board, new MeshBasicMaterial({ map: signPaint, transparent: true }), 1.9, 0.3, depth / 2 + 1.75).rotation.x = -0.95;
  }

  /** Goes see-through while the frog is under it. */
  update(frogRow: number, elapsed: number): void {
    // High up and seen at an angle, it covers more rows than it is deep.
    const target = Math.abs(frogRow - this.row) < this.depth / 2 + 3.6 ? 0.16 : 1;
    this.#opacity += (target - this.#opacity) * Math.min(1, elapsed * 7);
    for (const paint of this.#materials) {
      paint.opacity = this.#opacity;
      paint.depthWrite = this.#opacity > 0.9;
    }
  }
}

const INK = ["#16141c", "#1d2f8f", "#b3122e", "#f4f1ea", "#0c6b58", "#5b1a8c", "#e2541b", "#16141c"].map((ink) => new Color(ink));
/** Keeps graffiti from flickering against the wall it is on. */
const LIFT = 0.02;

/** All graffiti of a level as one shape: uploaded once, and drawn in one go. */
function graffitiShape(placed: readonly Placed[], sheet: { width: number; height: number }): BufferGeometry {
  const [positions, uvs, inks, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  for (const { sticker, side, row, up, size, tilt, ink, strength } of placed) {
    const first = positions.length / 3;
    const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
    const { r, g, b } = INK[Math.floor(ink * INK.length)] as Color;
    for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      const [x, y] = [((a - 0.5) * sticker.width * size) / DETAIL, ((c - 0.5) * sticker.height * size) / DETAIL];
      // Along the wall and up its slope. As on the wall itself, text runs up the screen on the left, down on the right.
      const along = x * cos - y * sin;
      const climb = Math.max(0, Math.min(1, up + (x * sin + y * cos) / SLOPE));
      positions.push(side * (FOOT + (RIM - FOOT) * climb - LIFT * 0.6), BANK * climb + LIFT * 0.8, -row + side * along);
      uvs.push((sticker.x + a * sticker.width) / sheet.width, 1 - (sticker.y + (1 - c) * sticker.height) / sheet.height);
      if (sticker.inked) inks.push(r, g, b, strength);
      else inks.push(-1, -1, -1, strength);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(positions, 3));
  shape.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  shape.setAttribute("ink", new Float32BufferAttribute(inks, 4));
  shape.setIndex(index);
  return shape;
}

/** The concrete river: floor, walls, water, banks and bridges. Everything recycles as the frog moves on. */
export class Channel {
  readonly group = new Group();
  readonly water: InstancedMesh;
  readonly #flow = new InstancedBufferAttribute(new Float32Array(ROWS * 4), 4);
  readonly #floor: Mesh;
  readonly #walls: { mesh: Mesh; side: -1 | 1; slot: number }[] = [];
  readonly #wallPaint: ShaderMaterial[];
  readonly #bridges: Bridge[];
  readonly #banks: Mesh[] = [];

  constructor(level: Level, pictures: Pictures) {
    const palette = PALETTES[level.light];
    const wild: Record<string, string> = level.bed === "wild" ? { WILD: "" } : {};
    uniforms.uSun.value.copy(palette.sun);
    uniforms.uShade.value.copy(palette.shade);
    uniforms.uHaze.value.copy(palette.haze);
    uniforms.uDeep.value.copy(palette.deep);
    uniforms.uShallow.value.copy(palette.shallow);
    const { picture, placed } = pictures.graffiti;
    const spray = material(GRAFFITI, texture(picture), { INKED: "" });
    spray.transparent = true;
    spray.depthWrite = false;
    const graffiti = new Mesh(graffitiShape(placed, picture), spray);
    // Before everything else that is see-through, such as a bridge over it.
    graffiti.renderOrder = -1;
    this.group.add(graffiti);
    // The same for every level.
    uniforms.uNoise.value ??= noiseTexture(pictures.noise);
    const floorPaint = texture(pictures.floor);
    floorPaint.wrapT = RepeatWrapping;
    const floorShape = new PlaneGeometry(FOOT * 2, FLOOR_ROWS * FLOOR_TILES).rotateX(-Math.PI / 2);
    const uv = floorShape.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * FLOOR_TILES);
    this.#floor = new Mesh(floorShape, material(FLOOR, floorPaint, wild));

    this.#wallPaint = pictures.walls.map((wall) => material(WALL, texture(wall)));
    for (const side of [-1, 1] as const) {
      const shape = wallShape(side);
      for (let slot = 0; slot < PANELS_SHOWN; slot++) {
        const mesh = new Mesh(shape, this.#wallPaint[0]);
        this.#walls.push({ mesh, side, slot });
        this.group.add(mesh);
      }
      const bank = new Mesh(new PlaneGeometry(30, 90).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: palette.bank }));
      bank.position.set(side * (RIM + 15), BANK, 0);
      this.#banks.push(bank);
    }

    const strip = new PlaneGeometry(FOOT * 2 + 0.6, 1).rotateX(-Math.PI / 2);
    strip.setAttribute("flow", this.#flow);
    this.water = new InstancedMesh(strip, material(WATER, undefined, { FLOWS: "", ...wild }), ROWS);
    this.water.frustumCulled = false;

    const deck = texture(pictures.deck);
    const sign = texture(pictures.bridgeSigns);
    const count = level.bridges.length;
    this.#bridges = level.bridges.map((plan, i) => new Bridge(plan, deck, sign, { top: 1 - i / count, bottom: 1 - (i + 1) / count }));
    // A bridge has nothing beside it: no walls, and no ground.
    if (level.bed === "bridge") {
      this.group.remove(graffiti, ...this.#walls.map(({ mesh }) => mesh));
      this.#banks.length = 0;
    }
    this.group.add(this.#floor, this.water, ...this.#banks, ...this.#bridges.map((bridge) => bridge.group));
  }

  /** Only some of these are on a wall at any time. */
  get wallPaint(): readonly ShaderMaterial[] {
    return this.#wallPaint;
  }

  setFlow(slot: number, speed: number, nearShore: boolean, farShore: boolean, toxic: boolean): void {
    this.#flow.setXYZW(slot, speed, Number(nearShore), Number(farShore), Number(toxic));
    this.#flow.needsUpdate = true;
  }

  setSwimmer(x: number, z: number, swimming: boolean): void {
    uniforms.uFrog.value.set(x, z, Number(swimming));
  }

  setFog(near: number, far: number): void {
    uniforms.uFog.value.set(near, far);
  }

  update(time: number, cameraRow: number, frogRow: number, elapsed: number): void {
    uniforms.uTime.value = time;
    const tile = Math.floor(cameraRow / FLOOR_ROWS);
    // Covers from one tile behind the frog's to two ahead.
    this.#floor.position.z = -(tile + FLOOR_TILES / 2 - 1) * FLOOR_ROWS;
    for (const bank of this.#banks) bank.position.z = -cameraRow - 8;

    const panel = Math.floor(cameraRow / PANEL_ROWS);
    for (const wall of this.#walls) {
      const index = panel - 1 + wall.slot;
      const picture = (((index * 2 + (wall.side > 0 ? 1 : 0)) % PANELS) + PANELS) % PANELS;
      wall.mesh.material = this.#wallPaint[picture] as ShaderMaterial;
      wall.mesh.position.z = -(index + 0.5) * PANEL_ROWS;
    }

    let [one, two]: [Bridge | null, Bridge | null] = [null, null];
    for (const bridge of this.#bridges) {
      bridge.update(frogRow, elapsed);
      if (Math.abs(bridge.row - cameraRow - 6) > 24) continue;
      if (one) two = bridge;
      else one = bridge;
    }
    uniforms.uBridges.value.set(one ? -one.row : 1e6, two ? -two.row : 1e6, one ? one.depth / 2 : 1, two ? two.depth / 2 : 1);
  }
}
