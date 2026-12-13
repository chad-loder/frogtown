import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { HALF_COLUMNS, type Lane, MAX_MOVERS, moverX, ROWS, STEP, type World } from "./core/world.ts";

/** Degrees above the horizon: 90 looks straight down. */
const PITCH = 75;
const FIELD_OF_VIEW = 30;
const LANE_WIDTH = 60;
/** Rows between the frog and the middle of the screen. */
const LOOK_AHEAD = 4;
/** The view fits at least this much around the point it looks at, whatever the screen's shape. */
const MIN_WIDTH = 2 * HALF_COLUMNS + 1.5;
const MIN_ROWS = 13;
const CAMERA_CATCH_UP = 9;

// Placeholder colours that only tell the lanes apart.
const LANE_COLORS = {
  river: { ground: new Color(0x6f9e58), road: new Color(0x55575c), water: new Color(0x3d7ea6) },
  city: { ground: new Color(0xa3a29b), road: new Color(0x55575c), water: new Color(0x3d7ea6) },
};
const LOG = new Color(0x8a6240);
const CAR = new Color(0xd6a03a);

const matrix = new Matrix4();

function boxes(count: number): InstancedMesh {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), count);
  mesh.frustumCulled = false;
  for (let i = 0; i < count; i++) mesh.setColorAt(i, LOG);
  return mesh;
}

/** Draws a World with three draw calls: lanes, movers and the frog. */
export class View {
  readonly renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 200);
  readonly #lanes = boxes(ROWS);
  readonly #movers = boxes(ROWS * MAX_MOVERS);
  readonly #frog = new Mesh(new BoxGeometry(0.6, 0.5, 0.6), new MeshLambertMaterial({ color: 0x63d13e }));
  /** Row drawn in each slot, to update colours only when a lane is recycled. */
  readonly #drawnRows = new Array<number>(ROWS).fill(Number.NaN);
  #distance = 1;
  #cameraRow = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    const sun = new DirectionalLight(0xffffff, 2);
    sun.position.set(-4, 10, 3);
    this.#scene.background = new Color(0x20242a);
    this.#scene.add(new HemisphereLight(0xffffff, 0x667788, 1.6), sun, this.#lanes, this.#movers, this.#frog);
    this.#camera.rotation.x = -MathUtils.degToRad(PITCH);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    const viewHeight = Math.max(MIN_ROWS, MIN_WIDTH / aspect);
    this.#distance = viewHeight / 2 / Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
    this.#camera.aspect = aspect;
    this.#camera.updateProjectionMatrix();
  }

  /** `alpha` is how far the display is between the last two ticks; `elapsed` is the frame time in seconds. */
  draw(world: World, alpha: number, elapsed: number): void {
    const time = world.time - (1 - alpha) * STEP;
    const { frog } = world;
    const x = MathUtils.lerp(frog.prevX, frog.x, alpha);
    const row = MathUtils.lerp(frog.prevRow, frog.row, alpha);
    const height = MathUtils.lerp(frog.prevHeight, frog.height, alpha);

    this.#frog.position.set(x, 0.25 + height * 0.9, -row);
    this.#frog.scale.y = world.alive ? 1 : 0.2;
    this.#cameraRow = MathUtils.damp(this.#cameraRow, row, CAMERA_CATCH_UP, elapsed);
    const pitch = MathUtils.degToRad(PITCH);
    this.#camera.position.set(
      0,
      this.#distance * Math.sin(pitch),
      -(this.#cameraRow + LOOK_AHEAD) + this.#distance * Math.cos(pitch),
    );

    for (let i = 0; i < ROWS; i++) this.#drawLane(i, world.lanes[i] as Lane, time);
    this.#movers.instanceMatrix.needsUpdate = true;
    this.renderer.render(this.#scene, this.#camera);
  }

  #drawLane(slot: number, lane: Lane, time: number): void {
    const water = lane.kind === "water";
    const recycled = this.#drawnRows[slot] !== lane.row;
    if (recycled) {
      this.#drawnRows[slot] = lane.row;
      // The top of the ground and roads is at 0, with water a little lower.
      this.#lanes.setMatrixAt(slot, matrix.makeScale(LANE_WIDTH, 1, 1).setPosition(0, water ? -0.7 : -0.5, -lane.row));
      this.#lanes.setColorAt(slot, LANE_COLORS[lane.biome][lane.kind]);
      this.#lanes.instanceMatrix.needsUpdate = true;
      if (this.#lanes.instanceColor) this.#lanes.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < MAX_MOVERS; i++) {
      const instance = slot * MAX_MOVERS + i;
      if (recycled) {
        this.#movers.setColorAt(instance, water ? LOG : CAR);
        if (this.#movers.instanceColor) this.#movers.instanceColor.needsUpdate = true;
      }
      if (i < lane.movers) {
        matrix.makeScale(lane.length, water ? 0.3 : 0.7, 0.8);
        matrix.setPosition(moverX(lane, i, time), water ? -0.15 : 0.35, -lane.row);
      } else {
        matrix.makeScale(0, 0, 0);
      }
      this.#movers.setMatrixAt(instance, matrix);
    }
  }
}
