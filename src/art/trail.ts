import { AdditiveBlending, Color, MathUtils, Mesh, type MeshBasicMaterial, PlaneGeometry } from "three";
import { heat, SHOWN_FROM, type World } from "../core/world.ts";
import { fade } from "./paint.ts";

const COOL = new Color(0xff3d9a);
const HOT = new Color(0xffc23d);
const LONGEST = 9;

/** The streak of light behind a frog on a run: longer, wider and hotter with every hop. */
export class Trail {
  /** Reaches from the frog toward +x, and is turned to point back along the way it came. */
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  #fromX = 0;
  #fromRow = 0;
  #glow = 0;

  constructor() {
    const shape = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
    this.mesh = new Mesh(shape, fade("255 255 255", 100, AdditiveBlending));
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  update(world: World, x: number, row: number, z: number, elapsed: number): void {
    const { mesh } = this;
    if (world.streak === 0) {
      this.#fromX = x;
      this.#fromRow = row;
    }
    const running = world.streak >= SHOWN_FROM;
    this.#glow = MathUtils.damp(this.#glow, running ? 1 : 0, running ? 14 : 9, elapsed);
    mesh.visible = this.#glow > 0.02;
    mesh.material.opacity = this.#glow * 0.9;
    if (!running) return;
    const rows = row - this.#fromRow;
    const share = Math.min(1, LONGEST / rows);
    const [dx, dz] = [(this.#fromX - x) * share, rows * share];
    mesh.position.set(x, 0.045, z);
    mesh.rotation.y = Math.atan2(-dz, dx);
    mesh.scale.set(Math.hypot(dx, dz), 1, 0.55 + heat(world.streak) * 0.65);
    mesh.material.color.copy(COOL).lerp(HOT, heat(world.streak));
  }
}
