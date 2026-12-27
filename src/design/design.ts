import { findPiece, kindOf } from "../data/objects";
import type { Vec3 } from "../data/objects";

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

/** Where the window can be. */
export const WINDOWS: Record<Wall, string> = {
  left: "Pared izquierda",
  right: "Pared derecha",
  back: "Pared del fondo",
  front: "Pared del frente",
};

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
  /** Wall with the window. Default: the left one. */
  window?: Wall;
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
  pattern?: Pattern;
  round?: boolean;
  /** Photo for rugs and pictures, as a data URL. */
  image?: string;
}

export interface Design {
  version: 2;
  room: RoomSpec;
  items: Item[];
}

export const ROOM_LIMITS = { width: [1.8, 12], depth: [1.8, 12], height: [2, 4.5] } as const;
export const SCALE_LIMITS = [0.5, 1.6] as const;
const MAX_ITEMS = 150;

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

export const emptyDesign = (): Design => ({
  version: 2,
  room: {
    width: 4,
    depth: 4.5,
    height: 2.6,
    walls: paintAll("#efe9df"),
    floor: "wood",
    ground: "#c4a27c",
  },
  items: [],
});

export const sizeOf = (item: Item): Vec3 =>
  item.size ?? (findPiece(item.id)!.size.map((side) => side * item.scale) as Vec3);

export const createItem = (id: string, position: Vec3, extra: Partial<Item> = {}): Item => {
  const piece = findPiece(id)!;
  const custom = "colors" in piece ? { size: piece.size, colors: piece.colors } : {};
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
  return { ...next, size, colors: piece.colors.map((usual, i) => item.colors![i] ?? usual) };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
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
  const { size, colors, pattern, round, image } = value;
  return (
    isVec3(size) &&
    (size as Vec3).every((side, axis) => inRange(side, [piece.min[axis]!, piece.max[axis]!])) &&
    Array.isArray(colors) &&
    colors.length === piece.colors.length &&
    colors.every(isColor) &&
    (pattern === undefined || isKeyOf(pattern, PATTERNS)) &&
    (round === undefined || typeof round === "boolean") &&
    (image === undefined || isImage(image))
  );
};

/** Projects of version 1 had one colour for the back wall and another for the rest. */
const upgrade = (value: unknown) => {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.room)) return value;
  const { accent, walls, ...room } = value.room;
  return { ...value, version: 2, room: { ...room, walls: { ...paintAll(walls as string), back: accent } } };
};

/** Projects come from files and from the browser storage: nothing in them is taken for granted. */
export const parseDesign = (text: string): Design | null => {
  let value: unknown;
  try {
    value = upgrade(JSON.parse(text));
  } catch {
    return null;
  }
  if (!isRecord(value) || value.version !== 2 || !isRecord(value.room) || !Array.isArray(value.items))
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
    (room.window === undefined || WALLS.includes(room.window as Wall)) &&
    isKeyOf(room.floor, FLOORS);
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

const isArticle = (value: unknown): value is Article =>
  isRecord(value) && typeof value.name === "string" && isImage(value.photo) && isItem(value.item);

/** One damaged article does not lose the others. */
export const parseArticles = (text: string | null): Article[] => {
  try {
    const value: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(value) ? value.filter(isArticle) : [];
  } catch {
    return [];
  }
};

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
