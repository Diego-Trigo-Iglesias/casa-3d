import { DOORS, findPiece, kindOf, MODULES } from "../data/objects";
import type { Doors, Finish, Module, Vec3 } from "../data/objects";

export const FLOORS = { wood: "Tarima", tiles: "Baldosa", carpet: "Moqueta", parquet: "Parqué" } as const;
export type Floor = keyof typeof FLOORS;

export const PATTERNS = {
  plain: "Liso",
  border: "Cenefa",
  stripes: "Rayas",
  checks: "Damero",
  diamonds: "Rombos",
} as const;
export type Pattern = keyof typeof PATTERNS;

export const WALLS = ["back", "left", "right", "front"] as const;
export type Wall = (typeof WALLS)[number];

/** What a wall is finished with. The rest are painted. */
export const COVERINGS = { wood: "Madera", stone: "Piedra", brick: "Ladrillo" } as const;
export type Covering = keyof typeof COVERINGS;

export interface RoomSpec {
  width: number;
  depth: number;
  height: number;
  /** Colour of each wall. */
  walls: Record<Wall, string>;
  /** Finish of the walls that are not just painted. */
  coverings?: Partial<Record<Wall, Covering>>;
  floor: Floor;
  /** Colour of the floor. The parquet is a photo and keeps its own. */
  ground: string;
}

export interface Item {
  uid: string;
  /** Piece of the catalogue. */
  id: string;
  /** Bottom centre, in metres. */
  position: Vec3;
  /** Degrees around the vertical axis. */
  yaw: number;
  scale: number;
  /** The rest only applies to pieces built to measure. */
  size?: Vec3;
  colors?: string[];
  /** Default: the first one that the piece can have. */
  finish?: Finish;
  pattern?: Pattern;
  round?: boolean;
  /** Photo for rugs and pictures, as a data URL. */
  image?: string;
  /** Inside of a fitted wardrobe, from left to right. */
  modules?: Module[];
  /** Default: hinged. */
  doors?: Doors;
  /** Shows the inside, without the doors. */
  isOpen?: boolean;
}

/** The photo that the room was made from, and where its camera was. */
export interface Photo {
  image: string;
  camera: Vec3;
  /** Directions of the view and of its upper side. */
  ahead: Vec3;
  up: Vec3;
  /** Degrees from top to bottom. */
  fov: number;
}

export interface Design {
  version: 3;
  room: RoomSpec;
  items: Item[];
  photo?: Photo;
}

export const ROOM_LIMITS = { width: [1.8, 12], depth: [1.8, 12], height: [2, 4.5] } as const;
export const SCALE_LIMITS = [0.5, 1.6] as const;
const MAX_ITEMS = 200;
export const MAX_MODULES = 12;

export const paintAll = (color: string): RoomSpec["walls"] => ({
  back: color,
  left: color,
  right: color,
  front: color,
});

/** Empty: just painted. */
export const coverWall = (room: RoomSpec, wall: Wall, covering: Covering | ""): RoomSpec => {
  const { [wall]: _, ...rest } = room.coverings ?? {};
  return { ...room, coverings: covering ? { ...rest, [wall]: covering } : rest };
};

export const sizeOf = (item: Item): Vec3 =>
  item.size ?? (findPiece(item.id)!.size.map((side) => side * item.scale) as Vec3);

export const createItem = (id: string, position: Vec3, extra: Partial<Item> = {}): Item => {
  const piece = findPiece(id)!;
  const custom =
    "colors" in piece
      ? { size: piece.size, colors: piece.colors, ...(piece.modules && { modules: piece.modules }) }
      : {};
  return { uid: crypto.randomUUID(), id, position, yaw: 0, scale: 1, ...custom, ...extra };
};

/** Another piece in the same place. A different shape of the same furniture keeps its size and its colours. */
export const swapPiece = (item: Item, id: string): Item => {
  const { uid, position, yaw } = item;
  const next = createItem(id, position, { uid, yaw });
  const piece = findPiece(id)!;
  if (!("colors" in piece)) return { ...next, scale: item.scale };
  if (!item.size || !item.colors || kindOf(id) !== kindOf(item.id)) return next;
  const fitted = item.size.map((side, axis) => Math.min(piece.max[axis]!, Math.max(piece.min[axis]!, side)));
  const size = (piece.isRound ? fitted.with(2, fitted[0]!) : fitted) as Vec3;
  const colors = piece.colors.map((usual, i) => item.colors![i] ?? usual);
  const finish = piece.finishes?.find((other) => other === item.finish);
  return { ...next, size, colors, ...(finish && { finish }) };
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const inRange = (value: unknown, [min, max]: readonly [number, number]) =>
  typeof value === "number" && value >= min && value <= max;
const isColor = (value: unknown) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const isKeyOf = (value: unknown, options: object) =>
  typeof value === "string" && Object.hasOwn(options, value);
const isVec3 = (value: unknown) =>
  Array.isArray(value) && value.length === 3 && value.every((n) => inRange(n, [-20, 20]));

const isImage = (value: unknown): value is string =>
  typeof value === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(value);

const isItem = (value: unknown): value is Item => {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.uid !== "string") return false;
  const piece = findPiece(value.id);
  if (!piece || !isVec3(value.position) || !inRange(value.yaw, [-360, 360])) return false;
  if (!inRange(value.scale, SCALE_LIMITS)) return false;
  if (!("colors" in piece)) return value.size === undefined;
  const { size, colors, finish, pattern, round, image, modules, doors, isOpen } = value;
  const isFitted =
    Array.isArray(modules) &&
    modules.length > 0 &&
    modules.length <= MAX_MODULES &&
    modules.every((module) => isKeyOf(module, MODULES));
  return (
    isVec3(size) &&
    (size as Vec3).every((side, axis) => inRange(side, [piece.min[axis]!, piece.max[axis]!])) &&
    Array.isArray(colors) &&
    colors.length === piece.colors.length &&
    colors.every(isColor) &&
    (finish === undefined || Boolean(piece.finishes?.includes(finish as Finish))) &&
    (pattern === undefined || isKeyOf(pattern, PATTERNS)) &&
    (round === undefined || typeof round === "boolean") &&
    (image === undefined || isImage(image)) &&
    (piece.modules ? isFitted : modules === undefined) &&
    (doors === undefined || isKeyOf(doors, DOORS)) &&
    (isOpen === undefined || typeof isOpen === "boolean")
  );
};

const isPhoto = (value: unknown) =>
  isRecord(value) &&
  isImage(value.image) &&
  [value.camera, value.ahead, value.up].every(isVec3) &&
  inRange(value.fov, [5, 150]);

/** Projects come from files and from the browser storage: nothing in them is taken for granted. */
export const checkDesign = (value: unknown): Design | null => {
  if (!isRecord(value) || value.version !== 3 || !isRecord(value.room) || !Array.isArray(value.items))
    return null;
  const { room, items } = value;
  const { walls } = room;
  const isRoom =
    inRange(room.width, ROOM_LIMITS.width) &&
    inRange(room.depth, ROOM_LIMITS.depth) &&
    inRange(room.height, ROOM_LIMITS.height) &&
    isRecord(walls) &&
    WALLS.every((wall) => isColor(walls[wall])) &&
    isColor(room.ground) &&
    (room.coverings === undefined ||
      (isRecord(room.coverings) &&
        Object.entries(room.coverings).every(
          ([wall, covering]) => WALLS.includes(wall as Wall) && isKeyOf(covering, COVERINGS),
        ))) &&
    isKeyOf(room.floor, FLOORS);
  if (value.photo !== undefined && !isPhoto(value.photo)) return null;
  if (!isRoom || items.length > MAX_ITEMS || !items.every(isItem)) return null;
  if (new Set(items.map(({ uid }) => uid)).size !== items.length) return null;
  return value as unknown as Design;
};

/** Something the person created from a photo, kept to use it in any room. */
export interface Article {
  name: string;
  /** Small copy of the photo, as a data URL. */
  photo: string;
  /** The piece as it was created. Its place does not matter. */
  item: Item;
}

export const isArticle = (value: unknown): value is Article =>
  isRecord(value) && typeof value.name === "string" && isImage(value.photo) && isItem(value.item);

/** Undo and redo over whole designs, which are never modified in place. */
export class History {
  private past: Design[] = [];
  private future: Design[] = [];

  constructor(public current: Design) {}

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  commit(design: Design) {
    if (design === this.current) return;
    this.past = [...this.past.slice(-99), this.current];
    this.future = [];
    this.current = design;
  }

  undo() {
    const previous = this.past.pop();
    if (!previous) return;
    this.future.push(this.current);
    this.current = previous;
  }

  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.current);
    this.current = next;
  }
}
