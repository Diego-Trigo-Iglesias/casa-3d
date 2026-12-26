import {
  BoxGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TextureLoader,
} from "three";
import type { BufferGeometry, Material, MeshStandardMaterialParameters } from "three";
import type { RoomSpec } from "../design/design";
import { roomBounds } from "../design/placement";
import { floorFinishes, plasterBump } from "./materials";

const loader = new TextureLoader();

/** PBR set packed as colour, normal and AO/roughness/metalness. `size` = metres per repetition. */
const loadPbr = async (name: string, size: number, anisotropy: number) => {
  const load = async (map: string) => {
    const texture = await loader.loadAsync(`${import.meta.env.BASE_URL}textures/${name}-${map}.webp`);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.setScalar(1 / size);
    texture.anisotropy = anisotropy;
    return texture;
  };
  const [map, normalMap, armMap] = await Promise.all([load("color"), load("normal"), load("arm")]);
  map.colorSpace = SRGBColorSpace;
  return { map, normalMap, aoMap: armMap, roughnessMap: armMap };
};

/** The parquet is downloaded once, the first time a room needs it. The other floors are drawn here. */
export const createFloorLoader = (anisotropy: number) => {
  let parquet: ReturnType<typeof loadPbr> | null = null;
  return async ({ floor, ground }: RoomSpec): Promise<MeshStandardMaterialParameters> => {
    if (floor !== "parquet") return floorFinishes[floor](ground);
    parquet ??= loadPbr("parquet", 1.9, anisotropy);
    // A failed download can be tried again.
    parquet.catch(() => (parquet = null));
    return parquet;
  };
};

/** Plane with UVs in metres, so that a texture keeps its real scale. */
const metricPlane = (width: number, height: number) => {
  const geometry = new PlaneGeometry(width, height);
  const uv = geometry.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * height);
  return geometry;
};

const curtainGeometry = (width: number, height: number) => {
  const geometry = new PlaneGeometry(width, height, 90, 12);
  const position = geometry.attributes.position!;
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) / width + 0.5;
    const v = position.getY(i) / height + 0.5;
    // Folds open up towards the floor.
    const depth = 0.022 + (1 - v) * 0.022;
    position.setZ(i, Math.sin(u * Math.PI * 13) * depth + Math.sin(u * 31 + v * 2.2) * 0.007);
  }
  geometry.computeVertexNormals();
  return geometry;
};

export interface Room {
  group: Group;
  /** Lets the light in without the walls blocking it (see Stage: ambient samples). */
  setCastShadow: (value: boolean) => void;
  setSky: (color: Color, intensity: number) => void;
  dispose: () => void;
}

export const createRoom = (spec: RoomSpec, ground: MeshStandardMaterialParameters): Room => {
  const { width: WIDTH, depth: DEPTH, height } = spec;
  const ROOM = roomBounds(spec);
  const WINDOW = {
    from: ROOM.back + 0.75,
    to: Math.min(0.35, ROOM.front - 0.5),
    bottom: 0.8,
    top: Math.min(2.4, height - 0.3),
  };

  const relief = { bumpMap: plasterBump(), bumpScale: 0.5, roughness: 0.92 };

  const group = new Group();
  const shell: Mesh[] = [];
  const add = (
    geometry: BufferGeometry,
    material: Material,
    place: (mesh: Mesh) => void,
    isShell = false,
  ) => {
    const mesh = new Mesh(geometry, material);
    place(mesh);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    if (isShell) shell.push(mesh);
    return mesh;
  };

  // Single-sided planes: a wall disappears when the camera goes behind it.
  const wallMaterial = new MeshStandardMaterial({ ...relief, color: spec.walls, shadowSide: DoubleSide });
  const accentMaterial = new MeshStandardMaterial({ ...relief, color: spec.accent, shadowSide: DoubleSide });
  const ceilingMaterial = new MeshStandardMaterial({ ...relief, color: "#f6f3ec", shadowSide: DoubleSide });
  const floorMaterial = new MeshStandardMaterial({ ...ground, shadowSide: DoubleSide });
  const trimMaterial = new MeshStandardMaterial({ color: "#f3efe7", roughness: 0.45 });

  const centreZ = (ROOM.front + ROOM.back) / 2;

  add(
    metricPlane(WIDTH, DEPTH),
    floorMaterial,
    (m) => {
      m.rotation.x = -Math.PI / 2;
      m.position.z = centreZ;
    },
    true,
  );
  add(
    metricPlane(WIDTH, DEPTH),
    ceilingMaterial,
    (m) => {
      m.rotation.x = Math.PI / 2;
      m.position.set(0, height, centreZ);
    },
    true,
  );
  add(metricPlane(WIDTH, height), accentMaterial, (m) => m.position.set(0, height / 2, ROOM.back), true);
  add(
    metricPlane(WIDTH, height),
    wallMaterial,
    (m) => {
      m.rotation.y = Math.PI;
      m.position.set(0, height / 2, ROOM.front);
    },
    true,
  );
  add(
    metricPlane(DEPTH, height),
    wallMaterial,
    (m) => {
      m.rotation.y = -Math.PI / 2;
      m.position.set(ROOM.right, height / 2, centreZ);
    },
    true,
  );

  // Left wall with the window opening. Local x runs along -z.
  const outline = new Shape();
  outline.moveTo(-ROOM.front, 0).lineTo(-ROOM.back, 0).lineTo(-ROOM.back, height).lineTo(-ROOM.front, height);
  outline.closePath();
  const hole = new Path();
  hole.moveTo(-WINDOW.to, WINDOW.bottom).lineTo(-WINDOW.from, WINDOW.bottom);
  hole.lineTo(-WINDOW.from, WINDOW.top).lineTo(-WINDOW.to, WINDOW.top);
  hole.closePath();
  outline.holes.push(hole);
  add(
    new ShapeGeometry(outline),
    wallMaterial,
    (m) => {
      m.rotation.y = Math.PI / 2;
      m.position.x = ROOM.left;
    },
    true,
  );

  // Window: reveal, frame and glazing bars.
  const windowWidth = WINDOW.to - WINDOW.from;
  const windowHeight = WINDOW.top - WINDOW.bottom;
  const windowZ = (WINDOW.to + WINDOW.from) / 2;
  const windowY = (WINDOW.top + WINDOW.bottom) / 2;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    add(new BoxGeometry(w, h, d), trimMaterial, (m) => m.position.set(x, y, z));
  const REVEAL = 0.22;
  const outside = ROOM.left - REVEAL / 2;
  box(REVEAL, 0.03, windowWidth, outside, WINDOW.top + 0.015, windowZ);
  box(REVEAL, windowHeight, 0.03, outside, windowY, WINDOW.from - 0.015);
  box(REVEAL, windowHeight, 0.03, outside, windowY, WINDOW.to + 0.015);
  box(REVEAL + 0.1, 0.035, windowWidth + 0.12, outside + 0.05, WINDOW.bottom - 0.017, windowZ);
  const glassX = ROOM.left - 0.14;
  for (const z of [WINDOW.from + 0.03, windowZ, WINDOW.to - 0.03])
    box(0.05, windowHeight, 0.055, glassX, windowY, z);
  for (const y of [WINDOW.bottom + 0.03, WINDOW.top - 0.03])
    box(0.05, 0.055, windowWidth, glassX, y, windowZ);
  box(0.035, 0.03, windowWidth, glassX, WINDOW.bottom + windowHeight * 0.68, windowZ);

  // Skirting boards.
  const SKIRTING = 0.09;
  box(WIDTH, SKIRTING, 0.014, 0, SKIRTING / 2, ROOM.back + 0.007);
  box(0.014, SKIRTING, DEPTH, ROOM.left + 0.007, SKIRTING / 2, centreZ);
  box(0.014, SKIRTING, DEPTH, ROOM.right - 0.007, SKIRTING / 2, centreZ);

  // Curtains.
  const curtainMaterial = new MeshPhysicalMaterial({
    color: "#e9e2d4",
    roughness: 0.95,
    side: DoubleSide,
    sheen: 0.4,
    sheenRoughness: 0.6,
  });
  const CURTAIN_HEIGHT = Math.min(2.6, height - 0.12);
  for (const z of [WINDOW.from - 0.2, WINDOW.to + 0.22]) {
    add(curtainGeometry(0.5, CURTAIN_HEIGHT), curtainMaterial, (m) => {
      m.rotation.y = Math.PI / 2;
      m.position.set(ROOM.left + 0.1, CURTAIN_HEIGHT / 2 + 0.02, z);
    });
  }
  const rodMaterial = new MeshStandardMaterial({ color: "#2b2826", metalness: 0.8, roughness: 0.4 });
  add(new BoxGeometry(0.022, 0.022, windowWidth + 1), rodMaterial, (m) =>
    m.position.set(ROOM.left + 0.1, CURTAIN_HEIGHT + 0.03, windowZ),
  );

  // Sky right behind the window, so that it does not show around the room from outside.
  // It also feeds the ambient light probe.
  const skyMaterial = new MeshBasicMaterial();
  const sky = new Mesh(new PlaneGeometry(windowWidth, windowHeight), skyMaterial);
  sky.rotation.y = Math.PI / 2;
  sky.position.set(ROOM.left - REVEAL, windowY, windowZ);
  group.add(sky);

  return {
    group,
    setCastShadow: (value) => shell.forEach((mesh) => (mesh.castShadow = value)),
    setSky: (color, intensity) => skyMaterial.color.copy(color).multiplyScalar(intensity),
    dispose: () => {
      group.traverse((child) => {
        if (child instanceof Mesh) child.geometry.dispose();
      });
      for (const material of [
        wallMaterial,
        accentMaterial,
        ceilingMaterial,
        floorMaterial,
        trimMaterial,
        curtainMaterial,
        rodMaterial,
        skyMaterial,
      ])
        material.dispose();
    },
  };
};
