import { CylinderGeometry, SphereGeometry } from "three";
import type { Vec3 } from "../../data/objects";
import { plain, wood } from "../materials";
import { disc, tube } from "../shapes";
import { fittedWardrobe } from "./fitted";
import { glass, legs, METAL, SIDES } from "./workshop";
import type { Builder } from "./workshop";

/** Metres from the fronts to the body behind them. */
const JOINT = 0.0008;

/** Piece with a body and fronts in a grid: chests, bedside tables, sideboards and wardrobes. */
const cabinet =
  ({
    foot,
    column,
    row,
    isDoor = false,
  }: {
    foot: number;
    column: number;
    row: number;
    isDoor?: boolean;
  }): Builder =>
  (workshop) => {
    const { size, colors, main: front, box } = workshop;
    const [width, height, depth] = size;
    const body = wood(colors[1]!);
    const metal = plain(METAL, 0.35, 0.7);
    legs(workshop, foot, 0.04, body);
    // Shallow joints: deeper ones catch reflections that nothing blocks.
    box([width, height - foot, depth - JOINT], [0, (height + foot) / 2, -JOINT / 2], body);
    const columns = Math.max(1, Math.round(width / column));
    const rows = isDoor ? 1 : Math.max(1, Math.round((height - foot) / row));
    const wide = (width - 0.03) / columns;
    const tall = (height - foot - 0.03) / rows;
    for (let i = 0; i < columns; i++) {
      const x = (i + 0.5) * wide - (width - 0.03) / 2;
      for (let j = 0; j < rows; j++) {
        const y = foot + 0.015 + (j + 0.5) * tall;
        box([wide - 0.006, tall - 0.006, 0.02], [x, y, depth / 2 - 0.01], front);
        // The handles of each pair of doors meet in the middle.
        const side = i % 2 === 0 ? 1 : -1;
        if (isDoor)
          box(
            [0.012, Math.min(0.2, tall * 0.4), 0.02],
            [x + side * (wide / 2 - 0.04), y, depth / 2 + 0.01],
            metal,
          );
        else box([Math.min(0.14, wide * 0.4), 0.012, 0.02], [x, y + tall * 0.18, depth / 2 + 0.01], metal);
      }
    }
  };

const bookcase: Builder = ({ size: [width, height, depth], colors, main: boards, box }) => {
  const thickness = 0.022;
  for (const side of SIDES)
    box([thickness, height, depth], [(side * (width - thickness)) / 2, height / 2, 0], boards);
  box([width - thickness * 2, height, 0.01], [0, height / 2, -depth / 2 + 0.005], wood(colors[1]!));
  const levels = Math.max(1, Math.round((height - 0.06) / 0.36));
  for (let i = 0; i <= levels; i++) {
    const y = 0.05 + (i * (height - 0.05 - thickness)) / levels + thickness / 2;
    box([width - thickness * 2, thickness, depth - 0.012], [0, y, 0.005], boards);
  }
  const columns = Math.max(1, Math.round(width / 0.8));
  for (let i = 1; i < columns; i++)
    box(
      [thickness, height - 0.05, depth - 0.02],
      [(i / columns - 0.5) * width, height / 2 + 0.025, 0.002],
      boards,
    );
};

/** Bookcase with glass doors. */
const displayCabinet: Builder = (workshop) => {
  const { size, main: frame, box } = workshop;
  const [width, height, depth] = size;
  bookcase({ ...workshop, size: [width, height, depth - 0.02] });
  const doors = Math.max(1, Math.round(width / 0.5));
  const wide = width / doors;
  const border = 0.045;
  const z = depth / 2 - 0.008;
  const pane = glass();
  for (let i = 0; i < doors; i++) {
    const x = (i + 0.5) * wide - width / 2;
    for (const side of SIDES) {
      box(
        [border, height - 0.06, 0.018],
        [x + side * (wide / 2 - border / 2 - 0.002), height / 2 + 0.02, z],
        frame,
      );
      box(
        [wide - border * 2, border, 0.018],
        [x, height / 2 + 0.02 + side * (height / 2 - 0.03 - border / 2), z],
        frame,
      );
    }
    box([wide - border * 2, height - 0.06 - border * 2, 0.004], [x, height / 2 + 0.02, z], pane);
    const near = i % 2 === 0 ? 1 : -1;
    box(
      [0.012, 0.14, 0.02],
      [x + near * (wide / 2 - border / 2), height / 2, z + 0.018],
      plain(METAL, 0.35, 0.7),
    );
  }
};

/** Open shelves in squares. */
const cubeShelf: Builder = ({ size: [width, height, depth], colors, main: boards, box }) => {
  const thickness = 0.034;
  const columns = Math.max(1, Math.round(width / 0.38));
  const rows = Math.max(1, Math.round(height / 0.38));
  for (let i = 0; i <= columns; i++)
    box([thickness, height, depth], [(i / columns - 0.5) * (width - thickness), height / 2, 0], boards);
  for (let i = 0; i <= rows; i++)
    box(
      [width - 0.002, thickness, depth - 0.002],
      [0, thickness / 2 + (i / rows) * (height - thickness), 0],
      boards,
    );
  box([width - 0.01, height - 0.01, 0.006], [0, height / 2, -depth / 2 + 0.004], wood(colors[1]!));
};

/** Board on the wall, with its two brackets. */
const wallShelf: Builder = ({ size: [width, height, depth], colors, main, box }) => {
  box([width, 0.03, depth], [0, height - 0.015, 0], main);
  const metal = plain(colors[1]!, 0.4, 0.6);
  for (const side of SIDES)
    box([0.022, height - 0.03, depth * 0.8], [side * width * 0.36, (height - 0.03) / 2, -depth * 0.1], metal);
};

const coatRack: Builder = ({ size: [width, height, depth], main: frame, part }) => {
  part(new CylinderGeometry(0.018, 0.022, height, 20), [0, height / 2, 0], frame);
  part(disc(width * 0.8, 0.03, depth * 0.8, 0.012), [0, 0, 0], frame);
  part(new SphereGeometry(0.028, 20, 14), [0, height - 0.028, 0], frame);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    const base = height - (i % 2 === 0 ? 0.12 : 0.34);
    const point = (out: number, up: number): Vec3 => [
      (x * out * width) / 2,
      base + up,
      (z * out * depth) / 2,
    ];
    part(tube([point(0, 0), point(0.5, 0.01), point(0.95, 0.09)], 0.009), [0, 0, 0], frame);
  }
};

export const storage: Record<string, Builder> = {
  nightstand: cabinet({ foot: 0.12, column: 0.8, row: 0.22 }),
  drawers: cabinet({ foot: 0.1, column: 0.6, row: 0.22 }),
  sideboard: cabinet({ foot: 0.12, column: 0.5, row: 1, isDoor: true }),
  wardrobe: cabinet({ foot: 0.05, column: 0.5, row: 1, isDoor: true }),
  "fitted-wardrobe": fittedWardrobe,
  bookcase,
  "display-cabinet": displayCabinet,
  "cube-shelf": cubeShelf,
  "wall-shelf": wallShelf,
  "coat-rack": coatRack,
};
