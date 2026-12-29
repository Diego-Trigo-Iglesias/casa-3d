import {
  Color,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { BufferGeometry, Material, MeshStandardMaterialParameters, Texture } from "three";
import type { Finish } from "../data/objects";
import { PRINTS } from "../data/patterns";
import type { Pattern, Print } from "../data/patterns";
import type { Covering } from "../design/design";
import { drawTile, TILES } from "./prints";
import * as surfaces from "./surfaces";
import type { Surface } from "./surfaces";

/** What a part looks like, apart from what it is made of. */
export interface Look {
  color: string;
  pattern?: Pattern;
  ink?: string;
}

export const isPrint = (pattern: string | undefined): pattern is Print =>
  pattern !== undefined && Object.hasOwn(PRINTS, pattern);

/** Drawing over a surface, which keeps its threads or its hairs. `growth`: larger than on cloth. */
export const printOn = (surface: Surface, print: Print, paper: string, ink: string, growth = 1) => {
  const side = TILES[print].metres * growth;
  const times = Math.max(1, Math.ceil((surface.metres * 0.7) / side));
  const metres = times * side;
  const pixels = metres > 0.3 ? 1024 : 512;
  const tile = drawTile(print, paper, ink, Math.round(pixels / times));
  const { bumpMap: relief } = surface();
  const weaves = Math.max(1, Math.round(metres / surface.metres));
  const map = surfaces.paint(pixels, pixels, (context) => {
    for (let i = 0; i < times ** 2; i++)
      context.drawImage(tile, (i % times) * tile.width, Math.floor(i / times) * tile.width);
    context.globalCompositeOperation = "multiply";
    for (let i = 0; i < weaves ** 2; i++)
      context.drawImage(
        relief.image as HTMLCanvasElement,
        ((i % weaves) * pixels) / weaves,
        (Math.floor(i / weaves) * pixels) / weaves,
        pixels / weaves,
        pixels / weaves,
      );
  });
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.setScalar(1 / metres);
  const bumpMap = relief.clone();
  bumpMap.repeat.setScalar(weaves / metres);
  return { map, bumpMap };
};

/** Textures that belong to a single material, and go away with it. */
export const ownTextures = (material: Material, ...textures: Texture[]) => {
  material.userData.textures = [...((material.userData.textures as Texture[]) ?? []), ...textures];
};
export const disposeMaterial = (material: Material) => {
  for (const texture of (material.userData.textures ?? []) as Texture[]) texture.dispose();
  material.dispose();
};

const tinted = (surface: Surface, color: string) => ({ ...surface(), color: surface.tint(color) });

/** Cloth of any kind, with a drawing or without it. */
const textile = (
  surface: Surface,
  { color, pattern, ink }: Look,
  parameters: ConstructorParameters<typeof MeshPhysicalMaterial>[0],
) => {
  if (!isPrint(pattern)) return new MeshPhysicalMaterial({ ...tinted(surface, color), ...parameters });
  const print = printOn(surface, pattern, color, ink!);
  const material = new MeshPhysicalMaterial({ ...print, color: surface.tint("#ffffff"), ...parameters });
  ownTextures(material, print.map, print.bumpMap);
  return material;
};

const lighter = (color: string, share: number) => new Color(color).lerp(new Color("#ffffff"), share);

export const plain = (color: string, roughness: number, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });

/** What the main part of a piece is made of. */
export const finishes: Record<Finish, (look: Look) => MeshStandardMaterial> = {
  fabric: (look) =>
    textile(surfaces.threads, look, { bumpScale: 1.6, roughness: 0.95, sheen: 0.3, sheenRoughness: 0.8 }),
  // It shines at the edges, where the pile is seen from the side.
  velvet: (look) =>
    textile(surfaces.velvet, look, {
      bumpScale: 0.6,
      roughness: 0.85,
      sheen: 1,
      sheenColor: lighter(look.color, 0.35),
      sheenRoughness: 0.32,
    }),
  leather: (look) =>
    textile(surfaces.hide, look, {
      bumpScale: 1.1,
      roughness: 0.42,
      clearcoat: 0.18,
      clearcoatRoughness: 0.45,
    }),
  boucle: (look) =>
    textile(surfaces.curls, look, {
      bumpScale: 5,
      roughness: 1,
      sheen: 0.5,
      sheenColor: lighter(look.color, 0.5),
      sheenRoughness: 0.9,
    }),
  fur: (look) =>
    textile(surfaces.hair, look, {
      bumpScale: 3,
      roughness: 0.8,
      sheen: 0.6,
      sheenColor: lighter(look.color, 0.5),
      sheenRoughness: 0.5,
    }),
  wood: ({ color }) => wood(color),
  lacquer: ({ color }) => plain(color, 0.22),
  marble: ({ color }) =>
    new MeshPhysicalMaterial({ map: surfaces.veins().map, color, roughness: 0.16, clearcoat: 0.4 }),
  glass: ({ color }) =>
    Object.assign(plain(color, 0.04), { transparent: true, opacity: 0.38, depthWrite: false }),
};

export const cloth = (color: string) => finishes.fabric({ color });
export const wood = (color: string) => {
  const material = new MeshStandardMaterial({
    ...tinted(surfaces.grain, color),
    roughness: 0.52,
    bumpScale: 0.7,
  });
  // It runs along the boards.
  material.userData.hasGrain = true;
  return material;
};

/** Finishes of a wall that is not just painted. They take its colour. */
const walls: Record<Exclude<Covering, Print>, (color: string) => MeshStandardMaterialParameters> = {
  wood: (color) => ({ ...tinted(surfaces.boards, color), roughness: 0.6, bumpScale: 1.5 }),
  panels: (color) => ({ ...tinted(surfaces.panels, color), roughness: 0.6, bumpScale: 5 }),
  brick: (color) => ({ ...tinted(surfaces.bricks, color), roughness: 0.95, bumpScale: 3 }),
  stone: (color) => ({ ...tinted(surfaces.stones, color), roughness: 0.9, bumpScale: 3 }),
  metro: (color) => ({ ...tinted(surfaces.metro, color), roughness: 0.14, bumpScale: 1.6 }),
  concrete: (color) => ({ ...tinted(surfaces.concrete, color), roughness: 0.85, bumpScale: 1.2 }),
  marble: (color) => ({ map: surfaces.slabs().map, color, roughness: 0.14 }),
};
export const wallFinish = (covering: Covering | undefined, color: string, ink: string) => {
  if (!isPrint(covering)) {
    const relief = { bumpMap: surfaces.plaster().bumpMap, bumpScale: 0.18, roughness: 0.92 };
    return { parameters: covering ? walls[covering](color) : { ...relief, color }, own: [] };
  }
  // On a wall everything is seen from further away.
  const { map, bumpMap } = printOn(surfaces.threads, covering, color, ink, 1.7);
  bumpMap.dispose();
  return { parameters: { map, color: surfaces.threads.tint("#ffffff"), roughness: 0.88 }, own: [map] };
};

/** Finishes of the floor that take their colour from the design. */
export const floorFinishes: Record<string, (color: string) => MeshStandardMaterialParameters> = {
  wood: (color) => ({ ...tinted(surfaces.planks, color), roughness: 0.55, bumpScale: 1 }),
  tiles: (color) => ({ ...tinted(surfaces.tiles, color), roughness: 0.3, bumpScale: 1.5 }),
  // Its light tiles have the colour as it is.
  chess: (color) => ({ ...surfaces.chess(), color, roughness: 0.2, bumpScale: 0 }),
  marble: (color) => ({ map: surfaces.slabs().map, color, roughness: 0.14 }),
  concrete: (color) => ({ ...tinted(surfaces.concrete, color), roughness: 0.5, bumpScale: 0.5 }),
  carpet: (color) => ({ ...tinted(surfaces.pile, color), roughness: 1, bumpScale: 4 }),
};

/**
 * Texture coordinates in metres, projected from the side that each triangle faces, so that the
 * grain has its real size on any piece. `hasGrain`: it runs along the longest side. The rest stay upright.
 */
export const mapInMetres = (source: BufferGeometry, hasGrain = true) => {
  const geometry = source.index ? source.toNonIndexed() : source;
  if (source.userData.isInMetres) return geometry;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new Vector3()).toArray();
  const position = geometry.attributes.position!;
  const uv = geometry.attributes.uv!;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    const normal = b.cross(c).toArray().map(Math.abs);
    const facing = normal.indexOf(Math.max(...normal));
    // Seen from a side, from above and from the front.
    let [along, across] = [
      [2, 1],
      [0, 2],
      [0, 1],
    ][facing] as [number, number];
    if (hasGrain && size[across]! > size[along]!) [along, across] = [across, along];
    for (let corner = i; corner < i + 3; corner++)
      uv.setXY(corner, position.getComponent(corner, along), position.getComponent(corner, across));
  }
  return geometry;
};
