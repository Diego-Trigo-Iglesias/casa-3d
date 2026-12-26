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
import type { Room } from "./room";

export type TimeOfDay = "day" | "night";

interface Mood {
  sky: [color: string, intensity: number];
  sun: [color: string, intensity: number];
  lamps: number;
  /** Radiance of the soft light that fills the room. */
  ambient: [color: string, intensity: number];
  /** Weight of the light probe while moving, and while refining (when `ambient` also adds light). */
  probe: [moving: number, refining: number];
  exposure: number;
}

const MOODS: Record<TimeOfDay, Mood> = {
  day: {
    sky: ["#dcebff", 9],
    sun: ["#ffe9cf", 11],
    lamps: 0,
    ambient: ["#f3f1ee", 0.42],
    probe: [1.9, 1.05],
    exposure: 1.75,
  },
  night: {
    sky: ["#101a2e", 0.6],
    sun: ["#8fb0ff", 0.25],
    lamps: 1,
    ambient: ["#ffd2a6", 0.05],
    probe: [1.5, 1],
    exposure: 1.25,
  },
};

const SUN_TARGET = new Vector3(0.1, 0, -0.55);
const SUN_DIRECTION = new Vector3(-5, 4.3, 1.1).normalize();
const SUN_DISTANCE = 9;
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
export const createLighting = (room: Room, shadowSize: number) => {
  const group = new Group();

  const sun = new DirectionalLight();
  const ambient = new DirectionalLight();
  for (const light of [sun, ambient]) {
    Object.assign(light.shadow.camera, {
      left: -4.6,
      right: 4.6,
      top: 4.6,
      bottom: -4.6,
      near: 0.5,
      far: 20,
    });
    light.shadow.normalBias = 0.012;
  }

  const ceilingLamp = new SpotLight("#ffd0a0", 0, 0, 1.25, 0.55, 2);
  const ceilingLampPosition = new Vector3(0, 2.16, -0.35);
  ceilingLamp.target.position.set(0, 0, -0.35);

  const deskLamp = new SpotLight("#ffb46b", 0, 0, 0.95, 0.7, 2);
  const deskLampPosition = new Vector3(1.3, 1.2, -1.62);
  deskLamp.target.position.set(1.2, 0.5, -1.5);

  for (const light of [ceilingLamp, deskLamp]) {
    light.shadow.camera.near = 0.05;
    light.shadow.normalBias = 0.01;
  }

  const lights = [sun, ambient, ceilingLamp, deskLamp];
  for (const light of lights) {
    light.castShadow = true;
    light.shadow.mapSize.setScalar(shadowSize);
    light.shadow.bias = -0.0002;
    light.shadow.autoUpdate = false;
    group.add(light, light.target);
  }

  const bulbMaterial = new MeshBasicMaterial();
  const bulb = new Mesh(new SphereGeometry(0.045, 24, 16), bulbMaterial);
  bulb.position.copy(ceilingLampPosition).y += 0.05;
  group.add(bulb);

  let mood = MOODS.day;

  const apply = (sunWeight: number, ambientWeight: number) => {
    sun.color.set(mood.sun[0]);
    sun.intensity = mood.sun[1] * sunWeight;
    ambient.color.set(mood.ambient[0]);
    // Uniform hemisphere sampling: irradiance = 2π · radiance.
    ambient.intensity = mood.ambient[1] * Math.PI * 2 * ambientWeight;
    ceilingLamp.intensity = 26 * mood.lamps * sunWeight;
    deskLamp.intensity = 5 * mood.lamps * sunWeight;
    room.setCastShadow(sunWeight > 0);
    for (const light of lights) light.shadow.needsUpdate = light.intensity > 0;
  };

  const placeSun = (x: number, y: number) => {
    const side = new Vector3().crossVectors(SUN_DIRECTION, new Vector3(0, 1, 0)).normalize();
    const up = new Vector3().crossVectors(side, SUN_DIRECTION);
    sun.target.position.copy(SUN_TARGET);
    sun.position.copy(SUN_DIRECTION).multiplyScalar(SUN_DISTANCE).add(SUN_TARGET);
    sun.position.addScaledVector(side, x).addScaledVector(up, y);
  };

  return {
    group,
    setTime(time: TimeOfDay) {
      mood = MOODS[time];
      room.setSky(new Color(mood.sky[0]), mood.sky[1]);
      bulbMaterial.color.set("#ffd9ad").multiplyScalar(mood.lamps ? 14 : 0.6);
    },
    get exposure() {
      return mood.exposure;
    },
    get probe() {
      return { moving: mood.probe[0], refining: mood.probe[1] };
    },
    /** One light position per source: what is drawn while the camera moves. */
    preview() {
      placeSun(0, 0);
      ceilingLamp.position.copy(ceilingLampPosition);
      deskLamp.position.copy(deskLampPosition);
      apply(1, 0);
    },
    /** Alternates samples of the lamps and the sun with samples of the ambient light. */
    sample(index: number) {
      const i = index >> 1;
      if (index % 2 === 0) {
        placeSun(...disc(i, SUN_RADIUS));
        const [x, z] = disc(i, 0.07);
        ceilingLamp.position.copy(ceilingLampPosition).add(new Vector3(x, 0, z));
        deskLamp.position.copy(deskLampPosition).add(new Vector3(x * 0.4, 0, z * 0.4));
        apply(2, 0);
        return;
      }
      const y = halton(i + 1, 2);
      const angle = halton(i + 1, 3) * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      ambient.target.position.set(0, 0.6, 0);
      ambient.position
        .set(Math.cos(angle) * r, y, Math.sin(angle) * r)
        .multiplyScalar(9)
        .add(ambient.target.position);
      apply(0, 2);
    },
  };
};

export type Lighting = ReturnType<typeof createLighting>;
