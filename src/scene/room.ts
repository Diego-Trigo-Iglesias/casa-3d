import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from "three";
import type { Material, MeshStandardMaterialParameters, Object3D } from "three";
import { WALLS, wallInk } from "../design/design";
import type { RoomSpec, Wall } from "../design/design";
import type { Opening } from "../design/openings";
import { roomBounds } from "../design/placement";
import { disposeMaterial, floorFinishes, ownTextures, wallFinish } from "./materials";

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
    if (floor !== "parquet") return floorFinishes[floor]!(ground);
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

const SKIRTING = 0.09;

/** What is left of a wall between the doors. */
export const gaps = (wide: number, doors: Pick<Opening, "x">[]) => {
  const result: [from: number, to: number][] = [];
  let from = -wide / 2;
  for (const { x } of [...doors].sort((a, b) => a.x[0] - b.x[0])) {
    if (x[0] > from) result.push([from, x[0]]);
    from = Math.max(from, x[1]);
  }
  if (from < wide / 2) result.push([from, wide / 2]);
  return result;
};

/** Wall in pieces, along the edges of its holes. They may touch each other, unlike those of a `Shape`. */
export const wallGeometry = (wide: number, height: number, holes: Opening[]) => {
  const cuts = (from: number, to: number, edges: number[]) =>
    [...new Set([from, ...edges.filter((edge) => edge > from && edge < to), to])].sort((a, b) => a - b);
  const xs = cuts(
    -wide / 2,
    wide / 2,
    holes.flatMap(({ x }) => x),
  );
  const ys = cuts(
    0,
    height,
    holes.flatMap(({ y }) => y),
  );
  const position = ys.flatMap((y) => xs.flatMap((x) => [x, y, 0]));
  const index: number[] = [];
  for (let row = 0; row < ys.length - 1; row++)
    for (let column = 0; column < xs.length - 1; column++) {
      const [x, y] = [(xs[column]! + xs[column + 1]!) / 2, (ys[row]! + ys[row + 1]!) / 2];
      if (holes.some((hole) => x > hole.x[0] && x < hole.x[1] && y > hole.y[0] && y < hole.y[1])) continue;
      const corner = row * xs.length + column;
      const above = corner + xs.length;
      index.push(corner, corner + 1, above + 1, corner, above + 1, above);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute(
    "normal",
    new Float32BufferAttribute(
      position.map((_, i) => (i % 3 === 2 ? 1 : 0)),
      3,
    ),
  );
  // In metres, so that a texture keeps its real scale.
  geometry.setAttribute(
    "uv",
    new Float32BufferAttribute(
      ys.flatMap((y) => xs.flatMap((x) => [x, y])),
      2,
    ),
  );
  geometry.setIndex(index);
  return geometry;
};

export interface Room {
  group: Group;
  cut: (openings: Opening[]) => void;
  /** Lets the light in without the walls blocking it (see Stage: ambient samples). */
  setCastShadow: (value: boolean) => void;
  dispose: () => void;
}

export const createRoom = (spec: RoomSpec, ground: MeshStandardMaterialParameters): Room => {
  const { width: WIDTH, depth: DEPTH, height } = spec;
  const ROOM = roomBounds(spec);
  const centreZ = (ROOM.front + ROOM.back) / 2;
  const lengthOf = (wall: Wall) => (wall === "back" || wall === "front" ? WIDTH : DEPTH);

  /** Middle of each wall on the floor, and turn that leaves the room towards its +z. */
  const PLACES: Record<Wall, { x: number; z: number; turn: number }> = {
    left: { x: ROOM.left, z: centreZ, turn: Math.PI / 2 },
    front: { x: 0, z: ROOM.front, turn: Math.PI },
    right: { x: ROOM.right, z: centreZ, turn: -Math.PI / 2 },
    back: { x: 0, z: ROOM.back, turn: 0 },
  };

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
  const paint = (...look: Parameters<typeof wallFinish>) => {
    const { parameters, own } = wallFinish(...look);
    const material = new MeshStandardMaterial({ ...parameters, shadowSide: DoubleSide });
    ownTextures(material, ...own);
    return material;
  };
  const cover = (wall: Wall) => paint(spec.coverings?.[wall], spec.walls[wall], wallInk(spec, wall));
  const walls = {
    back: cover("back"),
    left: cover("left"),
    right: cover("right"),
    front: cover("front"),
  };
  const ceilingMaterial = paint(undefined, "#f6f3ec", "");
  const floorMaterial = new MeshStandardMaterial({ ...ground, shadowSide: DoubleSide });
  const trimMaterial = new MeshStandardMaterial({ color: "#f3efe7", roughness: 0.45 });

  add(
    metricPlane(WIDTH, DEPTH),
    floorMaterial,
    (m) => {
      m.name = "floor";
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
  const shapes = {} as Record<Wall, Mesh>;
  for (const wall of WALLS) {
    const { x, z, turn } = PLACES[wall];
    const place = (object: Object3D) => {
      object.rotation.y = turn;
      object.position.set(x, 0, z);
    };
    shapes[wall] = add(new BufferGeometry(), walls[wall], place, true);
    shapes[wall].name = wall;
  }

  /** Opens the holes of the doors and the windows. */
  const cut = (openings: Opening[]) => {
    for (const wall of WALLS) {
      const holes = openings.filter((opening) => opening.wall === wall);
      const wide = lengthOf(wall);
      for (const old of [shapes[wall], ...shapes[wall].children] as Mesh[]) old.geometry.dispose();
      shapes[wall].clear();
      shapes[wall].geometry = wallGeometry(wide, height, holes);
      // Nobody sees the one of the front wall, and it would hide the floor from outside.
      if (wall === "front") continue;
      const doors = holes.filter(({ y }) => y[0] < SKIRTING);
      for (const [from, to] of gaps(wide, doors)) {
        const board = new Mesh(new BoxGeometry(to - from, SKIRTING, 0.014), trimMaterial);
        board.position.set((from + to) / 2, SKIRTING / 2, 0.007);
        board.castShadow = board.receiveShadow = true;
        shapes[wall].add(board);
      }
    }
  };
  return {
    group,
    cut,
    setCastShadow: (value) => shell.forEach((mesh) => (mesh.castShadow = value)),
    dispose: () => {
      group.traverse((child) => {
        if (child instanceof Mesh) child.geometry.dispose();
      });
      for (const material of [...Object.values(walls), ceilingMaterial, floorMaterial, trimMaterial])
        disposeMaterial(material);
    },
  };
};
