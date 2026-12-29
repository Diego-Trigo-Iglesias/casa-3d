import { customObjects, kindOf } from "../data/objects";
import type { PhotoView } from "./geometry";
import { colorOf, crop, encode } from "./image";
import { copyRug, placeRug } from "./rug";
import type { Suggestion } from "./suggest";

/** Part of the box, from 0 to 1, that best shows the main colour of a piece. Default: the middle. */
const COLOR_AREAS: Record<string, { top: number; bottom: number }> = {
  bed: { top: 0.45, bottom: 0.85 },
  sofa: { top: 0.3, bottom: 0.8 },
  chair: { top: 0.1, bottom: 0.5 },
  table: { top: 0.02, bottom: 0.2 },
  "coffee-table": { top: 0.05, bottom: 0.3 },
  cooker: { top: 0.05, bottom: 0.2 },
  "floor-lamp": { top: 0.02, bottom: 0.18 },
  "table-lamp": { top: 0.05, bottom: 0.4 },
  plant: { top: 0.1, bottom: 0.5 },
  "small-plant": { top: 0.1, bottom: 0.5 },
};
/** The same for the second colour, which can only be told apart when the outline is known. */
const SECOND_AREAS: typeof COLOR_AREAS = {
  chair: { top: 0.6, bottom: 1 },
  table: { top: 0.4, bottom: 1 },
  "coffee-table": { top: 0.5, bottom: 1 },
  "floor-lamp": { top: 0.4, bottom: 0.9 },
  "table-lamp": { top: 0.6, bottom: 0.95 },
  plant: { top: 0.85, bottom: 1 },
  "small-plant": { top: 0.7, bottom: 1 },
  "swivel-armchair": { top: 0.85, bottom: 1 },
  "padded-bed": { top: 0.02, bottom: 0.2 },
};
/** Furniture of a single material: the body is a darker shade of the fronts. */
const ONE_MATERIAL = [
  "wood-chair",
  "nightstand",
  "drawers",
  "sideboard",
  "bookcase",
  "wardrobe",
  "table",
  "coffee-table",
];

const darken = (color: string) => {
  const channels = [1, 3, 5].map((start) => Math.round(parseInt(color.slice(start, start + 2), 16) * 0.78));
  return `#${channels.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
};

/** Takes from the photo what can be copied: the colours of things and the pictures on the wall. */
export const dress = (
  suggestion: Suggestion,
  photo: HTMLCanvasElement,
  pixels: ImageData,
  view?: PhotoView,
): Suggestion => {
  const { id, box, has } = suggestion;
  if (id === "picture") return { ...suggestion, image: crop(photo, box) };
  const piece = customObjects.find((custom) => custom.id === id)!;
  if (!piece.colors.length || id === "mirror" || piece.opening === "glass") return suggestion;
  const [width, height] = [box.xmax - box.xmin, box.ymax - box.ymin];
  const read = ({ top, bottom }: { top: number; bottom: number }, margin: number) =>
    colorOf(
      pixels,
      {
        xmin: box.xmin + width * margin,
        xmax: box.xmax - width * margin,
        ymin: box.ymin + height * top,
        ymax: box.ymin + height * bottom,
      },
      has,
    );
  const kind = kindOf(id);
  // Of a table that the photo cuts below, only the top is seen.
  const isCut = kind === "table" && box.ymax > pixels.height * 0.985;
  const color = read(
    isCut ? { top: 0.35, bottom: 0.85 } : (COLOR_AREAS[kind] ?? { top: 0.25, bottom: 0.75 }),
    // Curtains are at the sides of their box.
    id === "curtain" ? 0 : 0.2,
  );
  if (!color) return suggestion;
  if (id === "rug" && view && has) {
    const place = placeRug(view, suggestion);
    const copy = place && copyRug(pixels, view, place, has);
    return { ...suggestion, colors: [color, darken(color)], ...(copy && { image: encode(copy) }) };
  }
  const [, usual] = piece.colors;
  if (!usual) return { ...suggestion, colors: [color] };
  const area = SECOND_AREAS[id] ?? SECOND_AREAS[kind];
  const second = has && area && read(area, 0);
  return {
    ...suggestion,
    colors: [
      color,
      second || (ONE_MATERIAL.some((one) => one === id || one === kind) ? darken(color) : usual),
    ],
  };
};
