import { findPiece, kindOf } from "../data/objects";
import type { Vec3 } from "../data/objects";
import { sizeOf } from "./design";
import type { Design, Item, RoomSpec } from "./design";
import { clashOf, TOLERANCE } from "./zones";

/** The back wall never moves, so the camera keeps its place. */
export const BACK = -2.2;

export const roomBounds = ({ width, depth }: Pick<RoomSpec, "width" | "depth">) => ({
  left: -width / 2,
  right: width / 2,
  back: BACK,
  front: BACK + depth,
});

const mountOf = (item: Item) => findPiece(item.id)!.mount;
/** Furniture and shelves, on which small things stand. */
export const canHold = (id: string) => {
  const piece = findPiece(id)!;
  return piece.mount === "floor" || Boolean(piece.holds);
};
const clamp = (value: number, min: number, max: number) =>
  // A piece larger than the room stays centred.
  min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value));
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const normalizeYaw = (yaw: number) => ((yaw % 360) + 360) % 360;

/** Half of the width and depth that the piece takes in the room once rotated. */
export const footprint = (item: Item) => {
  const [width, , depth] = sizeOf(item);
  const cos = Math.abs(Math.cos(radians(item.yaw)));
  const sin = Math.abs(Math.sin(radians(item.yaw)));
  return { x: (width * cos + depth * sin) / 2, z: (width * sin + depth * cos) / 2 };
};

/** Whether two pieces share a place in the room, whatever they are. */
export const isTouching = (a: Item, b: Item, slack = 0.02) => {
  const [half, taken] = [footprint(a), footprint(b)];
  const [x, y, z] = a.position;
  const [otherX, otherY, otherZ] = b.position;
  return (
    half.x + taken.x - Math.abs(x - otherX) > slack &&
    half.z + taken.z - Math.abs(z - otherZ) > slack &&
    Math.min(y + sizeOf(a)[1], otherY + sizeOf(b)[1]) - Math.max(y, otherY) > slack
  );
};

/** Nearest valid place for a piece: inside the room and held by what should hold it. */
export const settle = (item: Item, room: RoomSpec): Item => {
  const bounds = roomBounds(room);
  const [x, y, z] = item.position;
  const mount = mountOf(item);

  if (mount === "wall") {
    const walls = [
      { gap: z - bounds.back, yaw: 0 },
      { gap: x - bounds.left, yaw: 90 },
      { gap: bounds.right - x, yaw: 270 },
      { gap: bounds.front - z, yaw: 180 },
    ];
    const { yaw } = walls.reduce((nearest, wall) => (wall.gap < nearest.gap ? wall : nearest));
    const isSide = yaw % 180 !== 0;
    // A curtain or a door cannot be larger than its wall, unlike furniture, which would show that it does not fit.
    const size = item.size?.with(0, Math.min(item.size[0], isSide ? room.depth : room.width)) as
      Vec3 | undefined;
    if (size) size[1] = Math.min(size[1], room.height);
    const [width, height, depth] = size ?? sizeOf(item);
    const flush = depth / 2 + 0.003;
    const along = isSide
      ? clamp(z, bounds.back + width / 2, bounds.front - width / 2)
      : clamp(x, bounds.left + width / 2, bounds.right - width / 2);
    const fixed = {
      0: bounds.back + flush,
      90: bounds.left + flush,
      270: bounds.right - flush,
      180: bounds.front - flush,
    }[yaw]!;
    const position: Vec3 = [
      isSide ? fixed : along,
      findPiece(item.id)!.stands ? 0 : clamp(y, 0, room.height - height),
      isSide ? along : fixed,
    ];
    return { ...item, ...(size && { size }), yaw, position };
  }
  const [, height] = sizeOf(item);

  const half = footprint(item);
  const heights = { floor: 0, surface: clamp(y, 0, room.height - height), ceiling: room.height - height };
  return {
    ...item,
    yaw: normalizeYaw(item.yaw),
    position: [
      clamp(x, bounds.left + half.x, bounds.right - half.x),
      heights[mount],
      clamp(z, bounds.back + half.z, bounds.front - half.z),
    ],
  };
};

/** How much each kind of furniture asks to have its back against a wall. */
export const WALL_PULL: Record<string, number> = {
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
/** From this pull on, nobody leaves it in the middle of the room. */
const AT_WALL = 0.2;

/** Rugs do not get in the way of furniture. */
export const isObstacle = (item: Item) => mountOf(item) === "floor" && sizeOf(item)[1] > 0.05;

/** Point of the room in the axes of a piece. */
const toLocal = (item: Item, [x, , z]: Vec3) => {
  const angle = radians(item.yaw);
  const dx = x - item.position[0];
  const dz = z - item.position[2];
  return [dx * Math.cos(angle) - dz * Math.sin(angle), dx * Math.sin(angle) + dz * Math.cos(angle)] as const;
};

/** Small things that stand on a piece of furniture. */
export const ridersOf = (items: Item[], support: Item) => {
  if (!canHold(support.id)) return [];
  const [width, height, depth] = sizeOf(support);
  return items.filter((item) => {
    if (item.uid === support.uid || mountOf(item) !== "surface") return false;
    const above = item.position[1] - support.position[1];
    const [x, z] = toLocal(support, item.position);
    return above > 0.03 && above < height + 0.05 && Math.abs(x) <= width / 2 && Math.abs(z) <= depth / 2;
  });
};

/** Metres that two pieces share, leaving aside what stands on the other one. */
export const clash = (a: Item, b: Item) => {
  // Most pairs are far apart: this is what keeps the search for a gap short.
  const [[widthA, , depthA], [widthB, , depthB]] = [sizeOf(a), sizeOf(b)];
  const reach = (Math.hypot(widthA, depthA) + Math.hypot(widthB, depthB)) / 2;
  if (Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]) >= reach) return 0;
  if (ridersOf([a], b).length || ridersOf([b], a).length) return 0;
  // A bowl holds an apple, and a book lies on another.
  const isStacked =
    mountOf(a) === "surface" && mountOf(b) === "surface" && Math.abs(a.position[1] - b.position[1]) > 0.02;
  return isStacked ? 0 : clashOf(a, b);
};
const isFree = (item: Item, others: Item[], slack = 1e-9) =>
  others.every((other) => other.uid === item.uid || clash(item, other) <= slack);

const isBacked = (item: Item) => (WALL_PULL[kindOf(item.id)] ?? 0) >= AT_WALL;
/** Places with its back against a wall, looking into the room. Not the front one: the room is seen from there. */
const placesAtWall = (item: Item, room: RoomSpec): Item[] => {
  const { left, right, back, front } = roomBounds(room);
  const [width, , deep] = sizeOf(item);
  const places: Item[] = [];
  for (let x = left + width / 2; x <= right - width / 2 + 0.001; x += 0.1)
    places.push({ ...item, yaw: 0, position: [x, 0, back + deep / 2] });
  for (let z = back + width / 2; z <= front - width / 2 + 0.001; z += 0.1)
    places.push(
      { ...item, yaw: 90, position: [left + deep / 2, 0, z] },
      { ...item, yaw: 270, position: [right - deep / 2, 0, z] },
    );
  return places;
};
const STEP = 0.125;
/** Places all over the room, or along its walls for what hangs. */
const placesInRoom = (item: Item, room: RoomSpec): Item[] => {
  const { left, right, back, front } = roomBounds(room);
  const isHung = mountOf(item) === "wall";
  const places: Item[] = [];
  for (let x = left; x <= right; x += STEP)
    for (let z = back; z <= front; z += STEP) {
      const isInside = x > left && x < right && z > back && z < front;
      if (isHung && isInside) continue;
      places.push(
        settle({ ...item, position: [x, mountOf(item) === "surface" ? 0 : item.position[1], z] }, room),
      );
    }
  return places;
};
/** Places on the same shelf or table. */
const placesOn = (item: Item, support: Item): Item[] => {
  const [width, , depth] = sizeOf(support);
  const half = footprint({ ...item, yaw: item.yaw - support.yaw });
  const angle = radians(support.yaw);
  const places: Item[] = [];
  for (let x = half.x - width / 2; x <= width / 2 - half.x + 0.001; x += 0.04)
    for (let z = half.z - depth / 2; z <= depth / 2 - half.z + 0.001; z += 0.04)
      places.push({
        ...item,
        position: [
          support.position[0] + x * Math.cos(angle) + z * Math.sin(angle),
          item.position[1],
          support.position[2] - x * Math.sin(angle) + z * Math.cos(angle),
        ],
      });
  return places;
};

/** The free place closest to where a piece is, or nothing if the room is full. */
const findGap = (item: Item, { room, items }: Design, isAtWall: boolean): Item | null => {
  const others = items.filter(({ uid }) => uid !== item.uid);
  const support = others.find((other) => ridersOf([item], other).length);
  const groups = [
    ...(support ? [placesOn(item, support)] : []),
    ...(isAtWall ? [placesAtWall(item, room)] : []),
    placesInRoom(item, room),
    // Turned, it may still fit.
    ...(isBacked(item) ? [placesAtWall(item, room)] : []),
  ];
  const distance = ({ position: [x, , z] }: Item) => Math.hypot(x - item.position[0], z - item.position[2]);
  for (const places of groups) {
    const free = places.sort((a, b) => distance(a) - distance(b)).find((place) => isFree(place, others));
    if (free) return free;
  }
  return null;
};

/** Place for a new piece: the free spot closest to where it was going, or that same place if all is taken. */
export const settleInGap = (item: Item, design: Design): Item => {
  const wanted = settle(item, design.room);
  const [x, y, z] = wanted.position;
  // Beside the small things that are already there, not on top of them.
  const below = design.items.filter((other) => {
    const half = footprint(other);
    const isUnder = Math.abs(x - other.position[0]) < half.x && Math.abs(z - other.position[2]) < half.z;
    return isUnder && mountOf(other) === "surface" && other.position[1] < y;
  });
  if (mountOf(item) === "surface")
    wanted.position = [x, Math.min(y, ...below.map(({ position }) => position[1])), z];
  if (!isBacked(item) && isFree(wanted, design.items)) return wanted;
  return findGap(wanted, design, isBacked(item)) ?? wanted;
};

const isAtWall = ({ yaw, position: [x, , z], ...item }: Item, room: RoomSpec) => {
  const { left, right, back } = roomBounds(room);
  const deep = sizeOf({ yaw, position: [x, 0, z], ...item })[2] / 2;
  const gap = { 0: z - back, 90: x - left, 270: right - x }[yaw];
  return gap !== undefined && gap - deep < 0.1;
};
/**
 * Changes a piece without leaving it inside another one: if there is something there, it goes to the closest free
 * place, with whatever stands on it. `fixed`: what is not going to move later.
 */
export const updateApart = (design: Design, changed: Item, fixed = design.items): Design => {
  const updated = updateItem(design, changed);
  const item = updated.items.find(({ uid }) => uid === changed.uid)!;
  const before = design.items.find(({ uid }) => uid === changed.uid)!;
  const riders = new Set(ridersOf(design.items, before).map(({ uid }) => uid));
  const others = (items: Item[]) => items.filter(({ uid }) => uid !== item.uid && !riders.has(uid));
  if (isFree(item, others(fixed), TOLERANCE)) return updated;
  const find = (items: Item[]) =>
    findGap(item, { ...design, items: others(items) }, isBacked(item) && isAtWall(item, design.room));
  // Better where nothing else has to move.
  const gap = find(design.items) ?? find(fixed);
  return gap ? updateItem(design, gap) : updated;
};

/** The largest things stay where they are, and the smaller ones look for a place around them. */
const turnOf = (item: Item) => {
  const { mount, opening } = findPiece(item.id)!;
  if (opening) return 0;
  if (item.id === "curtain") return 1;
  if (mount === "floor") return kindOf(item.id) === "chair" ? 3 : 2;
  return { wall: 4, ceiling: 5, surface: 6 }[mount];
};
/** Whether a piece is somewhere else in a design. */
export const isMoved = ({ uid, position, yaw }: Item, { items }: Design) => {
  const after = items.find((item) => item.uid === uid)!;
  return (
    after.yaw !== yaw || Math.hypot(...position.map((side, axis) => side - after.position[axis]!)) > TOLERANCE
  );
};
/** Leaves no piece inside another one, as long as they fit. The same design when nothing has to move. */
export const separate = (design: Design): Design => {
  const area = (item: Item) => sizeOf(item)[0] * sizeOf(item)[2];
  const order = [...design.items].sort((a, b) => turnOf(a) - turnOf(b) || area(b) - area(a));
  const done = new Set<string>();
  return order.reduce((result, { uid }) => {
    const item = result.items.find((other) => other.uid === uid)!;
    const fixed = result.items.filter((other) => done.has(other.uid));
    done.add(uid);
    const apart = updateApart(result, item, fixed);
    return isMoved(item, apart) ? apart : result;
  }, design);
};

/** The curtains in front of a window move with it. */
const curtainsOf = (items: Item[], window: Item) =>
  findPiece(window.id)!.opening === "glass"
    ? items.filter(
        (item) =>
          item.id === "curtain" &&
          item.yaw === window.yaw &&
          Math.abs(toLocal(window, item.position)[0]) < sizeOf(window)[0] / 2,
      )
    : [];

/** Replaces a piece and carries along whatever stands on it. */
export const updateItem = (design: Design, changed: Item): Design => {
  const before = design.items.find(({ uid }) => uid === changed.uid)!;
  const after = settle(changed, design.room);
  const riders = new Set(ridersOf(design.items, before).map(({ uid }) => uid));
  const curtains = new Set(curtainsOf(design.items, before).map(({ uid }) => uid));
  const [oldWidth, oldHeight, oldDepth] = sizeOf(before);
  const [width, height, depth] = sizeOf(after);
  const angle = radians(after.yaw);

  const carry = (item: Item): Item => {
    const local = toLocal(before, item.position);
    const x = (local[0] * width) / oldWidth;
    const z = (local[1] * depth) / oldDepth;
    const y = ((item.position[1] - before.position[1]) * height) / oldHeight;
    const position: Vec3 = [
      after.position[0] + x * Math.cos(angle) + z * Math.sin(angle),
      after.position[1] + y,
      after.position[2] - x * Math.sin(angle) + z * Math.cos(angle),
    ];
    return settle({ ...item, position, yaw: item.yaw + after.yaw - before.yaw }, design.room);
  };

  const items = design.items.map((item) => {
    if (item.uid === changed.uid) return after;
    // They may reach the floor, so their height does not depend on the one of the window.
    if (curtains.has(item.uid))
      return settle(
        { ...carry(item), position: carry(item).position.with(1, item.position[1]) as Vec3 },
        design.room,
      );
    return riders.has(item.uid) ? carry(item) : item;
  });
  return { ...design, items };
};

/** What stood on the removed piece drops to the floor. */
export const removeItem = (design: Design, uid: string): Design => {
  const removed = design.items.find((item) => item.uid === uid)!;
  const others = design.items.filter((item) => item.uid !== uid);
  // Two pieces can overlap: what the other one also holds stays where it is.
  const held = new Set(others.flatMap((other) => ridersOf(others, other)));
  const riders = new Set(
    ridersOf(others, removed)
      .filter((item) => !held.has(item))
      .map((item) => item.uid),
  );
  const items = others.map((item) => {
    if (!riders.has(item.uid)) return item;
    return settle({ ...item, position: [item.position[0], 0, item.position[2]] }, design.room);
  });
  return { ...design, items };
};

export const updateRoom = (design: Design, room: RoomSpec): Design => {
  const { left, right, front } = roomBounds(room);
  // Each picture stays on its wall, even if another one is now closer.
  const onWall = (item: Item): Item => {
    const [x, y, z] = item.position;
    const walls: Record<number, Vec3> = { 90: [left, y, z], 270: [right, y, z], 180: [x, y, front] };
    return mountOf(item) === "wall" ? { ...item, position: walls[item.yaw] ?? item.position } : item;
  };
  const resized: Design = { ...design, room };
  // Furniture first: it takes along the things that stand on it.
  const order = [...design.items].sort(
    (a, b) => Number(mountOf(a) === "surface") - Number(mountOf(b) === "surface"),
  );
  return order.reduce(
    (result, { uid }) => updateItem(result, onWall(result.items.find((item) => item.uid === uid)!)),
    resized,
  );
};
