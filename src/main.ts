import "./style.css";
import { findObject, findPiece } from "./data/objects";
import { emptyDesign, salon, studio } from "./data/salon";
import { readFile, writeBackup } from "./design/backup";
import { isLink, readLink, writeLink } from "./design/link";
import { History, sizeOf } from "./design/design";
import type { Design } from "./design/design";
import { Stage } from "./scene/Stage";
import type { TimeOfDay } from "./scene/lighting";
import type { Surface } from "./scene/models";
import { download, get, plainText } from "./ui/dom";
import { showComparison } from "./ui/compare";
import { createEditor } from "./ui/editor";
import { formatCount, formatSize } from "./ui/format";
import { createPhotoAssistant } from "./ui/photo";
import { createRooms } from "./ui/rooms";
import { readArticles } from "./ui/storage";

/** Bytes. A copy of many rooms with photos. */
const MAX_FILE_SIZE = 300_000_000;

const { body } = document;
const panel = get("panel");
const editorPanel = get("editor");
const list = get("objects");
const message = get("message");
const timeButton = get<HTMLButtonElement>("time");
const decorateButton = get<HTMLButtonElement>("decorate");
const planButton = get<HTMLButtonElement>("plan");
const startDialog = get<HTMLDialogElement>("start");
const loaderBar = get<HTMLProgressElement>("loader-bar");
const surfaceInputs = document.querySelectorAll<HTMLInputElement>("input[name=surface]");

let clearMessage = 0;
const notify = (text: string) => {
  message.textContent = text;
  clearTimeout(clearMessage);
  clearMessage = window.setTimeout(() => (message.textContent = ""), 8000);
};

const rooms = createRooms(notify);
/** Room of the link that the page was opened with. The address is cleaned, so that it is not added twice. */
const takeLink = async () => {
  const { hash, pathname } = location;
  if (!isLink(hash)) return null;
  window.history.replaceState(null, "", pathname);
  const shared = await readLink(hash);
  if (!shared) notify("Ese enlace está incompleto. Pide que te lo envíen otra vez.");
  return shared;
};
/** The browser can take seconds to open its storage: the scene is prepared meanwhile. */
const loading = rooms.load();
let history = new History(studio);
/** Returns whether the person already had a room, or came with a link to one. */
const openLast = async () => {
  const last = await loading;
  const shared = await takeLink();
  const saved = shared ? await rooms.add(shared.design, shared.name || undefined) : last;
  // Links to an object need the room that has it.
  const example = findObject(location.hash.slice(1)) ? salon : studio;
  history = new History(saved?.design ?? example);
  return saved !== null;
};

let stage: Stage | null = null;
let editor: ReturnType<typeof createEditor> | null = null;
let isDecorating = false;
/** Object seen up close, by catalogue id. */
let current: string | null = null;

const buttons = new Map<string, HTMLButtonElement>();
const modelOf = (id: string) => [...(stage?.models.values() ?? [])].find(({ item }) => item.id === id);

const listObjects = () => {
  const ids = new Set(history.current.items.map(({ id }) => id).filter((id) => findObject(id)));
  if ([...ids].join() !== [...buttons.keys()].join()) {
    buttons.clear();
    list.replaceChildren(
      ...[...ids].map((id) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = findObject(id)!.name;
        button.addEventListener("click", () => select(id));
        buttons.set(id, button);
        const item = document.createElement("li");
        item.append(button);
        return item;
      }),
    );
  }
  for (const [id, button] of buttons) button.disabled = !modelOf(id);
};

const failures = new Set<string>();

const render = async () => {
  listObjects();
  editor?.refresh();
  get("open-compare").hidden = !history.current.photo;
  get<HTMLButtonElement>("undo").disabled = !history.canUndo;
  get<HTMLButtonElement>("redo").disabled = !history.canRedo;
  failures.clear();
  try {
    await stage?.show(history.current);
  } catch (error) {
    console.error("[casa-3d] No se pudo dibujar la habitación", error);
    if (body.dataset.state !== "ready") {
      body.dataset.state = "unsupported";
      message.textContent = "No se pudo cargar la habitación. Comprueba la conexión y recarga la página.";
    } else notify("No se pudo cargar ese acabado. Comprueba la conexión y vuelve a intentarlo.");
  }
};

const commit = (design: Design) => {
  history.commit(design);
  rooms.save(design);
  void render();
};
const travel = (step: "undo" | "redo") => {
  history[step]();
  rooms.save(history.current);
  void render();
};

/** The URL hash is the source of truth, so links and the back button work. */
const select = (id: string | null) => {
  if (id) location.hash = id;
  else window.history.pushState(null, "", location.pathname + location.search);
  update();
};

/** Share of the canvas that a panel hides when it sits beside the room. */
const coveredShare = (element: HTMLElement) => {
  const { left, top } = element.getBoundingClientRect();
  const isBeside = left > 40 && top < innerHeight / 2;
  return isBeside ? 1 - left / innerWidth : 0;
};

const update = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  const model = isDecorating || !findObject(id) ? undefined : modelOf(id);
  const next = model ? id : null;
  if (next === current) return;

  const previous = current;
  current = next;
  body.classList.toggle("has-focus", Boolean(model));
  panel.hidden = !model;
  if (!isDecorating) stage?.focus(model?.item.uid ?? null, model && (() => coveredShare(panel)));
  if (!model) {
    if (previous) buttons.get(previous)?.focus({ preventScroll: true });
    return;
  }

  const data = findObject(id)!;
  const [x, y, z] = sizeOf(model.item);
  get("panel-name").textContent = data.name;
  get("panel-description").textContent = data.description;
  get("panel-size").textContent = formatSize({ x, y, z });
  get("panel-triangles").textContent = formatCount(model.triangles);
  const author = get<HTMLAnchorElement>("panel-author");
  author.textContent = data.author;
  author.href = `https://polyhaven.com/a/${data.asset}`;
  surfaceInputs.forEach((input) => (input.checked = input.value === "texture"));
  if (!previous) panel.focus({ preventScroll: true });
};

const step = (offset: number) => {
  const available = [...buttons.keys()].filter(modelOf);
  const index = available.indexOf(current!);
  select(available[(index + offset + available.length) % available.length]!);
};

const setTime = (time: TimeOfDay) => {
  body.dataset.time = time;
  timeButton.setAttribute("aria-pressed", String(time === "night"));
  void stage?.setTime(time);
};

const setView = (isPlan: boolean) => {
  planButton.setAttribute("aria-pressed", String(isPlan));
  stage?.setView(isPlan ? "plan" : "orbit", () => coveredShare(editorPanel));
};

const setDecorating = (value: boolean) => {
  if (current) select(null);
  isDecorating = value;
  body.classList.toggle("is-decorating", value);
  decorateButton.classList.toggle("primary", value);
  decorateButton.textContent = value ? "Listo" : "Decorar";
  editorPanel.hidden = !value;
  if (value) {
    notify("");
    setView(false);
  } else {
    editor?.select(null);
    stage?.setView("explore");
  }
};

const openStart = () => {
  get("start-error").textContent = "";
  rooms.refresh();
  startDialog.showModal();
};
/** Changes to another room, with nothing to undo yet. */
const enter = (design: Design) => {
  startDialog.close();
  editor?.select(null);
  history = new History(design);
  void render();
};
const begin = (design: Design, name?: string) => {
  void rooms.add(design, name);
  enter(design);
  setDecorating(true);
};
rooms.onOpen(({ design }) => {
  enter(design);
  setDecorating(true);
});

const openPhoto = createPhotoAssistant((design) => begin(design));

/** Reads the chosen file and lets the same one be chosen again. */
const onFile = (id: string, use: (file: File) => Promise<void>) => {
  const input = get<HTMLInputElement>(id);
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    input.value = "";
    get("start-error").textContent = "";
    if (file) await use(file);
  });
};
const usePhoto = async (file: File) => {
  try {
    await openPhoto(file);
    startDialog.close();
  } catch (error) {
    console.warn("[casa-3d] Imagen no válida", error);
    get("start-error").textContent = "No se pudo abrir esa imagen. Prueba con un archivo JPG o PNG.";
  }
};
onFile("photo-file", usePhoto);
onFile("camera-file", usePhoto);
onFile("project-file", async (file) => {
  const backup = file.size < MAX_FILE_SIZE ? readFile(await file.text()) : null;
  if (!backup || !(backup.rooms.length || backup.articles.length)) {
    get("start-error").textContent = "Ese archivo no es de Casa 3D o está dañado.";
    return;
  }
  await editor?.keepArticles(backup.articles);
  // The first one of the copy was the last one changed: it ends up on top and open.
  const [last, ...rest] = backup.rooms;
  for (const { name, design } of rest.reverse()) await rooms.add(design, name || undefined);
  if (last) begin(last.design, last.name || undefined);
  else startDialog.close();
  if (rest.length || backup.articles.length)
    notify(`Recuperado: ${backup.rooms.length} habitaciones y ${backup.articles.length} artículos.`);
});

const showWithoutScene = () => {
  body.dataset.state = "unsupported";
  message.textContent =
    "Tu navegador no puede mostrar la escena 3D. Prueba a activar la aceleración por hardware o a usar otro navegador.";
};

const start = async () => {
  let hasRoom = false;
  // Nothing can be changed until it is known what there was.
  body.inert = true;
  try {
    stage = new Stage(get<HTMLCanvasElement>("scene"), {
      progress: (loaded, total) => {
        loaderBar.value = loaded / total;
        listObjects();
        if (body.dataset.state === "ready") update();
      },
      ready: () => {
        body.dataset.state = "ready";
        update();
        if (!hasRoom && !location.hash) openStart();
      },
      select: (uid) => {
        if (isDecorating) return editor?.select(uid);
        const id = uid && stage?.models.get(uid)?.item.id;
        if (!id || id === current) return;
        if (findObject(id)) return select(id);
        // The other pieces have no card: touching them starts changing them.
        setDecorating(true);
        editor?.select(uid);
      },
      drag: (uid, position) => editor?.drag(uid, position),
      drop: () => editor?.drop(),
      failed: (id) => {
        failures.add(findPiece(id)!.name);
        notify(`No se pudo cargar: ${[...failures].join(", ")}.`);
      },
    });
  } catch (error) {
    console.warn("[casa-3d] WebGL no está disponible", error);
    body.inert = false;
    showWithoutScene();
    return;
  }
  hasRoom = await openLast();
  body.inert = false;
  editor = createEditor({ stage, design: () => history.current, roomName: rooms.name, commit, notify });
  await render();
};

timeButton.addEventListener("click", () => setTime(body.dataset.time === "night" ? "day" : "night"));
decorateButton.addEventListener("click", () => setDecorating(!isDecorating));
planButton.addEventListener("click", () => setView(planButton.getAttribute("aria-pressed") !== "true"));
get("undo").addEventListener("click", () => travel("undo"));
get("redo").addEventListener("click", () => travel("redo"));
get("open-start").addEventListener("click", openStart);
startDialog.addEventListener("close", () => {
  if (!isDecorating && !document.querySelector("dialog[open]"))
    notify("Arrastra para mirar alrededor. Pulsa un mueble para verlo de cerca o cambiarlo.");
});
get("start-empty").addEventListener("click", () => {
  begin(emptyDesign());
  // An empty room starts by its size and its colours.
  editor?.openTab("room");
});
get("start-salon").addEventListener("click", () => {
  rooms.leave();
  enter(salon);
  setDecorating(false);
});
const toFile = (text: string) => new Blob([text], { type: "application/json" });
const fileName = () => plainText(rooms.name()).replace(/[^a-z0-9]+/g, "-") || "habitacion";
get("export").addEventListener("click", () =>
  download(toFile(JSON.stringify(history.current)), `${fileName()}.json`),
);
get("export-all").addEventListener("click", async () => {
  const articles = await readArticles().catch(() => []);
  download(toFile(writeBackup({ rooms: rooms.all(), articles })), "casa-3d-copia.json");
});
get("share").addEventListener("click", async () => {
  const url = await writeLink(location.origin + location.pathname, rooms.name(), history.current);
  try {
    // Phones and tablets have their own menu to send things.
    if (matchMedia("(pointer: coarse)").matches && navigator.share)
      return await navigator.share({ title: rooms.name(), url });
    await navigator.clipboard.writeText(url);
    notify("Enlace copiado.");
  } catch (error) {
    if ((error as Error).name === "AbortError") return;
    console.warn("[casa-3d] No se compartió", error);
    prompt("Copia este enlace:", url);
  }
});
/** Button that takes a while to make a file. */
const onDownload = (id: string, what: string, ending: string, make: () => Promise<Blob | null | undefined>) =>
  get<HTMLButtonElement>(id).addEventListener("click", async ({ currentTarget }) => {
    const button = currentTarget as HTMLButtonElement;
    button.disabled = true;
    notify(`Preparando ${what}…`);
    const file = await make().catch((error: unknown) => console.warn("[casa-3d] Sin archivo", error));
    button.disabled = false;
    if (file) download(file, `${fileName()}.${ending}`);
    notify(file ? "Descarga lista." : `No se pudo crear ${what}.`);
  });
onDownload("snapshot", "la imagen", "png", async () => stage?.snapshot());
onDownload("export-glb", "el archivo 3D", "glb", async () => stage?.exportGlb());
get<HTMLButtonElement>("open-compare").addEventListener("click", async ({ currentTarget }) => {
  const button = currentTarget as HTMLButtonElement;
  const { photo } = history.current;
  if (!stage || !photo) return;
  button.disabled = true;
  notify("Preparando la comparación…");
  try {
    await showComparison(stage, photo);
    notify("");
  } catch (error) {
    console.warn("[casa-3d] No se pudo comparar", error);
    notify("No se pudo preparar la comparación.");
  }
  button.disabled = false;
});
get("close").addEventListener("click", () => select(null));
get("previous").addEventListener("click", () => step(-1));
get("next").addEventListener("click", () => step(1));
surfaceInputs.forEach((input) =>
  input.addEventListener("change", () => stage?.setSurface(input.value as Surface)),
);
addEventListener("hashchange", async () => {
  const room = await takeLink();
  if (room) begin(room.design, room.name || undefined);
  else update();
});
addEventListener("popstate", update);
document.addEventListener("keydown", (event) => {
  if (document.querySelector("dialog[open]")) return;
  if (event.key === "Escape") {
    if (current) select(null);
    else if (isDecorating) editor?.select(null);
    return;
  }
  if (!isDecorating || (event.target as Element).matches("input, select")) return;
  const isCommand = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (isCommand && (key === "z" || key === "y")) travel(key === "y" || event.shiftKey ? "redo" : "undo");
  else if (isCommand || event.altKey || !editor?.press(event)) return;
  event.preventDefault();
});

void start();
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .catch((error: unknown) => console.warn("[casa-3d] No funcionará sin conexión", error));
