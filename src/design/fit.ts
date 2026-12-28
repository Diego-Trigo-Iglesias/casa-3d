import { findPiece, kindOf } from "../data/objects";
import { isFitted } from "./quote";
import { sizeOf } from "./design";
import type { Design, Item } from "./design";
import { roomBounds } from "./placement";

export interface Warning {
  /** Piece that has to be moved or changed. */
  uid: string;
  text: string;
}

/** Rectangle on the floor. */
interface Zone {
  x: number;
  z: number;
  width: number;
  depth: number;
  /** Radians. */
  turn: number;
}

/** Metres. People go through a narrower gap sideways. */
const PASSAGE = 0.6;
/** Photos and hands are not more precise than this. */
const SLACK = 0.05;
const CELL = 0.1;

const zone = (item: Item, [x, z]: [x: number, z: number], width: number, depth: number): Zone => {
  const turn = (item.yaw * Math.PI) / 180;
  return {
    x: item.position[0] + x * Math.cos(turn) + z * Math.sin(turn),
    z: item.position[2] - x * Math.sin(turn) + z * Math.cos(turn),
    width,
    depth,
    turn,
  };
};
const cornersOf = ({ x, z, width, depth, turn }: Zone) =>
  [-0.5, 0.5].flatMap((i) =>
    [-0.5, 0.5].map((j) => {
      const [across, along] = [i * width, j * depth];
      return [
        x + across * Math.cos(turn) + along * Math.sin(turn),
        z - across * Math.sin(turn) + along * Math.cos(turn),
      ] as const;
    }),
  );
/** Least distance that would separate them, or nothing if they do not touch. */
const overlap = (a: Zone, b: Zone) => {
  const axes = [a.turn, b.turn].flatMap((turn) => [
    [Math.cos(turn), -Math.sin(turn)] as const,
    [Math.sin(turn), Math.cos(turn)] as const,
  ]);
  const depths = axes.map(([x, z]) => {
    const [first, second] = [a, b].map((one) =>
      cornersOf(one).map((corner) => corner[0] * x + corner[1] * z),
    );
    return (
      Math.min(Math.max(...first!), Math.max(...second!)) -
      Math.max(Math.min(...first!), Math.min(...second!))
    );
  });
  return Math.max(0, Math.min(...depths));
};
const distanceTo = ({ x, z, width, depth, turn }: Zone, px: number, pz: number) => {
  const [dx, dz] = [px - x, pz - z];
  const across = Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn)) - width / 2;
  const along = Math.abs(dx * Math.sin(turn) + dz * Math.cos(turn)) - depth / 2;
  return Math.hypot(Math.max(0, across), Math.max(0, along));
};

/** Floor that a piece takes. A corner sofa leaves its corner free. */
const zonesOf = (item: Item): Zone[] => {
  const [width, , depth] = sizeOf(item);
  if (!item.id.startsWith("chaise")) return [zone(item, [0, 0], width, depth)];
  const back = Math.min(0.95, depth * 0.62);
  const long = Math.min(1.1, width * 0.4);
  const side = item.id === "chaise-right" ? 1 : -1;
  return [
    zone(item, [0, (back - depth) / 2], width, back),
    zone(item, [(side * (width - long)) / 2, 0], long, depth),
  ];
};

const categoryOf = ({ id }: Item) => findPiece(id)!.category;
const nameOf = ({ id }: Item) => findPiece(id)!.name;
const isObstacle = (item: Item) =>
  // An arc lamp only takes the floor of its foot.
  findPiece(item.id)!.mount === "floor" && sizeOf(item)[1] > 0.05 && item.id !== "arc-lamp";
const isSeat = (item: Item) => categoryOf(item) === "asientos" && kindOf(item.id) !== "sofa";

/** Free metres that each piece needs in front, to open its doors or its drawers. */
const FRONTS: Record<string, number> = {
  wardrobe: 0.6,
  drawers: 0.5,
  sideboard: 0.4,
  fridge: 0.6,
  cooker: 0.6,
  "kitchen-unit": 0.6,
  "washing-machine": 0.6,
  toilet: 0.45,
  washbasin: 0.5,
};
/** What nobody needs to walk up to. */
const isReached = (item: Item) =>
  ["camas", "almacenaje", "cocina", "bano"].includes(categoryOf(item)) ||
  ["sofa", "armchair"].includes(kindOf(item.id));

const cm = (metres: number) => Math.round(metres * 100);

/** What does not fit, or could not be used, in the room. */
export const checkFit = ({ room, items }: Design): Warning[] => {
  const warnings: Warning[] = [];
  const warn = ({ uid }: Item, text: string) => warnings.push({ uid, text });
  const { left, right, back, front } = roomBounds(room);
  const obstacles = items.filter(isObstacle).map((item) => ({ item, zones: zonesOf(item) }));
  /** What is in the way, leaving aside what is only pushed in, like a chair. */
  const inTheWay = (area: Zone, except: Item, slack = SLACK) =>
    obstacles.find(
      ({ item, zones }) =>
        item !== except && !isSeat(item) && zones.some((other) => overlap(area, other) > slack),
    )?.item;

  for (const { item, zones } of obstacles) {
    const [, height] = sizeOf(item);
    if (height > room.height + 0.005)
      warn(item, `${nameOf(item)}: mide ${cm(height)} cm de alto y el techo está a ${cm(room.height)}.`);
    const isOut = zones
      .flatMap(cornersOf)
      .some(([x, z]) => x < left - SLACK || x > right + SLACK || z < back - SLACK || z > front + SLACK);
    if (isOut) warn(item, `${nameOf(item)}: es más grande que la habitación.`);
  }

  obstacles.forEach(({ item, zones }, i) => {
    for (const { item: other, zones: taken } of obstacles.slice(i + 1)) {
      const isTucked = [item, other].some(isSeat) && [item, other].some((one) => categoryOf(one) === "mesas");
      const depth = Math.max(...zones.flatMap((a) => taken.map((b) => overlap(a, b))));
      if (!isTucked && depth > SLACK)
        warn(
          other,
          nameOf(other) === nameOf(item)
            ? `${nameOf(item)}: hay dos en el mismo sitio.`
            : `${nameOf(other)} y ${nameOf(item)} ocupan el mismo sitio.`,
        );
    }
  });

  const doors = items.filter(({ id }) => id === "door");
  for (const door of doors) {
    const [width] = sizeOf(door);
    const leaf = width > 1.15 ? width / 2 : width;
    const blocking = inTheWay(zone(door, [0, leaf / 2], width, leaf), door);
    if (blocking)
      warn(blocking, `${nameOf(blocking)}: la puerta tropieza al abrirse. Necesita ${cm(leaf)} cm.`);
  }

  for (const window of items.filter(({ id }) => findPiece(id)!.opening === "glass")) {
    const [width] = sizeOf(window);
    const blocking = obstacles.find(
      ({ item, zones }) =>
        ["almacenaje", "cocina"].includes(categoryOf(item)) &&
        sizeOf(item)[1] > window.position[1] + 0.3 &&
        zones.some((other) => overlap(zone(window, [0, 0.2], width, 0.4), other) > 0.1),
    );
    if (blocking) warn(blocking.item, `${nameOf(blocking.item)}: tapa la ventana.`);
  }

  for (const { item } of obstacles) {
    const needed = isFitted(item) && item.doors !== "hinged" ? 0.5 : FRONTS[kindOf(item.id)];
    if (!needed) continue;
    const [width, , depth] = sizeOf(item);
    const area = zone(item, [0, (depth + needed) / 2], width * 0.8, needed);
    const blocking = inTheWay(area, item);
    const isAtWall = cornersOf(area).some(
      ([x, z]) => x < left - SLACK || x > right + SLACK || z < back - SLACK || z > front + SLACK,
    );
    if (blocking)
      warn(item, `${nameOf(item)}: necesita ${cm(needed)} cm libres delante y estorba ${nameOf(blocking)}.`);
    else if (isAtWall) warn(item, `${nameOf(item)}: necesita ${cm(needed)} cm libres delante.`);
  }

  return [...warnings, ...findUnreachable()];

  /** Walks from the doors with the width of a person, and tells what cannot be reached. */
  function findUnreachable(): Warning[] {
    const entrances = items.filter(({ id }) => id === "door");
    if (!entrances.length) return [];
    const columns = Math.floor((right - left) / CELL);
    const rows = Math.floor((front - back) / CELL);
    const place = (cell: number) =>
      [left + ((cell % columns) + 0.5) * CELL, back + (Math.floor(cell / columns) + 0.5) * CELL] as const;
    const half = PASSAGE / 2 - SLACK;
    const solid = obstacles.filter(({ item }) => !isSeat(item) || kindOf(item.id) === "armchair");
    const isFree = Array.from({ length: columns * rows }, (_, cell) => {
      const [x, z] = place(cell);
      const isInside = x - left > half && right - x > half && z - back > half && front - z > half;
      return isInside && solid.every(({ zones }) => zones.every((other) => distanceTo(other, x, z) > half));
    });
    const reached = new Set<number>();
    const pending = isFree.flatMap((free, cell) => {
      const [x, z] = place(cell);
      const isAtDoor = entrances.some((door) => {
        const { x: atX, z: atZ } = zone(door, [0, 0.45], 0, 0);
        return Math.hypot(x - atX, z - atZ) < 0.3;
      });
      return free && isAtDoor ? [cell] : [];
    });
    while (pending.length) {
      const cell = pending.pop()!;
      if (reached.has(cell) || !isFree[cell]) continue;
      reached.add(cell);
      const column = cell % columns;
      if (column > 0) pending.push(cell - 1);
      if (column < columns - 1) pending.push(cell + 1);
      pending.push(cell - columns, cell + columns);
    }
    const steps = [...reached].map(place);
    // A door that cannot be opened already has its own warning.
    if (!steps.length) return [];
    return solid
      .filter(({ item }) => isReached(item))
      .filter(
        ({ zones }) => !steps.some(([x, z]) => zones.some((one) => distanceTo(one, x, z) < half + 0.25)),
      )
      .map(({ item }) => ({
        uid: item.uid,
        text: `${nameOf(item)}: desde la puerta no se llega con ${cm(PASSAGE)} cm de paso.`,
      }));
  }
};
