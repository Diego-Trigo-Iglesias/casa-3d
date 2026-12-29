import { readdirSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import { ideas } from "../src/data/ideas";
import { findPiece, FINISHES } from "../src/data/objects";
import { PATTERNS, USUAL_COLORS } from "../src/data/patterns";
import { salon } from "../src/data/salon";
import {
  COVERINGS,
  coverWall,
  createItem,
  FLOORS,
  patternsFor,
  setPattern,
  wallInk,
} from "../src/design/design";
import type { Item } from "../src/design/design";
import { readFile } from "../src/design/backup";
import { countNeighbours } from "../src/scene/dye";

const parseDesign = (text: string) => readFile(text)?.rooms[0]?.design ?? null;
const read = (item: Item, room = salon.room) =>
  parseDesign(JSON.stringify({ ...salon, room, items: [item] }));

describe("ideas del catálogo", () => {
  it.each(ideas)("$id se puede poner, guardar y volver a abrir", ({ piece, category, look }) => {
    const item = createItem(piece, [0, 0, 0], look);
    expect(findPiece(piece)!.category).toBe(category);
    expect(read(item)?.items).toEqual([item]);
  });
});

describe("colores, materiales y estampados", () => {
  it("tiene una muestra por acabado y ninguna sin usar", () => {
    const papers = Object.keys(COVERINGS).filter((covering) => !(covering in PATTERNS));
    const names = [
      ...Object.keys(FINISHES).map((finish) => `finish-${finish}`),
      ...Object.keys(PATTERNS).map((pattern) => `pattern-${pattern}`),
      ...Object.keys(FLOORS).map((floor) => `floor-${floor}`),
      ...["paint", ...papers].map((covering) => `wall-${covering}`),
    ];
    expect(readdirSync("public/swatches").sort()).toEqual(names.map((name) => `${name}.webp`).sort());
  });

  it("un estampado trae sus colores, y quitarlo no deja restos", () => {
    const sofa = createItem("sofa", [0, 0, 0], { finish: "fur" });
    const zebra = { ...sofa, ...setPattern(sofa, "zebra") };
    expect([zebra.colors![0], zebra.ink]).toEqual([...USUAL_COLORS.zebra!]);
    expect(read(zebra)).not.toBeNull();
    const plain = { ...zebra, ...setPattern(zebra, "plain") };
    expect(read(plain)?.items[0]).not.toHaveProperty("pattern", "zebra");
  });

  it("solo ofrece dibujos en lo que se puede estampar", () => {
    expect(patternsFor(findPiece("sofa")!, "fabric")).toContain("zebra");
    expect(patternsFor(findPiece("table")!, "wood")).toHaveLength(0);
    expect(patternsFor(findPiece("rug")!, undefined)).toContain("roads");
    expect(patternsFor(findPiece("picture")!, undefined)).not.toContain("roads");
  });

  it("los modelos escaneados cambian solo de lo que admiten", () => {
    const sofa = createItem("sofa-02", [0, 0, 0]);
    expect(read({ ...sofa, colors: ["#a5673a"], finish: "leather" })).not.toBeNull();
    expect(read({ ...sofa, colors: ["#a5673a"], finish: "marble" })).toBeNull();
    expect(read({ ...sofa, colors: ["rojo"], finish: "leather" })).toBeNull();
    const apple = createItem("food-apple-01", [0, 0, 0]);
    expect(read({ ...apple, colors: ["#a5673a"], finish: "leather" })).toBeNull();
  });

  it("el papel pintado guarda el color de su dibujo", () => {
    const room = coverWall(salon.room, "back", "leaves");
    const [paper, ink] = USUAL_COLORS.leaves!;
    expect([room.walls.back, wallInk(room, "back")]).toEqual([paper, ink]);
    const item = createItem("sofa", [0, 0, 0]);
    expect(read(item, { ...room, inks: { back: "#112233" } })?.room.inks).toEqual({ back: "#112233" });
    expect(read(item, { ...room, inks: { back: "url(x)" } })).toBeNull();
  });
});

describe("partes de un modelo escaneado", () => {
  it("cuenta los triángulos que se tocan, todos y los de su misma clase", () => {
    // Three in a strip and one on its own.
    const corners = [0, 1, 2, 1, 2, 3, 2, 3, 4, 7, 8, 9];
    const around = countNeighbours(corners, () => 0);
    expect([0, 1, 2, 3].map(around)).toEqual([3, 3, 3, 1]);
    const alike = countNeighbours(corners, (triangle) => Number(triangle === 1));
    expect(alike(1)).toBe(1);
  });
});
