import { checkDesign, isArticle, isRecord, paintAll } from "./design";
import type { Article, Design, RoomSpec, Wall } from "./design";
import { usualWindow, WALL_YAWS } from "./openings";

/** A room of the person, as it is kept in the browser. */
export interface SavedRoom {
  id: string;
  name: string;
  /** Milliseconds since 1970 of the last change. */
  changed: number;
  design: Design;
}

/** Everything the person has created, to take it to another device. */
export interface Backup {
  rooms: Pick<SavedRoom, "name" | "design">[];
  articles: Article[];
}
const KIND = "casa-3d:copia";

export const NAME_LIMIT = 60;

/** Opens designs of any version. `repair` leaves damaged pieces out instead of refusing the design. */
export const openDesign = (value: unknown, repair = false): Design | null => {
  if (!isRecord(value) || !isRecord(value.room)) return null;
  if (value.version === 1) {
    // One colour for the back wall and another for the rest.
    const { accent, walls, ...room } = value.room;
    return openDesign(
      { ...value, version: 2, room: { ...room, walls: { ...paintAll(walls as string), back: accent } } },
      repair,
    );
  }
  if (value.version !== 2 || !Array.isArray(value.items)) return checkDesign(value, repair);
  // The only window was part of the room.
  const { window = "left", ...room } = value.room;
  if (!Object.hasOwn(WALL_YAWS, window as string)) return null;
  const items = [...(value.items as unknown[]), ...usualWindow(room as unknown as RoomSpec, window as Wall)];
  return checkDesign({ ...value, version: 3, room, items }, repair);
};

export const checkRoom = (value: unknown, repair = false): SavedRoom | null => {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string") return null;
  const design = openDesign(value.design, repair);
  if (!design) return null;
  const changed = typeof value.changed === "number" ? value.changed : 0;
  return { id: value.id, name: value.name.slice(0, NAME_LIMIT), changed, design };
};

/** One damaged article does not lose the others. */
export const checkArticles = (value: unknown): Article[] =>
  Array.isArray(value) ? value.filter(isArticle) : [];

export const writeBackup = ({ rooms, articles }: Backup) =>
  JSON.stringify({
    kind: KIND,
    version: 1,
    rooms: rooms.map(({ name, design }) => ({ name, design })),
    articles,
  });

/** Opens a room or a whole copy. Null when the file is neither. */
export const readFile = (text: string): Backup | null => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  if (value.kind !== KIND) {
    const design = openDesign(value);
    return design && { rooms: [{ name: "", design }], articles: [] };
  }
  const rooms = (Array.isArray(value.rooms) ? value.rooms : [])
    .map((room) => checkRoom({ ...(isRecord(room) && room), id: "" }))
    .filter((room) => room !== null);
  return { rooms, articles: checkArticles(value.articles) };
};

/** Adds a number to a name that is already taken. */
export const freeName = (name: string, taken: string[]) => {
  let free = name;
  for (let i = 2; taken.includes(free); i++) free = `${name} ${i}`;
  return free;
};
