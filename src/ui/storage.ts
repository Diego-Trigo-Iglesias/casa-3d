import { checkArticles, checkRoom } from "../design/backup";
import type { SavedRoom } from "../design/backup";
import { isArticle } from "../design/design";
import type { Article } from "../design/design";

/** Where the rooms were kept before, with space for only a few photos. */
const OLD_ROOM = "casa-3d:proyecto";
const OLD_ARTICLES = "casa-3d:articulos";

const [ROOMS, SHELF] = ["rooms", "shelf"];
const ARTICLES = "articles";

const finish = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });

let database: Promise<IDBDatabase> | null = null;
const connect = () => {
  if (database) return database;
  const request = indexedDB.open("casa-3d", 1);
  request.addEventListener("upgradeneeded", () => {
    request.result.createObjectStore(ROOMS!, { keyPath: "id" });
    request.result.createObjectStore(SHELF!);
  });
  return (database = finish(request));
};
/** Ends when the browser has really kept the change. */
const change = async (store: string, edit: (store: IDBObjectStore) => void) => {
  const transaction = (await connect()).transaction(store, "readwrite");
  edit(transaction.objectStore(store));
  await new Promise<void>((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("abort", () => reject(transaction.error));
  });
};
const readAll = async (store: string) =>
  finish((await connect()).transaction(store).objectStore(store).getAll()) as Promise<unknown[]>;

/** Moves here what an earlier version kept, and only then removes it from there. */
const migrate = async () => {
  const [room, articles] = [localStorage.getItem(OLD_ROOM), localStorage.getItem(OLD_ARTICLES)];
  if (room) {
    const old = checkRoom({
      id: crypto.randomUUID(),
      name: "Mi habitación",
      changed: Date.now(),
      design: readJson(room),
    });
    if (old) await writeRoom(old);
    // What is damaged stays where it was.
    if (old) localStorage.removeItem(OLD_ROOM);
  }
  const old = articles && readJson(articles);
  // A text that is not even a list stays where it was.
  if (Array.isArray(old)) {
    const kept = checkArticles(old);
    if (kept.length) await writeArticles([...kept, ...(await readArticles())]);
    // What is damaged stays there, and only that, so that nothing is moved twice.
    const damaged = old.filter((article) => !isArticle(article));
    if (damaged.length) localStorage.setItem(OLD_ARTICLES, JSON.stringify(damaged));
    else localStorage.removeItem(OLD_ARTICLES);
  }
};
const readJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Rooms of this browser, the last one changed first. Throws when the browser does not let anything be kept. */
export const readRooms = async (): Promise<SavedRoom[]> => {
  await migrate();
  const rooms = (await readAll(ROOMS!)).map((room) => checkRoom(room, true)).filter((room) => room !== null);
  return rooms.sort((a, b) => b.changed - a.changed);
};
export const writeRoom = (room: SavedRoom) => change(ROOMS!, (store) => store.put(room));
export const deleteRoom = (id: string) => change(ROOMS!, (store) => store.delete(id));

export const readArticles = async (): Promise<Article[]> =>
  checkArticles(await finish((await connect()).transaction(SHELF!).objectStore(SHELF!).get(ARTICLES)));
export const writeArticles = (articles: Article[]) =>
  change(SHELF!, (store) => store.put(articles, ARTICLES));

/**
 * Asks the browser not to delete the rooms when it needs space. Some, like Safari, delete what has not been
 * used for days unless the page is installed. Returns whether they are safe.
 */
export const protect = async () => (await isProtected()) || navigator.storage.persist();
export const isProtected = () => navigator.storage.persisted();
