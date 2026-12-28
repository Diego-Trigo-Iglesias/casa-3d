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
  Vector3,
} from "three";
import type { BufferGeometry, Material, MeshStandardMaterialParameters } from "three";
import { WALLS } from "../design/design";
import type { RoomSpec, Wall } from "../design/design";
import { roomBounds } from "../design/placement";
import { floorFinishes, plasterBump, wallCoverings } from "./materials";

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
  /** Floor under the middle of the window, and turn of its wall from the left one. */
  window: { position: Vector3; turn: number };
  /** Lets the light in without the walls blocking it (see Stage: ambient samples). */
  setCastShadow: (value: boolean) => void;
  setSky: (color: Color, intensity: number) => void;
  /** Hides the window together with its wall when seen from outside. */
  lookFrom: (camera: Vector3) => void;
  dispose: () => void;
}

export const createRoom = (spec: RoomSpec, ground: MeshStandardMaterialParameters): Room => {
  const { width: WIDTH, depth: DEPTH, height } = spec;
  const ROOM = roomBounds(spec);
  const centreZ = (ROOM.front + ROOM.back) / 2;
  const side = spec.window ?? "left";
  const isAcross = side === "back" || side === "front";
  const length = isAcross ? WIDTH : DEPTH;
  // Along the wall, from its middle. On the left it stays next to the back wall, however deep the room is.
  const [from, to] =
    side === "left"
      ? [ROOM.back + 0.75 - centreZ, Math.min(0.35, ROOM.front - 0.5) - centreZ]
      : [-Math.min(0.9, length / 2 - 0.5), Math.min(0.9, length / 2 - 0.5)];
  const WINDOW = { from, to, bottom: 0.8, top: Math.min(2.4, height - 0.3) };

  /** Middle of each wall on the floor, and turn that leaves the room towards its +x. */
  const PLACES: Record<Wall, { x: number; z: number; turn: number }> = {
    left: { x: ROOM.left, z: centreZ, turn: 0 },
    front: { x: 0, z: ROOM.front, turn: Math.PI / 2 },
    right: { x: ROOM.right, z: centreZ, turn: Math.PI },
    back: { x: 0, z: ROOM.back, turn: -Math.PI / 2 },
  };

  const relief = { bumpMap: plasterBump(), bumpScale: 0.18, roughness: 0.92 };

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
    if (isShell) {
      shell.push(mesh);
      // Drawn last, because the furniture hides much of it.
      mesh.renderOrder = 1;
    }
    return mesh;
  };

  // Single-sided planes: a wall disappears when the camera goes behind it.
  const paint = (color: string, finish: MeshStandardMaterialParameters = relief) =>
    new MeshStandardMaterial({ ...finish, color, shadowSide: DoubleSide });
  const cover = (wall: Wall) => {
    const covering = spec.coverings?.[wall];
    return paint(spec.walls[wall], covering && wallCoverings[covering]());
  };
  const walls = {
    back: cover("back"),
    left: cover("left"),
    right: cover("right"),
    front: cover("front"),
  };
  const ceilingMaterial = paint("#f6f3ec");
  const floorMaterial = new MeshStandardMaterial({ ...ground, shadowSide: DoubleSide });
  const trimMaterial = new MeshStandardMaterial({ color: "#f3efe7", roughness: 0.45 });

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
  for (const wall of WALLS) {
    const { x, z, turn } = PLACES[wall];
    const wide = wall === "back" || wall === "front" ? WIDTH : DEPTH;
    // Local x runs along -z of the wall, and local y starts at the floor.
    const outline = new Shape();
    outline
      .moveTo(-wide / 2, 0)
      .lineTo(wide / 2, 0)
      .lineTo(wide / 2, height)
      .lineTo(-wide / 2, height);
    outline.closePath();
    if (wall === side) {
      const hole = new Path();
      hole.moveTo(-WINDOW.to, WINDOW.bottom).lineTo(-WINDOW.from, WINDOW.bottom);
      hole.lineTo(-WINDOW.from, WINDOW.top).lineTo(-WINDOW.to, WINDOW.top);
      hole.closePath();
      outline.holes.push(hole);
    }
    add(
      new ShapeGeometry(outline),
      walls[wall],
      (m) => {
        m.rotation.y = turn + Math.PI / 2;
        m.position.set(x, 0, z);
      },
      true,
    );
  }

  // Window: reveal, frame and glazing bars. Built for a wall at x = 0 with the room towards +x.
  const opening = new Group();
  opening.position.set(PLACES[side].x, 0, PLACES[side].z);
  opening.rotation.y = PLACES[side].turn;
  group.add(opening);
  const windowWidth = WINDOW.to - WINDOW.from;
  const windowHeight = WINDOW.top - WINDOW.bottom;
  const windowZ = (WINDOW.to + WINDOW.from) / 2;
  const windowY = (WINDOW.top + WINDOW.bottom) / 2;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    add(new BoxGeometry(w, h, d), trimMaterial, (m) => m.position.set(x, y, z));
  const inOpening = (mesh: Mesh) => opening.add(mesh);
  const REVEAL = 0.22;
  const outside = -REVEAL / 2;
  inOpening(box(REVEAL, 0.03, windowWidth, outside, WINDOW.top + 0.015, windowZ));
  inOpening(box(REVEAL, windowHeight, 0.03, outside, windowY, WINDOW.from - 0.015));
  inOpening(box(REVEAL, windowHeight, 0.03, outside, windowY, WINDOW.to + 0.015));
  inOpening(box(REVEAL + 0.1, 0.035, windowWidth + 0.12, outside + 0.05, WINDOW.bottom - 0.017, windowZ));
  const glassX = -0.14;
  for (const z of [WINDOW.from + 0.03, windowZ, WINDOW.to - 0.03])
    inOpening(box(0.05, windowHeight, 0.055, glassX, windowY, z));
  for (const y of [WINDOW.bottom + 0.03, WINDOW.top - 0.03])
    inOpening(box(0.05, 0.055, windowWidth, glassX, y, windowZ));
  inOpening(box(0.035, 0.03, windowWidth, glassX, WINDOW.bottom + windowHeight * 0.68, windowZ));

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
    const curtain = add(curtainGeometry(0.5, CURTAIN_HEIGHT), curtainMaterial, (m) => {
      m.rotation.y = Math.PI / 2;
      m.position.set(0.1, CURTAIN_HEIGHT / 2 + 0.02, z);
    });
    inOpening(curtain);
  }
  const rodMaterial = new MeshStandardMaterial({ color: "#2b2826", metalness: 0.8, roughness: 0.4 });
  const rod = add(new BoxGeometry(0.022, 0.022, windowWidth + 1), rodMaterial, (m) =>
    m.position.set(0.1, CURTAIN_HEIGHT + 0.03, windowZ),
  );
  inOpening(rod);

  // Sky right behind the window, so that it does not show around the room from outside.
  // It also feeds the ambient light probe.
  const skyMaterial = new MeshBasicMaterial();
  const sky = new Mesh(new PlaneGeometry(windowWidth, windowHeight), skyMaterial);
  sky.rotation.y = Math.PI / 2;
  sky.position.set(-REVEAL, windowY, windowZ);
  opening.add(sky);

  opening.updateMatrixWorld();
  return {
    group,
    window: {
      position: opening.localToWorld(new Vector3(0, 0, windowZ)),
      turn: PLACES[side].turn,
    },
    setCastShadow: (value) => shell.forEach((mesh) => (mesh.castShadow = value)),
    lookFrom: (camera) => (opening.visible = opening.worldToLocal(camera.clone()).x > -REVEAL),
    setSky: (color, intensity) => skyMaterial.color.copy(color).multiplyScalar(intensity),
    dispose: () => {
      group.traverse((child) => {
        if (child instanceof Mesh) child.geometry.dispose();
      });
      for (const material of [
        ...Object.values(walls),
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
