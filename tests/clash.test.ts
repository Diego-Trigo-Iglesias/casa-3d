import { describe, expect, it } from "bun:test";
import { catalog, findPiece } from "../src/data/objects";
import type { Vec3 } from "../src/data/objects";
import { demoSteps } from "../src/data/demo";
import { emptyDesign, salon, studio } from "../src/data/salon";
import { readFile } from "../src/design/backup";
import { createItem, sizeOf } from "../src/design/design";
import type { Design, Item } from "../src/design/design";
import { checkFit } from "../src/design/fit";
import { clash, footprint, roomBounds, separate, settleInGap, updateApart } from "../src/design/placement";
import { TOLERANCE } from "../src/design/zones";

const clashesOf = ({ items }: Design) =>
  items.flatMap((a, i) =>
    items
      .slice(i + 1)
      .filter((b) => clash(a, b) > TOLERANCE)
      .map((b) => `${a.id} y ${b.id}`),
  );
const withItems = (...items: Item[]): Design => ({ ...emptyDesign(), items });
const find = ({ items }: Design, uid: string) => items.find((item) => item.uid === uid)!;
const rooms = { "sala inicial": studio, "salón de ejemplo": salon };

describe("muebles unos dentro de otros", () => {
  for (const [name, room] of Object.entries(rooms)) {
    it(`la ${name} no tiene ninguno y no se toca al abrirla`, () => {
      expect(clashesOf(room)).toEqual([]);
      expect(separate(room)).toBe(room);
      const bounds = roomBounds(room.room);
      for (const item of room.items.filter(({ id }) => findPiece(id)!.mount === "floor")) {
        const half = footprint(item);
        expect(item.position[0] - half.x).toBeGreaterThanOrEqual(bounds.left);
        expect(item.position[0] + half.x).toBeLessThanOrEqual(bounds.right + TOLERANCE);
      }
    });

    it(`cualquier pieza nueva encuentra hueco en la ${name}`, () => {
      const { back, front } = roomBounds(room.room);
      for (const { id, mount } of catalog) {
        const position: Vec3 = mount === "wall" ? [0, 1.2, back] : [0, 0, (back + front) / 2];
        const placed = settleInGap(createItem(id, position), room);
        expect(clashesOf({ ...room, items: [...room.items, placed] })).toEqual([]);
      }
    });
  }

  it("separa las mesas, las sillas y la cajonera de una habitación guardada, y no quita nada", () => {
    const saved = withItems(
      createItem("table", [-0.6, 0, -1]),
      createItem("table", [-0.4, 0, -1.1]),
      createItem("table", [0.7, 0, -1], { yaw: 90 }),
      createItem("chair", [0.6, 0, -1.2]),
      createItem("chair", [0.9, 0, -1.2]),
      createItem("drawers", [1.2, 0, -1.9]),
    );
    expect(clashesOf(saved).length).toBeGreaterThan(3);
    const apart = separate(saved);
    expect(clashesOf(apart)).toEqual([]);
    expect(checkFit(apart).filter(({ text }) => text.includes("mismo sitio"))).toEqual([]);
    expect(apart.items.map(({ uid }) => uid)).toEqual(saved.items.map(({ uid }) => uid));
    expect(separate(apart)).toBe(apart);
  });

  it("separa habitaciones al azar siempre que quepan", () => {
    const ids = [
      "sofa",
      "chaise-left",
      "armchair",
      "table",
      "chair",
      "chair",
      "drawers",
      "plant",
      "ceiling-lamp",
    ];
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 40; round++) {
      const base = emptyDesign();
      const items = ids.map((id) =>
        createItem(id, [random() * 3 - 1.5, 0, random() * 3 - 1.7], { yaw: Math.floor(random() * 24) * 15 }),
      );
      const room = { ...base.room, width: 6, depth: 6 };
      expect(clashesOf(separate({ ...base, room, items: [...base.items, ...items] }))).toEqual([]);
    }
  });

  it("si no caben, los deja donde estaban", () => {
    const beds = Array.from({ length: 12 }, (_, i) => createItem("bed", [(i % 4) - 1.5, 0, (i >> 2) - 1]));
    expect(separate(withItems(...beds)).items).toHaveLength(12);
  });

  it("al soltar un mueble encima de otro va al lado, con lo que lleva encima", () => {
    const table = createItem("coffee-table", [1, 0, 1]);
    const vase = createItem("vase", [1.2, sizeOf(table)[1], 1]);
    const sofa = createItem("sofa", [0, 0, -1.7]);
    const design = withItems(table, vase, sofa);
    const moved = updateApart(design, { ...table, position: [0, 0, -1.5] });
    expect(clashesOf(moved)).toEqual([]);
    expect(find(moved, sofa.uid)).toEqual(sofa);
    const [x, , z] = find(moved, table.uid).position;
    expect(find(moved, vase.uid).position[0]).toBeCloseTo(x + 0.2);
    expect(find(moved, vase.uid).position[2]).toBeCloseTo(z);
    // Where nothing is in the way it stays.
    expect(find(updateApart(design, { ...table, position: [1, 0, 0.5] }), table.uid).position).toEqual([
      1, 0, 0.5,
    ]);
  });

  it("una silla se mete de frente bajo la mesa, pero no a través de sus patas ni con el respaldo", () => {
    const table = createItem("table", [0, 0, 0]);
    const chair = (position: Vec3) => clash(createItem("chair", position), table);
    expect(chair([0, 0, -0.5])).toBe(0);
    expect(chair([0, 0, -0.2])).toBeGreaterThan(TOLERANCE);
    expect(chair([0.65, 0, -0.45])).toBeGreaterThan(TOLERANCE);
    expect(clash(createItem("armchair", [0, 0, -0.5]), table)).toBeGreaterThan(TOLERANCE);
  });

  it("dos adornos seguidos se ponen uno al lado del otro sobre la mesa", () => {
    const table = createItem("coffee-table", [0, 0, 0]);
    const top = sizeOf(table)[1];
    const first = settleInGap(createItem("vase", [0, top, 0]), withItems(table));
    // The height under the pointer is now the one of the first vase.
    const second = settleInGap(createItem("vase", [0, top + 0.3, 0]), withItems(table, first));
    expect(second.position[1]).toBeCloseTo(top);
    expect(clash(first, second)).toBe(0);
  });
});

it("lo que enseña la demostración se puede guardar y no tiene nada dentro de otra cosa", () => {
  for (const design of demoSteps.flatMap(({ designs }) => designs)) {
    expect(separate(design)).toBe(design);
    expect(readFile(JSON.stringify(design))!.rooms[0]!.design).toEqual(design);
  }
});
