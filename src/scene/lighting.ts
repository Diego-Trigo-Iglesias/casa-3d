import {
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  SpotLight,
  Vector3,
} from "three";
import { halton } from "./framing";
import { BACK, roomBounds } from "../design/placement";
import type { RoomSpec } from "../design/design";
import type { Light } from "../data/objects";
import type { Room } from "./room";

export type TimeOfDay = "day" | "night";

interface Mood {
  sky: [color: string, intensity: number];
  sun: [color: string, intensity: number];
  lamps: number;
  /** Radiance of the soft light that fills the room. */
  ambient: [color: string, intensity: number];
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
    bounce: [1.9, 1.05],
    exposure: 1.5,
  },
  night: {
    sky: ["#101a2e", 0.6],
    sun: ["#8fb0ff", 0.25],
    lamps: 1,
    ambient: ["#fff0e2", 0.05],
    bounce: [1.5, 1],
    exposure: 2.3,
  },
};

/** From the window, seen as if it was in the left wall. */
const SUN_TARGET = new Vector3(2.8, 0, 0);
const SUN_DIRECTION = new Vector3(-5, 4.3, 1.1).normalize();
const SUN_DISTANCE = 9;
const UP = new Vector3(0, 1, 0);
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
  let middle = 0;

  const apply = (sunWeight: number, ambientWeight: number) => {
    sun.color.set(mood.sun[0]);
    sun.intensity = mood.sun[1] * sunWeight;
    ambient.color.set(mood.ambient[0]);
    // Uniform hemisphere sampling: irradiance = 2π · radiance.
    ambient.intensity = mood.ambient[1] * Math.PI * 2 * ambientWeight;
    for (const { spot, power } of slots) spot.intensity = power * mood.lamps * sunWeight;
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
    setRoom(next: Room, spec: RoomSpec) {
      const { width, depth } = spec;
      isPreviewReady = false;
      room = next;
      opening = next.window;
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
      room.setSky(new Color(mood.sky[0]), mood.sky[1]);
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
      room?.setSky(new Color(mood.sky[0]), mood.sky[1]);
      bulbMaterial.color.set("#fff0dc").multiplyScalar(mood.lamps ? 14 : 0.6);
    },
    get exposure() {
      return mood.exposure;
    },
    get bounce() {
      // The window is always the same size: in a larger room its light is spread thinner.
      return { moving: mood.bounce[0] * spread ** 2, refining: mood.bounce[1] };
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
