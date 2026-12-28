import "./style.css";
import { findObject, findPiece } from "./data/objects";
import { salon, studio } from "./data/salon";
import { emptyDesign, History, parseDesign, sizeOf } from "./design/design";
import type { Design } from "./design/design";
import { Stage } from "./scene/Stage";
import type { TimeOfDay } from "./scene/lighting";
import type { Surface } from "./scene/models";
import { download, get } from "./ui/dom";
import { createEditor } from "./ui/editor";
import { formatCount, formatSize } from "./ui/format";
import { createPhotoAssistant } from "./ui/photo";

const STORAGE_KEY = "casa-3d:proyecto";
const MAX_PROJECT_SIZE = 50_000_000;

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

const readSaved = () => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    // Some browsers block the storage in private windows.
    return null;
  }
};
const save = (design: Design) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(design));
  } catch {
    notify("No se pudo guardar en el navegador. Exporta el proyecto para no perderlo.");
  }
};

const savedText = readSaved();
const saved = savedText ? parseDesign(savedText) : null;
// Links to an object need the room that has it.
const example = findObject(location.hash.slice(1)) ? salon : studio;
const history = new History(saved ?? example);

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
  save(design);
  void render();
};
const travel = (step: "undo" | "redo") => {
  history[step]();
  save(history.current);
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
  get("start-warning").hidden = history.current === salon || history.current === studio;
  startDialog.showModal();
};
const begin = (design: Design) => {
  startDialog.close();
  editor?.select(null);
  commit(design);
  setDecorating(true);
};

const openPhoto = createPhotoAssistant(begin);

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
onFile("photo-file", async (file) => {
  try {
    await openPhoto(file);
    startDialog.close();
  } catch (error) {
    console.warn("[casa-3d] Imagen no válida", error);
    get("start-error").textContent = "No se pudo abrir esa imagen. Prueba con un archivo JPG o PNG.";
  }
});
onFile("project-file", async (file) => {
  const design = file.size < MAX_PROJECT_SIZE ? parseDesign(await file.text()) : null;
  if (design) begin(design);
  else get("start-error").textContent = "Ese archivo no es un proyecto de Casa 3D o está dañado.";
});

const showWithoutScene = () => {
  body.dataset.state = "unsupported";
  message.textContent =
    "Tu navegador no puede mostrar la escena 3D. Prueba a activar la aceleración por hardware o a usar otro navegador.";
};

const start = async () => {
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
        if (!saved && !location.hash) openStart();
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
    showWithoutScene();
    return;
  }
  editor = createEditor({ stage, design: () => history.current, commit, notify });
  if (savedText && !saved) notify("La habitación guardada está dañada. Se muestra una de ejemplo.");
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
  startDialog.close();
  editor?.select(null);
  if (history.current !== salon) commit(salon);
  setDecorating(false);
});
get("export").addEventListener("click", () =>
  download(new Blob([JSON.stringify(history.current)], { type: "application/json" }), "mi-habitacion.json"),
);
get("snapshot").addEventListener("click", async ({ currentTarget }) => {
  const button = currentTarget as HTMLButtonElement;
  button.disabled = true;
  notify("Preparando la imagen…");
  const image = await stage?.snapshot();
  button.disabled = false;
  if (image) download(image, "mi-habitacion.png");
  notify(image ? "Imagen descargada." : "No se pudo crear la imagen.");
});
get("close").addEventListener("click", () => select(null));
get("previous").addEventListener("click", () => step(-1));
get("next").addEventListener("click", () => step(1));
surfaceInputs.forEach((input) =>
  input.addEventListener("change", () => stage?.setSurface(input.value as Surface)),
);
addEventListener("hashchange", update);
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
