import { describe, expect, it } from "vitest";
import { salon, studio } from "../src/data/salon";
import { createItem, emptyDesign, History, parseArticles, parseDesign, sizeOf } from "../src/design/design";
import type { Design, Item } from "../src/design/design";
import type { Vec3 } from "../src/data/objects";
import {
  footprint,
  removeItem,
  roomBounds,
  settle,
  settleInGap,
  updateItem,
  updateRoom,
} from "../src/design/placement";

const find = (design: Design, id: string) => design.items.find((item) => item.id === id)!;
const withItems = (...items: Item[]): Design => ({ ...emptyDesign(), items });

describe("proyecto", () => {
  it.each([salon, studio])("se guarda y se recupera igual", (design) => {
    expect(parseDesign(JSON.stringify(design))).toEqual(design);
  });

  const change = (edit: (design: any) => void) => {
    const design = structuredClone(salon);
    edit(design);
    return JSON.stringify(design);
  };
  it.each([
    ["texto que no es JSON", "{"],
    ["otra versión", change((d) => (d.version = 3))],
    ["una sala sin fondo", change((d) => (d.room.depth = 0))],
    ["una sala con medidas nulas", change((d) => (d.room.width = null))],
    ["una pared sin color", change((d) => delete d.room.walls.front)],
    ["una pared con un color que no lo es", change((d) => (d.room.walls.left = "red"))],
    ["un proyecto antiguo sin color", change((d) => ((d.version = 1), (d.room.walls = null)))],
    ["un suelo desconocido", change((d) => (d.room.floor = "constructor"))],
    ["un mueble desconocido", change((d) => (d.items[1].id = "../../x"))],
    ["un identificador repetido", change((d) => (d.items[1].uid = d.items[0].uid))],
    ["una imagen remota", change((d) => (d.items[0].image = "https://example.com/a.png"))],
    ["un color que no lo es", change((d) => (d.items[0].colors = ["red", "url(x)"]))],
    ["una posición incompleta", change((d) => (d.items[0].position = [0, 0]))],
  ])("rechaza %s", (_, text) => {
    expect(parseDesign(text)).toBeNull();
  });

  it("abre los proyectos antiguos, que tenían dos colores de pared", () => {
    const old = change((d) => {
      d.version = 1;
      d.room = { ...d.room, walls: "#111111", accent: "#222222" };
    });
    const walls = { back: "#222222", left: "#111111", right: "#111111", front: "#111111" };
    expect(parseDesign(old)).toEqual({ ...salon, room: { ...salon.room, walls } });
  });

  it("deshace, rehace y descarta lo rehecho al cambiar", () => {
    const [a, b, c] = [emptyDesign(), emptyDesign(), emptyDesign()];
    const history = new History(a);
    history.commit(b);
    history.undo();
    expect(history.current).toBe(a);
    history.redo();
    expect(history.current).toBe(b);
    history.undo();
    history.commit(c);
    expect(history.canRedo).toBe(false);
    expect(history.current).toBe(c);
  });
});

describe("mis artículos", () => {
  const article = {
    name: "Sofá azul",
    photo: "data:image/jpeg;base64,AAAA",
    item: createItem("sofa", [0, 0, 0], { size: [2.2, 0.8, 0.9], colors: ["#224466", "#000000"] }),
  };

  it("se guardan y se recuperan igual", () => {
    expect(parseArticles(JSON.stringify([article]))).toEqual([article]);
  });

  it("descarta los dañados y conserva los demás", () => {
    const damaged = [
      { ...article, photo: "https://example.com/a.jpg" },
      { ...article, name: 3 },
      { ...article, item: { ...article.item, id: "nada" } },
      null,
    ];
    expect(parseArticles(JSON.stringify([...damaged, article]))).toEqual([article]);
  });

  it.each([null, "", "{", "{}", "null"])("empieza vacío con %j", (text) => {
    expect(parseArticles(text)).toEqual([]);
  });
});

describe("colocación", () => {
  const { room } = emptyDesign();

  it("no deja salir un mueble de la sala, tampoco girado", () => {
    const sofa = settle(createItem("sofa-02", [50, 3, -50], { yaw: 45 }), room);
    const bounds = roomBounds(room);
    expect(sofa.position[0] + footprint(sofa).x).toBeCloseTo(bounds.right);
    expect(sofa.position[2] - footprint(sofa).z).toBeCloseTo(bounds.back);
    expect(sofa.position[1]).toBe(0);
  });

  it("pega el cuadro a la pared más cercana", () => {
    const picture = settle(createItem("picture", [-1.9, 1.4, 0]), room);
    expect(picture.yaw).toBe(90);
    expect(picture.position[0]).toBeCloseTo(-room.width / 2, 1);
  });

  it("cuelga la lámpara del techo", () => {
    const lamp = settle(createItem("modern-ceiling-lamp-01", [0, 0, 0]), room);
    expect(lamp.position[1] + sizeOf(lamp)[1]).toBeCloseTo(room.height);
  });

  it("pone cada mueble nuevo en un hueco libre y no se bloquea si la sala está llena", () => {
    let room = emptyDesign();
    for (const id of ["rug", "sofa", "table", "bookcase", "armchair"]) {
      const item = settleInGap(createItem(id, [0, 0, 0]), room);
      room = { ...room, items: [...room.items, item] };
    }
    const [rug, ...furniture] = room.items;
    expect(rug!.position).toEqual([0, 0, 0]);
    for (const a of furniture)
      for (const b of furniture.filter((other) => other !== a)) {
        const gaps = [
          Math.abs(a.position[0] - b.position[0]) - footprint(a).x - footprint(b).x,
          Math.abs(a.position[2] - b.position[2]) - footprint(a).z - footprint(b).z,
        ];
        expect(Math.max(...gaps)).toBeGreaterThanOrEqual(-1e-9);
      }
    const beds = Array.from({ length: 12 }, () => settle(createItem("bed", [0, 0, 0]), room.room));
    const full = {
      ...room,
      items: beds.map((bed, i) => ({ ...bed, position: [(i % 4) - 1.5, 0, (i >> 2) * 1.5 - 1.2] as Vec3 })),
    };
    expect(settleInGap(createItem("bed", [0, 0, 0]), full).position).toEqual([0, 0, 0]);
  });

  it("al mover y girar una mesa se lleva lo que tiene encima", () => {
    const table = createItem("table", [0, 0, 0]);
    const vase = createItem("vase", [0.4, 0.75, 0]);
    const chair = createItem("chair", [0, 0, 1]);
    const moved = updateItem(withItems(table, vase, chair), { ...table, position: [0.5, 0, 0.5], yaw: 90 });
    const { position } = find(moved, "vase");
    expect(position.map((n) => +n.toFixed(3))).toEqual([0.5, 0.75, 0.1]);
    expect(find(moved, "chair")).toBe(chair);
  });

  it("al cambiar el tamaño de la mesa lo de encima sigue apoyado", () => {
    const table = createItem("table", [0, 0, 0]);
    const vase = createItem("vase", [0.4, 0.75, 0]);
    const grown = updateItem(withItems(table, vase), { ...table, size: [1.4, 0.9, 0.8] });
    expect(find(grown, "vase").position[1]).toBeCloseTo(0.9);
  });

  it("al quitar la mesa lo de encima baja al suelo", () => {
    const table = createItem("table", [0, 0, 0]);
    const vase = createItem("vase", [0.4, 0.75, 0]);
    const { items } = removeItem(withItems(table, vase), table.uid);
    expect(items).toHaveLength(1);
    expect(items[0]!.position[1]).toBe(0);
  });

  it("al quitar una mesa lo que también sostiene otra no se cae", () => {
    const [table, copy] = [createItem("table", [0, 0, 0]), createItem("table", [0.3, 0, 0])];
    const vase = createItem("vase", [0.2, 0.75, 0]);
    expect(find(removeItem(withItems(table, copy, vase), copy.uid), "vase")).toBe(vase);
  });

  it("al encoger la sala todo queda dentro", () => {
    const small = { ...salon.room, width: 4, depth: 4, height: 2.4 };
    const bounds = roomBounds(small);
    const { items } = updateRoom(salon, small);
    expect(items).toHaveLength(salon.items.length);
    for (const item of items) {
      const half = footprint(item);
      expect(item.position[0] - half.x).toBeGreaterThan(bounds.left - 0.01);
      expect(item.position[0] + half.x).toBeLessThan(bounds.right + 0.01);
      expect(item.position[2] + half.z).toBeLessThan(bounds.front + 0.01);
      expect(item.position[1] + sizeOf(item)[1]).toBeLessThan(2.41);
    }
  });

  it("al agrandar la sala los cuadros siguen en su pared", () => {
    const picture = settle(createItem("picture", [1.99, 1.4, 0]), room);
    const { items } = updateRoom(withItems(picture), { ...room, width: 9 });
    expect(items[0]!.position[0]).toBeCloseTo(4.5, 1);
    expect(items[0]!.yaw).toBe(270);
  });
});
