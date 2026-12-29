import { catalog, CATEGORIES, customObjects, findPiece, FINISHES, nameOf, objects } from "../data/objects";
import type { Category, Finish, Vec3 } from "../data/objects";
import {
  createItem,
  COVERINGS,
  coverWall,
  FLOORS,
  PATTERNS,
  paintAll,
  ROOM_LIMITS,
  sizeOf,
  swapPiece,
  WALLS,
} from "../design/design";
import type { Article, Covering, Design, Floor, Item, Pattern } from "../design/design";
import { BACK, canHold, removeItem, settle, settleInGap, updateItem, updateRoom } from "../design/placement";
import { checkFit } from "../design/fit";
import { curtainFor, isWindow } from "../design/openings";
import { openImage, toPhoto } from "../photo/image";
import type { Stage } from "../scene/Stage";
import { cameraWay, showInCamera } from "./camera";
import { field, fillSelect, get, pieceButton, plainText, thumb } from "./dom";
import { createFitted } from "./fitted";
import { createItemAssistant } from "./item";
import { createLibrary } from "./library";
import { AXES, clamp, readSize, showSize } from "./measures";

interface EditorHost {
  stage: Stage;
  design: () => Design;
  roomName: () => string;
  /** Keeps the change: it can be undone and it is saved. */
  commit: (design: Design) => void;
  notify: (text: string) => void;
}

const PHOTO_LIMIT = 1024;
const BAD_IMAGE = "No se pudo abrir esa imagen. Prueba con un archivo JPG o PNG.";

export const createEditor = ({ stage, design, roomName, commit, notify }: EditorHost) => {
  const pieceForm = get<HTMLFormElement>("piece");
  const roomForm = get<HTMLFormElement>("room");
  const tabs = document.querySelectorAll<HTMLInputElement>("input[name=tab]");
  let selected: string | null = null;
  /** Change being made with the pointer or a slider, not kept yet. */
  let draft: Design | null = null;
  let hasCamera = false;
  void cameraWay.then((way) => (hasCamera = way !== null));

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
  const fitted = createFitted(design, roomName, change);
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

  const add = (id: string, extra: Partial<Item> = {}) => {
    const { depth } = design().room;
    const { mount } = findPiece(id)!;
    const base = current();
    const isOnFurniture = mount === "surface" && base && canHold(base.id);
    const isBeside = mount === "surface" && base && findPiece(base.id)!.mount === "surface";
    // Several small things in a row stand next to each other, not one on top of another.
    const shift = isBeside ? (sizeOf(base)[0] + findPiece(id)!.size[0]) / 2 + 0.03 : 0;
    const [x, z] =
      isOnFurniture || isBeside
        ? [
            base.position[0] + shift * Math.cos((base.yaw * Math.PI) / 180),
            base.position[2] - shift * Math.sin((base.yaw * Math.PI) / 180),
          ]
        : [0, BACK + depth / 2];
    const isGlass = findPiece(id)!.opening === "glass";
    const heights = { floor: 0, ceiling: 0, wall: isGlass ? 0.9 : 1.2, surface: stage.heightAt(x, z, "") };
    // Curtains go to the window that is being edited.
    if (id === "curtain" && base && isWindow(base)) {
      const curtain = { ...curtainFor(base, design().room), ...extra };
      commit({ ...design(), items: [...design().items, curtain] });
      return select(curtain.uid);
    }
    const item = createItem(id, [x, heights[mount], mount === "wall" ? BACK : z], extra);
    commit({ ...design(), items: [...design().items, settleInGap(item, design())] });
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

  /** What does not fit. Each warning leads to its piece. */
  const refreshFit = () => {
    const warnings = checkFit(design());
    get("fit").classList.toggle("has-warnings", warnings.length > 0);
    get("fit-title").textContent = warnings.length
      ? `¿Cabe? ${warnings.length} ${warnings.length === 1 ? "aviso" : "avisos"}`
      : "¿Cabe? Todo en orden";
    get("fit-list").replaceChildren(
      ...warnings.map(({ uid, text }) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.addEventListener("click", () => select(uid));
        const item = document.createElement("li");
        item.append(button);
        return item;
      }),
    );
    get("fit-hint").textContent = warnings.length
      ? "Toca un aviso para ir a su pieza."
      : "Se miran los choques, las puertas, el paso de 60 cm y el sitio para abrir cada mueble.";
  };

  const refresh = () => {
    const { items, room } = design();
    refreshFit();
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
    for (const wall of WALLS) {
      field(roomForm, `wall-${wall}`).value = room.walls[wall];
      field(roomForm, `cover-${wall}`).value = room.coverings?.[wall] ?? "";
    }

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
      finish: isCustom && piece.finishes !== undefined,
      pattern: item.id === "rug",
      image: item.id === "rug" || item.id === "picture",
      fitted: item.modules !== undefined,
      camera: hasCamera && (piece.mount === "floor" || piece.mount === "surface"),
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
    if (item.modules) fitted.refresh(item);
    if (!isCustom) return;
    showSize(pieceForm, piece, item.size!);
    [0, 1].forEach((index) => {
      const name = piece.colorNames[index];
      const input = field(pieceForm, `color${index}`);
      input.parentElement!.hidden = !name;
      if (!name) return;
      input.value = item.colors![index]!;
      input.parentElement!.querySelector("span")!.textContent = name;
    });
    if (piece.finishes) {
      fillSelect(
        field<HTMLSelectElement>(pieceForm, "finish"),
        piece.finishes.map((finish) => [finish, FINISHES[finish]]),
      );
      field(pieceForm, "finish").value = item.finish ?? piece.finishes[0]!;
    }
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
      notify(BAD_IMAGE);
    }
  };

  const addArticle = ({ item: { uid: _uid, id, position: _position, ...look } }: Article) => add(id, look);
  const library = createLibrary(addArticle, notify);
  const openItem = createItemAssistant((article) => {
    addArticle(article);
    void library.keep(article);
  });
  get<HTMLInputElement>("item-file").addEventListener("change", async ({ currentTarget }) => {
    const input = currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    try {
      if (file) await openItem(file);
    } catch {
      notify(BAD_IMAGE);
    }
  });

  const listPieces = (title: string, pieces: typeof catalog) => {
    const group = document.createElement("section");
    group.className = "catalog-group";
    const heading = document.createElement("h3");
    heading.textContent = title;
    const list = document.createElement("div");
    list.className = "catalog-list";
    for (const { id, name } of pieces) {
      const button = pieceButton(thumb(id), name, () => add(id));
      button.dataset.words = plainText(`${name} ${title}`);
      list.append(button);
    }
    group.append(heading, list);
    get("catalog").append(group);
  };
  /** Leaves only the pieces with all the words, by name or category. */
  const filterPieces = (text: string) => {
    const words = plainText(text).split(/\s+/);
    let count = 0;
    document.querySelectorAll<HTMLElement>(".catalog-group").forEach((group) => {
      const buttons = [...group.querySelectorAll<HTMLElement>("button")];
      for (const button of buttons)
        button.hidden = !words.every((word) => button.dataset.words!.includes(word));
      const shown = buttons.filter((button) => !button.hidden).length;
      group.hidden = !shown;
      count += shown;
    });
    get("search-empty").textContent = count ? "" : "No hay piezas con ese nombre.";
  };
  const searchInput = get<HTMLInputElement>("search");
  searchInput.addEventListener("input", () => filterPieces(searchInput.value));
  for (const [category, title] of Object.entries(CATEGORIES) as [Category, string][])
    listPieces(
      title,
      customObjects.filter((piece) => piece.category === category),
    );
  listPieces("Objetos del salón de ejemplo", objects);
  fillSelect(field<HTMLSelectElement>(pieceForm, "pattern"), Object.entries(PATTERNS));
  fillSelect(field<HTMLSelectElement>(roomForm, "floor"), Object.entries(FLOORS));
  for (const wall of WALLS)
    fillSelect(field<HTMLSelectElement>(roomForm, `cover-${wall}`), [
      ["", "Pintura"],
      ...Object.entries(COVERINGS),
    ]);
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
      return commit(updateItem(design(), swapPiece(item, value)));
    }
    if (name === "finish") return change({ finish: value as Finish });
    if (name === "pattern") return change({ pattern: value as Pattern });
    if (name === "round") return change({ round: input.checked });
    if (name === "image") return void setPhoto(input);
    if (name.startsWith("color"))
      return change({ colors: item.colors!.map((color, i) => (name === `color${i}` ? value : color)) });
    const piece = findPiece(item.id)!;
    if ("min" in piece) change({ size: readSize(pieceForm, piece, item.size!) });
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
    const covered = WALLS.find((side) => name === `cover-${side}`);
    if (covered) return commit({ ...design(), room: coverWall(room, covered, value as Covering | "") });
    commit({ ...design(), room: { ...room, [name]: name === "floor" ? (value as Floor) : value } });
  });
  get("paint-all").addEventListener("click", () => {
    const { room } = design();
    const covering = room.coverings?.back ?? "";
    const covered = WALLS.reduce((spec, wall) => coverWall(spec, wall, covering), room);
    commit({ ...design(), room: { ...covered, walls: paintAll(room.walls.back) } });
  });
  get("duplicate").addEventListener("click", duplicate);
  get("remove").addEventListener("click", remove);
  get("open-camera").addEventListener("click", async () => {
    const model = selected && stage.models.get(selected);
    if (!model) return;
    try {
      await showInCamera(model.root);
    } catch (error) {
      console.warn("[casa-3d] No se abrió la cámara", error);
      notify("No se pudo abrir la cámara. Comprueba que tiene permiso.");
    }
  });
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
    keepArticles: (articles: Article[]) => library.keep(...articles),
  };
};
