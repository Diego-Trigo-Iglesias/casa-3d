import { BufferAttribute, Mesh, Vector3 } from "three";
import type { BufferGeometry, Material, MeshStandardMaterial, Object3D } from "three";
import type { HomeObject } from "../data/objects";
import { finishOf, inkOf } from "../design/design";
import type { Item } from "../design/design";
import { finishes, ownTextures } from "./materials";

type Color = [number, number, number];
const parse = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as Color;

/** Reads the colours that a model has in its texture. */
const readColors = (image: CanvasImageSource) => {
  const SIDE = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, SIDE, SIDE);
  const { data } = context.getImageData(0, 0, SIDE, SIDE);
  const place = (value: number) => Math.min(SIDE - 1, Math.floor((value - Math.floor(value)) * SIDE));
  return (u: number, v: number) => {
    const at = (place(v) * SIDE + place(u)) * 4;
    return [data[at]!, data[at + 1]!, data[at + 2]!] as Color;
  };
};

/** A smaller share of the triangles around it is a shadow or a stain of the texture, not another material. */
const SPECK = 0.08;

/**
 * Triangles that share corners go together. Returns a function that says how many are with each one.
 * `kindOf`: only those of the same kind are joined.
 */
export const countNeighbours = (corners: ArrayLike<number>, kindOf: (triangle: number) => number) => {
  const parents = new Map<string, string>();
  const top = (key: string): string => {
    const parent = parents.get(key);
    if (parent === undefined || parent === key) return key;
    const root = top(parent);
    parents.set(key, root);
    return root;
  };
  const keyOf = (i: number) => `${kindOf(Math.floor(i / 3))}:${corners[i]}`;
  for (let i = 0; i < corners.length; i += 3)
    for (const other of [i + 1, i + 2]) parents.set(top(keyOf(other)), top(keyOf(i)));
  const counts = new Map<string, number>();
  for (let i = 0; i < corners.length; i += 3) {
    const patch = top(keyOf(i));
    counts.set(patch, (counts.get(patch) ?? 0) + 1);
  }
  return (triangle: number) => counts.get(top(keyOf(triangle * 3)))!;
};

/**
 * The same geometry with its triangles in two groups: first what keeps its material, and then the part that can
 * be changed, which is told apart by its colour. The second texture coordinates are in metres.
 */
const split = (mesh: Mesh, root: Object3D, { from, rest }: NonNullable<HomeObject["dye"]>) => {
  const { map } = mesh.material as MeshStandardMaterial;
  if (!map) return null;
  const colorAt = readColors(map.image as CanvasImageSource);
  const [own, others] = [from.map(parse), rest.map(parse)];
  const distance = (color: Color, options: Color[]) =>
    Math.min(...options.map((other) => Math.hypot(...color.map((channel, i) => channel - other[i]!))));

  const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const { position, uv } = source.attributes as Record<string, BufferAttribute>;
  const count = position!.count;
  const toRoot = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const points = [new Vector3(), new Vector3(), new Vector3()] as const;
  const metres = new Float32Array(count * 2);
  const isOwn: boolean[] = [];
  for (let i = 0; i < count; i += 3) {
    const [u, v] = [0, 1].map(
      (side) =>
        (uv!.getComponent(i, side) + uv!.getComponent(i + 1, side) + uv!.getComponent(i + 2, side)) / 3,
    ) as [number, number];
    const color = colorAt(u, v);
    isOwn.push(distance(color, own) <= distance(color, others));
    points.forEach((corner, at) => corner.fromBufferAttribute(position!, i + at).applyMatrix4(toRoot));
    const [a, b, c] = points;
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).toArray().map(Math.abs);
    const facing = normal.indexOf(Math.max(...normal));
    const [along, across] = [
      [2, 1],
      [0, 2],
      [0, 1],
    ][facing] as [number, number];
    points.forEach((corner, at) =>
      metres.set([corner.getComponent(along), corner.getComponent(across)], (i + at) * 2),
    );
  }
  const corners = mesh.geometry.index?.array ?? Uint32Array.from({ length: count }, (_, i) => i);
  const around = countNeighbours(corners, () => 0);
  const alike = countNeighbours(corners, (triangle) => Number(isOwn[triangle]));
  const groups: [number[], number[]] = [[], []];
  for (let i = 0; i < count; i += 3) {
    const triangle = i / 3;
    const isSpeck = alike(triangle) < around(triangle) * SPECK;
    groups[isOwn[triangle] !== isSpeck ? 1 : 0].push(i, i + 1, i + 2);
  }
  if (!groups[1].length) return null;
  source.setAttribute("uv1", new BufferAttribute(metres, 2));
  source.setIndex(groups.flat());
  source.addGroup(0, groups[0].length, 0);
  source.addGroup(groups[0].length, groups[1].length, 1);
  return source;
};

/** What each model needs, worked out the first time that it changes. */
const geometries = new Map<string, (BufferGeometry | null)[]>();

/** Gives another material and colour to a scanned model. Its folds and seams stay. */
export const dye = (content: Object3D, item: Item, data: HomeObject) => {
  const meshes: Mesh[] = [];
  content.updateWorldMatrix(true, true);
  content.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  const known = geometries.get(item.id) ?? meshes.map((mesh) => split(mesh, content, data.dye!));
  geometries.set(item.id, known);
  meshes.forEach((mesh, i) => {
    const geometry = known[i];
    if (!geometry) return;
    const original = mesh.material as MeshStandardMaterial;
    const material = finishes[finishOf(item)!]({
      color: item.colors![0]!,
      pattern: item.pattern,
      ink: inkOf(item),
    });
    for (const key of ["map", "bumpMap"] as const) {
      const shared = material[key];
      if (!shared) continue;
      const texture = shared.clone();
      texture.channel = 1;
      material[key] = texture;
      ownTextures(material, texture);
    }
    material.normalMap = original.normalMap;
    material.normalScale.copy(original.normalScale);
    mesh.geometry = geometry;
    mesh.material = [original, material] as Material[];
    mesh.userData.dyed = material;
  });
};
