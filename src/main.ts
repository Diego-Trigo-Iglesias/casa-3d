import "./style.css";
import { findObject, objects } from "./data/objects";
import { Stage } from "./scene/Stage";
import type { TimeOfDay } from "./scene/lighting";
import type { Surface } from "./scene/models";
import { formatCount, formatSize } from "./ui/format";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const { body } = document;
const panel = get("panel");
const list = get("objects");
const message = get("message");
const timeButton = get<HTMLButtonElement>("time");
const loaderBar = get<HTMLProgressElement>("loader-bar");
const surfaceInputs = document.querySelectorAll<HTMLInputElement>("input[name=surface]");

const buttons = new Map<string, HTMLButtonElement>();
for (const { id, name } of objects) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = name;
  button.disabled = true;
  button.addEventListener("click", () => select(id));
  buttons.set(id, button);
  const item = document.createElement("li");
  item.append(button);
  list.append(item);
}

const showWithoutScene = () => {
  body.dataset.state = "unsupported";
  message.textContent =
    "Tu navegador no puede mostrar la escena 3D. Prueba a activar la aceleración por hardware o a usar otro navegador.";
};

const missing: string[] = [];
let stage: Stage | null = null;
let current: string | null = null;

/** The URL hash is the source of truth, so links and the back button work. */
const select = (id: string | null) => {
  if (id) location.hash = id;
  else history.pushState(null, "", location.pathname + location.search);
  update();
};

/** Share of the canvas that the panel hides when it sits beside the object. */
const coveredShare = () => {
  const { left, top } = panel.getBoundingClientRect();
  const isBeside = left > 40 && top < innerHeight / 2;
  return isBeside ? 1 - left / innerWidth : 0;
};

const update = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  const model = stage?.models.get(id);
  const next = model ? id : null;
  if (next === current) return;

  const previous = current;
  current = next;
  body.classList.toggle("has-focus", Boolean(model));
  panel.hidden = !model;
  stage?.focus(next, model ? coveredShare() : 0);
  if (!model) {
    if (previous) buttons.get(previous)?.focus({ preventScroll: true });
    return;
  }

  const { data, size, triangles } = model;
  get("panel-name").textContent = data.name;
  get("panel-description").textContent = data.description;
  get("panel-size").textContent = formatSize(size);
  get("panel-triangles").textContent = formatCount(triangles);
  const author = get<HTMLAnchorElement>("panel-author");
  author.textContent = data.author;
  author.href = `https://polyhaven.com/a/${data.asset}`;
  surfaceInputs.forEach((input) => (input.checked = input.value === "texture"));
  if (!previous) panel.focus({ preventScroll: true });
};

const step = (offset: number) => {
  const available = objects.filter(({ id }) => stage?.models.has(id));
  const index = available.findIndex(({ id }) => id === current);
  select(available[(index + offset + available.length) % available.length]!.id);
};

const setTime = (time: TimeOfDay) => {
  body.dataset.time = time;
  timeButton.setAttribute("aria-pressed", String(time === "night"));
  stage?.setTime(time);
};

const start = async () => {
  try {
    stage = new Stage(get<HTMLCanvasElement>("scene"), {
      progress: (loaded, total) => {
        loaderBar.value = loaded / total;
        for (const id of stage!.models.keys()) buttons.get(id)!.disabled = false;
        if (body.dataset.state === "ready") update();
      },
      ready: () => {
        body.dataset.state = "ready";
        update();
      },
      select,
      failed: (id) => {
        buttons.get(id)?.parentElement?.remove();
        missing.push(findObject(id)!.name);
        message.textContent = `No se pudo cargar: ${missing.join(", ")}.`;
      },
    });
  } catch (error) {
    console.warn("[casa-3d] WebGL no está disponible", error);
    showWithoutScene();
    return;
  }

  try {
    await stage.load("day");
  } catch (error) {
    console.error("[casa-3d] No se pudo cargar el salón", error);
    body.dataset.state = "unsupported";
    message.textContent = "No se pudo cargar el salón. Comprueba la conexión y recarga la página.";
  }
};

timeButton.addEventListener("click", () => setTime(body.dataset.time === "night" ? "day" : "night"));
get("close").addEventListener("click", () => select(null));
get("previous").addEventListener("click", () => step(-1));
get("next").addEventListener("click", () => step(1));
surfaceInputs.forEach((input) =>
  input.addEventListener("change", () => stage?.setSurface(input.value as Surface)),
);
addEventListener("hashchange", update);
addEventListener("popstate", update);
addEventListener("keydown", ({ key }) => {
  if (key === "Escape" && current) select(null);
});

void start();
