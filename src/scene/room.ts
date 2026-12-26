import {
  BoxGeometry,
  CanvasTexture,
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
  Vector2,
} from "three";
import type { BufferGeometry, Material, Texture } from "three";

/** Interior size in metres. */
export const ROOM = { left: -2.7, right: 2.7, back: -2.2, front: 4.4, height: 3 } as const;
const WINDOW = { from: -1.45, to: 0.35, bottom: 0.8, top: 2.4 } as const;

const DEPTH = ROOM.front - ROOM.back;
const WIDTH = ROOM.right - ROOM.left;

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

/** Plane with UVs in metres, so that a texture keeps its real scale. */
const metricPlane = (width: number, height: number) => {
  const geometry = new PlaneGeometry(width, height);
  const uv = geometry.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * height);
  return geometry;
};

const weave = (): { map: Texture; bumpMap: Texture } => {
  const size = 512;
  const draw = (paint: (context: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    paint(canvas.getContext("2d")!);
    const texture = new CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(5, 3.6);
    texture.anisotropy = 8;
    return texture;
  };
  const threads = (context: CanvasRenderingContext2D, tone: (light: number) => string) => {
    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        const over = ((x + y) / 8) % 2 === 0;
        context.fillStyle = tone((over ? 0.78 : 0.6) + Math.random() * 0.22);
        context.fillRect(x, y, 8, 8);
      }
    }
  };
  const map = draw((context) =>
    threads(context, (l) => `rgb(${Math.round(222 * l)} ${Math.round(212 * l)} ${Math.round(196 * l)})`),
  );
  map.colorSpace = SRGBColorSpace;
  return {
    map,
    bumpMap: draw((context) => threads(context, (l) => `rgb(${l * 255} ${l * 255} ${l * 255})`)),
  };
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
}

export const createRoom = async (anisotropy: number): Promise<Room> => {
  const [parquet, plaster] = await Promise.all([
    loadPbr("parquet", 1.9, anisotropy),
    loadPbr("plaster", 1.6, anisotropy),
  ]);

  // Painted plaster: only its relief is used, the colour is set for each wall.
  const relief = { normalMap: plaster.normalMap, normalScale: new Vector2(0.45, 0.45), roughness: 0.92 };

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
  const wallMaterial = new MeshStandardMaterial({ ...relief, color: "#efe9df", shadowSide: DoubleSide });
  const accentMaterial = new MeshStandardMaterial({ ...relief, color: "#a9b39c", shadowSide: DoubleSide });
  const ceilingMaterial = new MeshStandardMaterial({ ...relief, color: "#f6f3ec", shadowSide: DoubleSide });
  const floorMaterial = new MeshStandardMaterial({ ...parquet, shadowSide: DoubleSide });
  const trimMaterial = new MeshStandardMaterial({ color: "#f3efe7", roughness: 0.45 });

  const centreZ = (ROOM.front + ROOM.back) / 2;
  const { height } = ROOM;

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
  const CURTAIN_HEIGHT = 2.6;
  for (const z of [WINDOW.from - 0.2, WINDOW.to + 0.22]) {
    add(curtainGeometry(0.5, CURTAIN_HEIGHT), curtainMaterial, (m) => {
      m.rotation.y = Math.PI / 2;
      m.position.set(ROOM.left + 0.1, CURTAIN_HEIGHT / 2 + 0.02, z);
    });
  }
  const rodMaterial = new MeshStandardMaterial({ color: "#2b2826", metalness: 0.8, roughness: 0.4 });
  add(new BoxGeometry(0.022, 0.022, windowWidth + 1), rodMaterial, (m) =>
    m.position.set(ROOM.left + 0.1, 2.63, windowZ),
  );

  // Rug.
  const fabric = weave();
  const rugMaterial = new MeshPhysicalMaterial({
    ...fabric,
    bumpScale: 3,
    roughness: 1,
    sheen: 0.3,
    sheenRoughness: 0.8,
  });
  add(new BoxGeometry(2.5, 0.012, 1.8), rugMaterial, (m) => m.position.set(0, 0.006, -0.3));

  // Sky seen through the window. It also feeds the ambient light probe.
  const skyMaterial = new MeshBasicMaterial({ side: DoubleSide });
  const sky = new Mesh(new PlaneGeometry(9, 6), skyMaterial);
  sky.rotation.y = Math.PI / 2;
  sky.position.set(ROOM.left - 1.4, 2, windowZ);
  group.add(sky);

  return {
    group,
    setCastShadow: (value) => shell.forEach((mesh) => (mesh.castShadow = value)),
    setSky: (color, intensity) => skyMaterial.color.copy(color).multiplyScalar(intensity),
  };
};
