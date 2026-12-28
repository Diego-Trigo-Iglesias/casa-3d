import { findPiece } from "../data/objects";
import type { CustomObject, Vec3 } from "../data/objects";
import { createItem, sizeOf } from "./design";
import type { Design, Item, RoomSpec, Wall } from "./design";
import { roomBounds, settle } from "./placement";

/** Turn of what hangs on each wall. */
export const WALL_YAWS: Record<Wall, number> = { back: 0, left: 90, right: 270, front: 180 };

/** Hole of a door or a window in the axes of its wall: x from its middle, to the right seen from inside. */
export interface Opening {
  wall: Wall;
  x: [from: number, to: number];
  y: [from: number, to: number];
}

export const isOpening = (item: Item) => findPiece(item.id)!.opening !== undefined;
export const isWindow = (item: Item) => findPiece(item.id)!.opening === "glass";

export const openingsOf = ({ items, room }: Design): Opening[] => {
  const { back, front } = roomBounds(room);
  const middle = (back + front) / 2;
  return items.filter(isOpening).map((item) => {
    const wall = (Object.keys(WALL_YAWS) as Wall[]).find((side) => WALL_YAWS[side] === item.yaw)!;
    const [width, height] = sizeOf(item);
    const [x, y, z] = item.position;
    const along = { back: x, front: -x, left: middle - z, right: z - middle }[wall];
    return { wall, x: [along - width / 2, along + width / 2], y: [y, y + height] };
  });
};

export const glassArea = (item: Item) => sizeOf(item)[0] * sizeOf(item)[1];

/** Metres of curtain on each side of the glass. */
const SIDE = 0.42;

/** Curtains for a window, down to the floor. */
export const curtainFor = (window: Item, room: RoomSpec): Item => {
  const { size: usual, max } = findPiece("curtain") as CustomObject;
  const [width, height] = sizeOf(window);
  const top = Math.min(room.height, window.position[1] + height + 0.18);
  const size: Vec3 = [Math.min(max[0], width + SIDE * 2), Math.min(max[1], top - 0.02), usual[2]];
  const [x, , z] = window.position;
  return settle(
    createItem("curtain", [x, 0.02, z], { yaw: window.yaw, size, colors: ["#e9e2d4", "#2b2826"] }),
    room,
  );
};

/** The window that closed curtains hide. */
export const windowBehind = (curtain: Item, room: RoomSpec): Item => {
  const { min, size: usual } = findPiece("window") as CustomObject;
  const [width, height] = sizeOf(curtain);
  const [x, y, z] = curtain.position;
  const foot = Math.max(0.8, y + 0.1);
  const size: Vec3 = [
    Math.max(min[0], width - SIDE * 2),
    Math.max(min[1], y + height - 0.18 - foot),
    usual[2],
  ];
  return settle(createItem("window", [x, foot, z], { yaw: curtain.yaw, size }), room);
};

/** The window and the curtains that a room has until others are chosen. */
export const usualWindow = (room: RoomSpec, wall: Wall = "left"): [Item, Item] => {
  const { left, right, back, front } = roomBounds(room);
  const isSide = wall === "left" || wall === "right";
  const length = isSide ? room.depth : room.width;
  const middle = (back + front) / 2;
  // On the left it stays next to the back wall, however deep the room is.
  const [from, to] =
    wall === "left"
      ? [back + 0.75, Math.min(0.35, front - 0.5)]
      : [-Math.min(0.9, length / 2 - 0.5), Math.min(0.9, length / 2 - 0.5)];
  const along = (from + to) / 2;
  const position: Record<Wall, Vec3> = {
    left: [left, 0.8, along],
    right: [right, 0.8, middle + along],
    back: [along, 0.8, back],
    front: [along, 0.8, front],
  };
  const size: Vec3 = [to - from, Math.min(2.4, room.height - 0.3) - 0.8, findPiece("window")!.size[2]];
  const window = settle(createItem("window", position[wall], { size, yaw: WALL_YAWS[wall] }), room);
  return [window, curtainFor(window, room)];
};
