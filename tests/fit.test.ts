import { describe, expect, it } from "bun:test";
import { emptyDesign, salon, studio } from "../src/data/salon";
import { createItem } from "../src/design/design";
import type { Design, Item } from "../src/design/design";
import { checkFit } from "../src/design/fit";
import { BACK } from "../src/design/placement";

/** Room of 4 × 4 m with a door in the middle of the wall at the back. */
const room = { ...emptyDesign().room, width: 4, depth: 4, height: 2.5 };
const door = createItem("door", [0, 0, BACK]);
const warningsOf = (...items: Item[]) =>
  checkFit({ version: 3, room, items } as Design).map(({ text }) => text);
const at = (id: string, x: number, z: number, extra: Partial<Item> = {}) =>
  createItem(id, [x, 0, BACK + z], extra);

describe("¿cabe?", () => {
  it("no se queja de las habitaciones de ejemplo", () => {
    expect(checkFit(salon)).toEqual([]);
    expect(checkFit(studio)).toEqual([]);
  });

  it("avisa cuando dos muebles ocupan el mismo sitio, pero no de una silla en su mesa", () => {
    expect(warningsOf(at("table", 0, 2.5), at("sofa", 0.3, 2.5))[0]).toContain("mismo sitio");
    expect(warningsOf(at("table", 0, 2.5), at("chair", 0, 2.1))).toEqual([]);
  });

  it("no se queja de una alfombra debajo", () => {
    expect(warningsOf(at("rug", 0, 2.5), at("sofa", 0, 2.5))).toEqual([]);
  });

  it("avisa si la puerta tropieza al abrirse", () => {
    expect(warningsOf(door, at("coffee-table", 0, 0.5))[0]).toContain("la puerta tropieza");
    expect(warningsOf(door, at("coffee-table", 0, 2.5))).toEqual([]);
  });

  it("deja libre la esquina de un sofá con chaise longue", () => {
    const sofa = at("chaise-right", 0, 2.5);
    const [width, , depth] = sofa.size!;
    const pouf = at("pouf", -width / 2 + 0.3, 2.5 + depth / 2 - 0.25, { size: [0.4, 0.4, 0.4] });
    expect(warningsOf(sofa, pouf)).toEqual([]);
  });

  it("pide sitio para abrir un armario", () => {
    const wardrobe = at("wardrobe", -1.2, 0.3, { size: [1.5, 2.2, 0.6] });
    expect(warningsOf(wardrobe)).toEqual([]);
    expect(warningsOf(wardrobe, at("sofa", -0.9, 1.3))[0]).toContain("libres delante");
  });

  it("avisa de lo que no se alcanza desde la puerta", () => {
    // A row of furniture from wall to wall, with the bed on the other side.
    const barrier = at("bookcase", 0, 1.6, { size: [3, 2, 0.3] });
    const rest = at("nightstand", -1.75, 1.6, { size: [0.45, 0.5, 0.35] });
    const bed = at("bed", 0.5, 2.95, { size: [1.5, 1, 2] });
    expect(warningsOf(door, bed)).toEqual([]);
    const texts = warningsOf(door, barrier, rest, bed);
    expect(texts.some((text) => text.startsWith("Cama") && text.includes("no se llega"))).toBe(true);
  });

  it("avisa de un mueble más alto que el techo", () => {
    expect(warningsOf(at("wardrobe", 0, 0.3, { size: [1.5, 3, 0.6] }))[0]).toContain("techo");
  });
});
