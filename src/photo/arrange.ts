import { kindOf } from "../data/objects";
import type { Vec3 } from "../data/objects";
import { sizeOf } from "../design/design";
import type { Item, RoomSpec } from "../design/design";
import { footprint, roomBounds, settle } from "../design/placement";

/** Seats that go around a table. */
const isChair = ({ id }: Item) => kindOf(id) === "chair" && id !== "bar-stool";
const isTable = ({ id }: Item) => kindOf(id) === "table";

/** Farthest that a chair can be from the edge of its table. */
const REACH = 0.9;
/** How much of a chair fits under the table. */
const TUCK = 0.18;
/** Chairs side by side may touch, and the width of a table in a photo is not exact. */
const SQUEEZE = 0.9;

/** Moves a piece out of the others by the shortest way. What stands against a wall only moves along it. */
export const moveApart = (item: Item, others: Item[], room: RoomSpec): Item => {
  const bounds = roomBounds(room);
  const { x: halfX, z: halfZ } = footprint(item);
  const isAtBack = item.position[2] - halfZ - bounds.back < 0.02;
  const isAtSide =
    Math.min(item.position[0] - halfX - bounds.left, bounds.right - item.position[0] - halfX) < 0.02;
  let result = item;
  // Leaving one piece may lead into the next one.
  for (let turn = 0; turn < 4; turn++) {
    const half = footprint(result);
    const [x, y, z] = result.position;
    const shifts = others.flatMap((other): Vec3[] => {
      const taken = footprint(other);
      const [dx, dz] = [x - other.position[0], z - other.position[2]];
      const [overX, overZ] = [half.x + taken.x - Math.abs(dx), half.z + taken.z - Math.abs(dz)];
      if (overX <= 0.001 || overZ <= 0.001) return [];
      return isAtBack || (overX < overZ && !isAtSide)
        ? [[dx < 0 ? -overX : overX, 0, 0]]
        : [[0, 0, dz < 0 ? -overZ : overZ]];
    });
    const [shift] = shifts;
    if (!shift) break;
    result = settle({ ...result, position: [x + shift[0], y, z + shift[2]] }, room);
  }
  return result;
};

type Side = "left" | "right" | "back" | "front";
const FACING: Record<Side, number> = { left: 90, right: 270, back: 0, front: 180 };
/** Where a chair goes when there is no place for it on its side: opposite, and then at the ends. */
const OTHERWISE: Record<Side, Side[]> = {
  left: ["right", "back", "front"],
  right: ["left", "back", "front"],
  back: ["front", "left", "right"],
  front: ["back", "left", "right"],
};

/** Chairs in a photo are only roughly placed: lines them up around their table, facing it. */
export const seatAround = (items: Item[], room: RoomSpec): Item[] => {
  const tables = items.filter(isTable);
  const bounds = roomBounds(room);
  /** What a chair lacks to fit between a table and the wall on that side. */
  const lack = (table: Item, side: Side, chair: Item) => {
    const [x, , z] = table.position;
    const half = footprint(table);
    const gap = {
      left: x - half.x - bounds.left,
      right: bounds.right - x - half.x,
      back: z - half.z - bounds.back,
      front: bounds.front - z - half.z,
    }[side];
    return Math.max(0, sizeOf(chair)[2] - TUCK - gap);
  };
  const seats = new Map<Item, Record<Side, Item[]>>();
  for (const chair of items.filter(isChair)) {
    const options = tables.map((table) => {
      const half = footprint(table);
      const dx = chair.position[0] - table.position[0];
      const dz = chair.position[2] - table.position[2];
      const [overX, overZ] = [Math.abs(dx) - half.x, Math.abs(dz) - half.z];
      const side: Side = overX > overZ ? (dx < 0 ? "left" : "right") : dz < 0 ? "back" : "front";
      return { table, side, far: Math.hypot(Math.max(0, overX), Math.max(0, overZ)) };
    });
    const [nearest] = options.sort((a, b) => a.far - b.far);
    if (!nearest || nearest.far > REACH) continue;
    const taken = seats.get(nearest.table) ?? { left: [], right: [], back: [], front: [] };
    seats.set(nearest.table, taken);
    const [wide] = sizeOf(chair);
    const { x, z } = footprint(nearest.table);
    const fits = (side: Side) =>
      (taken[side].length + 1) * wide * SQUEEZE <= (side === "left" || side === "right" ? z : x) * 2;
    const free = [nearest.side, ...OTHERWISE[nearest.side]].find(
      (side) => fits(side) && (side === nearest.side || !lack(nearest.table, side, chair)),
    );
    // More chairs than places: the rest stay where they were seen.
    if (free) taken[free].push(chair);
  }

  const seated = new Map<Item, Item>();
  for (const [seen, taken] of seats) {
    // A table with someone behind it is not against the wall.
    const need = (side: Side) => Math.max(0, ...taken[side].map((chair) => lack(seen, side, chair)));
    const [x0, y0, z0] = seen.position;
    const table = moveApart(
      { ...seen, position: [x0 + need("left") - need("right"), y0, z0 + need("back") - need("front")] },
      tables.filter((other) => other !== seen).map((other) => seated.get(other) ?? other),
      room,
    );
    seated.set(seen, table);
    for (const side of Object.keys(taken) as Side[]) {
      const isAcross = side === "left" || side === "right";
      const axis = isAcross ? 2 : 0;
      const row = taken[side].sort((a, b) => a.position[axis] - b.position[axis]);
      const half = footprint(table);
      const [length, edge] = isAcross ? [half.z * 2, half.x] : [half.x * 2, half.z];
      row.forEach((chair, i) => {
        const along = ((i + 0.5) / row.length - 0.5) * length;
        const away = (edge + sizeOf(chair)[2] / 2 - TUCK) * (side === "left" || side === "back" ? -1 : 1);
        const [x, , z] = table.position;
        const position: Vec3 = isAcross ? [x + away, 0, z + along] : [x + along, 0, z + away];
        seated.set(chair, settle({ ...chair, position, yaw: FACING[side] }, room));
      });
    }
  }
  return items.map((item) => seated.get(item) ?? item);
};
