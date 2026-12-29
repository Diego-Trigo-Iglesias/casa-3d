import {
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Shape,
  SplineCurve,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BufferGeometry, Material, Texture } from "three";
import type { Vec3 } from "../data/objects";
import { finishOf, inkOf, patternOf } from "../design/design";
import type { Item } from "../design/design";
import { ARTS, RUG_DESIGNS } from "../data/patterns";
import type { Art, RugDesign } from "../data/patterns";
import { builders } from "./pieces";
import type { Workshop } from "./pieces/workshop";
import { hideOutline, PAPER, PICTURES, RUGS } from "./designs";
import { disposeMaterial, finishes, isPrint, mapInMetres, ownTextures, plain, wood } from "./materials";
import { drawTile, TILES } from "./prints";
import { hair, paint, pile } from "./surfaces";

const rugTexture = (item: Item, width: number, depth: number) => {
  const pattern = patternOf(item);
  const [paper, ink] = item.colors as [string, string];
  const scale = Math.min(420, 1536 / Math.max(width, depth));
  return paint(Math.round(width * scale), Math.round(depth * scale), (context) => {
    context.save();
    context.scale(scale, scale);
    context.fillStyle = paper;
    context.fillRect(0, 0, width, depth);
    if (Object.hasOwn(RUG_DESIGNS, pattern)) RUGS[pattern as RugDesign](context, width, depth, paper, ink);
    if (isPrint(pattern)) {
      const { metres } = TILES[pattern];
      const tile = drawTile(pattern, paper, ink, 512);
      // From the middle, so that both edges are the same.
      for (let x = (width / 2) % metres; x - metres < width; x += metres)
        for (let y = (depth / 2) % metres; y - metres < depth; y += metres)
          context.drawImage(tile, x - metres, y - metres, metres, metres);
    }
    context.restore();
  });
};

const printTexture = (item: Item, width: number, height: number) => {
  const art = patternOf(item);
  const scale = 1024 / Math.max(width, height);
  return paint(Math.round(width * scale), Math.round(height * scale), (context) => {
    const { width: w, height: h } = context.canvas;
    context.fillStyle = PAPER;
    context.fillRect(0, 0, w, h);
    PICTURES[Object.hasOwn(ARTS, art) ? (art as Art) : "sun"](context, w, h, item.colors![0]!, inkOf(item));
  });
};

/** The only textures that belong to a single piece. The rest are shared. */
const loadImage = async ({ image }: Item, draw: () => Texture) => {
  const texture = image ? await new TextureLoader().loadAsync(image) : draw();
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

/** Flat skin with the shape of the animal, from -0.5 to 0.5 in both directions. */
const skinGeometry = (width: number, height: number, depth: number) => {
  const shape = new Shape(new SplineCurve(hideOutline().map(([x, y]) => new Vector2(x, -y))).getPoints(220));
  const geometry = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  const uv = geometry.attributes.uv!;
  const position = geometry.attributes.position!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) + 0.5, position.getY(i) + 0.5);
  return geometry
    .rotateX(-Math.PI / 2)
    .translate(0, -height / 2, 0)
    .scale(width, 1, depth);
};

const createRug = async (item: Item) => {
  const [width, height, depth] = item.size!;
  const map = await loadImage(item, () => rugTexture(item, width, depth));
  const isSkin = !item.image && /-skin$/.test(patternOf(item));
  const surface = isSkin ? hair : pile;
  const bumpMap = surface().bumpMap.clone();
  bumpMap.repeat.set(width / surface.metres, depth / surface.metres);
  const top = new MeshPhysicalMaterial({
    map,
    bumpMap,
    bumpScale: 3,
    roughness: 1,
    sheen: 0.3,
    sheenRoughness: 0.8,
  });
  ownTextures(top, map, bumpMap);
  const edge = plain(item.colors![0]!, 1);
  const mesh = isSkin
    ? new Mesh(skinGeometry(width, height, depth), [top, edge])
    : item.round
      ? new Mesh(new CylinderGeometry(0.5, 0.5, height, 72), [edge, top, edge])
      : new Mesh(new BoxGeometry(width, height, depth), [edge, edge, top, edge, edge, edge]);
  if (item.round && !isSkin) mesh.scale.set(width, 1, depth);
  mesh.position.y = height / 2;
  return [mesh];
};

const createPicture = async (item: Item) => {
  const [width, height, depth] = item.size!;
  const border = Math.min(0.03, width * 0.08);
  const map = await loadImage(item, () => printTexture(item, width, height));
  const paper = new MeshStandardMaterial({ map, roughness: 0.6 });
  ownTextures(paper, map);
  const print = new Mesh(new PlaneGeometry(width - border, height - border), paper);
  print.position.set(0, height / 2, depth * 0.1);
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
    const placed = mapInMetres(geometry, material.userData.hasGrain as boolean);
    const rotation = new Quaternion().setFromEuler(new Euler(...turn));
    placed.applyMatrix4(new Matrix4().compose(new Vector3(...position), rotation, new Vector3(1, 1, 1)));
    parts.set(material, [...(parts.get(material) ?? []), placed]);
  };
  const glowing = new Map<Material, string>();
  const outside = new MeshBasicMaterial();
  let main: Material | undefined;
  builder({
    item,
    size: item.size!,
    colors: item.colors!,
    get main() {
      return (main ??= finishes[finishOf(item) ?? "wood"]({
        color: item.colors![0]!,
        pattern: item.pattern,
        ink: inkOf(item),
      }));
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
    for (const material of [child.material].flat() as Material[]) disposeMaterial(material);
  });
