import { describe, expect, it } from "bun:test";
import { usualWindow } from "../src/design/openings";
import { emptyDesign, salon, studio } from "../src/data/salon";
import { createItem, History, coverWall, sizeOf, swapPiece } from "../src/design/design";
import { checkArticles, checkRoom, freeName, readFile, writeBackup } from "../src/design/backup";
import type { Design, Item } from "../src/design/design";
import { catalog, customObjects } from "../src/data/objects";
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

const parseDesign = (text: string) => readFile(text)?.rooms[0]?.design ?? null;
const find = (design: Design, id: string) => design.items.find((item) => item.id === id)!;
const bare = (): Design => ({ ...emptyDesign(), items: [] });
const withItems = (...items: Item[]): Design => ({ ...bare(), items });

describe("cambiar de forma", () => {
  const sofa = createItem("sofa", [1, 0, 0], {
    size: [2.2, 0.8, 0.9],
    colors: ["#224466", "#111111"],
    yaw: 90,
  });

  it("conserva sitio, colores y medidas entre formas del mismo mueble, dentro de sus límites", () => {
    const chaise = swapPiece(sofa, "chaise-left");
    expect(chaise).toMatchObject({ uid: sofa.uid, position: [1, 0, 0], yaw: 90, colors: sofa.colors });
    expect(chaise.size).toEqual([2.2, 0.8, 1.3]);
    const table = createItem("table", [0, 0, 0], { size: [1.2, 0.75, 0.8] });
    expect(swapPiece(table, "round-table").size).toEqual([1.2, 0.75, 1.2]);
  });

  it("conserva el material si el otro mueble puede tenerlo", () => {
    const leather = createItem("sofa", [0, 0, 0], { finish: "leather" });
    expect(swapPiece(leather, "chester").finish).toBe("leather");
    const marble = createItem("coffee-table", [0, 0, 0], { finish: "marble" });
    expect(swapPiece(marble, "nightstand").finish).toBeUndefined();
    expect(parseDesign(JSON.stringify(withItems(leather)))).not.toBeNull();
    expect(parseDesign(JSON.stringify(withItems({ ...leather, finish: "marble" })))).toBeNull();
  });

  it("empieza de nuevo con un mueble distinto o un modelo escaneado", () => {
    const bookcase = createItem("bookcase", [0, 0, 0]);
    expect(swapPiece(sofa, "bookcase")).toMatchObject({ size: bookcase.size, colors: bookcase.colors });
    const model = swapPiece({ ...createItem("side-table-01", [0, 0, 0]), scale: 1.2 }, "sofa-02");
    expect(model).toMatchObject({ scale: 1.2 });
    expect(model.size).toBeUndefined();
  });

  it("da siempre un proyecto válido", () => {
    for (const from of customObjects)
      for (const to of catalog.filter(({ category }) => category === from.category)) {
        const item = swapPiece(createItem(from.id, [0, 0, 0], { size: from.max }), to.id);
        expect(parseDesign(JSON.stringify(withItems(item)))).not.toBeNull();
      }
  });
});

describe("proyecto", () => {
  it.each([salon, studio])("se guarda y se recupera igual", (design) => {
    expect(parseDesign(JSON.stringify(design))).toEqual(design);
  });

  it("acepta los acabados de pared que existen, y ninguno más", () => {
    const covered = coverWall(coverWall(salon.room, "back", "wood"), "left", "brick");
    const read = (room: unknown) => parseDesign(JSON.stringify({ ...salon, room }));
    expect(read(covered)!.room.coverings).toEqual({ back: "wood", left: "brick" });
    expect(coverWall(covered, "back", "").coverings).toEqual({ left: "brick" });
    expect(read({ ...salon.room, coverings: { back: "oro" } })).toBeNull();
    expect(read({ ...salon.room, coverings: { techo: "wood" } })).toBeNull();
  });

  it("convierte la ventana de los proyectos antiguos en una pieza con sus cortinas", () => {
    const withWindow = (window: unknown) =>
      JSON.stringify({ ...bare(), version: 2, room: { ...salon.room, window } });
    const places = { back: [0, 0], left: [90, -salon.room.width / 2], right: [270, salon.room.width / 2] };
    for (const [wall, [yaw, x]] of Object.entries(places)) {
      const { room, items } = parseDesign(withWindow(wall))!;
      expect("window" in room).toBe(false);
      expect(items.map(({ id }) => id)).toEqual(["window", "curtain"]);
      expect(items[0]!.yaw).toBe(yaw!);
      expect(items[0]!.position[0]).toBeCloseTo(x!, 0);
    }
    expect(parseDesign(withWindow(undefined))!.items[0]!.yaw).toBe(90);
    expect(parseDesign(withWindow("techo"))).toBeNull();
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- it breaks the design on purpose
  const change = (edit: (design: any) => void) => {
    const design = structuredClone(salon);
    edit(design);
    return JSON.stringify(design);
  };
  it.each([
    ["texto que no es JSON", "{"],
    ["otra versión", change((d) => (d.version = 9))],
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
    const { room, items } = parseDesign(old)!;
    expect(room).toEqual({ ...salon.room, walls });
    expect(items.slice(0, salon.items.length)).toEqual(salon.items);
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
    expect(checkArticles([article])).toEqual([article]);
  });

  it("descarta los dañados y conserva los demás", () => {
    const damaged = [
      { ...article, photo: "https://example.com/a.jpg" },
      { ...article, name: 3 },
      { ...article, item: { ...article.item, id: "nada" } },
      null,
    ];
    expect(checkArticles([...damaged, article])).toEqual([article]);
  });

  it.each([undefined, null, "", {}])("empieza vacío con %j", (value) => {
    expect(checkArticles(value)).toEqual([]);
  });

  it("una copia lleva y trae las habitaciones y los artículos, sin lo dañado", () => {
    const rooms = [
      { name: "Salón", design: salon },
      { name: "Cocina", design: studio },
    ];
    const copy = writeBackup({ rooms, articles: [article] });
    const read = readFile(copy)!;
    expect(read.rooms.map(({ name, design }) => ({ name, design }))).toEqual(rooms);
    expect(read.articles).toEqual([article]);
    const broken = JSON.parse(copy) as { rooms: unknown[] };
    broken.rooms[0] = { name: "Salón", design: { version: 9 } };
    expect(readFile(JSON.stringify(broken))!.rooms.map(({ name }) => name)).toEqual(["Cocina"]);
    for (const text of ["", "null", "[]", "{}"]) expect(readFile(text)).toBeNull();
  });

  it("no abre una habitación guardada sin identificador y numera los nombres repetidos", () => {
    expect(checkRoom({ name: "Salón", design: salon })).toBeNull();
    expect(checkRoom({ id: "a", name: "Salón", design: salon })).toMatchObject({ id: "a", changed: 0 });
    expect(freeName("Salón", ["Salón", "Salón 2"])).toBe("Salón 3");
    expect(freeName("Salón", ["Cocina"])).toBe("Salón");
  });

  it("en una habitación guardada, una pieza que deja de valer no se lleva las demás", () => {
    const damaged = structuredClone(salon);
    damaged.items[0]!.id = "ya-no-existe";
    damaged.items[2]!.uid = damaged.items[1]!.uid;
    // A file or a link is still refused whole.
    expect(checkRoom({ id: "a", name: "Salón", design: damaged })).toBeNull();
    const kept = checkRoom({ id: "a", name: "Salón", design: damaged }, true)!.design.items;
    expect(kept).toEqual([salon.items[1]!, ...salon.items.slice(3)]);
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
    let room = bare();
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

  it("arrima a la pared lo que va contra ella, sin tapar puertas ni cuadros", () => {
    const { back, left, right } = roomBounds(bare().room);
    let design = bare();
    for (const id of ["door", "picture", "fitted-wardrobe", "bookcase", "bed"]) {
      const item = settleInGap(
        createItem(id, [0, 1.2, id === "door" || id === "picture" ? back : 0]),
        design,
      );
      design = { ...design, items: [...design.items, item] };
    }
    const [door, picture, ...furniture] = design.items;
    for (const item of furniture) {
      const [x, , z] = item.position;
      const deep = sizeOf(item)[2] / 2;
      const gap = { 0: z - back, 90: x - left, 270: right - x }[item.yaw]!;
      expect(gap).toBeCloseTo(deep);
      for (const other of item.id === "bed" ? [door!] : [door!, picture!]) {
        const half = footprint(item);
        const taken = footprint(other);
        const isBeside =
          Math.abs(x - other.position[0]) >= half.x + taken.x - 1e-9 ||
          Math.abs(z - other.position[2]) >= half.z + taken.z - 1e-9;
        expect(isBeside).toBe(true);
      }
    }
  });

  it("reparte por las paredes lo que cuelga, sin taparse", () => {
    let design = bare();
    for (const id of ["picture", "mirror", "clock", "wall-shelf", "picture", "kitchen-wall"]) {
      const item = settleInGap(createItem(id, [0, 1.2, roomBounds(design.room).back]), design);
      design = { ...design, items: [...design.items, item] };
    }
    const places = design.items.map(({ position }) => position.map((n) => n.toFixed(2)).join());
    expect(new Set(places).size).toBe(places.length);
    for (const a of design.items)
      for (const b of design.items.filter((other) => other !== a && other.yaw === a.yaw)) {
        const along = a.yaw % 180 ? 2 : 0;
        const apart = Math.abs(a.position[along]! - b.position[along]!) - (sizeOf(a)[0] + sizeOf(b)[0]) / 2;
        expect(apart).toBeGreaterThanOrEqual(-1e-9);
      }
  });

  it("cuelga encima de un sofá, pero no atravesando un armario", () => {
    const back = roomBounds(room).back;
    const shelf = createItem("wall-shelf", [0, 1.2, back]);
    const place = (id: string) => settleInGap(shelf, withItems(settle(createItem(id, [0, 0, back]), room)));
    expect(place("sofa").position[0]).toBe(0);
    const spot = place("wardrobe");
    const wardrobe = settle(createItem("wardrobe", [0, 0, back]), room);
    const isBeside = Math.abs(spot.position[0]) >= footprint(spot).x + footprint(wardrobe).x - 1e-9;
    expect(isBeside || spot.yaw !== 0).toBe(true);
  });

  it("una balda sostiene cosas y se las lleva al moverla o al cambiar la sala", () => {
    const shelf = settle(createItem("wall-shelf", [1.99, 1.4, 0]), room);
    const top = shelf.position[1] + sizeOf(shelf)[1];
    const vase = createItem("vase", [shelf.position[0], top, 0.2]);
    const design = withItems(shelf, vase);
    const raised = updateItem(design, { ...shelf, position: [1.99, 1.8, 0] });
    expect(find(raised, "vase").position[1]).toBeCloseTo(top + 0.4);
    const wider = updateRoom(design, { ...room, width: 6 });
    expect(find(wider, "vase").position[0]).toBeCloseTo(find(wider, "wall-shelf").position[0]);
    expect(find(wider, "wall-shelf").position[0]).toBeGreaterThan(2.8);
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

  it("las cortinas siguen a su ventana, y la puerta no se despega del suelo", () => {
    const [window, curtain] = usualWindow(room);
    const door = settle(createItem("door", [0, 1.2, -2.2]), room);
    expect(door.position[1]).toBe(0);
    const moved = updateItem(withItems(window, curtain, door), { ...window, position: [2, 1, 1] });
    expect(find(moved, "window").yaw).toBe(270);
    expect(find(moved, "curtain").yaw).toBe(270);
    // Next to the corner there is not room for the whole curtain.
    expect(find(moved, "curtain").position[2]).toBeCloseTo(find(moved, "window").position[2], 1);
    expect(find(moved, "curtain").position[1]).toBeCloseTo(curtain.position[1]);
    expect(find(moved, "door")).toBe(door);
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
