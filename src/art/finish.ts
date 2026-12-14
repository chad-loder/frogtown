import { Color, Group, IcosahedronGeometry, type InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry } from "three";
import { FOOT } from "./channel.ts";
import { instances, modelPaint, show } from "./instances.ts";
import { gantry } from "./models.ts";
import { texture } from "./paint.ts";
import type { Pictures } from "./pictures.ts";
import { Random } from "./random.ts";

const CONFETTI = 120;
const COLORS = [0xff5fae, 0x5fd3f3, 0xffffff, 0xffd23f].map((color) => new Color(color));
const matrix = new Matrix4();

/** A checkered line across the channel, or one square of it where somebody waits, with a freeway sign over it. */
export class Finish {
  readonly group = new Group();
  readonly #confetti: InstancedMesh;

  constructor(row: number, pictures: Pictures, meet?: number) {
    const width = FOOT * 2 + 0.6;
    const strip = new PlaneGeometry(meet === undefined ? width : 1, 1).rotateX(-Math.PI / 2);
    const uv = strip.getAttribute("uv");
    if (meet !== undefined) for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / width);
    const line = new Mesh(strip, new MeshLambertMaterial({ map: texture(pictures.checks) }));
    line.position.set(meet ?? 0, 0.022, 0);
    const sign = new Mesh(new PlaneGeometry(5.2, 1.3), new MeshBasicMaterial({ map: texture(pictures.exitSign) }));
    // Further back, so that it does not cover whoever waits.
    const back = meet === undefined ? 0 : 4.6;
    sign.position.set(0, 2.3, -1.7 - back);
    sign.rotation.x = -0.95;
    const frame = new Mesh(gantry(), modelPaint());
    frame.position.z = -2.2 - back;
    this.#confetti = instances(new IcosahedronGeometry(0.09, 0), CONFETTI, new MeshBasicMaterial(), true);
    this.group.add(line, frame, sign, this.#confetti);
    this.group.position.z = -row;
  }

  /** `t` is the seconds since the frog got here, and 0 before. */
  update(t: number, x: number): void {
    if (t === 0) return;
    const random = new Random(3);
    for (let i = 0; i < CONFETTI; i++) {
      const angle = random.between(0, Math.PI * 2);
      const [out, up, spin] = [random.between(0.6, 3.6), random.between(4, 9), random.between(4, 12)];
      // Thrown up, then it flutters down.
      const height = Math.max(0.04, 0.3 + up * t - 4.5 * t * t);
      const reach = out * (1 - Math.exp(-t * 2.2));
      matrix.makeRotationX(t * spin).setPosition(x + Math.cos(angle) * reach + Math.sin(t * spin) * 0.1, height, Math.sin(angle) * reach);
      this.#confetti.setMatrixAt(i, matrix);
      this.#confetti.setColorAt(i, COLORS[i % COLORS.length] as Color);
    }
    show(this.#confetti, CONFETTI);
  }
}
