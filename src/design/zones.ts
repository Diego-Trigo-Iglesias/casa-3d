import { findPiece, kindOf } from "../data/objects";
import { sizeOf } from "./design";
import type { Item } from "./design";

/** Rectangle on the floor. */
export interface Zone {
  x: number;
  z: number;
  width: number;
  depth: number;
  /** Radians. */
  turn: number;
}

/** Metres that two pieces may share without anyone seeing it. */
export const TOLERANCE = 0.03;

export const zone = (item: Item, [x, z]: [x: number, z: number], width: number, depth: number): Zone => {
  const turn = (item.yaw * Math.PI) / 180;
  return {
    x: item.position[0] + x * Math.cos(turn) + z * Math.sin(turn),
    z: item.position[2] - x * Math.sin(turn) + z * Math.cos(turn),
    width,
    depth,
    turn,
  };
};
export const cornersOf = ({ x, z, width, depth, turn }: Zone) =>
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
export const overlap = (a: Zone, b: Zone) => {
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
const deepest = (some: Zone[], others: Zone[]) =>
  Math.max(...some.flatMap((a) => others.map((b) => overlap(a, b))));

/** Floor that a piece takes. A corner sofa leaves its corner free, and an arc lamp only stands on its foot. */
export const zonesOf = (item: Item): Zone[] => {
  const [width, , depth] = sizeOf(item);
  if (item.id === "arc-lamp")
    return [zone(item, [-width * 0.36, 0], width * 0.28, Math.min(depth, width * 0.28))];
  if (!item.id.startsWith("chaise")) return [zone(item, [0, 0], width, depth)];
  const back = Math.min(0.95, depth * 0.62);
  const long = Math.min(1.1, width * 0.4);
  const side = item.id === "chaise-right" ? 1 : -1;
  return [
    zone(item, [0, (back - depth) / 2], width, back),
    zone(item, [(side * (width - long)) / 2, 0], long, depth),
  ];
};

/** What holds the top of a table: a chair goes between its legs, not through them. */
const standOf = (table: Item): Zone[] => {
  const [width, , depth] = sizeOf(table);
  if (table.id === "round-table") return [zone(table, [0, 0], 0.2, 0.2)];
  const leg = 0.08;
  const [x, z] = [(width - leg) / 2, (depth - leg) / 2];
  const corners = [
    [-x, -z],
    [-x, z],
    [x, -z],
    [x, z],
  ].map(([across, along]) => zone(table, [across!, along!], leg, leg));
  if (table.id !== "desk") return corners;
  const chest = Math.min(0.42, width * 0.36);
  return [...corners, zone(table, [(width - chest) / 2 - 0.02, 0], chest, depth)];
};

const categoryOf = ({ id }: Item) => findPiece(id)!.category;
/** Seats that are pushed under a table, unlike an armchair. */
const isTucked = (seat: Item, table: Item) =>
  ["chair", "pouf"].includes(kindOf(seat.id)) && categoryOf(table) === "mesas" && sizeOf(table)[1] >= 0.65;

/** Metres that two pieces share and should not. */
export const clashOf = (a: Item, b: Item): number => {
  // A rug goes under everything.
  if (a.id === "rug" || b.id === "rug") return 0;
  if (a.id === "curtain" && findPiece(b.id)!.opening === "glass") return 0;
  if (b.id === "curtain" && findPiece(a.id)!.opening === "glass") return 0;
  const [topA, topB] = [a.position[1] + sizeOf(a)[1], b.position[1] + sizeOf(b)[1]];
  if (Math.min(topA, topB) - Math.max(a.position[1], b.position[1]) <= TOLERANCE) return 0;
  const [seat, table] = isTucked(a, b) ? [a, b] : [b, a];
  if (!isTucked(seat, table)) return deepest(zonesOf(a), zonesOf(b));
  const legs = deepest(zonesOf(seat), standOf(table));
  const [width, height, depth] = sizeOf(seat);
  if (height <= sizeOf(table)[1]) return legs;
  // Its back is taller than the table.
  return Math.max(legs, deepest([zone(seat, [0, 0.05 - depth / 2], width, 0.1)], zonesOf(table)));
};
