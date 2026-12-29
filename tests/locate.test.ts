import { describe, expect, it } from "bun:test";
import { findPiece, kindOf } from "../src/data/objects";
import { paintAll, sizeOf } from "../src/design/design";
import type { Item } from "../src/design/design";
import { footprint, roomBounds } from "../src/design/placement";
import { solveView } from "../src/photo/geometry";
import type { Quad } from "../src/photo/geometry";
import { buildDesign } from "../src/photo/suggest";
import type { Suggestion } from "../src/photo/suggest";

const image = { width: 1200, height: 900 };
const look = { walls: paintAll("#ffffff"), floor: "wood", ground: "#ffffff" } as const;
const wall: Quad = [
  [260, 190],
  [980, 170],
  [975, 640],
  [265, 620],
];
const KINDS = [
  "sofa",
  "armchair",
  "wood-chair",
  "table",
  "coffee-table",
  "drawers",
  "bed",
  "bookcase",
  "tv",
  "picture",
  "window",
  "curtain",
  "rug",
  "plant",
  "vase",
  "table-lamp",
  "ceiling-lamp",
];

/** Repeatable chance, so that a failure can be seen again. */
const chance = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

/** Metres that two pieces go into each other, along the axis where it is least. */
const depthOf = (a: Item, b: Item) => {
  const [half, other] = [footprint(a), footprint(b)];
  return Math.min(
    half.x + other.x - Math.abs(a.position[0] - b.position[0]),
    half.z + other.z - Math.abs(a.position[2] - b.position[2]),
    Math.min(a.position[1] + sizeOf(a)[1], b.position[1] + sizeOf(b)[1]) -
      Math.max(a.position[1], b.position[1]),
  );
};

/** Metres that may be shared: chairs go under tables, curtains cover windows and rugs lie under everything. */
const allowed = (a: Item, b: Item) => {
  const has = (test: (item: Item) => boolean) => test(a) || test(b);
  if (has(({ id }) => id === "rug")) return Infinity;
  if (has(({ id }) => id === "curtain") && has(({ id }) => findPiece(id)?.opening === "glass"))
    return Infinity;
  const isTable = ({ id }: Item) => findPiece(id)?.category === "mesas";
  return has(({ id }) => kindOf(id) === "chair") && has(isTable) ? 0.3 : 0.05;
};

describe("una sala que tiene sentido", () => {
  it("no mete unos muebles en otros ni los saca de la sala, se detecte lo que se detecte", () => {
    const view = solveView(wall, image, 2.5)!;
    const problems: string[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const next = chance(seed * 7919);
      const seen = Array.from({ length: 12 }, (): Suggestion => {
        const [x, y] = [next() * 1000, 150 + next() * 550];
        const id = KINDS[Math.floor(next() * KINDS.length)]!;
        const box = {
          xmin: x,
          ymin: y,
          xmax: x + 60 + next() * 500,
          ymax: Math.min(900, y + 60 + next() * 400),
        };
        return { id, box } as Suggestion;
      });
      const { room, items } = buildDesign(view, seen, look);
      const { left, right, back, front } = roomBounds(room);
      items.forEach((item, i) => {
        const { x, z } = footprint(item);
        const isInside =
          item.position[0] - x > left - 0.15 &&
          item.position[0] + x < right + 0.15 &&
          item.position[2] - z > back - 0.15 &&
          item.position[2] + z < front + 0.15;
        if (!isInside) problems.push(`${seed}: ${item.id} fuera de la sala`);
        for (const other of items.slice(i + 1))
          if (depthOf(item, other) > allowed(item, other))
            problems.push(`${seed}: ${item.id} dentro de ${other.id}`);
      });
    }
    expect(problems).toEqual([]);
  });
});
