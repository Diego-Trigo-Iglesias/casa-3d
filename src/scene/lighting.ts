import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  SpotLight,
  Vector3,
} from "three";
import { halton } from "./framing";
import { BACK, roomBounds } from "../design/placement";
import { glassArea, isWindow } from "../design/openings";
import type { Design } from "../design/design";
import type { Light } from "../data/objects";
import type { Room } from "./room";

export type TimeOfDay = "day" | "night";

interface Mood {
  sky: [color: string, intensity: number];
  sun: [color: string, intensity: number];
  lamps: number;
  /** Radiance of the soft light that fills the room. */
  ambient: [color: string, intensity: number];
  /** Light that the floor sends up. The measured bounce hardly reaches the ceiling. */
  floor: number;
  /** Weight of the bounced light while moving, and while refining (when `ambient` also adds light). */
  bounce: [moving: number, refining: number];
  exposure: number;
}

const MOODS: Record<TimeOfDay, Mood> = {
  day: {
    sky: ["#e6f0ff", 7],
    sun: ["#fff1e0", 9],
    lamps: 0,
    ambient: ["#f3f1ee", 0.42],
    floor: 0.8,
    bounce: [1.9, 1.05],
    exposure: 1.3,
  },
  night: {
    sky: ["#101a2e", 0.6],
    sun: ["#8fb0ff", 0.25],
    lamps: 1,
    ambient: ["#fff0e2", 0.05],
    floor: 0.1,
    bounce: [1.5, 1],
    exposure: 2.3,
  },
};

/** From the window, seen as if it was in the left wall. */
const SUN_TARGET = new Vector3(2.8, 0, 0);
const SUN_DIRECTION = new Vector3(-5, 4.3, 1.1).normalize();
const SUN_DISTANCE = 9;
const UP = new Vector3(0, 1, 0);
/** Square metres of the window that the light was adjusted for. */
const REFERENCE_GLASS = 2.88;
/** Room that the shadow maps were adjusted for. */
const REFERENCE_DIAGONAL = Math.hypot(5.4, 6.6);
/**
 * shortcut: only the first lamps give light, because each one needs its own shadow map;
 * use a shadow atlas if rooms with more lamps become common.
 */
const MAX_LAMPS = 3;

/** Samples of each kind in a row: switching between them makes every material change its shader. */
const BLOCK = 4;
/** Samples after which both kinds weigh the same. */
export const SAMPLE_CYCLE = BLOCK * 2;

/** A lamp of the design, already in room coordinates. */
export interface Lamp {
  light: Light;
  position: Vector3;
  aim: Vector3;
}
/** Radius of the sun disc at that distance: larger = softer shadows. */
const SUN_RADIUS = 0.16;

const disc = (index: number, radius: number) => {
  const r = Math.sqrt(halton(index + 1, 2)) * radius;
  const angle = halton(index + 1, 3) * Math.PI * 2;
  return [r * Math.cos(angle), r * Math.sin(angle)] as const;
};

/**
 * Every light has a real size. While the camera moves each one is a single
 * point; when it stops, `sample` moves them around their surface and the stage
 * averages the results, which gives physically soft shadows and ambient occlusion.
 */
export const createLighting = (shadowSize: number) => {
  const group = new Group();

  const fill = new HemisphereLight("#000000", "#f6efe6");
  group.add(fill);
  const sun = new DirectionalLight();
  const ambient = new DirectionalLight();
  for (const light of [sun, ambient]) light.shadow.normalBias = 0.012;

  const bulbMaterial = new MeshBasicMaterial();
  const slots = Array.from({ length: MAX_LAMPS }, () => {
    const spot = new SpotLight("#fff0e2", 0, 0, 1, 0.6, 2);
    spot.shadow.camera.near = 0.05;
    spot.shadow.normalBias = 0.01;
    const bulb = new Mesh(new SphereGeometry(0.045, 24, 16), bulbMaterial);
    bulb.visible = false;
    group.add(bulb);
    return { spot, bulb, position: new Vector3(), power: 0 };
  });

  const lights = [sun, ambient, ...slots.map(({ spot }) => spot)];
  for (const light of lights) {
    light.castShadow = true;
    light.shadow.mapSize.setScalar(shadowSize);
    light.shadow.bias = -0.0002;
    light.shadow.autoUpdate = false;
    group.add(light, light.target);
  }

  let mood = MOODS.day;
  let room: Room | undefined;
  let opening = { position: new Vector3(), turn: 0 };
  /** Larger rooms need the sun further away and wider shadow maps. */
  let spread = 1;
  /** How the light of the windows compares with the usual. Without any, the lamps are on by day too. */
  let glass = 1;
  const lampPower = () => (glass ? mood.lamps : 1);
  const paintBulbs = () => bulbMaterial.color.set("#fff0dc").multiplyScalar(lampPower() ? 14 : 0.6);
  let middle = 0;

  const apply = (sunWeight: number, ambientWeight: number) => {
    fill.intensity = mood.floor;
    sun.color.set(mood.sun[0]);
    sun.intensity = mood.sun[1] * sunWeight;
    ambient.color.set(mood.ambient[0]);
    // Uniform hemisphere sampling: irradiance = 2π · radiance.
    ambient.intensity = mood.ambient[1] * Math.PI * 2 * ambientWeight;
    for (const { spot, power } of slots) spot.intensity = power * lampPower() * sunWeight;
    room?.setCastShadow(sunWeight > 0);
    for (const light of lights) {
      // Lights that are off would still cost as much as the others in every pixel.
      light.visible = light.intensity > 0;
      light.shadow.needsUpdate = light.visible;
    }
  };
  /** The shadow maps already hold the preview, so moving the camera does not draw them again. */
  let isPreviewReady = false;

  const placeSun = (x: number, y: number) => {
    const direction = SUN_DIRECTION.clone().applyAxisAngle(UP, opening.turn);
    const side = new Vector3().crossVectors(direction, UP).normalize();
    const up = new Vector3().crossVectors(side, direction);
    sun.target.position.copy(SUN_TARGET).applyAxisAngle(UP, opening.turn).add(opening.position);
    sun.position
      .copy(direction)
      .multiplyScalar(SUN_DISTANCE * spread)
      .add(sun.target.position);
    sun.position.addScaledVector(side, x).addScaledVector(up, y);
  };

  return {
    group,
    /** Also to be called when a window changes. */
    setRoom(next: Room, { room: spec, items }: Design) {
      const { width, depth } = spec;
      isPreviewReady = false;
      room = next;
      const windows = items.filter(isWindow).sort((a, b) => glassArea(b) - glassArea(a));
      glass = windows.reduce((sum, window) => sum + glassArea(window), 0) / REFERENCE_GLASS;
      paintBulbs();
      // The sun comes in through the largest one.
      if (windows[0]) {
        const { position, yaw } = windows[0];
        opening = { position: new Vector3(position[0], 0, position[2]), turn: MathUtils.degToRad(yaw - 90) };
      }
      middle = BACK + depth / 3;
      spread = Math.max(1, Math.hypot(width, depth) / REFERENCE_DIAGONAL);
      // Far enough from the target of the sun to cover the opposite corner of the room.
      const { x, z } = SUN_TARGET.clone().applyAxisAngle(UP, opening.turn).add(opening.position);
      const { left, right, back, front } = roomBounds(spec);
      const reach = Math.hypot(Math.max(x - left, right - x), Math.max(z - back, front - z)) + 0.3;
      for (const { shadow } of [sun, ambient]) {
        const bounds = {
          left: -reach,
          right: reach,
          top: reach,
          bottom: -reach,
          near: 0.5,
          far: 20 * spread,
        };
        Object.assign(shadow.camera, bounds).updateProjectionMatrix();
      }
    },
    /** Also to be called when a piece moves, since its shadow moves too. */
    setLamps(lamps: Lamp[]) {
      isPreviewReady = false;
      slots.forEach(({ spot, bulb }, index) => {
        const lamp = lamps[index];
        slots[index]!.power = lamp?.light.power ?? 0;
        bulb.visible = Boolean(lamp?.light.bulb);
        if (!lamp) return;
        slots[index]!.position.copy(lamp.position);
        bulb.position.copy(lamp.position).y += 0.05;
        spot.angle = lamp.light.angle;
        spot.target.position.copy(lamp.position).add(lamp.aim);
      });
    },
    setTime(time: TimeOfDay) {
      isPreviewReady = false;
      mood = MOODS[time];
      paintBulbs();
    },
    /** What is seen through the windows. */
    get sky() {
      return new Color(mood.sky[0]).multiplyScalar(mood.sky[1]);
    },
    get exposure() {
      return mood.exposure;
    },
    get bounce() {
      // Refining also adds a soft light that does not depend on the windows. While moving, the bounced light
      // makes up for it, and it is weaker in a large room or with small windows.
      const [moving, refining] = mood.bounce;
      const thinner = spread ** 2 / (mood.lamps || !glass ? 1 : Math.max(0.15, glass));
      return { moving: refining + (moving - refining) * thinner, refining };
    },
    /** One light position per source: what is drawn while the camera moves. */
    preview() {
      if (isPreviewReady) return;
      isPreviewReady = true;
      placeSun(0, 0);
      for (const { spot, position } of slots) spot.position.copy(position);
      apply(1, 0);
    },
    /** Alternates samples of the lamps and the sun with samples of the ambient light. */
    sample(index: number) {
      isPreviewReady = false;
      const i = Math.floor(index / SAMPLE_CYCLE) * BLOCK + (index % BLOCK);
      if (index % SAMPLE_CYCLE < BLOCK) {
        placeSun(...disc(i, SUN_RADIUS));
        const [x, z] = disc(i, 0.05);
        for (const { spot, position } of slots) spot.position.set(position.x + x, position.y, position.z + z);
        apply(2, 0);
        return;
      }
      const y = halton(i + 1, 2);
      const angle = halton(i + 1, 3) * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      ambient.target.position.set(0, 0.6, middle);
      ambient.position
        .set(Math.cos(angle) * r, y, Math.sin(angle) * r)
        .multiplyScalar(9 * spread)
        .add(ambient.target.position);
      apply(0, 2);
    },
  };
};

export type Lighting = ReturnType<typeof createLighting>;
