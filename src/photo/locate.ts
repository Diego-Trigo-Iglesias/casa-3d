import { findPiece, kindOf } from "../data/objects";
import type { CustomObject, Vec3 } from "../data/objects";
import { createItem, sizeOf } from "../design/design";
import type { Item, RoomSpec } from "../design/design";
import { BACK, footprint, roomBounds } from "../design/placement";
import { hitPlane } from "./geometry";
import type { PhotoView, Point } from "./geometry";

export interface Box {
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
}

/** Something that stands on the floor, as seen in the photo. */
export interface Seen {
  id: string;
  box: Box;
  /** Boxes of what is in front of it, which may hide a part. */
  hiders: Box[];
}

const width = ({ xmin, xmax }: Box) => Math.max(0, xmax - xmin);
const height = ({ ymin, ymax }: Box) => Math.max(0, ymax - ymin);
const area = (box: Box) => width(box) * height(box);
const common = (a: Box, b: Box): Box => ({
  xmin: Math.max(a.xmin, b.xmin),
  ymin: Math.max(a.ymin, b.ymin),
  xmax: Math.min(a.xmax, b.xmax),
  ymax: Math.min(a.ymax, b.ymax),
});
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Box of the photo that a piece would take, or null when none of it would be seen. */
export const boxOf = (view: PhotoView, item: Item): Box | null => {
  const { x: halfX, z: halfZ } = footprint(item);
  const [x, y, z] = item.position;
  const { width: right, height: bottom } = view.image;
  // What goes past the camera is seen up to the edge of the photo.
  const nearest = view.camera[2] - 0.25;
  const points: Point[] = [];
  for (const i of [-halfX, halfX])
    for (const j of [0, sizeOf(item)[1]])
      for (const k of [-halfZ, halfZ]) {
        const point = view.toPhoto([x + i + view.wallWidth / 2, y + j, Math.min(nearest, z + k - BACK)]);
        if (point) points.push(point);
      }
  if (points.length < 8) return null;
  const [xs, ys] = [points.map(([px]) => px), points.map(([, py]) => py)];
  const box = common(
    { xmin: Math.min(...xs), xmax: Math.max(...xs), ymin: Math.min(...ys), ymax: Math.max(...ys) },
    { xmin: 0, ymin: 0, xmax: right, ymax: bottom },
  );
  return area(box) > 0 ? box : null;
};

const STEPS = 6;
/** How well a piece covers the box where it was seen, from 0 to 1. What something else hides does not count. */
export const coverage = (view: PhotoView, item: Item, { box, hiders }: Omit<Seen, "id">) => {
  const drawn = boxOf(view, item);
  if (!drawn) return 0;
  const shared = area(common(drawn, box));
  if (!shared) return 0;
  let extra = area(drawn) - shared;
  const near = hiders.filter((hider) => area(common(hider, drawn)) > 0);
  // Feet are often behind something that nobody recognised.
  extra -= area(common({ ...drawn, ymin: box.ymax }, { ...box, ymax: Infinity })) / 2;
  if (extra > 0 && near.length) {
    let [outside, hidden] = [0, 0];
    for (let i = 0; i < STEPS ** 2; i++) {
      const x = drawn.xmin + (((i % STEPS) + 0.5) / STEPS) * width(drawn);
      const y = drawn.ymin + ((Math.floor(i / STEPS) + 0.5) / STEPS) * height(drawn);
      const isIn = ({ xmin, xmax, ymin, ymax }: Box) => x > xmin && x < xmax && y > ymin && y < ymax;
      if (isIn(box)) continue;
      outside++;
      if (near.some(isIn)) hidden++;
    }
    if (outside) extra *= 1 - hidden / outside;
  }
  return shared / (area(box) + extra);
};

/** Metres that two pieces share on the floor. `gap`: free space to leave between them. */
const clash = (a: Item, b: Item, gap: number) => {
  const [half, taken] = [footprint(a), footprint(b)];
  const across = half.x + taken.x + gap - Math.abs(a.position[0] - b.position[0]);
  const along = half.z + taken.z + gap - Math.abs(a.position[2] - b.position[2]);
  return Math.max(0, Math.min(across, along));
};
const isLow = ({ id }: Item) => ["coffee-table", "pouf"].includes(kindOf(id));
const isSeat = ({ id }: Item) => findPiece(id)!.category === "asientos";
/** Room to walk or to stretch the legs between two pieces. */
const gapOf = (a: Item, b: Item) =>
  (isLow(a) && isSeat(b)) || (isLow(b) && isSeat(a))
    ? 0.25
    : findPiece(b.id)!.opening === "leaf"
      ? 0.5
      : 0.02;
/** What a piece on the floor cannot share its place with. */
const isInWay = (item: Item, other: Item) => {
  const { mount, opening } = findPiece(other.id)!;
  if (mount === "floor") return other.id !== "rug";
  // Under a window or beside short curtains there is room for low furniture.
  return opening === "leaf" || (mount === "wall" && other.position[1] < sizeOf(item)[1]);
};
const clashes = (item: Item, taken: Item[]) =>
  taken.reduce((sum, other) => sum + (isInWay(item, other) ? clash(item, other, gapOf(item, other)) : 0), 0);

/** How much each kind of furniture asks to have its back against a wall. */
const WALL_PULL: Record<string, number> = {
  sofa: 0.12,
  armchair: 0.03,
  bed: 0.2,
  nightstand: 0.2,
  bookcase: 0.3,
  drawers: 0.3,
  sideboard: 0.3,
  "cube-shelf": 0.3,
  wardrobe: 0.35,
  "kitchen-unit": 0.35,
  cooker: 0.35,
  fridge: 0.35,
  "washing-machine": 0.35,
  toilet: 0.35,
  washbasin: 0.35,
  bathtub: 0.3,
  shower: 0.3,
};
/** Looking into the room is the usual; nobody sees a wardrobe from behind. */
const TURN_COST: Record<number, number> = { 0: 0, 90: 0.05, 270: 0.05, 180: 0.15 };
/** Closer than this to its wall, it was against it. */
const SNAP = 0.35;

const behind = (item: Item, room: RoomSpec) => {
  const { left, right, back, front } = roomBounds(room);
  const [x, , z] = item.position;
  const half = footprint(item);
  return {
    0: z - half.z - back,
    90: x - half.x - left,
    180: front - z - half.z,
    270: right - x - half.x,
  }[item.yaw]!;
};
const keepInside = (item: Item, room: RoomSpec): Item => {
  const { left, right, back, front } = roomBounds(room);
  const half = footprint(item);
  const [x, , z] = item.position;
  const inside = (value: number, min: number, max: number) =>
    min > max ? (min + max) / 2 : limit(value, min, max);
  const position: Vec3 = [
    inside(x, left + half.x, right - half.x),
    0,
    inside(z, back + half.z, front - half.z),
  ];
  return { ...item, position };
};

/** Free metres of a chair that go under its table. */
const TUCK = 0.18;
const isChair = (id: string) => kindOf(id) === "chair" && id !== "bar-stool";
/** Places around a table for chairs that look at it: one in the middle of each side, or as many as fit. */
const placesAt = (table: Item, chair: Item): Item[] => {
  const half = footprint(table);
  const [wide, , deep] = sizeOf(chair);
  const [x, , z] = table.position;
  return [0, 90, 180, 270].flatMap((yaw) => {
    const isAcross = yaw % 180 !== 0;
    const [length, edge] = isAcross ? [half.z * 2, half.x] : [half.x * 2, half.z];
    const away = (edge + deep / 2 - TUCK) * (yaw === 0 || yaw === 90 ? -1 : 1);
    const most = Math.max(1, Math.floor((length + 0.1) / (wide + 0.03)));
    return Array.from({ length: most }, (_, i) => i + 1).flatMap((count) =>
      Array.from({ length: count }, (__, i) => {
        const along = ((i + 0.5) / count - 0.5) * length;
        const position: Vec3 = isAcross ? [x + away, 0, z + along] : [x + along, 0, z + away];
        return { ...chair, yaw, position };
      }),
    );
  });
};

/** Starting distances from the back wall. */
const STARTS = 8;
const MOVES = [0.4, 0.2, 0.1, 0.05, 0.025];
/** Below this, the place says nothing about what was seen. */
const LEAST = 0.05;

/**
 * Finds the place, the turn and the size with which a piece best covers what is seen of it in the photo,
 * without taking the place of the others. Null when there is no room left for it.
 */
export const locate = (view: PhotoView, seen: Seen, taken: Item[], room: RoomSpec): Item | null => {
  const { id, box } = seen;
  const piece = findPiece(id)! as CustomObject;
  const base = createItem(id, [0, 0, 0]);
  const usual = sizeOf(base);
  const canStretch = Boolean(base.size) && !isChair(id);
  const pull = WALL_PULL[kindOf(id)] ?? 0;

  // People eat and sit at the same height everywhere.
  const tallness = ["table", "sofa", "armchair", "bed"].includes(kindOf(id)) ? 4 : 1;

  const judge = (item: Item) => {
    const stretch = sizeOf(item).reduce(
      (sum, side, i) => sum + Math.abs(Math.log(side / usual[i]!)) * (i === 1 ? tallness : 1),
      0,
    );
    const gap = pull && Math.min(1, behind(item, room));
    return (
      coverage(view, item, seen) -
      stretch * 0.12 -
      pull * gap -
      TURN_COST[item.yaw]! * (piece.isRound ? 0 : 1) -
      clashes(item, taken) * 3
    );
  };
  const change = (item: Item, axis: number, move: number): Item => {
    if (axis < 2) {
      const position = item.position.with(axis * 2, item.position[axis * 2]! + move) as Vec3;
      return keepInside({ ...item, position }, room);
    }
    const side = axis - 2;
    const value = limit(sizeOf(item)[side]! + move, piece.min[side]!, piece.max[side]!);
    const size = sizeOf(item).with(side, value) as Vec3;
    if (piece.isRound) size[2] = size[0];
    return keepInside({ ...item, size }, room);
  };
  const climb = (start: Item) => {
    let [best, score] = [start, judge(start)];
    for (const move of MOVES)
      for (let turn = 0, isBetter = true; isBetter && turn < 4; turn++) {
        isBetter = false;
        for (let axis = 0; axis < (canStretch ? 5 : 2); axis++)
          for (const way of [move, -move]) {
            const next = change(best, axis, axis < 2 ? way : way / 2);
            const value = judge(next);
            if (value > score + 1e-4) [best, score, isBetter] = [next, value, true];
          }
      }
    return { item: best, score };
  };
  const snap = (item: Item): Item => {
    const gap = behind(item, room);
    if (!pull || gap > SNAP) return item;
    const [x, , z] = item.position;
    const moved = {
      0: [x, 0, z - gap],
      90: [x - gap, 0, z],
      180: [x, 0, z + gap],
      270: [x + gap, 0, z],
    }[item.yaw] as Vec3;
    return { ...item, position: moved };
  };
  const isFree = (item: Item, others = taken) => clashes(item, others) < 0.03;

  const options: { item: Item; score: number }[] = [];
  const middle: Point = [(box.xmin + box.xmax) / 2, (box.ymin + box.ymax) / 2];
  for (const yaw of piece.isRound ? [0] : [0, 90, 180, 270])
    for (let i = 0; i < STARTS; i++) {
      const away = ((i + 0.5) / STARTS) * Math.min(view.camera[2], room.depth);
      const x = hitPlane(view, middle, 2, away)?.[0];
      if (x === undefined) continue;
      const start = keepInside({ ...base, yaw, position: [x - view.wallWidth / 2, 0, away + BACK] }, room);
      const { item, score } = climb(start);
      const snapped = snap(item);
      options.push(isFree(snapped) ? { item: snapped, score } : { item, score });
    }
  if (isChair(id))
    for (const table of taken.filter((other) => kindOf(other.id) === "table"))
      for (const place of placesAt(table, base)) {
        const others = taken.filter((other) => other !== table);
        const isInside = keepInside(place, room).position.every(
          (v, i) => Math.abs(v - place.position[i]!) < 0.03,
        );
        const seenThere = coverage(view, place, seen);
        // A chair by a table is almost always one of its chairs.
        if (isInside && seenThere > LEAST && isFree(place, others))
          options.push({ item: place, score: seenThere + 0.2 });
      }
  options.sort((a, b) => b.score - a.score);
  return options.find(({ item }) => isFree(item) || isSeatedAt(item, taken))?.item ?? null;
};

/** The only thing that a chair may share its place with. */
const isSeatedAt = (item: Item, taken: Item[]) =>
  isChair(item.id) &&
  taken.every(
    (other) =>
      !isInWay(item, other) || clash(item, other, 0.02) < (kindOf(other.id) === "table" ? TUCK + 0.03 : 0.03),
  );
