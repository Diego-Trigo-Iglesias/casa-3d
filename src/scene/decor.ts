import {
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BufferGeometry, Material, Texture } from "three";
import { findPiece } from "../data/objects";
import type { CustomObject, Vec3 } from "../data/objects";
import type { Item, Pattern } from "../design/design";
import { builders } from "./pieces";
import type { Workshop } from "./pieces/workshop";
import { finishes, mapInMetres, paint, plain, threadBump, wood } from "./materials";

/** Draws in metres, from the top left corner of the rug. */
const PATTERNS: Record<Pattern, (context: CanvasRenderingContext2D, width: number, depth: number) => void> = {
  plain: () => {},
  border: (context, width, depth) => {
    context.lineWidth = 0.07;
    context.strokeRect(0.12, 0.12, width - 0.24, depth - 0.24);
    context.lineWidth = 0.015;
    context.strokeRect(0.2, 0.2, width - 0.4, depth - 0.4);
  },
  stripes: (context, width, depth) => {
    for (let x = 0.1; x < width; x += 0.3) context.fillRect(x, 0, 0.12, depth);
  },
  checks: (context, width, depth) => {
    const side = 0.25;
    for (let row = 0; row * side < depth; row++)
      for (let column = row % 2; column * side < width; column += 2)
        context.fillRect(column * side, row * side, side, side);
  },
  diamonds: (context, width, depth) => {
    context.lineWidth = 0.025;
    context.beginPath();
    for (let x = -depth; x < width + depth; x += 0.4) {
      context.moveTo(x, 0);
      context.lineTo(x + depth, depth);
      context.moveTo(x, 0);
      context.lineTo(x - depth, depth);
    }
    context.stroke();
  },
};

const rugTexture = ({ colors, pattern = "plain" }: Item, width: number, depth: number) => {
  const scale = Math.min(300, 1024 / Math.max(width, depth));
  return paint(Math.round(width * scale), Math.round(depth * scale), (context) => {
    context.scale(scale, scale);
    context.fillStyle = colors![0]!;
    context.fillRect(0, 0, width, depth);
    context.fillStyle = context.strokeStyle = colors![1]!;
    PATTERNS[pattern](context, width, depth);
  });
};

const printTexture = ([paper, ink]: string[], width: number, height: number) =>
  paint(512, Math.round((512 * height) / width), (context) => {
    const { width: w, height: h } = context.canvas;
    context.fillStyle = "#f4efe6";
    context.fillRect(0, 0, w, h);
    context.fillStyle = paper!;
    context.beginPath();
    context.arc(w * 0.58, h * 0.4, Math.min(w, h) * 0.24, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = ink!;
    context.globalAlpha = 0.75;
    context.beginPath();
    context.moveTo(0, h * 0.78);
    context.bezierCurveTo(w * 0.3, h * 0.5, w * 0.55, h * 0.95, w, h * 0.62);
    context.lineTo(w, h);
    context.lineTo(0, h);
    context.fill();
  });

/** The only textures that belong to a single piece. The rest are shared. */
const loadImage = async ({ image }: Item, draw: () => Texture) => {
  const texture = image ? await new TextureLoader().loadAsync(image) : draw();
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

const createRug = async (item: Item) => {
  const [width, height, depth] = item.size!;
  const map = await loadImage(item, () => rugTexture(item, width, depth));
  const bumpMap = threadBump().clone();
  bumpMap.repeat.set(width / 0.16, depth / 0.16);
  const top = new MeshPhysicalMaterial({
    map,
    bumpMap,
    bumpScale: 2.5,
    roughness: 1,
    sheen: 0.3,
    sheenRoughness: 0.8,
  });
  const edge = plain(item.colors![0]!, 1);
  const mesh = item.round
    ? new Mesh(new CylinderGeometry(0.5, 0.5, height, 72), [edge, top, edge])
    : new Mesh(new BoxGeometry(width, height, depth), [edge, edge, top, edge, edge, edge]);
  if (item.round) mesh.scale.set(width, 1, depth);
  mesh.position.y = height / 2;
  mesh.userData.textures = [map, bumpMap];
  return [mesh];
};

const createPicture = async (item: Item) => {
  const [width, height, depth] = item.size!;
  const border = Math.min(0.03, width * 0.08);
  const map = await loadImage(item, () => printTexture(item.colors!, width, height));
  const print = new Mesh(
    new PlaneGeometry(width - border, height - border),
    new MeshStandardMaterial({ map, roughness: 0.6 }),
  );
  print.position.set(0, height / 2, depth * 0.1);
  print.userData.textures = [map];
  const frame = build(item, ({ box, colors }) => {
    const material = wood(colors[1]!);
    for (const side of [-1, 1]) {
      box([width, border, depth], [0, height / 2 + (side * (height - border)) / 2, 0], material);
      box([border, height - border * 2, depth], [(side * (width - border)) / 2, height / 2, 0], material);
    }
  });
  return [print, ...frame];
};

/** Runs a builder and joins its parts, so that each material is drawn in a single call. */
const build = (item: Item, builder: (workshop: Workshop) => void) => {
  const parts = new Map<Material, BufferGeometry[]>();
  const part = (geometry: BufferGeometry, position: Vec3, material: Material, turn: Vec3 = [0, 0, 0]) => {
    const placed = mapInMetres(geometry);
    const rotation = new Quaternion().setFromEuler(new Euler(...turn));
    placed.applyMatrix4(new Matrix4().compose(new Vector3(...position), rotation, new Vector3(1, 1, 1)));
    parts.set(material, [...(parts.get(material) ?? []), placed]);
  };
  const glowing = new Map<Material, string>();
  const outside = new MeshBasicMaterial();
  const usual = (findPiece(item.id) as CustomObject).finishes?.[0];
  builder({
    item,
    size: item.size!,
    colors: item.colors!,
    get main() {
      return finishes[item.finish ?? usual ?? "wood"](item.colors![0]!);
    },
    part,
    box: (size, position, material, turn) => part(new BoxGeometry(...size), position, material, turn),
    soft: (size, position, material, radius, turn) =>
      part(new RoundedBoxGeometry(...size, 3, radius), position, material, turn),
    shade: (geometry, position, color) => {
      const material = new MeshStandardMaterial({ color, roughness: 0.9, side: DoubleSide });
      glowing.set(material, color);
      part(geometry, position, material);
    },
    sky: (geometry, position) => part(geometry, position, outside),
  });
  return [...parts].map(([material, geometries]) => {
    const mesh = new Mesh(mergeGeometries(geometries), material);
    for (const geometry of geometries) geometry.dispose();
    mesh.userData.glow = glowing.get(material);
    mesh.userData.isSky = material === outside;
    return mesh;
  });
};

/** Builds the pieces that are made to measure. Origin: bottom centre, facing +z. */
export const createDecor = async (item: Item): Promise<Group> => {
  const special: Record<string, (item: Item) => Promise<Mesh[]>> = { rug: createRug, picture: createPicture };
  const meshes = await (special[item.id]?.(item) ?? build(item, builders[item.id]!));
  for (const mesh of meshes) {
    mesh.receiveShadow = true;
    // Glass lets the light through.
    mesh.castShadow = !(mesh.material as Material).transparent && !mesh.userData.isSky;
  }
  return new Group().add(...meshes);
};

export const disposeDecor = (group: Group) =>
  group.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    child.geometry.dispose();
    for (const material of [child.material].flat() as Material[]) material.dispose();
    for (const texture of (child.userData.textures ?? []) as Texture[]) texture.dispose();
  });
