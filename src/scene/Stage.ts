import {
  Box3,
  BoxGeometry,
  Color,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Matrix4,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PMREMGenerator,
  Raycaster,
  Scene,
  Sphere,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, WebGLRenderTarget } from "three";
import { findObject, findPiece } from "../data/objects";
import type { Vec3 } from "../data/objects";
import { sizeOf } from "../design/design";
import type { Design, Item, Photo, RoomSpec, Wall } from "../design/design";
import { BACK, canHold, roomBounds } from "../design/placement";
import { isOpening, openingsOf } from "../design/openings";
import { createBounce } from "./bounce";
import { fitDistance, halton, standInside, viewDirection } from "./framing";
import { createLighting, SAMPLE_CYCLE } from "./lighting";
import type { Lamp, Lighting, TimeOfDay } from "./lighting";
import { disposeModel, loadModel, placeModel } from "./models";
import type { Model } from "./models";
import { Pace } from "./Pace";
import { Refiner } from "./Refiner";
import { createFloorLoader, createRoom } from "./room";
import type { Room } from "./room";

const FOV = 42;
const TRAVEL_SECONDS = 0.8;
/** Shorter than the wait before the light of the room is captured. */
const ARRIVAL_SECONDS = 0.28;
/** Enough for two rugs not to flicker, and too little to be seen as a step. */
const RUG_LAYER = 0.004;
/** Frames waiting for the graphics card. More would freeze the page when the person moves again. */
const MAX_BACKLOG = 2;
/** From far away with a long lens, the room looks like a floor plan. */
const PLAN_FOV = 10;

/** explore: from inside the room. orbit: from outside, without the walls in between. plan: from above. */
export type View = "explore" | "orbit" | "plan";

/** Whatever changes the geometry of a piece, not just where it is. */
const shapeOf = ({ uid: _uid, position: _position, yaw: _yaw, scale: _scale, ...look }: Item) =>
  JSON.stringify(look);

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export interface StageEvents {
  progress: (loaded: number, total: number) => void;
  ready: () => void;
  /** Touched piece, or part of the room behind it. */
  select: (uid: string | null, surface: Wall | "floor" | null) => void;
  /** Share of the width that the interface hides on the right. It changes when a tablet is turned. */
  covered: () => number;
  /** The selected piece is being dragged to this point. */
  drag: (uid: string, position: Vec3) => void;
  drop: () => void;
  failed: (id: string) => void;
}

export class Stage {
  /** Pieces on stage by `uid`. */
  readonly models = new Map<string, Model>();

  private renderer: WebGLRenderer;
  private refiner: Refiner;
  private scene = new Scene();
  /** What is around the room when it is seen from outside. */
  private backdrop = new Color();
  private camera = new PerspectiveCamera(FOV, 1, 0.05, 40);
  private controls: OrbitControls;
  private room: Room | null = null;
  private lighting: Lighting;
  private loadFloor: ReturnType<typeof createFloorLoader>;
  private anisotropy: number;
  private design!: Design;
  private view: View = "orbit";
  private selected: string | null = null;
  private outline = new LineSegments(
    new EdgesGeometry(new BoxGeometry(1, 1, 1)),
    new LineBasicMaterial({ color: new Color("#ffb35c").multiplyScalar(3) }),
  );
  private bounce: ReturnType<typeof createBounce>;
  private probe: WebGLRenderTarget | null = null;
  private probeGenerator: PMREMGenerator;
  private probeTimer = 0;

  private isTouch = matchMedia("(pointer: coarse)").matches;
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  private maxSamples = this.isTouch ? 48 : 96;
  private pixelRatio = Math.min(devicePixelRatio, this.isTouch ? 1.75 : 2);
  private lastFrame = 0;
  /** What the previous frame drew: the time between two of the same kind says how fast they are. */
  private lastDrawn: "nothing" | "preview" | "samples" = "nothing";
  private pace = new Pace();

  /** Piece seen up close. It stays when the piece is built again with another look. */
  private focusedUid: string | null = null;
  /** Where the camera was sent last. What the person turned after that is kept when the view changes its shape. */
  private framed: [position: Vector3, target: Vector3] | null = null;
  /** Current sideways shift of the view, which keeps the object clear of the panel. */
  private shift = 0;
  private travel: { from: Vector3[]; to: Vector3[]; shift: [number, number]; start: number } | null = null;
  /** Samples averaged so far; -1 asks for a new preview first. */
  private samples = -1;
  /** Pieces that have just come in, and when. They grow in their place. */
  private arrivals = new Map<Model, number>();
  private isReady = false;
  private isNight = false;
  private isPaused = false;
  /** An image is being saved. */
  private isPosing = false;
  /** The camera is where a photo was taken from. */
  private isPosed = false;
  /** Shaders for the refinement that are still being prepared. */
  private pending = 0;

  /** Throws when the browser has no WebGL. */
  constructor(
    private canvas: HTMLCanvasElement,
    private events: StageEvents,
  ) {
    this.renderer = new WebGLRenderer({ canvas, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // From near to far, and the room last: what is hidden behind something is never shaded.
    this.renderer.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);
    this.refiner = new Refiner(this.renderer);
    this.probeGenerator = new PMREMGenerator(this.renderer);
    this.anisotropy = Math.min(this.isTouch ? 4 : 12, this.renderer.capabilities.getMaxAnisotropy());
    this.loadFloor = createFloorLoader(this.anisotropy);
    this.lighting = createLighting(this.isTouch ? 1024 : 2048);
    this.outline.visible = false;
    this.scene.background = this.backdrop;
    this.scene.add(this.lighting.group, this.outline);
    void this.setTime("day");
    // There is always an environment, so that shaders are not compiled first without it and then with it.
    this.probe = this.probeGenerator.fromScene(new Scene());
    this.scene.environment = this.probe.texture;
    this.bounce = createBounce(this.renderer, this.scene);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.reducedMotion.matches;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.addEventListener("change", () => this.invalidate());

    this.listenToClicks();
    canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => this.updateProbe());
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.renderer.setAnimationLoop((time) => this.frame(time));
  }

  /** Draws a design. Only what differs from the previous one is built again. */
  async show(design: Design) {
    const previous = this.design as Design | undefined;
    this.design = design;
    if (!this.room || design.room !== previous?.room) await this.buildRoom(design.room, previous?.room);
    if (this.design !== design) return;

    const missing: Item[] = [];
    const wanted = new Map(design.items.map((item) => [item.uid, item]));
    for (const [uid, model] of this.models) {
      const item = wanted.get(uid);
      if (item && shapeOf(item) === shapeOf(model.item)) continue;
      // Pieces that only change their look stay on stage until the new one is ready.
      if (!item) this.drop(uid);
    }
    for (const item of design.items) {
      const model = this.models.get(item.uid);
      if (model && shapeOf(item) === shapeOf(model.item)) placeModel(model, item);
      else missing.push(item);
    }
    this.refreshPieces();

    let loaded = design.items.length - missing.length;
    const loadOne = async (item: Item) => {
      try {
        const model = await loadModel(item, this.anisotropy);
        // The design may have changed while this was loading.
        const latest = this.design.items.find(({ uid }) => uid === item.uid);
        if (!latest || shapeOf(latest) !== shapeOf(item)) return disposeModel(model);
        // The first ones are prepared together with the room.
        if (this.isReady) await this.compile(model.root);
        const placed = this.design.items.find(({ uid }) => uid === item.uid);
        if (!placed || shapeOf(placed) !== shapeOf(item)) return disposeModel(model);
        const isNew = !this.models.has(item.uid);
        this.drop(item.uid);
        placeModel(model, placed);
        this.models.set(item.uid, model);
        this.scene.add(model.root);
        if (isNew && this.isReady && !this.reducedMotion.matches) this.arrivals.set(model, performance.now());
        this.refreshPieces();
        // It was waiting for its shape to go closer.
        if (isNew && item.uid === this.focusedUid) this.moveTo(this.framing());
      } catch (error) {
        console.error(`[casa-3d] No se pudo cargar ${item.id}`, error);
        this.events.failed(item.id);
      }
      this.events.progress(++loaded, design.items.length);
    };

    // Without the windows there would be holes in the walls.
    const isPriority = (item: Item) => Boolean(findObject(item.id)?.priority) || isOpening(item);
    await Promise.all(missing.filter(isPriority).map(loadOne));
    if (!this.isReady) await this.start();
    await Promise.all(missing.filter((item) => !isPriority(item)).map(loadOne));
    if (this.design !== design) return;
    // Several edits in a row share one capture of the light, which is the slowest step.
    clearTimeout(this.probeTimer);
    this.probeTimer = window.setTimeout(() => this.updateProbe(), 300);
  }

  /** Moves pieces while they are being dragged, without the cost of a full update. */
  preview(design: Design) {
    this.design = design;
    for (const item of design.items) {
      const model = this.models.get(item.uid);
      if (model) placeModel(model, item);
    }
    this.refreshPieces();
  }

  private drop(uid: string) {
    const model = this.models.get(uid);
    if (!model) return;
    this.models.delete(uid);
    this.arrivals.delete(model);
    disposeModel(model);
  }

  private async buildRoom(spec: RoomSpec, previous?: RoomSpec) {
    const floor = await this.loadFloor(spec);
    // A newer room arrived first.
    if (this.design.room !== spec) return;
    this.room?.group.removeFromParent();
    this.room?.dispose();
    this.room = createRoom(spec, floor);
    this.scene.add(this.room.group);
    this.fitLens();
    this.aimView();
    this.refreshPieces();
    // A change of colour leaves the camera where the person put it.
    const isSameSize =
      previous?.width === spec.width && previous.depth === spec.depth && previous.height === spec.height;
    if (this.isReady && !this.focused && !isSameSize) this.moveTo(this.wholeRoom());
  }

  private refreshPieces() {
    // A rug laid over another one shows on top of it.
    this.design.items
      .filter(({ id }) => id === "rug")
      .forEach(({ uid }, layer) => this.models.get(uid)?.root.position.setY(layer * RUG_LAYER));
    if (this.room) {
      this.room.cut(openingsOf(this.design));
      this.lighting.setRoom(this.room, this.design);
    }
    this.lighting.setLamps(this.lamps());
    this.paintSky();
    const model = this.selected ? this.models.get(this.selected) : undefined;
    this.outline.visible = Boolean(model) && !this.focused;
    if (model) {
      const { item } = model;
      const [width, height, depth] = sizeOf(item);
      this.outline.position.fromArray(item.position).y += height / 2;
      this.outline.rotation.y = MathUtils.degToRad(item.yaw);
      this.outline.scale.set(width + 0.02, height + 0.02, depth + 0.02);
    }
    this.invalidate();
  }

  private lamps(): Lamp[] {
    const up = new Vector3(0, 1, 0);
    const lamps = this.design.items.flatMap((item) => {
      const piece = findPiece(item.id)!;
      const { light } = piece;
      if (!light) return [];
      const turn = MathUtils.degToRad(item.yaw);
      // Lamps made to measure can be larger or smaller than usual.
      const stretch = new Vector3(...sizeOf(item)).divide(new Vector3(...piece.size));
      const offset = new Vector3(...light.offset).multiply(stretch).applyAxisAngle(up, turn);
      const aim = new Vector3(...(light.aim ?? [0, -1, 0])).applyAxisAngle(up, turn);
      return [{ light, position: offset.add(new Vector3(...item.position)), aim }];
    });
    if (lamps.length) return lamps;
    // A room without lamps would be black at night.
    const { depth, height } = this.design.room;
    const light = { power: 14, angle: 1.3, offset: [0, 0, 0] as Vec3 };
    return [{ light, position: new Vector3(0, height - 0.1, BACK + depth / 2), aim: new Vector3(0, -1, 0) }];
  }

  setView(view: View) {
    this.view = view;
    this.focusedUid = null;
    // The first room comes in with the view that is already chosen.
    if (!this.room) return;
    const isPlan = view === "plan";
    this.fitLens();
    this.camera.near = isPlan ? 2 : 0.05;
    this.camera.far = isPlan ? 200 : 60;
    this.camera.updateProjectionMatrix();
    this.refreshPieces();
    this.moveTo(this.wholeRoom(), true);
  }

  select(uid: string | null) {
    this.selected = uid;
    if (this.focusedUid && this.focusedUid !== uid) this.focus(null);
    this.refreshPieces();
  }

  /** Height of whatever is under a point, for things that stand on furniture. */
  heightAt(x: number, z: number, uid: string) {
    const down = new Raycaster(new Vector3(x, this.design.room.height - 0.01, z), new Vector3(0, -1, 0));
    return this.supportHit(down, uid)?.point.y ?? 0;
  }

  private supportHit(raycaster: Raycaster, uid: string) {
    const supports = [...this.models.values()].filter(
      ({ item }) => item.uid !== uid && (canHold(item.id) || findPiece(item.id)!.mount === "surface"),
    );
    const normal = new Vector3();
    return raycaster.intersectObjects(supports.map(({ root }) => root)).find(({ face, object }) => {
      if (!face) return false;
      return normal.copy(face.normal).transformDirection(object.matrixWorld).y > 0.6;
    });
  }

  /** What is on stage, as a file for other 3D programs. */
  async exportGlb() {
    const { toGlb } = await import("./share");
    return toGlb([this.room!.group, ...[...this.models.values()].map(({ root }) => root)]);
  }

  /** Image of the room from where its photo was taken, with the same shape. */
  async snapshotFrom({ camera: place, ahead, up, fov }: Photo, width: number, height: number) {
    const { camera, controls, view, shift } = this;
    const before = camera.clone();
    this.travel = null;
    this.view = "orbit";
    this.shift = 0;
    // Nothing else moves the camera meanwhile.
    this.isPosed = true;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.refiner.setSize(width, height);
    camera.fov = fov;
    camera.aspect = width / height;
    camera.near = 0.05;
    camera.far = 60;
    camera.position.set(...place);
    camera.up.set(...up);
    camera.lookAt(camera.position.clone().add(new Vector3(...ahead)));
    this.aimView();
    camera.updateMatrixWorld();
    try {
      return await this.snapshot();
    } finally {
      this.isPosed = false;
      this.view = view;
      this.shift = shift;
      camera.copy(before);
      this.resize();
      controls.update();
    }
  }

  /** Image of the current view. Waits for the usual refinement, so as not to flood the graphics card. */
  async snapshot() {
    const { selected } = this;
    this.selected = null;
    this.refreshPieces();
    const { stillScale } = this.refiner;
    // There is no hurry here: the image gets every pixel.
    this.refiner.stillScale = 1;
    this.isPosing = true;
    do await new Promise(requestAnimationFrame);
    while (this.samples < this.maxSamples);
    this.isPosing = false;
    // The canvas can only be read in the same task that drew it.
    this.refiner.presentAverage();
    const image = await new Promise<Blob | null>((resolve) => this.canvas.toBlob(resolve, "image/png"));
    this.refiner.stillScale = stillScale;
    this.selected ??= selected;
    this.refreshPieces();
    return image;
  }

  async setTime(time: TimeOfDay) {
    this.lighting.setTime(time);
    this.isNight = time === "night";
    this.backdrop.set(this.isNight ? "#1b1d24" : "#cfc8be");
    this.renderer.toneMappingExposure = this.lighting.exposure;
    if (!this.isReady) return;
    // The last image stays on screen until the new light can be drawn without a pause.
    this.isPaused = true;
    await this.compile(this.scene);
    this.isPaused = false;
    this.updateProbe();
  }

  /** Prepares the shaders in the background, instead of freezing the page the first time they are used. */
  private async compile(object: Object3D) {
    const start = () => {
      // Shaders depend on where the image is drawn to.
      this.refiner.bind();
      const ready = this.renderer.compileAsync(object, this.camera, this.scene);
      this.renderer.setRenderTarget(null);
      return ready;
    };
    this.lighting.preview();
    await start();
    // Each kind of sample turns on different lights, and that changes the shaders too.
    // Nobody waits for these: the preview is already on screen meanwhile.
    this.pending++;
    this.lighting.sample(SAMPLE_CYCLE - 1);
    const ambient = start();
    this.lighting.preview();
    void ambient.finally(() => this.pending--);
  }

  private get covered() {
    return this.events.covered();
  }

  private get focused() {
    return this.focusedUid ? this.models.get(this.focusedUid) : undefined;
  }

  /** Goes closer to a piece, or back to the whole room. */
  focus(uid: string | null) {
    this.focusedUid = uid;
    this.refreshPieces();
    this.moveTo(this.framing());
  }

  /** Whether the whole of a piece is on view, clear of the interface. */
  sees(item: Item) {
    const [width, height, depth] = sizeOf(item);
    const camera = this.camera.clone();
    const [position, target] = this.travel?.to ?? [this.camera.position, this.controls.target];
    camera.position.copy(position!);
    camera.lookAt(target!);
    camera.updateMatrixWorld();
    const right = 1 - 2 * this.covered;
    const turn = new Matrix4().makeRotationY(MathUtils.degToRad(item.yaw)).setPosition(...item.position);
    return [-0.5, 0.5].every((x) =>
      [0, 1].every((y) =>
        [-0.5, 0.5].every((z) => {
          const corner = new Vector3(x * width, y * height, z * depth).applyMatrix4(turn).project(camera);
          return corner.z < 1 && corner.x > -1.05 && corner.x < right + 0.05 && Math.abs(corner.y) < 1.05;
        }),
      ),
    );
  }

  /** The interface leaves more or less space than before. */
  reframe() {
    if (this.isReady) this.moveTo(this.refit());
  }

  /** The usual view for the space that there is now, turned and zoomed as the person left it. */
  private refit(): [Vector3, Vector3] {
    const [position, target] = this.framing();
    if (!this.framed) return [position, target];
    const [from, centre] = this.framed;
    const [now, looked] = this.travel?.to ?? [this.camera.position, this.controls.target];
    const turnOf = (point: Vector3, middle: Vector3) =>
      new Spherical().setFromVector3(point.clone().sub(middle));
    const [before, current, next] = [turnOf(from, centre), turnOf(now!, looked!), turnOf(position, target)];
    // From above there is no turn to keep.
    if (this.view !== "plan") {
      next.theta += current.theta - before.theta;
      next.phi += current.phi - before.phi;
    }
    next.radius *= current.radius / before.radius;
    if (this.view === "explore" && !this.focused) {
      const { limits } = this.stand();
      next.theta = MathUtils.clamp(next.theta, limits.left, limits.right);
      next.phi = MathUtils.clamp(next.phi, Math.PI / 2 - limits.up, Math.PI / 2);
    }
    const middle = target.clone().add(looked!).sub(centre);
    return [new Vector3().setFromSpherical(next).add(middle), middle];
  }

  private async start() {
    await this.compile(this.scene);
    this.isReady = true;
    this.updateProbe();
    const [position, target] = this.wholeRoom();
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.framed = [position, target];
    this.limitControls();
    this.events.ready();
  }

  /** Captures the light inside the room, so that objects reflect it and light each other. */
  private updateProbe() {
    clearTimeout(this.probeTimer);
    if (!this.isReady || !this.room) return;
    const { depth, height } = this.design.room;
    const centre = new Vector3(0, Math.min(1.45, height / 2), BACK + depth * 0.44);
    this.lookFrom(centre);
    this.paintSky();
    this.outline.visible = false;
    for (const { root } of this.models.values()) this.setGlow(root);
    this.lighting.preview();
    this.bounce.update(this.design.room);
    // The reflections already include the light that bounces.
    const next = this.probeGenerator.fromScene(this.scene, 0, 0.1, 30, { position: centre });
    this.probe?.dispose();
    this.probe = next;
    this.scene.environment = next.texture;
    this.refreshPieces();
  }

  private paintSky() {
    const { sky } = this.lighting;
    for (const { root } of this.models.values())
      root.traverse((child) => {
        if (child.userData.isSky) ((child as Mesh).material as MeshBasicMaterial).color.copy(sky);
      });
  }

  /** Windows, doors and curtains are not seen from outside, like their wall. */
  private lookFrom(camera: Vector3) {
    for (const { item, root } of this.models.values()) {
      if (!isOpening(item) && item.id !== "curtain") continue;
      const turn = MathUtils.degToRad(item.yaw);
      const [x, , z] = item.position;
      root.visible = (camera.x - x) * Math.sin(turn) + (camera.z - z) * Math.cos(turn) > -0.2;
    }
  }

  /** Lampshades let some light through at night. */
  private setGlow(root: Model["root"]) {
    root.traverse((child) => {
      if (!child.userData.glow) return;
      const material = (child as Mesh).material as MeshStandardMaterial;
      material.emissive.set(child.userData.glow as string);
      material.emissiveIntensity = this.isNight ? 1.2 : 0;
    });
  }

  private framing() {
    return this.focused ? this.closeUp(this.focused) : this.wholeRoom();
  }

  private wholeRoom() {
    if (this.view === "explore") return this.overview();
    const { width, depth, height } = this.design.room;
    const aspect = this.camera.aspect * (1 - this.covered);
    if (this.view === "plan") {
      const target = new Vector3(0, 0, BACK + depth / 2);
      // The header and the menu are over the plan when it takes the whole height.
      const isWhole = this.canvas.clientHeight === innerHeight;
      const half = Math.max(depth * (isWhole ? 0.68 : 0.57), (width / aspect) * 0.57);
      const distance = half / Math.tan(MathUtils.degToRad(PLAN_FOV) / 2) + height;
      return [new Vector3(0, distance, target.z + 0.001), target] as [Vector3, Vector3];
    }
    const target = new Vector3(0, height * 0.3, BACK + depth * 0.45);
    // On narrow views, such as a tablet beside the panel, the corners would be cut off.
    const margin = aspect < 1.1 ? 1.08 : 0.95;
    const distance = fitDistance(Math.hypot(width, depth, height) / 2, FOV, aspect, margin);
    return [viewDirection(20, 34).multiplyScalar(distance).add(target), target] as [Vector3, Vector3];
  }

  private fitLens() {
    this.camera.fov = { plan: PLAN_FOV, orbit: FOV, explore: this.stand().fov }[this.view];
  }

  private stand() {
    return standInside(this.design.room, this.camera.aspect, this.design.photo);
  }

  private overview(): [Vector3, Vector3] {
    const { position, target } = this.stand();
    return [position, target];
  }

  private closeUp({ root, item }: Model): [Vector3, Vector3] {
    const sphere = new Box3().setFromObject(root).getBoundingSphere(new Sphere());
    const isNarrow = this.camera.aspect < 1;
    const distance = Math.max(
      0.28,
      fitDistance(
        sphere.radius,
        this.camera.fov,
        this.camera.aspect * (1 - this.covered),
        isNarrow ? 1 : 1.2,
      ),
    );
    // Side walls would hide a piece seen from its own front, so the angle is relative to the room.
    const { azimuth, elevation } = findObject(item.id)?.view ?? { azimuth: 20, elevation: 14 };
    const direction = viewDirection(azimuth, elevation);
    return [direction.multiplyScalar(distance).add(sphere.center), sphere.center];
  }

  private moveTo([position, target]: [Vector3, Vector3], isInstant = false) {
    this.framed = this.framing();
    this.controls.enabled = false;
    // Limits apply to where the camera ends, not to the way there.
    Object.assign(this.controls, {
      minDistance: 0,
      maxDistance: Infinity,
      minAzimuthAngle: -Infinity,
      maxAzimuthAngle: Infinity,
      minPolarAngle: 0,
      maxPolarAngle: Math.PI,
    });
    this.travel = {
      from: [this.camera.position.clone(), this.controls.target.clone()],
      to: [position, target],
      shift: [this.shift, this.covered / 2],
      start: isInstant || this.reducedMotion.matches ? -Infinity : performance.now(),
    };
    this.invalidate();
  }

  private limitControls() {
    const distance = this.camera.position.distanceTo(this.controls.target);
    const { controls } = this;
    controls.enabled = true;
    controls.enablePan = this.view !== "explore";
    controls.enableRotate = this.view !== "plan";
    if (this.view !== "explore" && !this.focused) {
      controls.minPolarAngle = 0;
      controls.maxPolarAngle = MathUtils.degToRad(this.view === "plan" ? 0 : 88);
      controls.minAzimuthAngle = this.view === "plan" ? 0 : -Infinity;
      controls.maxAzimuthAngle = this.view === "plan" ? 0 : Infinity;
      controls.minDistance = this.view === "plan" ? distance * 0.3 : 0.8;
      controls.maxDistance = distance * 1.5;
      return;
    }
    if (this.focused) {
      controls.minPolarAngle = MathUtils.degToRad(20);
      controls.maxPolarAngle = MathUtils.degToRad(100);
      controls.minAzimuthAngle = -Infinity;
      controls.maxAzimuthAngle = Infinity;
      controls.minDistance = distance * 0.45;
      controls.maxDistance = distance * 1.6;
      return;
    }
    // From inside, the camera never goes through a wall.
    const { limits } = this.stand();
    controls.minPolarAngle = Math.PI / 2 - limits.up;
    controls.maxPolarAngle = Math.PI / 2;
    controls.minAzimuthAngle = limits.left;
    controls.maxAzimuthAngle = limits.right;
    controls.minDistance = Math.min(0.8, distance);
    controls.maxDistance = distance;
  }

  private invalidate() {
    this.samples = -1;
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.refiner.setSize(this.canvas.width, this.canvas.height);
    // It is measured again, because a smaller window may be able to use every pixel.
    this.refiner.stillScale = 1;
    const previousAspect = this.camera.aspect;
    this.camera.aspect = width / height;
    if (this.design) this.fitLens();
    this.aimView();
    this.invalidate();
    // Turning the phone or opening the panel changes the framing.
    if (this.isReady && Math.abs(this.camera.aspect / previousAspect - 1) > 0.15) {
      this.reframe();
    }
  }

  private frame(time: number) {
    const { backlog } = this.refiner;
    if (backlog >= MAX_BACKLOG) {
      if (this.lastDrawn === "samples") this.pace.slowDown();
      return;
    }
    const elapsed = time - this.lastFrame;
    this.lastFrame = time;
    const previous = this.lastDrawn;
    this.lastDrawn = "nothing";
    if (previous === "nothing") this.pace.rest(elapsed);
    if (!this.isReady || this.isPaused) return;
    if (this.travel) this.advanceTravel();
    else if (!this.isPosed) {
      // The view comes to rest in the same time on every screen.
      this.controls.dampingFactor = 1 - 0.92 ** (Math.min(elapsed, 100) / (1000 / 60));
      this.controls.update();
    }
    if (this.arrivals.size) this.advanceArrivals();
    this.lookFrom(this.camera.position);

    if (this.samples < 0) {
      this.lighting.preview();
      this.keepCameraInside();
      this.bounce.intensity = this.lighting.bounce.moving;
      this.refiner.draw(this.scene, this.camera);
      if (previous === "preview") {
        const { previewScale } = this.refiner;
        const next = this.pace.previewScale(previewScale, elapsed);
        if (next < previewScale) this.refiner.previewScale = next;
      }
      this.lastDrawn = "preview";
      this.samples = 0;
      this.refiner.reset();
      this.refiner.endFrame();
      return;
    }
    if (this.samples >= this.maxSamples || this.pending) return;
    this.lastDrawn = "samples";
    if (!this.isPosing) this.adaptStill(time, elapsed);
    const batch = this.pace.samples(previous === "samples" && !backlog);
    for (let i = 0; i < batch && this.samples < this.maxSamples; i++) this.refine();
    this.refiner.endFrame();
  }

  /** Adds one sample and shows the average once it is smooth enough. */
  private refine() {
    const { camera } = this;
    const index = this.samples++;
    this.bounce.intensity = this.lighting.bounce.refining;
    this.lighting.sample(index);

    const position = camera.position.clone();
    const quaternion = camera.quaternion.clone();
    const pixel = 1 / this.refiner.stillScale;
    this.aimView((halton(index + 1, 2) - 0.5) * pixel, (halton(index + 1, 3) - 0.5) * pixel);
    if (this.focused) this.offsetLens(index);

    this.refiner.accumulate(this.scene, camera);

    this.aimView();
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);
    camera.updateMatrixWorld();

    if (index >= 15 && this.samples % SAMPLE_CYCLE === 0) this.refiner.presentAverage();
  }

  /** Applies the sideways shift plus an offset in pixels. */
  private aimView(x = 0, y = 0) {
    const { width, height } = this.canvas;
    this.camera.setViewOffset(width, height, this.shift * width + x, y, width, height);
  }

  /** Depth of field: moves the camera over a lens while it keeps looking at the object. */
  private offsetLens(index: number) {
    const distance = this.camera.position.distanceTo(this.controls.target);
    const radius = Math.sqrt(halton(index + 1, 5)) * distance * 0.0085;
    const angle = halton(index + 1, 7) * Math.PI * 2;
    this.camera.translateX(Math.cos(angle) * radius);
    this.camera.translateY(Math.sin(angle) * radius);
    this.camera.lookAt(this.controls.target);
    this.camera.updateMatrixWorld();
  }

  private advanceArrivals() {
    for (const [model, start] of this.arrivals) {
      const t = Math.min(1, (performance.now() - start) / (ARRIVAL_SECONDS * 1000));
      // It slows down as it gets to its size. A scale of zero has no inverse.
      model.root.scale.setScalar(model.item.scale * Math.max(0.01, 1 - (1 - t) ** 4));
      if (t === 1) this.arrivals.delete(model);
    }
    this.invalidate();
  }

  private advanceTravel() {
    const { from, to, shift, start } = this.travel!;
    const t = Math.min(1, (performance.now() - start) / (TRAVEL_SECONDS * 1000));
    this.camera.position.lerpVectors(from[0]!, to[0]!, ease(t));
    this.controls.target.lerpVectors(from[1]!, to[1]!, ease(t));
    this.shift = MathUtils.lerp(...shift, ease(t));
    this.camera.lookAt(this.controls.target);
    this.aimView();
    this.invalidate();
    if (t === 1) {
      this.travel = null;
      this.limitControls();
    }
  }

  private keepCameraInside() {
    // From outside, the walls facing away from the camera are not drawn.
    if (this.view !== "explore") return;
    const MARGIN = 0.12;
    const { position } = this.camera;
    position.y = MathUtils.clamp(position.y, MARGIN, this.design.room.height - MARGIN);
    this.camera.updateMatrixWorld();
  }

  /** Draws the still image with fewer pixels when all its samples would take too long. */
  private adaptStill(time: number, elapsed: number) {
    const { stillScale, previewScale } = this.refiner;
    const next = this.pace.stillScale(stillScale, this.samples, this.maxSamples, SAMPLE_CYCLE, time, elapsed);
    if (next === stillScale) return;
    this.refiner.stillScale = next;
    // Moving has to be faster still, so it does not start with every pixel either.
    this.refiner.previewScale = Math.min(previewScale, next * 0.7);
    this.samples = 0;
  }

  private listenToClicks() {
    const raycaster = new Raycaster();
    const aim = (event: PointerEvent) => {
      const bounds = this.canvas.getBoundingClientRect();
      const pointer = new Vector2(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        1 - ((event.clientY - bounds.top) / bounds.height) * 2,
      );
      raycaster.setFromCamera(pointer, this.camera);
    };
    const pick = (event: PointerEvent) => {
      aim(event);
      const roots = [...this.models.values()].map(({ root }) => root);
      return raycaster.intersectObjects(roots.filter(({ visible }) => visible))[0];
    };

    let pressed: { x: number; y: number } | null = null;
    let isClick = false;
    /** `grip`: from the point that was pressed to the origin of the piece. */
    let dragged: { item: Item; grip: Vector3; isMoving: boolean } | null = null;
    const isFar = (event: PointerEvent) =>
      pressed !== null && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= 6;

    const place = ({ item, grip }: NonNullable<typeof dragged>): Vec3 | null => {
      const { mount } = findPiece(item.id)!;
      if (mount === "wall") return this.wallPoint(raycaster, sizeOf(item)[1]);
      const support = mount === "surface" ? this.supportHit(raycaster, item.uid) : undefined;
      if (support) return support.point.toArray() as Vec3;
      const height = mount === "surface" ? 0 : item.position[1] + grip.y;
      const point = raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3());
      // Close to the horizon the point runs away.
      if (!point || point.length() > 40) return null;
      return mount === "surface"
        ? [point.x, 0, point.z]
        : [point.x - grip.x, item.position[1], point.z - grip.z];
    };

    let hovered: PointerEvent | null = null;
    const updateCursor = () => {
      const uid = pick(hovered!)?.object.userData.uid as string | undefined;
      hovered = null;
      const isMovable = uid !== undefined && uid === this.selected;
      this.canvas.style.cursor = isMovable ? "move" : uid ? "pointer" : "grab";
    };

    this.canvas.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0) {
        // A second finger zooms: it must not drag the piece as well, which stays where it got to.
        if (dragged?.isMoving) this.events.drop();
        dragged = null;
        this.controls.enabled = !this.travel;
        return;
      }
      pressed = { x: event.clientX, y: event.clientY };
      if (this.travel) return;
      const hit = pick(event);
      const uid = hit?.object.userData.uid as string | undefined;
      // Only the selected piece moves, so turning the room never drags furniture by accident.
      if (!hit || !uid || uid !== this.selected) return;
      const { item } = this.models.get(uid)!;
      dragged = { item, grip: hit.point.clone().sub(new Vector3(...item.position)), isMoving: false };
      this.controls.enabled = false;
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (dragged && (dragged.isMoving || isFar(event))) {
        dragged.isMoving = true;
        aim(event);
        const position = place(dragged);
        if (position) this.events.drag(dragged.item.uid, position);
        return;
      }
      if (this.isTouch || event.buttons !== 0) return;
      // Mice report far more moves than frames are drawn.
      if (!hovered) requestAnimationFrame(updateCursor);
      hovered = event;
    });
    const release = (event: PointerEvent) => {
      const wasMoving = dragged?.isMoving;
      isClick = pressed !== null && !isFar(event) && !wasMoving;
      if (dragged) this.controls.enabled = true;
      dragged = pressed = null;
      if (wasMoving) this.events.drop();
    };
    this.canvas.addEventListener("pointerup", release);
    this.canvas.addEventListener("pointercancel", release);
    // Not on release: on touch screens the click comes later and would press the panel that has just opened.
    this.canvas.addEventListener("click", (event) => {
      if (!isClick) return;
      const uid = (pick(event)?.object.userData.uid as string | undefined) ?? null;
      const behind = uid ? undefined : raycaster.intersectObject(this.room!.group)[0]?.object;
      // The skirting board belongs to its wall.
      const name = behind && (behind.name || behind.parent!.name);
      this.events.select(uid, (name || null) as Wall | "floor" | null);
    });
  }

  /** Point of the visible walls under the pointer, for things that hang. */
  private wallPoint(raycaster: Raycaster, height: number): Vec3 | null {
    const { left, right, back, front } = roomBounds(this.design.room);
    const { ray } = raycaster;
    if (this.view === "plan") {
      const point = ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3());
      const model = this.models.get(this.selected!);
      return point && [point.x, model?.item.position[1] ?? 1.3, point.z];
    }
    const walls = [
      new Plane(new Vector3(0, 0, 1), -back),
      new Plane(new Vector3(0, 0, -1), front),
      new Plane(new Vector3(1, 0, 0), -left),
      new Plane(new Vector3(-1, 0, 0), right),
    ];
    // Walls seen from behind are not drawn, so they cannot be used either.
    const points = walls
      .filter(({ normal }) => normal.dot(ray.direction) < 0)
      .flatMap((plane) => ray.intersectPlane(plane, new Vector3()) ?? []);
    const nearest = points.sort((a, b) => a.distanceTo(ray.origin) - b.distanceTo(ray.origin));
    const inside = nearest.find(
      ({ x, z }) => x > left - 0.01 && x < right + 0.01 && z > back - 0.01 && z < front + 0.01,
    );
    return inside ? [inside.x, inside.y - height / 2, inside.z] : null;
  }
}
