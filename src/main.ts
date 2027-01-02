import "./style.css";
import { findPiece } from "./data/objects";
import { demoRoom } from "./data/demo";
import { emptyDesign, salon, studio } from "./data/salon";
import { readFile, writeBackup } from "./design/backup";
import { isLink, readLink, writeLink } from "./design/link";
import { History } from "./design/design";
import type { Design } from "./design/design";
import { separate } from "./design/placement";
import { Stage } from "./scene/Stage";
import type { View } from "./scene/Stage";
import type { TimeOfDay } from "./scene/lighting";
import { download, get, plainText } from "./ui/dom";
import { showComparison } from "./ui/compare";
import { createDemo } from "./ui/demo";
import { createEditor } from "./ui/editor";
import { createPhotoAssistant } from "./ui/photo";
import { createRooms } from "./ui/rooms";
import { readArticles } from "./ui/storage";

/** Bytes. A copy of many rooms with photos. */
const MAX_FILE_SIZE = 300_000_000;

const { body } = document;
const editorPanel = get("editor");
const message = get("message");
const timeButton = get<HTMLButtonElement>("time");
const startDialog = get<HTMLDialogElement>("start");
const loaderBar = get<HTMLProgressElement>("loader-bar");
const viewInputs = document.querySelectorAll<HTMLInputElement>("input[name=view]");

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
/**
 * Opens a room to be changed. Those kept by earlier versions may have a piece inside another one: they are
 * taken apart, and undoing leaves them as they were.
 */
const openHistory = (design: Design) => {
  const opened = new History(design);
  opened.commit(separate(design));
  return opened;
};
/** Shown once the room is on screen. */
const tellSeparated = () => {
  if (history.canUndo)
    notify(
      "Había muebles unos dentro de otros y los he separado. La flecha de deshacer los deja como estaban.",
    );
};
/** Prepares the last room of the person, or the one of the link they came with. Returns whether it was a link. */
const openLast = async () => {
  const last = await loading;
  const shared = await takeLink();
  const saved = shared ? await rooms.add(shared.design, shared.name || undefined) : last;
  history = openHistory(saved?.design ?? studio);
  return shared !== null;
};

let stage: Stage | null = null;
let editor: ReturnType<typeof createEditor> | null = null;
const failures = new Set<string>();

const render = async () => {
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

/** Share of the canvas that a panel hides when it sits beside the room. */
const coveredShare = () => {
  const { left, top, width } = editorPanel.getBoundingClientRect();
  const room = get("scene").getBoundingClientRect();
  const isBeside = width > 0 && left > room.left + 40 && top < innerHeight / 2;
  return isBeside ? (room.right - left) / room.width : 0;
};

const setTime = (time: TimeOfDay) => {
  if (body.dataset.time === time) return;
  body.dataset.time = time;
  timeButton.setAttribute("aria-pressed", String(time === "night"));
  void stage?.setTime(time);
};

const setView = (view: View) => {
  body.dataset.view = view;
  viewInputs.forEach((input) => (input.checked = input.value === view));
  editor?.endZoom();
  stage?.setView(view);
};
/** From above, a piece cannot be seen up close. */
const leavePlan = () => {
  if (body.dataset.view === "plan") setView("orbit");
};

const demo = createDemo({
  show: (design) => stage?.show(design),
  // What stays the same is left alone: the person may be turning the room.
  setView: (view) => {
    if (body.dataset.view !== view) setView(view);
  },
  setTime,
});
/** The way in: what this is, what can be done and the rooms that there are. */
const openStart = () => {
  get("start-error").textContent = "";
  editor?.openPanel(null);
  rooms.refresh();
  if (!startDialog.open) startDialog.show();
  void demo.start();
};
const leaveStart = () => {
  demo.stop();
  startDialog.close();
  setTime("day");
  setView("orbit");
};
/** Changes to another room, with nothing to undo yet. */
const enter = (design: Design) => {
  leaveStart();
  editor?.openPanel(null);
  history = openHistory(design);
  tellSeparated();
  void render();
};
const begin = (design: Design, name?: string) => {
  const apart = separate(design);
  void rooms.add(apart, name);
  enter(apart);
};
rooms.onOpen(({ design }) => enter(design));
rooms.onOutside(({ design }) => {
  history = openHistory(design);
  void render();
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
  // The detector needs the whole device.
  demo.stop();
  try {
    await openPhoto(file);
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
  else rooms.refresh();
  if (rest.length || backup.articles.length)
    notify(`Recuperado: ${backup.rooms.length} habitaciones y ${backup.articles.length} artículos.`);
});

const showWithoutScene = () => {
  body.dataset.state = "unsupported";
  startDialog.close();
  message.textContent =
    "Tu navegador no puede mostrar la escena 3D. Prueba a activar la aceleración por hardware o a usar otro navegador.";
};

const start = async () => {
  // Nothing can be changed until it is known what there was.
  body.inert = true;
  try {
    stage = new Stage(get<HTMLCanvasElement>("scene"), {
      progress: (loaded, total) => {
        loaderBar.value = loaded / total;
      },
      ready: () => {
        body.dataset.state = "ready";
      },
      select: (uid, surface) => {
        if (startDialog.open) return;
        if (uid) return editor?.select(uid);
        // The first touch outside a piece leaves it. The next one is for the wall.
        if (editor?.hasSelection()) return editor.select(null);
        if (surface) editor?.openSurface(surface);
      },
      covered: coveredShare,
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
  const isShared = await openLast();
  body.inert = false;
  editor = createEditor({
    stage,
    design: () => history.current,
    roomName: rooms.name,
    commit,
    leavePlan,
    notify,
  });
  if (!isShared) return openStart();
  await render();
  tellSeparated();
};

timeButton.addEventListener("click", () => setTime(body.dataset.time === "night" ? "day" : "night"));
viewInputs.forEach((input) => input.addEventListener("change", () => setView(input.value as View)));
get("undo").addEventListener("click", () => travel("undo"));
get("redo").addEventListener("click", () => travel("redo"));
get("open-start").addEventListener("click", openStart);
/** Whether the room that was kept from another day has been seen already. */
let isSeen = false;
get("start-close").addEventListener("click", () => {
  leaveStart();
  if (!isSeen) tellSeparated();
  void render();
});
startDialog.addEventListener("close", () => {
  isSeen = true;
  if (!editor?.isOpen() && !message.textContent && !document.querySelector("dialog[open]"))
    notify("Toca un mueble, una pared o el suelo para cambiarlo. Arrastra para mirar alrededor.");
});
get("start-empty").addEventListener("click", () => {
  begin(emptyDesign());
  // An empty room starts by its size and its colours.
  editor?.openSurface("size");
});
for (const [id, example] of Object.entries({ "start-example": demoRoom, "start-salon": salon }))
  get(id).addEventListener("click", () => {
    rooms.leave();
    enter(example);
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
addEventListener("hashchange", async () => {
  const room = await takeLink();
  if (room) begin(room.design, room.name || undefined);
});
document.addEventListener("keydown", (event) => {
  if (document.querySelector("dialog[open]")) return;
  if (event.key === "Escape") {
    editor?.openPanel(null);
    return;
  }
  if ((event.target as Element).matches("input, select")) return;
  const isCommand = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (isCommand && (key === "z" || key === "y")) travel(key === "y" || event.shiftKey ? "redo" : "undo");
  else if (isCommand || event.altKey || !editor?.press(event)) return;
  event.preventDefault();
});

// Whoever comes with a link wants to see that room.
if (isLink(location.hash)) startDialog.close();
void start();
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .catch((error: unknown) => console.warn("[casa-3d] No funcionará sin conexión", error));
