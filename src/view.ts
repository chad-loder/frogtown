import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  type InstancedMesh,
  type BufferGeometry,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  type WebGLRenderer,
} from "three";
import { Overpass } from "./art/bridge.ts";
import { BANK, Channel, FOOT, PALETTES, RIM } from "./art/channel.ts";
import { atMost, pause } from "./async/wait.ts";
import { Resources } from "./art/cleanup.ts";
import { Deaths } from "./art/deaths.ts";
import { Finish } from "./art/finish.ts";
import { Hazards } from "./art/hazards.ts";
import { instances, modelPaint, show } from "./art/instances.ts";
import { frog, FROG_SIZE, MOVER_MODELS, palm, PROP_MODELS, shrub, signal, tornJoint } from "./art/models.ts";
import { texture } from "./art/paint.ts";
import type { Pictures } from "./art/pictures.ts";
import { People } from "./art/people.ts";
import { Random } from "./art/random.ts";
import { Trail } from "./art/trail.ts";
import { tunnelPaint, Tunnels } from "./art/tunnels.ts";
import { type Mover, MOVERS, type Prop, PROPS } from "./core/movers.ts";
import { arrival, COLUMNS, type Dir, HALF_COLUMNS, type Lane, MAX_MOVERS, moverX, ROWS, STEP, type World } from "./core/world.ts";
import type { Level } from "./levels/schema.ts";
import { profiler } from "./profile/profiler.ts";

/** Degrees above the horizon: 90 looks straight down. */
const PITCH = 70;
const FIELD_OF_VIEW = 30;
/** Rows between the frog and the middle of the screen. */
const LOOK_AHEAD = 6;
/** The view fits at least this much around the point it looks at, whatever the screen's shape. */
const MIN_WIDTH = 11.4;
const MIN_ROWS = 16.5;
/** Rows that always show behind the frog: room to click there for a hop back. */
const ROWS_BEHIND = 3.2;
const CAMERA_CATCH_UP = 9;
/** Rows the frog is drawn behind its real spot: the tilted camera makes its raised eyes lean over the next lane. */
const FROG_SETBACK = 0.2;
const CAR_COLORS = [0xf2efe6, 0x2fb6c9, 0xe0452f, 0xf2b632, 0x7a4fd0, 0x9fa4ad].map((color) => new Color(color));
/** Seconds of flashing lights before a train. */
const TRAIN_WARNING = 1.8;
const LAMP_ON = new Color(0xff2020);
const LAMP_OFF = new Color(0x3a1216);
const WHITE = new Color(0xffffff);
const HEADING: Record<Dir, number> = { up: Math.PI / 2, left: Math.PI, down: -Math.PI / 2, right: 0, "up-left": Math.PI * 0.75, "up-right": Math.PI / 4, "down-left": -Math.PI * 0.75, "down-right": -Math.PI / 4 };
/** Trees and shrubs repeat along the banks at this distance. */
const PLANTING = 48;

const matrix = new Matrix4();
const onScreen = new Vector3();
/** Materials of levels that are gone. Kept until the next level is ready, so that it can take over their shaders. */
const retired = new Set<Material>();

function shadowMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({ color: 0x2a1440, transparent: true, opacity: 0.42, depthWrite: false });
}

/** Milliseconds of work after which the page gets a moment. */
const BREATHER = 8;

export class View {
  readonly renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 8, 200);
  readonly #channel: Channel;
  readonly #roads: InstancedMesh;
  readonly #tracks: InstancedMesh;
  readonly #chasms: InstancedMesh;
  readonly #joints = instances(tornJoint(), ROWS * COLUMNS);
  readonly #hazards = new Hazards();
  readonly #signals = instances(signal(), ROWS * 2);
  readonly #lamps = instances(new IcosahedronGeometry(0.13, 1), ROWS * 4, new MeshBasicMaterial(), true);
  readonly #tunnels = new Tunnels();
  readonly #trail = new Trail();
  readonly #movers = new Map<Mover, InstancedMesh>();
  readonly #props = new Map<Prop, InstancedMesh>();
  readonly #shadows: InstancedMesh;
  readonly #finish: Finish;
  readonly #people: People | null;
  readonly #overpass: Overpass | null;
  #lookAhead = LOOK_AHEAD;
  readonly #frog = new Mesh(frog(), modelPaint());
  readonly #deaths = new Deaths(this.#frog);
  readonly #frogShadow = new Mesh(new PlaneGeometry(0.8, 0.6).rotateX(-Math.PI / 2), shadowMaterial());
  readonly #plants: InstancedMesh[] = [];
  #distance = 1;
  #cameraRow = 0;
  #heading = HEADING.up;
  /** How wide one column is on screen, in CSS pixels. */
  columnPixels = 1;

  constructor(renderer: WebGLRenderer, level: Level, pictures: Pictures, cars = 0) {
    this.renderer = renderer;
    this.#finish = new Finish(level.length, pictures, level.meet);
    this.#people = level.street ? new People() : null;
    this.#channel = new Channel(level, pictures);
    this.#overpass = level.bed === "bridge" ? new Overpass(level.length, cars) : null;
    const throughTunnels = tunnelPaint();
    for (const mover of Object.keys(MOVERS) as Mover[]) {
      this.#movers.set(mover, instances(MOVER_MODELS[mover](), ROWS * MAX_MOVERS, mover === "gator" ? modelPaint() : throughTunnels, true));
    }
    for (const prop of PROPS) this.#props.set(prop, instances(PROP_MODELS[prop](), ROWS * (COLUMNS + 2)));
    const strip = new PlaneGeometry(FOOT * 2 + 0.6, 1).rotateX(-Math.PI / 2);
    this.#roads = instances(strip, ROWS, new MeshLambertMaterial({ map: texture(pictures.road) }));
    this.#tracks = instances(strip, ROWS, new MeshLambertMaterial({ map: texture(pictures.track) }));
    const hole = new PlaneGeometry(1.01, 0.96).rotateX(-Math.PI / 2);
    this.#chasms = instances(hole, ROWS * COLUMNS, new MeshLambertMaterial({ map: texture(pictures.chasm) }));
    this.#shadows = instances(new PlaneGeometry(1, 0.86).rotateX(-Math.PI / 2), ROWS * MAX_MOVERS, shadowMaterial());

    const { sun: sunlight, haze } = PALETTES[level.light];
    const sun = new DirectionalLight(sunlight, 2.1);
    sun.position.set(7, 8, 2);
    this.#scene.background = haze;
    this.#scene.fog = new Fog(haze);
    if (level.bed !== "bridge") this.#plant(level);
    this.#scene.add(
      new HemisphereLight(0xffd9d0, 0x6a55a8, 1.9),
      sun,
      this.#channel.group,
      this.#roads,
      this.#tracks,
      this.#chasms,
      this.#joints,
      this.#hazards.group,
      this.#deaths.group,
      this.#signals,
      this.#lamps,
      this.#tunnels.group,
      this.#finish.group,
      this.#trail.mesh,
      ...this.#movers.values(),
      ...this.#props.values(),
      this.#shadows,
      this.#frogShadow,
      this.#frog,
      ...this.#plants,
      ...(this.#people ? [this.#people.group] : []),
      ...(this.#overpass ? [this.#overpass.group] : []),
    );
    this.#camera.rotation.x = -MathUtils.degToRad(PITCH);
  }

  /** Sends everything to the graphics chip piece by piece, so the page stays responsive. */
  async warmUp(world: World, signal: AbortSignal): Promise<void> {
    const uploads = __PROFILE__ ? profiler.span("· uploads") : null;
    let rested = performance.now();
    for (const picture of new Resources(this.#scene, this.#channel.wallPaint).textures) {
      this.renderer.initTexture(picture);
      // A pause can take longer than a small picture does, so not after each.
      if (performance.now() - rested < BREATHER) continue;
      await pause(signal);
      rested = performance.now();
    }
    uploads?.();
    const shaders = __PROFILE__ ? profiler.span("· shaders") : null;
    // Fills in every row first, so the shaders match what will be drawn.
    this.#place(world, 1, 0);
    // three.js waits forever if the graphics chip is taken away meanwhile. Then the first frame compiles the rest.
    await atMost(this.renderer.compileAsync(this.#scene, this.#camera), 10, signal);
    await pause(signal);
    shaders?.();
    const draw = __PROFILE__ ? profiler.span("· first draw") : null;
    this.#drawHidden();
    this.draw(world, 1, 0);
    draw?.();
    for (const material of retired) material.dispose();
    retired.clear();
  }

  /** Draws what only shows up later too, such as the deaths, so the first one does not stutter. */
  #drawHidden(): void {
    const hidden: Object3D[] = [];
    this.#scene.traverse((object) => {
      if (!object.visible) hidden.push(object);
    });
    for (const object of hidden) object.visible = true;
    this.renderer.render(this.#scene, this.#camera);
    for (const object of hidden) object.visible = false;
  }

  /** Gives all graphics memory back. The renderer stays for the next level. */
  dispose(): void {
    const resources = new Resources(this.#scene, this.#channel.wallPaint);
    for (const material of resources.materials) retired.add(material);
    resources.dispose();
    this.#scene.clear();
    this.renderer.renderLists.dispose();
  }

  resize(width: number, height: number, pixelRatio: number): void {
    // In one go: `setPixelRatio` and `setSize` would each make the phone allocate the whole picture again.
    this.renderer.setDrawingBufferSize(width, height, pixelRatio);
    const aspect = width / height;
    const viewHeight = Math.max(MIN_ROWS, MIN_WIDTH / aspect);
    this.#lookAhead = Math.min(LOOK_AHEAD, viewHeight / 2 - ROWS_BEHIND);
    this.#distance = viewHeight / 2 / Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
    this.columnPixels = height / viewHeight;
    this.#camera.aspect = aspect;
    this.#camera.updateProjectionMatrix();
    const fog = this.#scene.fog as Fog;
    fog.near = this.#distance + 1;
    fog.far = this.#distance + 11;
    this.#channel.setFog(fog.near, fog.far);
  }

  /** In CSS pixels from the top left of the canvas. */
  frogOnScreen(): { x: number; y: number } {
    const { x, y } = onScreen.copy(this.#frog.position).project(this.#camera);
    const { clientWidth, clientHeight } = this.renderer.domElement;
    return { x: ((x + 1) / 2) * clientWidth, y: ((1 - y) / 2) * clientHeight };
  }

  /** `alpha` is how far the display is between the last two ticks; `elapsed` is the frame time in seconds. */
  draw(world: World, alpha: number, elapsed: number): void {
    if (__PROFILE__) profiler.begin("place");
    this.#place(world, alpha, elapsed);
    if (__PROFILE__) profiler.end("place");
    if (__PROFILE__) profiler.begin("render");
    this.renderer.render(this.#scene, this.#camera);
    if (__PROFILE__) profiler.end("render");
  }

  #place(world: World, alpha: number, elapsed: number): void {
    const time = world.time - (1 - alpha) * STEP;
    const row = MathUtils.lerp(world.frog.prevRow, world.frog.row, alpha);
    this.#drawFrog(world, row, alpha, elapsed);

    this.#cameraRow = MathUtils.damp(this.#cameraRow, row, CAMERA_CATCH_UP, elapsed);
    const pitch = MathUtils.degToRad(PITCH);
    this.#camera.position.set(
      this.#deaths.shake,
      this.#distance * Math.sin(pitch),
      -(this.#cameraRow + this.#lookAhead) + this.#distance * Math.cos(pitch),
    );
    this.#channel.update(time, this.#cameraRow, row, elapsed);
    for (const plants of this.#plants) plants.position.z = -Math.floor(this.#cameraRow / PLANTING) * PLANTING;

    this.#drawLanes(world, time);
  }

  #drawFrog(world: World, row: number, alpha: number, elapsed: number): void {
    const { frog } = world;
    const x = MathUtils.lerp(frog.prevX, frog.x, alpha);
    // It made it: jump for joy.
    const height = world.finished ? Math.abs(Math.sin(world.finishedFor * 7)) : MathUtils.lerp(frog.prevHeight, frog.height, alpha);
    const lane = world.lane(Math.round(row));
    const swimming = lane.kind === "river" && world.alive && !world.hopping;
    const floor = swimming ? -0.14 + Math.sin(world.time * 3) * 0.02 : lane.kind === "sludge" && !world.hopping ? 0.26 : 0.02;
    this.#channel.setSwimmer(x, FROG_SETBACK - row, swimming);
    const heading = HEADING[frog.facing];
    const turn = Math.atan2(Math.sin(heading - this.#heading), Math.cos(heading - this.#heading));
    this.#heading += world.finished ? elapsed * 9 : turn * Math.min(1, elapsed * 24);
    this.#finish.update(world.finishedFor, x);
    this.#frog.rotation.y = this.#heading;
    this.#frog.position.set(x, floor + height * 1.1, FROG_SETBACK - row);
    this.#frog.visible = true;
    this.#frog.scale.set(FROG_SIZE + height * 0.25, FROG_SIZE - height * 0.12, FROG_SIZE - height * 0.1);
    this.#frogShadow.visible = world.alive && !swimming;
    // The sun is low on the right, so a higher frog throws its shadow further left.
    this.#frogShadow.position.set(x - 0.22 - height * 1.3, floor + 0.02, FROG_SETBACK - row);
    this.#trail.update(world, x, row, FROG_SETBACK - row, elapsed);
    this.#deaths.update(world, world.time - (1 - alpha) * STEP, world.deadFor);
  }

  #drawLanes(world: World, time: number): void {
    let roads = 0;
    let tracks = 0;
    let signals = 0;
    let lamps = 0;
    let waters = 0;
    let shadows = 0;
    let chasms = 0;
    let joints = 0;
    for (const mesh of this.#movers.values()) mesh.count = 0;
    for (const mesh of this.#props.values()) mesh.count = 0;
    this.#hazards.begin();
    this.#people?.begin();
    if (world.street) this.#people?.update(world.street, world.alive && !world.finished ? this.#frog.position : null, time, this.#cameraRow - 6, this.#cameraRow + 24);
    this.#tunnels.begin();
    for (const lane of world.lanes) {
      const z = -lane.row;
      if (lane.blocks.includes("_")) this.#hazards.chasm(lane);
      for (let i = 0; i < lane.blocks.length; i++) {
        if (lane.blocks[i] === "_") this.#chasms.setMatrixAt(chasms++, matrix.makeTranslation(i - HALF_COLUMNS, 0.013, z));
        if (lane.blocks[i] === "=") this.#joints.setMatrixAt(joints++, matrix.makeTranslation(i - HALF_COLUMNS, 0.013, z));
        if (lane.blocks[i] !== "#") continue;
        const mesh = this.#props.get(lane.prop) as InstancedMesh;
        if (lane.prop === "squad") {
          // One car for each three columns, parked across them.
          if ((i - lane.blocks.lastIndexOf(".", i) - 1) % 3 === 0) {
            matrix.makeRotationY(Math.sin(lane.row * 7 + i) * 0.12).setPosition(i + 1 - HALF_COLUMNS, 0, z);
            mesh.setMatrixAt(mesh.count++, matrix);
            this.#people?.flash(i + 1 - HALF_COLUMNS, lane.row, time);
          }
          continue;
        }
        mesh.setMatrixAt(mesh.count++, matrix.makeTranslation(i - HALF_COLUMNS, 0, z));
        this.#shadows.setMatrixAt(shadows++, matrix.makeTranslation(i - HALF_COLUMNS - 0.2, 0.02, z));
      }
      if (!lane.movers) {
        if (world.level.bed === "wild" && lane.row < world.level.length) this.#fringe(lane.row, z);
        continue;
      }
      if (lane.kind === "river" || lane.kind === "sludge") {
        const nearShore = world.lane(lane.row - 1).kind !== lane.kind;
        const farShore = world.lane(lane.row + 1).kind !== lane.kind;
        const toxic = lane.kind === "sludge";
        this.#channel.setFlow(waters, toxic ? lane.speed : 0, nearShore, farShore, toxic);
        if (toxic) this.#hazards.acid(lane.row, time, nearShore, farShore);
        this.#channel.water.setMatrixAt(waters++, matrix.makeTranslation(0, 0.012, z));
      } else if (lane.kind === "rail") {
        this.#tracks.setMatrixAt(tracks++, matrix.makeTranslation(0, 0.012, z));
        const warning = arrival(lane, time) < TRAIN_WARNING;
        for (const side of [-1, 1]) {
          const x = side * (FOOT - 0.35);
          this.#signals.setMatrixAt(signals++, matrix.makeTranslation(x, 0, z + 0.62));
          for (const lamp of [-1, 1]) {
            const lit = warning && Math.sin(time * 14) * lamp > 0;
            this.#lamps.setColorAt(lamps, lit ? LAMP_ON : LAMP_OFF);
            this.#lamps.setMatrixAt(lamps++, matrix.makeTranslation(x + lamp * 0.22, 0.9, z + 0.7));
          }
        }
      } else {
        this.#roads.setMatrixAt(roads++, matrix.makeTranslation(0, 0.012, z));
      }
      // Alligators slip in under the bank; everything else comes out of a tunnel.
      if (lane.kind === "road" || lane.kind === "rail" || lane.kind === "sludge") this.#tunnels.add(lane, lane.kind, time);

      for (let i = 0; i < lane.movers; i++) {
        const x = moverX(lane, i, time);
        // Beyond this a mover is inside the wall.
        if (Math.abs(x) > FOOT + lane.length) continue;
        const kind = lane.kinds[i] as Mover;
        const mesh = this.#movers.get(kind) as InstancedMesh;
        this.#setMover(mesh, mesh.count++, lane, i, x, z, time);
        if (lane.kind === "road" && Math.abs(x) < FOOT - 0.2) {
          this.#shadows.setMatrixAt(shadows++, matrix.makeScale(MOVERS[kind], 1, 1).setPosition(x - 0.42, 0.03, z));
        }
      }
    }
    if (world.avenue) {
      // Everyone stops for a frog that made it.
      const now = time - world.finishedFor;
      const [from, to] = [this.#cameraRow - 9, this.#cameraRow + 26];
      for (const [i, car] of world.avenue.cars.entries()) {
        const row = world.avenue.rowOf(car, now);
        if (row < from || row > to) continue;
        const mesh = this.#movers.get(car.kind) as InstancedMesh;
        const x = world.avenue.xAt(car, row);
        // Turned the way it goes while it changes lanes.
        const turn = Math.atan2(world.avenue.xAt(car, row + 0.5) - world.avenue.xAt(car, row - 0.5), 1);
        matrix.makeRotationY((Math.sign(car.speed) * Math.PI) / 2 - turn).setPosition(x, 0.01, -row);
        mesh.setMatrixAt(mesh.count, matrix);
        mesh.setColorAt(mesh.count++, car.kind === "cruiser" ? WHITE : (CAR_COLORS[i % CAR_COLORS.length] as Color));
        this.#shadows.setMatrixAt(shadows++, matrix.makeScale(0.86, 1, MOVERS[car.kind] / 0.86).setPosition(x - 0.22, 0.02, -row));
      }
      this.#overpass?.update(world.avenue, now, from, to);
    }
    show(this.#roads, roads);
    show(this.#tracks, tracks);
    this.#hazards.finish();
    show(this.#chasms, chasms);
    show(this.#joints, joints);
    show(this.#signals, signals);
    show(this.#lamps, lamps);
    show(this.#channel.water, waters);
    this.#tunnels.finish();
    show(this.#shadows, shadows);
    for (const mesh of this.#props.values()) show(mesh);
    this.#people?.finish();
    for (const mesh of this.#movers.values()) show(mesh);
  }

  /** Reeds along both ends of an island, past the last column a frog can reach. */
  #fringe(row: number, z: number): void {
    const mesh = this.#props.get("reeds") as InstancedMesh;
    for (const side of [-1, 1]) {
      const vary = Math.sin(row * 12.9 + side * 4.1);
      const size = 0.72 + vary * 0.2;
      matrix.makeScale(size, size, size).setPosition(side * (3.82 + vary * 0.12), 0, z + vary * 0.2);
      mesh.setMatrixAt(mesh.count++, matrix);
    }
  }

  #setMover(mesh: InstancedMesh, index: number, lane: Lane, i: number, x: number, z: number, time: number): void {
    const bob = lane.kind === "river" || lane.kind === "sludge" ? Math.sin(time * 2 + i * 2.1 + lane.row) * 0.03 - 0.02 : 0.01;
    matrix.makeRotationY(lane.speed > 0 ? 0 : Math.PI).setPosition(x, bob, z);
    mesh.setMatrixAt(index, matrix);
    const tinted = lane.kinds[i] === "sedan" || lane.kinds[i] === "pickup";
    mesh.setColorAt(index, tinted ? (CAR_COLORS[(lane.row * 5 + i * 3) % CAR_COLORS.length] as Color) : WHITE);
  }

  /** Palms and shrubs along both banks, repeated so there is always another stretch ahead. */
  #plant({ seed, bed }: Level): void {
    const random = new Random(seed + 50);
    for (const [shape, each] of (bed === "wild" ? [[palm(), 3], [PROP_MODELS.willow(), 16], [shrub(), 22]] : [[palm(), 7], [shrub(), 22]]) as [BufferGeometry, number][]) {
      const mesh = instances(shape, each * 2 * 3);
      let index = 0;
      for (let i = 0; i < each * 2; i++) {
        const side = i % 2 ? 1 : -1;
        const x = side * (RIM + random.between(0.7, each > 10 ? 4 : 2));
        const row = ((Math.floor(i / 2) + random.next() * 0.7) / each) * PLANTING;
        const size = random.between(0.75, 1.1);
        for (const repeat of [-1, 0, 1]) {
          matrix.makeRotationY(row).scale(new Vector3(size, size, size)).setPosition(x, BANK, -(row + repeat * PLANTING));
          mesh.setMatrixAt(index, matrix);
          index++;
        }
      }
      show(mesh, index);
      this.#plants.push(mesh);
    }
  }
}
