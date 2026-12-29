import { findPiece } from "../data/objects";
import type { Design } from "../design/design";
import { ROOM_LIMITS } from "../design/design";
import { findCorner, findFoot, findWall, isCutAbove } from "../photo/corners";
import { dress } from "../photo/dress";
import { hitPlane, levelQuad, solveView } from "../photo/geometry";
import type { Point, Quad } from "../photo/geometry";
import { balance, openImage, readLook } from "../photo/image";
import type { Scene } from "../photo/segments";
import { buildDesign, eyeOf, findEye, guessCeiling, suggestPieces, trust } from "../photo/suggest";
import type { Detection, Eye, Suggestion } from "../photo/suggest";
import { field, fillPieces, get } from "./dom";
import { createSearch } from "./search";

const SVG = "http://www.w3.org/2000/svg";
const PHOTO_LIMIT = 1280;
const CORNERS = ["superior izquierda", "superior derecha", "inferior derecha", "inferior izquierda"];
const metres = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

interface Found {
  suggestion: Suggestion;
  isWanted: boolean;
}

/** Assistant that goes from a photo to a room. `done` receives the result. */
export const createPhotoAssistant = (done: (design: Design) => void) => {
  const dialog = get<HTMLDialogElement>("photo");
  const form = get<HTMLFormElement>("photo-form");
  const view = get<SVGSVGElement>("photo-view");
  const outline = view.querySelector("polygon")!;
  const search = createSearch(get("photo-status"), get("photo-progress"));
  const createButton = get<HTMLButtonElement>("photo-create");

  const markButton = get<HTMLButtonElement>("photo-mark");
  const cornerButton = get<HTMLButtonElement>("photo-corner");

  let photo: HTMLCanvasElement | null = null;
  let corners: Point[] = [];
  let hasMovedCorners = false;
  let hasSetHeight = false;
  let eye: Eye | null = null;
  let scene: Scene | null = null;
  let found: Found[] = [];

  const height = () => field(form, "height").valueAsNumber;
  const solve = () => {
    const value = height();
    const [min, max] = ROOM_LIMITS.height;
    if (!photo || !(value >= min && value <= max)) return null;
    const quad = corners as unknown as Quad;
    return solveView(eye ? levelQuad(quad, photo, eye.horizon) : quad, photo, value);
  };

  const drawCorners = () => {
    outline.setAttribute("points", corners.map((corner) => corner.join(",")).join(" "));
    handles.forEach((handle, i) => {
      handle.setAttribute("cx", String(corners[i]![0]));
      handle.setAttribute("cy", String(corners[i]![1]));
    });
    const solved = solve();
    createButton.disabled = !solved;
    get("photo-size").textContent = solved
      ? `La pared mide unos ${metres.format(solved.wallWidth)} m de ancho. Podrás corregirlo después.`
      : "Revisa la altura y las esquinas: deben formar la pared, sin cruzarse.";
  };

  const setCorners = (next: Point[]) => {
    corners = next;
    const { top, foot } = wallEnds();
    if (eye && !hasSetHeight) field(form, "height").valueAsNumber = guessCeiling(eye, { top, foot });
    drawCorners();
  };
  const wallEnds = () => ({
    top: (corners[0]![1] + corners[1]![1]) / 2,
    foot: (corners[2]![1] + corners[3]![1]) / 2,
  });

  /** For a photo where two walls meet and none is seen from the front. */
  const toggleCorner = () => {
    const isCorner = cornerButton.getAttribute("aria-pressed") !== "true";
    const wall = isCorner && findCorner(readPixels(photo!), scene, eye);
    if (isCorner && !wall) {
      get("photo-status").textContent =
        "No encuentro la esquina. Lleva los cuatro puntos a la pared que mejor se vea.";
      return;
    }
    cornerButton.setAttribute("aria-pressed", String(isCorner));
    hasMovedCorners = true;
    setCorners(wall ? [...wall] : guessCorners(photo!, scene, eye));
  };

  const moveCorner = (index: number, [x, y]: Point) => {
    // A corner may fall outside the photo, but not far.
    const { width, height: tall } = photo!;
    const limit = (value: number, size: number) => Math.min(size * 1.1, Math.max(-size * 0.1, value));
    corners[index] = [limit(x, width), limit(y, tall)];
    hasMovedCorners = true;
    drawCorners();
  };

  const toPhotoPoint = ({ clientX, clientY }: PointerEvent): Point => {
    const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(view.getScreenCTM()!.inverse());
    return [x, y];
  };

  const handles = CORNERS.map((name, index) => {
    const handle = document.createElementNS(SVG, "circle");
    handle.setAttribute("tabindex", "0");
    handle.setAttribute("role", "button");
    handle.setAttribute("aria-label", `Esquina ${name}. Muévela con las flechas.`);
    handle.addEventListener("pointerdown", (event) => handle.setPointerCapture(event.pointerId));
    handle.addEventListener("pointermove", (event) => {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      moveCorner(index, toPhotoPoint(event));
    });
    handle.addEventListener("keydown", (event) => {
      const step = photo!.width * (event.shiftKey ? 0.03 : 0.005);
      const move = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }[event.key];
      if (!move) return;
      event.preventDefault();
      moveCorner(index, [corners[index]![0] + move[0]!, corners[index]![1] + move[1]!]);
    });
    view.append(handle);
    return handle;
  });

  const placeRect = (rect: Element, { xmin, ymin, xmax, ymax }: Detection["box"]) => {
    rect.setAttribute("x", String(xmin));
    rect.setAttribute("y", String(ymin));
    rect.setAttribute("width", String(xmax - xmin));
    rect.setAttribute("height", String(ymax - ymin));
  };
  const nameToggle = () => {
    const isAny = found.some((entry) => entry.isWanted);
    get("photo-all").textContent = isAny ? "Quitar todos" : "Marcar todos";
  };
  const drawFound = () => {
    const boxes = found.map(({ suggestion: { box }, isWanted }) => {
      const rect = document.createElementNS(SVG, "rect");
      placeRect(rect, box);
      rect.classList.toggle("is-off", !isWanted);
      return rect;
    });
    get<SVGGElement>("photo-boxes").replaceChildren(...boxes);
    get("photo-found").hidden = markButton.disabled;
    get("photo-all").hidden = !found.length;
    nameToggle();
    get("photo-list").replaceChildren(
      ...found.map((entry, index) => {
        const row = document.createElement("li");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = entry.isWanted;
        check.setAttribute("aria-label", `Incluir: ${findPiece(entry.suggestion.id)!.name}`);
        check.addEventListener("change", () => {
          entry.isWanted = check.checked;
          nameToggle();
          boxes[index]!.classList.toggle("is-off", !check.checked);
        });
        const select = document.createElement("select");
        fillPieces(select);
        select.value = entry.suggestion.id;
        select.setAttribute("aria-label", `Mueble ${index + 1}`);
        select.addEventListener("change", () => {
          entry.suggestion = { ...entry.suggestion, id: select.value };
          check.setAttribute("aria-label", `Incluir: ${findPiece(select.value)!.name}`);
        });
        // Shows in the photo which one the row is about.
        const mark = (isOn: boolean) => () => boxes[index]!.classList.toggle("is-current", isOn);
        row.addEventListener("pointerenter", mark(true));
        row.addEventListener("pointerleave", mark(false));
        row.addEventListener("focusin", mark(true));
        row.addEventListener("focusout", mark(false));
        row.append(check, select);
        return row;
      }),
    );
  };

  /** What the search has missed is drawn on the photo with the pointer. */
  const setMarking = (isOn: boolean) => {
    markButton.setAttribute("aria-pressed", String(isOn));
    view.classList.toggle("is-marking", isOn);
    if (isOn) get("photo-status").textContent = "Dibuja un recuadro alrededor del mueble, sobre la foto.";
  };
  const isMarking = () => view.classList.contains("is-marking");
  let start: Point | null = null;
  const boxTo = ([x, y]: Point): Detection["box"] => ({
    xmin: Math.max(0, Math.min(start![0], x)),
    ymin: Math.max(0, Math.min(start![1], y)),
    xmax: Math.min(photo!.width, Math.max(start![0], x)),
    ymax: Math.min(photo!.height, Math.max(start![1], y)),
  });
  view.addEventListener("pointerdown", (event) => {
    if (!isMarking()) return;
    start = toPhotoPoint(event);
    view.setPointerCapture(event.pointerId);
    get<SVGGElement>("photo-boxes").append(document.createElementNS(SVG, "rect"));
  });
  view.addEventListener("pointermove", (event) => {
    if (!start) return;
    placeRect(get<SVGGElement>("photo-boxes").lastElementChild!, boxTo(toPhotoPoint(event)));
  });
  view.addEventListener("pointercancel", () => {
    start = null;
    drawFound();
  });
  view.addEventListener("pointerup", (event) => {
    if (!start || !photo) return;
    const box = boxTo(toPhotoPoint(event));
    start = null;
    const least = photo.width * 0.015;
    const isBox = box.xmax - box.xmin > least && box.ymax - box.ymin > least;
    if (isBox) {
      const isOnWall = box.ymax < Math.min(corners[2]![1], corners[3]![1]);
      found.unshift({ suggestion: { id: isOnWall ? "picture" : "chair", box }, isWanted: true });
      setMarking(false);
      get("photo-status").textContent = "Elige en la lista qué es lo que has señalado.";
    }
    drawFound();
    // The first of the list, to choose what it is.
    if (isBox) get("photo-list").querySelector("select")!.focus();
  });

  /** To start from the bare room, or to get everything back. */
  const toggleAll = () => {
    const isWanted = !found.some((entry) => entry.isWanted);
    for (const entry of found) entry.isWanted = isWanted;
    drawFound();
  };

  const receive = (seen: Scene | null) => {
    if (!photo) return "";
    markButton.disabled = false;
    if (!seen) {
      drawFound();
      return "No se pudieron buscar los muebles. Puedes crear la habitación y añadirlos tú.";
    }
    const detections = trust(seen.detections);
    scene = seen;
    eye = findEye(detections, photo, findFoot(photo, scene) ?? photo.height * 0.7);
    if (!hasMovedCorners) corners = guessCorners(photo, scene, eye);
    setCorners(corners);
    const { top, foot } = wallEnds();
    found = suggestPieces(detections, { middle: (top + foot) / 2, foot }).map((suggestion) => ({
      suggestion,
      isWanted: true,
    }));
    drawFound();
    return found.length
      ? "Desmarca lo que sobre y cambia lo que no encaje."
      : "No he visto muebles. Crea la habitación y decórala desde cero.";
  };

  const stop = () => {
    search.stop();
    photo = null;
  };

  /** Throws when the file is not an image that the browser can open. */
  const open = async (file: File) => {
    stop();
    photo = await openImage(file, PHOTO_LIMIT);
    const { width, height: tall } = photo;
    view.setAttribute("viewBox", `0 0 ${width} ${tall}`);
    view.style.setProperty("--unit", String(Math.max(width, tall) / 1000));
    const image = view.querySelector("image")!;
    image.setAttribute("href", photo.toDataURL("image/jpeg", 0.85));
    image.setAttribute("width", String(width));
    image.setAttribute("height", String(tall));
    for (const handle of handles) handle.setAttribute("r", String(Math.max(width, tall) * 0.014));

    hasMovedCorners = hasSetHeight = false;
    markButton.disabled = true;
    cornerButton.setAttribute("aria-pressed", "false");
    setMarking(false);
    field(form, "height").value = field(form, "height").defaultValue;
    eye = null;
    scene = null;
    found = [];
    corners = guessCorners(photo, null, null);
    drawFound();
    drawCorners();
    dialog.showModal();
    search.start(photo, receive);
  };

  const create = () => {
    const solved = solve();
    if (!photo || !solved) return;
    const pixels = balance(readPixels(photo), scene?.labelAt);
    const isFloor = (x: number, y: number) => {
      const hit = hitPlane(solved, [x, y], 1, 0);
      return Boolean(hit && hit[0] > 0 && hit[0] < solved.wallWidth && hit[2] > 0);
    };
    const look = readLook(pixels, corners as unknown as Quad, isFloor, scene);
    const wanted = found
      .filter(({ isWanted }) => isWanted)
      .map(({ suggestion }) => dress(suggestion, photo!, pixels, solved));
    const design = buildDesign(solved, wanted, look);
    // To compare the room with it later.
    const image = photo.toDataURL("image/jpeg", 0.8);
    dialog.close();
    done({ ...design, photo: { image, ...eyeOf(solved) } });
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    create();
  });
  form.addEventListener("input", drawCorners);
  field(form, "height").addEventListener("input", () => (hasSetHeight = true));
  markButton.addEventListener("click", () => setMarking(!isMarking()));
  cornerButton.addEventListener("click", toggleCorner);
  get("photo-all").addEventListener("click", toggleAll);
  get("photo-cancel").addEventListener("click", () => dialog.close());
  // The notice can arrive late, with the next photo already open.
  dialog.addEventListener("close", () => dialog.open || stop());

  return open;
};

const readPixels = (photo: HTMLCanvasElement) =>
  photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height);

/** First guess of the back wall: the one in the photo or, if it is not clear, the usual one. */
const guessCorners = (photo: HTMLCanvasElement, scene: Scene | null, eye: Eye | null): Point[] => {
  const { width, height } = photo;
  const pixels = readPixels(photo);
  const foot = scene ? findFoot(photo, scene) : undefined;
  const floor = foot ?? height * 0.7;
  if (scene && isCutAbove(photo, scene))
    return [
      [0, height * -0.02],
      [width, height * -0.02],
      [width, floor],
      [0, floor],
    ];
  const wall = findWall(pixels, scene, foot, eye) ?? findCorner(pixels, scene, eye);
  if (wall) return [...wall];
  return [
    [width * 0.12, height * 0.08],
    [width * 0.88, height * 0.08],
    [width * 0.88, floor],
    [width * 0.12, floor],
  ];
};
