import {
  Box3,
  MathUtils,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { WebGLRenderTarget } from "three";
import { objects } from "../data/objects";
import { fitDistance, halton, viewDirection } from "./framing";
import { createLighting } from "./lighting";
import type { Lighting, TimeOfDay } from "./lighting";
import { loadModel, setSurface } from "./models";
import type { Model, Surface } from "./models";
import { Refiner } from "./Refiner";
import { createRoom, ROOM } from "./room";
import type { Room } from "./room";

const FOV = 42;
const HOME = { target: new Vector3(0, 0.95, -1), direction: viewDirection(9, 6) };
const TRAVEL_SECONDS = 1.3;

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export interface StageEvents {
  progress: (loaded: number, total: number) => void;
  ready: () => void;
  select: (id: string) => void;
  failed: (id: string) => void;
}

export class Stage {
  readonly models = new Map<string, Model>();

  private renderer: WebGLRenderer;
  private refiner: Refiner;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 0.05, 40);
  private controls: OrbitControls;
  private room!: Room;
  private lighting!: Lighting;
  private probe: WebGLRenderTarget | null = null;

  private isTouch = matchMedia("(pointer: coarse)").matches;
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  private maxSamples = this.isTouch ? 48 : 96;
  private pixelRatio = Math.min(devicePixelRatio, this.isTouch ? 1.75 : 2);
  private slowFrames = 0;
  private lastFrame = 0;

  private focused: Model | null = null;
  /** Fraction of the view covered on the right by the panel. */
  private covered = 0;
  /** Current sideways shift of the view, which keeps the object clear of the panel. */
  private shift = 0;
  private travel: { from: Vector3[]; to: Vector3[]; shift: [number, number]; start: number } | null = null;
  /** Samples averaged so far; -1 asks for a new preview first. */
  private samples = -1;
  private isReady = false;

  /** Throws when the browser has no WebGL. */
  constructor(
    private canvas: HTMLCanvasElement,
    private events: StageEvents,
  ) {
    this.renderer = new WebGLRenderer({ canvas, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.refiner = new Refiner(this.renderer);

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
  }

  async load(time: TimeOfDay) {
    const anisotropy = Math.min(this.isTouch ? 4 : 12, this.renderer.capabilities.getMaxAnisotropy());
    this.room = await createRoom(anisotropy);
    this.lighting = createLighting(this.room, this.isTouch ? 1024 : 2048);
    this.scene.add(this.room.group, this.lighting.group);
    this.setTime(time);

    let loaded = 0;
    const loadOne = async (data: (typeof objects)[number]) => {
      try {
        const model = await loadModel(data, anisotropy);
        this.models.set(data.id, model);
        this.scene.add(model.root, ...model.copies);
        this.invalidate();
      } catch (error) {
        console.error(`[casa-3d] No se pudo cargar ${data.id}`, error);
        this.events.failed(data.id);
      }
      this.events.progress(++loaded, objects.length);
    };

    await Promise.all(objects.filter((object) => object.priority).map(loadOne));
    this.show();
    await Promise.all(objects.filter((object) => !object.priority).map(loadOne));
    this.updateProbe();
  }

  setTime(time: TimeOfDay) {
    this.lighting.setTime(time);
    this.renderer.toneMappingExposure = this.lighting.exposure;
    this.updateProbe();
  }

  setSurface(surface: Surface) {
    if (!this.focused) return;
    setSurface(this.focused, surface);
    this.invalidate();
  }

  /** `covered`: share of the width that the interface hides on the right. */
  focus(id: string | null, covered = 0) {
    if (this.focused) setSurface(this.focused, "texture");
    this.focused = (id && this.models.get(id)) || null;
    this.covered = covered;
    this.moveTo(this.focused ? this.closeUp(this.focused) : this.overview());
  }

  private show() {
    this.isReady = true;
    this.updateProbe();
    const [position, target] = this.overview();
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.limitControls();
    this.renderer.setAnimationLoop((time) => this.frame(time));
    this.events.ready();
  }

  /** Captures the light inside the room, so that objects reflect it and light each other. */
  private updateProbe() {
    if (!this.isReady) return;
    this.lighting.preview();
    const generator = new PMREMGenerator(this.renderer);
    // The second pass already includes the light bounced in the first one.
    for (let bounce = 0; bounce < 2; bounce++) {
      const next = generator.fromScene(this.scene, 0, 0.1, 30, { position: new Vector3(0, 1.45, 0.7) });
      this.probe?.dispose();
      this.probe = next;
      this.scene.environment = next.texture;
      this.scene.environmentIntensity = 1;
      this.lighting.preview();
    }
    generator.dispose();
    this.invalidate();
  }

  private overview(): [Vector3, Vector3] {
    // On narrow screens the sofa sets the framing, not the whole room.
    const halfWidth = this.camera.aspect < 1 ? 1.35 : 2.35;
    const tangent = Math.tan(MathUtils.degToRad(FOV) / 2) * this.camera.aspect;
    const distance = MathUtils.clamp(halfWidth / tangent, 3.4, 5.1);
    return [HOME.direction.clone().multiplyScalar(distance).add(HOME.target), HOME.target.clone()];
  }

  private closeUp({ root, data }: Model): [Vector3, Vector3] {
    const sphere = new Box3().setFromObject(root).getBoundingSphere(new Sphere());
    const isNarrow = this.camera.aspect < 1;
    const distance = Math.max(
      0.28,
      fitDistance(sphere.radius, FOV, this.camera.aspect * (1 - this.covered), isNarrow ? 1 : 1.2),
    );
    const direction = viewDirection(data.view.azimuth, data.view.elevation);
    return [direction.multiplyScalar(distance).add(sphere.center), sphere.center];
  }

  private moveTo([position, target]: [Vector3, Vector3]) {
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
      start: this.reducedMotion.matches ? -Infinity : performance.now(),
    };
    this.invalidate();
  }

  private limitControls() {
    const distance = this.camera.position.distanceTo(this.controls.target);
    const { controls } = this;
    controls.enabled = true;
    controls.minPolarAngle = MathUtils.degToRad(this.focused ? 20 : 62);
    controls.maxPolarAngle = MathUtils.degToRad(this.focused ? 100 : 90);
    controls.minAzimuthAngle = this.focused ? -Infinity : MathUtils.degToRad(-26);
    controls.maxAzimuthAngle = this.focused ? Infinity : MathUtils.degToRad(26);
    controls.minDistance = this.focused ? distance * 0.45 : 1.6;
    controls.maxDistance = this.focused ? distance * 1.6 : Math.max(distance, 5.1);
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
    const previousAspect = this.camera.aspect;
    this.camera.aspect = width / height;
    this.aimView();
    this.invalidate();
    // Turning the phone or opening the panel changes the framing.
    if (this.isReady && Math.abs(this.camera.aspect / previousAspect - 1) > 0.15) {
      this.moveTo(this.focused ? this.closeUp(this.focused) : this.overview());
    }
  }

  private frame(time: number) {
    const elapsed = time - this.lastFrame;
    this.lastFrame = time;
    if (this.travel) this.advanceTravel();
    else this.controls.update();

    if (this.samples < 0) {
      this.lighting.preview();
      this.keepCameraInside();
      this.scene.environmentIntensity = this.lighting.probe.moving;
      this.refiner.draw(this.scene, this.camera);
      this.adaptResolution(elapsed);
      this.samples = 0;
      this.refiner.reset();
      return;
    }
    if (this.samples < this.maxSamples) this.refine();
  }

  /** Adds one sample and shows the average once it is smooth enough. */
  private refine() {
    const { camera } = this;
    const index = this.samples++;
    this.scene.environmentIntensity = this.lighting.probe.refining;
    this.lighting.sample(index);

    const position = camera.position.clone();
    const quaternion = camera.quaternion.clone();
    this.aimView(halton(index + 1, 2) - 0.5, halton(index + 1, 3) - 0.5);
    if (this.focused) this.offsetLens(index);

    this.refiner.accumulate(this.scene, camera);

    this.aimView();
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);
    camera.updateMatrixWorld();

    if (index >= 15 && (index % 4 === 3 || this.samples === this.maxSamples)) this.refiner.presentAverage();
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
    const MARGIN = 0.12;
    const { position } = this.camera;
    position.y = MathUtils.clamp(position.y, MARGIN, ROOM.height - MARGIN);
    position.z = Math.min(position.z, ROOM.front - MARGIN);
    this.camera.updateMatrixWorld();
  }

  /** Lowers the resolution if the device cannot keep up while moving. */
  private adaptResolution(elapsed: number) {
    if (elapsed > 1000) return;
    this.slowFrames = elapsed > 40 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames < 12 || this.pixelRatio <= 0.75) return;
    this.slowFrames = 0;
    this.pixelRatio = Math.max(0.75, this.pixelRatio * 0.8);
    this.resize();
  }

  private listenToClicks() {
    const raycaster = new Raycaster();
    const pick = (event: PointerEvent) => {
      const bounds = this.canvas.getBoundingClientRect();
      const pointer = new Vector2(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        1 - ((event.clientY - bounds.top) / bounds.height) * 2,
      );
      raycaster.setFromCamera(pointer, this.camera);
      const roots = [...this.models.values()].flatMap(({ root, copies }) => [root, ...copies]);
      return raycaster.intersectObjects(roots)[0]?.object.userData.objectId as string | undefined;
    };

    let pressed: { x: number; y: number } | null = null;
    this.canvas.addEventListener("pointerdown", ({ clientX: x, clientY: y }) => (pressed = { x, y }));
    this.canvas.addEventListener("pointerup", (event) => {
      const isClick = pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < 6;
      pressed = null;
      const id = isClick ? pick(event) : undefined;
      if (id && id !== this.focused?.data.id) this.events.select(id);
    });
    if (this.isTouch) return;
    this.canvas.addEventListener("pointermove", (event) => {
      if (event.buttons === 0) this.canvas.style.cursor = pick(event) ? "pointer" : "grab";
    });
  }
}
