import { customObjects, findPiece } from "../data/objects";
import type { Design } from "../design/design";
import { ROOM_LIMITS } from "../design/design";
import { dress } from "../photo/dress";
import { solveView } from "../photo/geometry";
import type { Point, Quad } from "../photo/geometry";
import { balance, openImage, readLook } from "../photo/image";
import { buildDesign, suggestPieces } from "../photo/suggest";
import type { Detection, Suggestion } from "../photo/suggest";
import { field, fillSelect, get } from "./dom";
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

  let photo: HTMLCanvasElement | null = null;
  let corners: Point[] = [];
  let hasMovedCorners = false;
  let detections: Detection[] = [];
  let found: Found[] = [];

  const height = () => field(form, "height").valueAsNumber;
  const solve = () => {
    const value = height();
    const [min, max] = ROOM_LIMITS.height;
    if (!photo || !(value >= min && value <= max)) return null;
    return solveView(corners as unknown as Quad, photo, value);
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

  const moveCorner = (index: number, [x, y]: Point) => {
    // A corner may fall outside the photo, but not far.
    const { width, height: tall } = photo!;
    const limit = (value: number, size: number) => Math.min(size * 1.1, Math.max(-size * 0.1, value));
    corners[index] = [limit(x, width), limit(y, tall)];
    hasMovedCorners = true;
    drawCorners();
  };

  const handles = CORNERS.map((name, index) => {
    const handle = document.createElementNS(SVG, "circle");
    handle.setAttribute("tabindex", "0");
    handle.setAttribute("role", "button");
    handle.setAttribute("aria-label", `Esquina ${name}. Muévela con las flechas.`);
    handle.addEventListener("pointerdown", (event) => handle.setPointerCapture(event.pointerId));
    handle.addEventListener("pointermove", (event) => {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(
        view.getScreenCTM()!.inverse(),
      );
      moveCorner(index, [x, y]);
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

  const drawFound = () => {
    const boxes = found.map(({ suggestion: { box }, isWanted }) => {
      const rect = document.createElementNS(SVG, "rect");
      rect.setAttribute("x", String(box.xmin));
      rect.setAttribute("y", String(box.ymin));
      rect.setAttribute("width", String(box.xmax - box.xmin));
      rect.setAttribute("height", String(box.ymax - box.ymin));
      rect.classList.toggle("is-off", !isWanted);
      return rect;
    });
    get<SVGGElement>("photo-boxes").replaceChildren(...boxes);
    get("photo-list").replaceChildren(
      ...found.map((entry, index) => {
        const row = document.createElement("li");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = entry.isWanted;
        check.setAttribute("aria-label", `Incluir: ${findPiece(entry.suggestion.id)!.name}`);
        check.addEventListener("change", () => {
          entry.isWanted = check.checked;
          boxes[index]!.classList.toggle("is-off", !check.checked);
        });
        const select = document.createElement("select");
        fillSelect(
          select,
          customObjects.map(({ id, name }) => [id, name]),
        );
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

  const receive = (seen: Detection[] | null) => {
    if (!photo) return "";
    if (!seen) return "No se pudieron buscar los muebles. Puedes crear la habitación y añadirlos tú.";
    detections = seen;
    if (!hasMovedCorners) corners = guessCorners(photo, detections);
    const [top, foot] = [(corners[0]![1] + corners[1]![1]) / 2, (corners[2]![1] + corners[3]![1]) / 2];
    found = suggestPieces(detections, { middle: (top + foot) / 2, foot }).map((suggestion) => ({
      suggestion,
      isWanted: true,
    }));
    drawFound();
    drawCorners();
    return found.length
      ? "Desmarca lo que sobre y cambia lo que no encaje."
      : "No he reconocido muebles. Puedes crear la habitación y añadirlos tú.";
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

    hasMovedCorners = false;
    detections = [];
    found = [];
    corners = guessCorners(photo, []);
    drawFound();
    drawCorners();
    dialog.showModal();
    search.start(photo, 0.4, receive);
  };

  const create = () => {
    const solved = solve();
    if (!photo || !solved) return;
    const pixels = balance(photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height));
    const look = readLook(
      pixels,
      corners as unknown as Quad,
      detections.map(({ box }) => box),
    );
    const wanted = found
      .filter(({ isWanted }) => isWanted)
      .map(({ suggestion }) => dress(suggestion, photo!, pixels));
    const design = buildDesign(solved, wanted, look);
    dialog.close();
    done(design);
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    create();
  });
  form.addEventListener("input", drawCorners);
  get("photo-cancel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", stop);

  return open;
};

/** First guess: the wall ends a little above the feet of the furthest furniture. */
const guessCorners = ({ width, height }: HTMLCanvasElement, detections: Detection[]): Point[] => {
  const feet = detections
    .filter(({ label }) => /Couch|Bed|Cabinet|Nightstand|Desk|[Tt]able|Chair/.test(label))
    .map(({ box }) => box.ymax)
    .filter((y) => y > height * 0.5);
  const floor = Math.min(height * 0.85, feet.length ? Math.min(...feet) - height * 0.03 : height * 0.7);
  return [
    [width * 0.12, height * 0.08],
    [width * 0.88, height * 0.08],
    [width * 0.88, floor],
    [width * 0.12, floor],
  ];
};
