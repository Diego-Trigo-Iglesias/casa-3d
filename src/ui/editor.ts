import { catalog, CATEGORIES, customObjects, findPiece, nameOf, objects } from "../data/objects";
import type { Category, Vec3 } from "../data/objects";
import {
  createItem,
  FLOORS,
  PATTERNS,
  paintAll,
  ROOM_LIMITS,
  SCALE_LIMITS,
  sizeOf,
  WALLS,
} from "../design/design";
import type { Design, Floor, Item, Pattern } from "../design/design";
import { BACK, removeItem, settle, updateItem, updateRoom } from "../design/placement";
import { openImage, toPhoto } from "../photo/image";
import type { Stage } from "../scene/Stage";
import { field, fillSelect, get } from "./dom";

interface EditorHost {
  stage: Stage;
  design: () => Design;
  /** Keeps the change: it can be undone and it is saved. */
  commit: (design: Design) => void;
  notify: (text: string) => void;
}

const PHOTO_LIMIT = 1024;
const AXES = ["width", "height", "depth"] as const;
const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));

export const createEditor = ({ stage, design, commit, notify }: EditorHost) => {
  const pieceForm = get<HTMLFormElement>("piece");
  const roomForm = get<HTMLFormElement>("room");
  const tabs = document.querySelectorAll<HTMLInputElement>("input[name=tab]");
  let selected: string | null = null;
  /** Change being made with the pointer or a slider, not kept yet. */
  let draft: Design | null = null;

  const current = () => design().items.find(({ uid }) => uid === selected);

  const openTab = (name: string) => {
    tabs.forEach((tab) => (tab.checked = tab.value === name));
    document.querySelectorAll<HTMLElement>("#editor > .tab").forEach((section) => {
      section.hidden = section.dataset.tab !== name;
    });
  };

  const select = (uid: string | null) => {
    selected = uid;
    stage.select(uid);
    if (uid) openTab("piece");
    refresh();
  };

  const change = (edit: Partial<Item>) => {
    const item = current();
    if (item) commit(updateItem(design(), { ...item, ...edit }));
  };
  const preview = (edit: Partial<Item>) => {
    const item = current();
    if (!item) return;
    draft = updateItem(design(), { ...item, ...edit });
    stage.preview(draft);
  };
  const keepDraft = () => {
    if (draft) commit(draft);
    draft = null;
  };

  const add = (id: string) => {
    const { depth } = design().room;
    const { mount } = findPiece(id)!;
    const base = current();
    const isOnFurniture = mount === "surface" && base && findPiece(base.id)!.mount === "floor";
    const [x, z] = isOnFurniture ? [base.position[0], base.position[2]] : [0, BACK + depth / 2];
    const heights = { floor: 0, ceiling: 0, wall: 1.2, surface: stage.heightAt(x, z, "") };
    const item = createItem(id, [x, heights[mount], mount === "wall" ? BACK : z]);
    commit({ ...design(), items: [...design().items, settle(item, design().room)] });
    select(item.uid);
  };

  const duplicate = () => {
    const item = current();
    if (!item) return;
    const [x, y, z] = item.position;
    const isOnSide = findPiece(item.id)!.mount === "wall" && item.yaw % 180 !== 0;
    const shift = sizeOf(item)[0] + 0.05;
    const position: Vec3 = isOnSide ? [x, y, z + shift] : [x + shift, y, z];
    const copy = settle({ ...item, uid: crypto.randomUUID(), position }, design().room);
    commit({ ...design(), items: [...design().items, copy] });
    select(copy.uid);
  };

  const remove = () => {
    if (!current()) return;
    const next = removeItem(design(), selected!);
    selected = null;
    commit(next);
    select(null);
  };

  const refresh = () => {
    const { items, room } = design();
    if (selected && !current()) {
      selected = null;
      stage.select(null);
    }
    const counts = new Map<string, number>();
    fillSelect(field<HTMLSelectElement>(pieceForm, "uid"), [
      ["", "Ninguna"],
      ...items.map(({ uid, id }) => {
        const count = (counts.get(id) ?? 0) + 1;
        counts.set(id, count);
        return [uid, nameOf(findPiece(id)!) + (count > 1 ? ` ${count}` : "")] as const;
      }),
    ]);
    field(pieceForm, "uid").value = selected ?? "";
    for (const name of [...AXES, "ground", "floor"] as const)
      field(roomForm, name).value = String(room[name]);
    for (const wall of WALLS) field(roomForm, `wall-${wall}`).value = room.walls[wall];

    const item = current();
    // The parquet is a photo and keeps its own colour.
    field(roomForm, "ground").parentElement!.hidden = room.floor === "parquet";
    get("piece-fields").hidden = !item;
    get("piece-hint").hidden = Boolean(item);
    if (item) refreshPiece(item);
  };

  const refreshPiece = (item: Item) => {
    const piece = findPiece(item.id)!;
    const isCustom = "colors" in piece;
    const visible: Record<string, boolean> = {
      yaw: piece.mount !== "wall",
      scale: !isCustom,
      size: isCustom,
      colors: isCustom && piece.colorNames.length > 0,
      pattern: item.id === "rug",
      image: item.id === "rug" || item.id === "picture",
    };
    pieceForm.querySelectorAll<HTMLElement>("[data-for]").forEach((part) => {
      part.hidden = !visible[part.dataset.for!];
    });
    get("clear-image").hidden = !item.image;

    const similar = catalog.filter(
      ({ category, mount }) => category === piece.category && mount === piece.mount,
    );
    fillSelect(
      field<HTMLSelectElement>(pieceForm, "id"),
      similar.map((other) => [other.id, nameOf(other)]),
    );
    field(pieceForm, "id").value = item.id;
    field(pieceForm, "yaw").value = String(item.yaw);
    field(pieceForm, "scale").value = String(Math.round(item.scale * 100));
    refreshOutputs();
    if (!isCustom) return;
    AXES.forEach((name, axis) => {
      const input = field(pieceForm, name);
      input.min = String(Math.ceil(piece.min[axis]! * 100));
      input.max = String(Math.floor(piece.max[axis]! * 100));
      input.value = String(Math.round(item.size![axis]! * 100));
      input.parentElement!.hidden = piece.min[axis] === piece.max[axis];
    });
    [0, 1].forEach((index) => {
      const name = piece.colorNames[index];
      const input = field(pieceForm, `color${index}`);
      input.parentElement!.hidden = !name;
      if (!name) return;
      input.value = item.colors![index]!;
      input.parentElement!.querySelector("span")!.textContent = name;
    });
    field(pieceForm, "pattern").value = item.pattern ?? "plain";
    field(pieceForm, "round").checked = Boolean(item.round);
  };

  const refreshOutputs = () => {
    for (const [name, sign] of [
      ["yaw", "°"],
      ["scale", " %"],
    ] as const) {
      const input = field(pieceForm, name);
      input.parentElement!.querySelector("output")!.value = input.value + sign;
    }
  };

  const setPhoto = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    const uid = selected;
    input.value = "";
    if (!file) return;
    try {
      const image = toPhoto(await openImage(file, PHOTO_LIMIT));
      if (selected === uid) change({ image });
    } catch {
      notify("No se pudo abrir esa imagen. Prueba con un archivo JPG o PNG.");
    }
  };

  const listPieces = (title: string, pieces: typeof catalog) => {
    const heading = document.createElement("h3");
    heading.textContent = title;
    const list = document.createElement("div");
    list.className = "catalog-list";
    for (const { id, name } of pieces) {
      const button = document.createElement("button");
      button.type = "button";
      const image = new Image(72, 72);
      image.loading = "lazy";
      image.alt = "";
      image.src = `${import.meta.env.BASE_URL}thumbs/${id}.webp`;
      button.append(image, name);
      button.addEventListener("click", () => add(id));
      list.append(button);
    }
    get("catalog").append(heading, list);
  };
  for (const [category, title] of Object.entries(CATEGORIES) as [Category, string][])
    listPieces(
      title,
      customObjects.filter((piece) => piece.category === category),
    );
  listPieces("Objetos del salón de ejemplo", objects);
  fillSelect(field<HTMLSelectElement>(pieceForm, "pattern"), Object.entries(PATTERNS));
  fillSelect(field<HTMLSelectElement>(roomForm, "floor"), Object.entries(FLOORS));
  for (const name of AXES) {
    const [min, max] = ROOM_LIMITS[name];
    Object.assign(field(roomForm, name), { min: String(min), max: String(max) });
  }

  tabs.forEach((tab) => tab.addEventListener("change", () => openTab(tab.value)));
  for (const form of [pieceForm, roomForm])
    form.addEventListener("submit", (event) => event.preventDefault());

  pieceForm.addEventListener("input", ({ target }) => {
    const { name, valueAsNumber } = target as HTMLInputElement;
    if (name === "yaw") preview({ yaw: valueAsNumber });
    if (name === "scale") preview({ scale: valueAsNumber / 100 });
    refreshOutputs();
  });
  pieceForm.addEventListener("change", ({ target }) => {
    const input = target as HTMLInputElement;
    const { name, value } = input;
    const item = current();
    if (name === "uid") return select(value || null);
    if (!item) return;
    if (name === "yaw" || name === "scale") return keepDraft();
    if (name === "id") {
      const { size, colors } = createItem(value, item.position);
      const { uid, position, yaw } = item;
      const scale = clamp(item.scale, SCALE_LIMITS);
      return commit(
        updateItem(design(), {
          uid,
          position,
          yaw,
          id: value,
          scale: size ? 1 : scale,
          ...(size && { size, colors }),
        }),
      );
    }
    if (name === "pattern") return change({ pattern: value as Pattern });
    if (name === "round") return change({ round: input.checked });
    if (name === "image") return void setPhoto(input);
    if (name.startsWith("color"))
      return change({ colors: item.colors!.map((color, i) => (name === `color${i}` ? value : color)) });
    const axis = AXES.indexOf(name as (typeof AXES)[number]);
    const piece = findPiece(item.id)!;
    if (axis < 0 || !("min" in piece)) return;
    const side = Number.isNaN(input.valueAsNumber) ? item.size![axis]! : input.valueAsNumber / 100;
    change({ size: item.size!.with(axis, clamp(side, [piece.min[axis]!, piece.max[axis]!])) as Vec3 });
  });
  roomForm.addEventListener("change", ({ target }) => {
    const { name, value, valueAsNumber } = target as HTMLInputElement;
    const { room } = design();
    const axis = AXES.find((side) => side === name);
    if (axis) {
      const side = Number.isNaN(valueAsNumber) ? room[axis] : clamp(valueAsNumber, ROOM_LIMITS[axis]);
      commit(updateRoom(design(), { ...room, [axis]: side }));
      return refresh();
    }
    const wall = WALLS.find((side) => name === `wall-${side}`);
    if (wall) return commit({ ...design(), room: { ...room, walls: { ...room.walls, [wall]: value } } });
    commit({ ...design(), room: { ...room, [name]: name === "floor" ? (value as Floor) : value } });
  });
  get("paint-all").addEventListener("click", () => {
    const { room } = design();
    commit({ ...design(), room: { ...room, walls: paintAll(room.walls.back) } });
  });
  get("duplicate").addEventListener("click", duplicate);
  get("remove").addEventListener("click", remove);
  get("clear-image").addEventListener("click", () => change({ image: undefined }));

  /** Moves a piece with the keyboard. Returns whether the key did something. */
  const press = ({ key, shiftKey }: KeyboardEvent) => {
    const item = current();
    if (!item) return false;
    const step = shiftKey ? 0.25 : 0.05;
    const moves: Record<string, [x: number, z: number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[key];
    if (move) {
      const { mount } = findPiece(item.id)!;
      const [x, y, z] = item.position;
      if (mount === "wall") {
        // On a wall, up and down change the height.
        const isSide = item.yaw % 180 !== 0;
        change({ position: isSide ? [x, y - move[1], z + move[0]] : [x + move[0], y - move[1], z] });
        return true;
      }
      const [nextX, nextZ] = [x + move[0], z + move[1]];
      change({ position: [nextX, mount === "surface" ? stage.heightAt(nextX, nextZ, item.uid) : y, nextZ] });
      return true;
    }
    if (key === "Delete" || key === "Backspace") remove();
    else if (key.toLowerCase() === "r") change({ yaw: item.yaw + (shiftKey ? -15 : 15) });
    else return false;
    return true;
  };

  return {
    openTab,
    select,
    refresh,
    press,
    drag: (uid: string, position: Vec3) => {
      if (uid === selected) preview({ position });
    },
    drop: keepDraft,
  };
};
