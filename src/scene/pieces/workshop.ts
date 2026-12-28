import { CylinderGeometry } from "three";
import { plain } from "../materials";
import type { Vec3 } from "../../data/objects";
import type { Item } from "../../design/design";
import type { BufferGeometry, Material } from "three";

/** Tools that a builder uses to add parts. Positions are the centre of each part. */
export interface Workshop {
  item: Item;
  size: Vec3;
  colors: string[];
  /** Material of the main part: the finish that the piece has, with its first colour. */
  main: Material;
  box: (size: Vec3, position: Vec3, material: Material, turn?: Vec3) => void;
  /** Box with round edges. */
  soft: (size: Vec3, position: Vec3, material: Material, radius: number, turn?: Vec3) => void;
  part: (geometry: BufferGeometry, position: Vec3, material: Material, turn?: Vec3) => void;
  /** Lampshade: lets light through at night. */
  shade: (geometry: BufferGeometry, position: Vec3, color: string) => void;
  /** What is seen through a window: it shines with the light of outside. */
  sky: (geometry: BufferGeometry, position: Vec3) => void;
}

export type Builder = (workshop: Workshop) => void;

export const SIDES = [-1, 1] as const;

export const METAL = "#3a3633";

export const DARK_WOOD = "#4a3a2e";

export const chrome = () => plain("#c9ccce", 0.18, 0.95);
export const ceramic = (color: string) => plain(color, 0.16);
export const glass = () => {
  const material = plain("#dfeceb", 0.05);
  return Object.assign(material, { transparent: true, opacity: 0.16, depthWrite: false });
};

export const legs = (
  { size: [width, , depth], box }: Workshop,
  height: number,
  thickness: number,
  material: Material,
) => {
  for (const x of SIDES)
    for (const z of SIDES)
      box(
        [thickness, height, thickness],
        [x * (width / 2 - thickness), height / 2, z * (depth / 2 - thickness)],
        material,
      );
};

/** Lean of the legs that open towards the floor, in radians. */
export const LEAN = 0.16;

/** Four legs that open towards the floor, under a round top. `spread`: share of the piece they take there. */
export const splayedLegs = (
  { size: [width, , depth], part }: Workshop,
  height: number,
  thickness: number,
  spread: number,
  material: Material,
) => {
  const drop = height * Math.tan(LEAN);
  for (const x of SIDES)
    for (const z of SIDES) {
      const footX = (x * (width * spread - thickness)) / 2;
      const footZ = (z * (depth * spread - thickness)) / 2;
      const turn: Vec3 = [-z * LEAN, 0, x * LEAN];
      part(
        new CylinderGeometry(thickness / 2, thickness * 0.35, height / Math.cos(LEAN), 16),
        [footX - (x * drop) / 2, height / 2, footZ - (z * drop) / 2],
        material,
        turn,
      );
    }
};
