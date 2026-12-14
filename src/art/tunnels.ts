import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  Group,
  type InstancedMesh,
  MathUtils,
  Matrix4,
  type MeshLambertMaterial,
  PlaneGeometry,
} from "three";
import { type Lane, moverLength, moverX, ROWS } from "../core/world.ts";
import { FOOT } from "./channel.ts";
import { instances, modelPaint, show } from "./instances.ts";
import { tunnel, type TunnelKind } from "./models.ts";
import { fade } from "./paint.ts";

/** Columns from the middle where things are swallowed by the dark, and where that begins. */
const DARK = FOOT + 0.3;
const DIM = FOOT - 0.6;
/** Length of the pool of light in front of a tunnel, in columns, and how far off a car is when it first shows. */
const GLOW = 2.4;
const GLOW_LEAD = 3;
const HEADLIGHTS = new Color(0xffb545);

const { clamp, smoothstep } = MathUtils;
const matrix = new Matrix4();
const color = new Color();

/** Paint for everything that goes through tunnels: it darkens toward the mouth and is gone inside. */
export function tunnelPaint(): MeshLambertMaterial {
  const paint = modelPaint();
  paint.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vAcross;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvAcross = abs((modelMatrix * instanceMatrix * vec4(transformed, 1.0)).x);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vAcross;")
      .replace(
        "#include <opaque_fragment>",
        `if (vAcross > ${DARK.toFixed(2)}) discard;
        outgoingLight *= mix(1.0, 0.08, smoothstep(${DIM.toFixed(2)}, ${DARK.toFixed(2)}, vAcross));
        #include <opaque_fragment>`,
      );
  };
  return paint;
}

/** A strip on the floor that starts at the mouth and reaches `length` into the channel. Drawn for the left side. */
const strip = (length: number): BufferGeometry =>
  new PlaneGeometry(length, 1).rotateX(-Math.PI / 2).translate(length / 2 - FOOT, 0, 0);

/** The holes in the walls that traffic comes out of. Call `begin`, then `add` per lane, then `finish`. */
export class Tunnels {
  readonly group = new Group();
  readonly #mouths: Record<TunnelKind, InstancedMesh> = {
    road: instances(tunnel("road"), ROWS * 2),
    rail: instances(tunnel("rail"), ROWS * 2),
    sludge: instances(tunnel("sludge"), ROWS * 2),
  };
  readonly #shade = instances(strip(1), ROWS * 2, fade("8 4 14", 92));
  readonly #glow = instances(strip(GLOW), ROWS, fade("255 255 255", 100, AdditiveBlending), true);
  readonly #all = [...Object.values(this.#mouths), this.#shade, this.#glow];

  constructor() {
    this.group.add(...this.#all);
  }

  begin(): void {
    for (const mesh of this.#all) mesh.count = 0;
  }

  finish(): void {
    for (const mesh of this.#all) show(mesh);
  }

  add(lane: Lane, kind: TunnelKind, time: number): void {
    const z = -lane.row;
    for (const mesh of [this.#mouths[kind], this.#shade]) {
      const y = mesh === this.#shade ? 0.026 : 0;
      mesh.setMatrixAt(mesh.count++, matrix.makeTranslation(0, y, z));
      mesh.setMatrixAt(mesh.count++, matrix.makeRotationY(Math.PI).setPosition(0, y, z));
    }
    if (kind === "sludge") return;

    // Light reaches out of the tunnel before the car does, and goes once its nose is well out.
    let light = 0;
    for (let i = 0; i < lane.movers; i++) {
      const nose = Math.sign(lane.speed) * moverX(lane, i, time) + moverLength(lane, i) / 2;
      light = Math.max(light, smoothstep(nose, -FOOT - GLOW_LEAD, -FOOT) * (1 - smoothstep(nose, -FOOT + 0.4, -FOOT + GLOW)));
    }
    light = clamp(light, 0, 1);
    if (light === 0) return;
    if (lane.speed > 0) matrix.makeTranslation(0, 0.034, z);
    else matrix.makeRotationY(Math.PI).setPosition(0, 0.034, z);
    this.#glow.setColorAt(this.#glow.count, color.copy(HEADLIGHTS).multiplyScalar(light * 1.7));
    this.#glow.setMatrixAt(this.#glow.count++, matrix);
  }
}
