import { catalog, CATEGORIES, customObjects, findPiece, FINISHES, nameOf, objects } from "../data/objects";
import type { Category, Finish, Vec3 } from "../data/objects";
import { ideas } from "../data/ideas";
import { COLORS, LEATHERS, PAINTS, PATTERNS, WOODS } from "../data/patterns";
import type { Pattern } from "../data/patterns";
import {
  createItem,
  COVERINGS,
  coverWall,
  finishesOf,
  finishOf,
  FLOORS,
  inkOf,
  patternOf,
  patternsFor,
  ROOM_LIMITS,
  setPattern,
  sizeOf,
  swapPiece,
  wallInk,
  WALLS,
} from "../design/design";
import type { Article, Covering, Design, Floor, Item, RoomSpec, Wall } from "../design/design";
import {
  BACK,
  canHold,
  isMoved,
  removeItem,
  separate,
  settle,
  settleInGap,
  updateApart,
  updateItem,
  updateRoom,
} from "../design/placement";
import { checkFit } from "../design/fit";
import { curtainFor, isWindow } from "../design/openings";
import { openImage, toPhoto } from "../photo/image";
import type { Stage } from "../scene/Stage";
import { isPrint } from "../scene/materials";
import { cameraWay, showInCamera } from "./camera";
import { field, get, pieceButton, plainText, thumb } from "./dom";
import { createFitted } from "./fitted";
import { createItemAssistant } from "./item";
import { createLibrary } from "./library";
import { colorSamples, createLook } from "./looks";
import { AXES, clamp, readSize, showSize } from "./measures";

interface EditorHost {
  stage: Stage;
  design: () => Design;
  roomName: () => string;
  /** Keeps the change: it can be undone and it is saved. */
  commit: (design: Design) => void;
  /** Goes inside the room, from where things are seen up close. */
  leavePlan: () => void;
  notify: (text: string) => void;
}

const PHOTO_LIMIT = 1024;
const BAD_IMAGE = "No se pudo abrir esa imagen. Prueba con un archivo JPG o PNG.";
/** Degrees that each touch of «Girar» adds. */
const TURN = 45;

const PANELS = {
  add: "Añadir",
  piece: "",
  room: "Paredes y suelo",
  pieces: "Mis muebles",
  save: "Guardar y compartir",
} as const;
export type Panel = keyof typeof PANELS;

type SurfaceName = Wall | "floor" | "size";
const SURFACES: Record<SurfaceName, string> = {
  back: "Pared del fondo",
  left: "Izquierda",
  right: "Derecha",
  front: "De delante",
  floor: "Suelo",
  size: "Medidas",
};

const WOODEN = /^(Madera|Patas|Marco|Estructura|Baldas|Soportes|Barra|Pie|Cable|Puerta|Puertas|Tirador)$/;
const paletteFor = (part: string, finish?: Finish) => {
  if (finish === "leather") return LEATHERS;
  return finish === "wood" || (!finish && WOODEN.test(part)) ? WOODS : COLORS;
};
const finishSample = (finish: Finish) => ({
  value: finish,
  name: FINISHES[finish],
  image: `swatches/finish-${finish}`,
});
const patternSample = (pattern: Pattern) => ({
  value: pattern,
  name: PATTERNS[pattern],
  image: `swatches/pattern-${pattern}`,
});

export const createEditor = ({ stage, design, roomName, commit, leavePlan, notify }: EditorHost) => {
  const panel = get("editor");
  const pieceForm = get<HTMLFormElement>("piece");
  const roomForm = get<HTMLFormElement>("room");
  const zoomButton = get<HTMLButtonElement>("zoom");
  let selected: string | null = null;
  let opened: Panel | null = null;
  let surface: SurfaceName = "back";
  /** Change being made with the pointer or a slider, not kept yet. */
  let draft: Design | null = null;
  let hasCamera = false;
  void cameraWay.then((way) => (hasCamera = way !== null));

  const current = () => design().items.find(({ uid }) => uid === selected);

  /** Null closes it, and the room takes all the space. */
  const open = (name: Panel | null) => {
    const wasOpen = opened !== null;
    if (name !== opened) panel.scrollTop = 0;
    opened = name;
    panel.hidden = !name;
    document.body.classList.toggle("has-panel", name !== null);
    document.querySelectorAll<HTMLElement>(".dock button").forEach((button) => {
      button.setAttribute("aria-expanded", String(button.dataset.panel === name));
    });
    panel.querySelectorAll<HTMLElement>(":scope > .tab").forEach((section) => {
      section.hidden = section.dataset.tab !== name;
    });
    if (name && name !== "piece") get("editor-title").textContent = PANELS[name];
    if (name) notify("");
    if (wasOpen !== (name !== null)) stage.reframe();
  };

  const zoom = (isClose: boolean) => {
    zoomButton.setAttribute("aria-pressed", String(isClose));
    if (isClose) leavePlan();
    stage.focus(isClose ? selected : null);
  };

  const select = (uid: string | null) => {
    if (uid !== selected) zoomButton.setAttribute("aria-pressed", "false");
    selected = uid;
    stage.select(uid);
    refresh();
    if (uid) open("piece");
    else if (opened === "piece") open(null);
  };
  const openPanel = (name: Panel | null) => {
    if (selected) select(null);
    open(name);
  };
  const openSurface = (name: SurfaceName) => {
    surface = name;
    openPanel("room");
    refreshRoom();
  };

  /** Keeps a change of a piece, which never ends up inside another one. */
  const keep = (item: Item) => {
    const changed = updateApart(design(), item);
    // The curtains of a window go with it, and the furniture leaves them their place.
    const apart = isWindow(item) ? separate(changed) : changed;
    commit(apart);
    if (isMoved(settle(item, apart.room), apart))
      notify("Ahí chocaba con otra cosa: está en el hueco libre más cercano.");
  };
  const change = (edit: Partial<Item>) => {
    const item = current();
    if (item) keep({ ...item, ...edit });
  };
  const fitted = createFitted(design, roomName, change);
  const preview = (edit: Partial<Item>) => {
    const item = current();
    if (!item) return;
    draft = updateItem(design(), { ...item, ...edit });
    stage.preview(draft);
  };
  const keepDraft = () => {
    const item = draft?.items.find(({ uid }) => uid === selected);
    draft = null;
    if (item) keep(item);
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
      commit(separate({ ...design(), items: [...design().items, curtain] }));
      return select(curtain.uid);
    }
    const item = createItem(id, [x, heights[mount], mount === "wall" ? BACK : z], extra);
    const placed = settleInGap(item, design());
    commit({ ...design(), items: [...design().items, placed] });
    select(item.uid);
    // What has just been added is always seen, also in a small window.
    if (!stage.sees(placed)) zoom(true);
  };

  const duplicate = () => {
    const item = current();
    if (!item) return;
    const [x, y, z] = item.position;
    const isOnSide = findPiece(item.id)!.mount === "wall" && item.yaw % 180 !== 0;
    const shift = sizeOf(item)[0] + 0.05;
    const position: Vec3 = isOnSide ? [x, y, z + shift] : [x + shift, y, z];
    const copy = settleInGap({ ...item, uid: crypto.randomUUID(), position }, design());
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

  /** Every piece of the room, with what does not fit first. */
  const refreshPieces = () => {
    const warnings = checkFit(design());
    const troubled = new Set(warnings.map(({ uid }) => uid));
    const count = get("fit-count");
    count.hidden = !troubled.size;
    count.textContent = String(troubled.size);
    count.setAttribute("aria-label", `${troubled.size} con avisos`);
    get("fit-hint").textContent = troubled.size
      ? "¿Cabe todo? Hay avisos. Toca un mueble para ir a él."
      : "¿Cabe todo? Sí: nada choca, las puertas abren y se puede pasar. Toca un mueble para ir a él.";
    const names = new Map<string, number>();
    const rows = design().items.map(({ uid, id }) => {
      const times = (names.get(id) ?? 0) + 1;
      names.set(id, times);
      const button = pieceButton(thumb(id), "", () => select(uid));
      const text = document.createElement("span");
      text.textContent = findPiece(id)!.name + (times > 1 ? ` ${times}` : "");
      for (const warning of warnings.filter((other) => other.uid === uid)) {
        const note = document.createElement("small");
        note.textContent = warning.text;
        text.append(note);
      }
      button.append(text);
      const row = document.createElement("li");
      row.append(button);
      return { row, isFine: !troubled.has(uid) };
    });
    rows.sort((a, b) => Number(a.isFine) - Number(b.isFine));
    get("pieces-list").replaceChildren(...rows.map(({ row }) => row));
  };

  const refresh = () => {
    refreshPieces();
    if (selected && !current()) {
      selected = null;
      stage.select(null);
      if (opened === "piece") open(null);
    }
    refreshRoom();
    const item = current();
    if (item) refreshPiece(item);
  };

  const refreshRoom = () => {
    const { room } = design();
    for (const input of roomForm.querySelectorAll<HTMLInputElement>("[name=surface]"))
      input.checked = input.value === surface;
    get("surface-size").hidden = surface !== "size";
    get("surface-look").hidden = surface === "size";
    get("paint-all").hidden = surface === "floor";
    for (const axis of AXES) field(roomForm, axis).value = String(room[axis]);
    if (surface === "size") return;
    if (surface === "floor") {
      // The parquet is a photo and keeps its own colour.
      const colors = room.floor === "parquet" ? null : colorSamples(room.floor === "wood" ? WOODS : PAINTS);
      roomLooks.color.show("Color", colors, room.ground);
      const floors = Object.entries(FLOORS).map(([value, name]) => ({
        value,
        name,
        image: `swatches/floor-${value}`,
      }));
      roomLooks.finish.show("Tipo de suelo", floors, room.floor);
      return roomLooks.ink.show("", null);
    }
    const covering = room.coverings?.[surface];
    roomLooks.color.show(
      isPrint(covering) ? "Color del fondo" : "Color",
      colorSamples(covering === "wood" ? WOODS : PAINTS),
      room.walls[surface],
    );
    const finishes = Object.entries(COVERINGS).map(([value, name]) => ({
      value,
      name,
      image: isPrint(value) ? `swatches/pattern-${value}` : `swatches/wall-${value}`,
    }));
    roomLooks.finish.show(
      "Pintura, revestimiento o papel",
      [{ value: "", name: "Pintura", image: "swatches/wall-paint" }, ...finishes],
      covering ?? "",
    );
    roomLooks.ink.show(
      "Color del dibujo",
      isPrint(covering) ? colorSamples(COLORS) : null,
      wallInk(room, surface),
    );
  };

  const refreshLooks = (item: Item) => {
    const piece = findPiece(item.id)!;
    const isModel = "asset" in piece;
    const finish = finishOf(item);
    const names = isModel ? [piece.dye?.name] : piece.colorNames;
    const color = item.colors?.[0] ?? "";
    looks.color.show(
      names[0] ? `Color: ${names[0].toLowerCase()}` : "",
      names[0] ? colorSamples(paletteFor(names[0], finish)) : null,
      color,
    );
    const finishes = (finishesOf(piece) ?? []).map(finishSample);
    if (isModel)
      finishes.unshift({ value: "" as Finish, name: "Original" as never, image: `thumbs/${item.id}` });
    looks.finish.show(
      "Material",
      finishes.length > 1 ? finishes : null,
      isModel && !item.colors ? "" : finish,
    );

    const patterns = patternsFor(piece, finish);
    const pattern = item.image ? "" : patternOf(item);
    looks.pattern.show(
      item.id === "picture" ? "Motivo" : "Estampado",
      patterns.length ? patterns.map(patternSample) : null,
      pattern,
    );
    const hasInk = patterns.length > 0 && item.id !== "rug" && pattern !== "" && pattern !== "plain";
    looks.ink.show("Color del dibujo", hasInk ? colorSamples(COLORS) : null, inkOf(item));
    looks.second.show(
      names[1] ? `Color: ${names[1].toLowerCase()}` : "",
      names[1] ? colorSamples(paletteFor(names[1])) : null,
      item.colors?.[1],
    );
  };

  /** Shows one part of the card of the piece, or the first one that it has. */
  const showPart = () => {
    const inputs = [...pieceForm.querySelectorAll<HTMLInputElement>("[name=part]")];
    const isShown = (input: HTMLInputElement) => !input.parentElement!.hidden;
    const chosen = inputs.find((input) => input.checked && isShown(input)) ?? inputs.find(isShown)!;
    chosen.checked = true;
    pieceForm.querySelectorAll<HTMLElement>("[data-part]").forEach((part) => {
      part.hidden = part.dataset.part !== chosen.value;
    });
  };

  const refreshPiece = (item: Item) => {
    const piece = findPiece(item.id)!;
    const isCustom = "colors" in piece;
    get("editor-title").textContent = piece.name;
    const visible: Record<string, boolean> = {
      look: isCustom ? piece.colorNames.length > 0 : piece.dye !== undefined,
      yaw: piece.mount !== "wall",
      scale: !isCustom,
      size: isCustom,
      round: item.id === "rug",
      image: item.id === "rug" || item.id === "picture",
      fitted: item.modules !== undefined,
      camera: hasCamera && (piece.mount === "floor" || piece.mount === "surface"),
    };
    pieceForm.querySelectorAll<HTMLElement>("[data-for]").forEach((part) => {
      part.hidden = !visible[part.dataset.for!];
    });
    showPart();
    get("clear-image").hidden = !item.image;
    refreshLooks(item);

    const similar = catalog.filter(
      ({ category, mount }) => category === piece.category && mount === piece.mount,
    );
    get("swaps").replaceChildren(
      ...similar.map((other) => {
        const button = pieceButton(thumb(other.id), nameOf(other), () =>
          keep(swapPiece(current()!, other.id)),
        );
        button.setAttribute("aria-pressed", String(other.id === item.id));
        return button;
      }),
    );
    field(pieceForm, "yaw").value = String(item.yaw);
    field(pieceForm, "scale").value = String(Math.round(item.scale * 100));
    refreshOutputs();
    if (item.modules) fitted.refresh(item);
    if (isCustom) showSize(pieceForm, piece, item.size!);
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

  const setColor = (index: number) => (value: string) => {
    const colors = current()?.colors ?? [value];
    change({ colors: colors.map((color, i) => (i === index ? value : color)) });
  };
  const looks = {
    color: createLook("look-color", setColor(0)),
    finish: createLook("look-finish", (value) => {
      // Empty: the model as it was scanned.
      if (!value) return change({ colors: undefined, finish: undefined, pattern: undefined, ink: undefined });
      const finish = value as Finish;
      const usual = Object.keys(paletteFor("", finish))[1]!;
      const canPrint = patternsFor(findPiece(current()!.id)!, finish).length > 0;
      change({
        finish,
        colors: current()!.colors ?? [usual],
        ...(!canPrint && { pattern: undefined, ink: undefined }),
      });
    }),
    pattern: createLook("look-pattern", (value) => change(setPattern(current()!, value as Pattern))),
    ink: createLook("look-ink", (ink) => change({ ink })),
    second: createLook("look-second", setColor(1)),
  };
  const changeRoom = (edit: (room: RoomSpec, wall: Wall) => RoomSpec) =>
    commit({ ...design(), room: edit(design().room, surface as Wall) });
  const roomLooks = {
    color: createLook("room-color", (value) =>
      changeRoom((room, wall) =>
        surface === "floor"
          ? { ...room, ground: value }
          : { ...room, walls: { ...room.walls, [wall]: value } },
      ),
    ),
    finish: createLook("room-finish", (value) =>
      changeRoom((room, wall) =>
        surface === "floor"
          ? { ...room, floor: value as Floor }
          : coverWall(room, wall, value as Covering | ""),
      ),
    ),
    ink: createLook("room-ink", (value) =>
      changeRoom((room, wall) => ({ ...room, inks: { ...room.inks, [wall]: value } })),
    ),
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

  const listPieces = (title: string, buttons: [name: string, button: HTMLButtonElement][]) => {
    const group = document.createElement("section");
    group.className = "catalog-group";
    group.dataset.title = title;
    const heading = document.createElement("h3");
    heading.textContent = title;
    const list = document.createElement("div");
    list.className = "catalog-list";
    for (const [name, button] of buttons) {
      button.dataset.words = plainText(`${name} ${title}`);
      list.append(button);
    }
    group.append(heading, list);
    get("catalog-groups").append(group);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.textContent = title;
    chip.addEventListener("click", () => {
      category = category === title ? "" : title;
      searchInput.value = "";
      filterPieces();
    });
    get("categories").append(chip);
  };
  /** Title of the only group on view. Empty: all of them. */
  let category = "";
  const searchInput = get<HTMLInputElement>("search");
  /** Leaves only the pieces with all the words, by name or category. */
  const filterPieces = () => {
    const words = plainText(searchInput.value).split(/\s+/);
    let count = 0;
    document.querySelectorAll<HTMLElement>("#catalog-groups > section").forEach((group) => {
      const buttons = [...group.querySelectorAll<HTMLElement>("button")];
      for (const button of buttons)
        button.hidden = !words.every((word) => button.dataset.words!.includes(word));
      const shown = buttons.filter((button) => !button.hidden).length;
      group.hidden = !shown || (category !== "" && group.dataset.title !== category);
      count += shown;
    });
    for (const chip of get("categories").children)
      chip.setAttribute("aria-pressed", String(chip.textContent === category));
    get("search-empty").textContent = count ? "" : "No hay piezas con ese nombre.";
  };
  searchInput.addEventListener("input", () => {
    category = "";
    filterPieces();
  });
  const pieceEntry = (piece: (typeof catalog)[number]) =>
    [piece.name, pieceButton(thumb(piece.id), piece.name, () => add(piece.id))] as [
      string,
      HTMLButtonElement,
    ];
  for (const [kind, title] of Object.entries(CATEGORIES) as [Category, string][])
    listPieces(
      title,
      customObjects
        .filter((piece) => piece.category === kind)
        .flatMap((piece) => [
          pieceEntry(piece),
          ...ideas
            .filter((idea) => idea.piece === piece.id)
            .map(
              ({ id, name, look }) =>
                [name, pieceButton(thumb(id), name, () => add(piece.id, look))] as [
                  string,
                  HTMLButtonElement,
                ],
            ),
        ]),
    );
  listPieces("Modelos escaneados", objects.map(pieceEntry));
  filterPieces();

  get("surfaces").append(
    ...Object.entries(SURFACES).map(([value, name]) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      Object.assign(input, { type: "radio", name: "surface", value });
      const text = document.createElement("span");
      text.textContent = name;
      label.append(input, text);
      return label;
    }),
  );
  for (const name of AXES) {
    const [min, max] = ROOM_LIMITS[name];
    Object.assign(field(roomForm, name), { min: String(min), max: String(max) });
  }

  document.querySelectorAll<HTMLElement>(".dock button").forEach((button) =>
    button.addEventListener("click", () => {
      const name = button.dataset.panel as Panel;
      if (opened === name) return openPanel(null);
      openPanel(name);
      panel.focus({ preventScroll: true });
    }),
  );
  get("close").addEventListener("click", () => openPanel(null));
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
    const { name } = input;
    const item = current();
    if (name === "part") return showPart();
    if (!item) return;
    if (name === "yaw" || name === "scale") return keepDraft();
    if (name === "round") return change({ round: input.checked });
    if (name === "image") return void setPhoto(input);
    const piece = findPiece(item.id)!;
    if ("min" in piece) change({ size: readSize(pieceForm, piece, item.size!) });
  });
  roomForm.addEventListener("change", ({ target }) => {
    const { name, value, valueAsNumber } = target as HTMLInputElement;
    if (name === "surface") {
      surface = value as SurfaceName;
      return refreshRoom();
    }
    const axis = AXES.find((side) => side === name);
    if (!axis) return;
    const { room } = design();
    const side = Number.isNaN(valueAsNumber) ? room[axis] : clamp(valueAsNumber, ROOM_LIMITS[axis]);
    commit(separate(updateRoom(design(), { ...room, [axis]: side })));
    refresh();
  });
  get("paint-all").addEventListener("click", () =>
    changeRoom((room, chosen) => {
      const same = <T>(value: T) => Object.fromEntries(WALLS.map((wall) => [wall, value])) as Record<Wall, T>;
      const covering = room.coverings?.[chosen];
      const ink = room.inks?.[chosen];
      return {
        ...room,
        walls: same(room.walls[chosen]),
        coverings: covering ? same(covering) : {},
        inks: ink ? same(ink) : {},
      };
    }),
  );
  get("turn").addEventListener("click", () => {
    const item = current();
    if (item) change({ yaw: (item.yaw + TURN) % 360 });
  });
  zoomButton.addEventListener("click", () => zoom(zoomButton.getAttribute("aria-pressed") !== "true"));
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
    openPanel,
    openSurface,
    isOpen: () => opened !== null,
    /** The whole room is on view again. */
    endZoom: () => zoomButton.setAttribute("aria-pressed", "false"),
    select,
    hasSelection: () => selected !== null,
    refresh,
    press,
    drag: (uid: string, position: Vec3) => {
      if (uid === selected) preview({ position });
    },
    drop: keepDraft,
    keepArticles: (articles: Article[]) => library.keep(...articles),
  };
};
