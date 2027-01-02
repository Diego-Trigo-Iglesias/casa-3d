import { freeName } from "../design/backup";
import type { SavedRoom } from "../design/backup";
import type { Design } from "../design/design";
import { get } from "./dom";
import { deleteRoom, isProtected, protect, readRooms, writeRoom } from "./storage";

const NOT_KEPT = "No se pudo guardar en el navegador. Descarga la habitación para no perderla.";
const days = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long" });

/** Rooms of the person. They are kept in this browser with each change. */
export const createRooms = (notify: (text: string) => void) => {
  const nameInput = get<HTMLInputElement>("room-name");
  let rooms: SavedRoom[] = [];
  /** Null while an example is only being looked at. */
  let current: SavedRoom | null = null;
  let onOpen: (room: SavedRoom) => void = () => {};
  let onOutside: (room: SavedRoom) => void = () => {};
  /** Tells the other tabs which room has changed: with an old copy, their next change would undo this one. */
  const channel = new BroadcastChannel("casa-3d:salas");
  const choose = (room: SavedRoom | null) => {
    current = room;
    nameInput.value = room?.name ?? "";
    nameInput.disabled = !room;
  };

  const write = async (room: SavedRoom) => {
    try {
      await writeRoom(room);
      channel.postMessage(room.id);
    } catch (error) {
      console.warn("[casa-3d] No se guardó la habitación", error);
      notify(NOT_KEPT);
    }
  };

  const keep = (room: SavedRoom) => {
    choose(room);
    rooms = [room, ...rooms.filter(({ id }) => id !== room.id)];
    return write(room);
  };
  const create = (design: Design, name: string): SavedRoom => ({
    id: crypto.randomUUID(),
    name: freeName(
      name,
      rooms.map((room) => room.name),
    ),
    changed: Date.now(),
    design,
  });

  const remove = async ({ id, name }: SavedRoom) => {
    if (!confirm(`¿Quitar «${name}»? No se puede deshacer.`)) return;
    try {
      await deleteRoom(id);
    } catch {
      return notify("No se pudo quitar la habitación de este navegador.");
    }
    channel.postMessage(id);
    rooms = rooms.filter((room) => room.id !== id);
    if (current?.id === id) choose(null);
    refresh();
  };

  const refresh = () => {
    get("start-close").hidden = !current;
    get("start-close").textContent = `Seguir con «${current?.name}»`;
    get("rooms").hidden = !rooms.length;
    get("rooms-title").textContent = `Mis habitaciones (${rooms.length})`;
    get("rooms-list").replaceChildren(
      ...rooms.map((room) => {
        const row = document.createElement("li");
        const open = document.createElement("button");
        open.type = "button";
        open.className = "button";
        open.setAttribute("aria-current", String(room.id === current?.id));
        const date = document.createElement("small");
        date.textContent = days.format(room.changed);
        open.append(room.name, date);
        open.addEventListener("click", () => {
          choose(room);
          onOpen(room);
        });
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button quiet";
        button.textContent = "Quitar";
        button.setAttribute("aria-label", `Quitar ${room.name}`);
        button.addEventListener("click", () => void remove(room));
        row.append(open, button);
        return row;
      }),
    );
  };

  channel.addEventListener("message", async ({ data: id }) => {
    try {
      rooms = await readRooms();
    } catch {
      return;
    }
    if (current?.id === id) {
      // Removed in the other tab: what is on screen stays, and the next change keeps it as a new room.
      choose(rooms.find((room) => room.id === id) ?? null);
      if (current) onOutside(current);
    }
    refresh();
  });

  nameInput.addEventListener("change", () => {
    const name = nameInput.value.trim();
    if (current && name) void keep({ ...current, name });
    else nameInput.value = current?.name ?? "";
  });

  return {
    /** Reads what there is and leaves the last one open. */
    load: async () => {
      try {
        rooms = await readRooms();
        choose(rooms[0] ?? null);
        if (current) get("storage-warning").hidden = await isProtected();
      } catch (error) {
        // Some browsers block the storage in private windows.
        console.warn("[casa-3d] Sin almacenamiento", error);
      }
      return current;
    },
    all: () => rooms,
    name: () => current?.name ?? "Mi habitación",
    onOpen: (open: typeof onOpen) => (onOpen = open),
    /** The open room has been changed in another tab. */
    onOutside: (show: typeof onOutside) => (onOutside = show),
    refresh,
    /** Keeps the change in the open room, or in a new one with this name. */
    save: (design: Design, name = "Mi habitación") => {
      void keep(current ? { ...current, design, changed: Date.now() } : create(design, name));
    },
    /** Starts another room. The one that was open stays as it is. */
    add: async (design: Design, name = "Mi habitación") => {
      await keep(create(design, name));
      get("storage-warning").hidden = await protect();
      return current!;
    },
    /** Looks at an example without keeping it. */
    leave: () => choose(null),
  };
};
