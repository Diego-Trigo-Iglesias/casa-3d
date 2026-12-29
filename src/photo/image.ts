import { WALLS } from "../design/design";
import type { Covering, Floor, RoomSpec, Wall } from "../design/design";
import type { Quad } from "./geometry";
import { isGround, isWall } from "./segments";
import type { Scene } from "./segments";
import type { Detection } from "./suggest";

type Box = Detection["box"];

/** Longest side of the photo that the detector receives. */
const DETECTOR_SIZE = 640;
/** Both sides have to be a multiple of this. */
const DETECTOR_STEP = 16;

export const toDetector = (photo: HTMLCanvasElement) => {
  const scale = DETECTOR_SIZE / Math.max(photo.width, photo.height);
  const [width, height] = [photo.width, photo.height].map(
    (side) => Math.max(1, Math.round((side * scale) / DETECTOR_STEP)) * DETECTOR_STEP,
  ) as [number, number];
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, 0, 0, width, height);
  return { pixels: context.getImageData(0, 0, width, height).data, width, height };
};

/** Opens an image file, upright and no larger than `limit` pixels. Throws if it is not an image. */
export const openImage = async (file: File, limit: number) => {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  // Transparent images would turn black as JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
};

export const toPhoto = (canvas: HTMLCanvasElement) => canvas.toDataURL("image/jpeg", 0.85);

export const encode = (image: ImageData) => {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [image.width, image.height];
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  return toPhoto(canvas);
};

/** `limit`: longest side of the result, in pixels. */
export const crop = (source: HTMLCanvasElement, { xmin, ymin, xmax, ymax }: Box, limit = Infinity) => {
  const [width, height] = [xmax - xmin, ymax - ymin];
  const scale = Math.min(1, limit / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, xmin, ymin, width, height, 0, 0, canvas.width, canvas.height);
  return toPhoto(canvas);
};

/** Largest correction per channel: more than this would invent colours in a dark photo. */
const MAX_GAIN = 2.2;
/** They shine: their white says nothing about how well lit the rest is. */
const LIGHTS = ["Window", "Lamp", "Television"];
/** Ceilings are white almost everywhere, unless they are as warm as wood, but get less light than the walls. */
const isWhitish = (color: number[]) => Math.min(...color) > Math.max(...color) * 0.5;
const CEILING_WHITE = 205;

/** How much each channel lacks for white things to be white. */
export const gainsOf = (image: ImageData, labelAt: Scene["labelAt"] = () => undefined) => {
  const ceiling = medianColor(image, (x, y) => labelAt(x, y) === "Ceiling", 0.7);
  const isKnown = ceiling !== null && isWhitish(ceiling);
  const brightest =
    (isKnown && ceiling) ||
    medianColor(image, (x, y) => !LIGHTS.includes(labelAt(x, y) ?? ""), 0.97) ||
    medianColor(image, () => true, 0.97)!;
  const gains = brightest.map((level) =>
    Math.min(MAX_GAIN, Math.max(1, (isKnown ? CEILING_WHITE : 255) / Math.max(1, level))),
  );
  // Without a ceiling, only a part of the tint: walls are often painted in a warm colour.
  const share = isKnown ? 0.75 : 1 / 3;
  const mean = gains.reduce((sum, gain) => sum + gain, 0) / 3;
  return gains.map((gain) => gain * share + mean * (1 - share));
};

/** The photo as if a white light shone on everything, to get the colour of things without that of the lamps. */
export const balance = (image: ImageData, labelAt?: Scene["labelAt"]) => {
  const { data, width, height } = image;
  const gains = gainsOf(image, labelAt);
  const result = new ImageData(width, height);
  // Values above 255 are clamped by the array itself.
  for (let i = 0; i < data.length; i++) result.data[i] = i % 4 === 3 ? 255 : data[i]! * gains[i % 4]!;
  return result;
};

const isInside = (quad: Quad, x: number, y: number) =>
  quad.every((point, i) => {
    const next = quad[(i + 1) % 4]!;
    return (next[0] - point[0]) * (y - point[1]) - (next[1] - point[1]) * (x - point[0]) >= 0;
  });

/** Median colour of the pixels that pass the filter: a few odd ones do not change it. `share`: 0.5 for the median. */
const medianColor = (
  { data, width, height }: ImageData,
  filter: (x: number, y: number) => boolean,
  share = 0.5,
) => {
  const channels: number[][] = [[], [], []];
  const step = Math.max(1, Math.round(Math.sqrt((width * height) / 20_000)));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (filter(x, y)) channels.forEach((values, i) => values.push(data[(y * width + x) * 4 + i]!));
    }
  }
  if (channels[0]!.length < 20) return null;
  return channels.map((values) => values.sort((a, b) => a - b)[Math.floor(values.length * share)]!);
};
/** The lights that shine on leather or varnish are not its colour, so things are read a little darker. */
const WITHOUT_SHINE = 0.4;
const toHex = (color: number[]) => `#${color.map((value) => value.toString(16).padStart(2, "0")).join("")}`;

export const colorOf = (
  image: ImageData,
  { xmin, ymin, xmax, ymax }: Box,
  isWanted: (x: number, y: number) => boolean = () => true,
) => {
  const color = medianColor(
    image,
    (x, y) => x >= xmin && x <= xmax && y >= ymin && y <= ymax && isWanted(x, y),
    WITHOUT_SHINE,
  );
  return color && toHex(color);
};

/** The thing in the photo, apart from what is behind it. */
export interface Subject {
  box: Box;
  has: (x: number, y: number) => boolean;
}

/** Largest difference with the background, per channel, that is still background or a soft shadow. */
const BACKGROUND_SPREAD = 26;

/** Finds what stands on a plain background, as in shop photos. Null when the background is not plain. */
export const findSubject = (image: ImageData): Subject | null => {
  const { data, width, height } = image;
  const frame = Math.max(1, Math.round(Math.min(width, height) * 0.02));
  const isFrame = (x: number, y: number) =>
    x < frame || y < frame || x >= width - frame || y >= height - frame;
  const background = medianColor(image, isFrame);
  if (!background) return null;
  const has = (x: number, y: number) =>
    background.some((value, i) => Math.abs(data[(y * width + x) * 4 + i]! - value) > BACKGROUND_SPREAD);

  const [columns, rows] = [new Uint32Array(width), new Uint32Array(height)];
  let [framed, odd, total] = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const isSubject = has(x, y);
      if (isFrame(x, y)) {
        framed++;
        if (isSubject) odd++;
      }
      if (!isSubject) continue;
      total++;
      columns[x]!++;
      rows[y]!++;
    }
  }
  if (odd > framed * 0.25 || total < width * height * 0.02) return null;
  // A few loose pixels are noise, not the edge of the thing.
  const span = (counts: Uint32Array, across: number) => {
    const isPart = (count: number) => count > across * 0.006;
    return [counts.findIndex(isPart), counts.findLastIndex(isPart) + 1] as const;
  };
  const [[xmin, xmax], [ymin, ymax]] = [span(columns, height), span(rows, width)];
  return xmax > xmin && ymax > ymin ? { box: { xmin, xmax, ymin, ymax }, has } : null;
};

const COVERED: Record<string, Covering> = {
  "Brick wall": "brick",
  "Stone wall": "stone",
  "Wood wall": "wood",
};

/** The whitest paint does not send back all the light. */
const WHITEST = 236;
/** No paint for walls is as vivid as the light of a bulb makes it look. */
const toPaint = (color: number[]) => {
  const brightest = Math.max(...color);
  const share = Math.min(1, WHITEST / brightest);
  return color.map((value) => Math.round(Math.max(value, brightest * 0.42) * share));
};

/** Colours and finish of the walls and the floor. `isFloor`: whether a point is on the floor, by its place. */
export const readLook = (
  image: ImageData,
  quad: Quad,
  isFloor: (x: number, y: number) => boolean,
  scene: Scene | null,
): Pick<RoomSpec, "walls" | "coverings" | "floor" | "ground"> => {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const [leftEdge, rightEdge] = [Math.min(topLeft[0], bottomLeft[0]), Math.max(topRight[0], bottomRight[0])];
  const zones = {
    back: (x: number, y: number) => isInside(quad, x, y),
    left: (x: number, y: number) => x < leftEdge && y > topLeft[1] && y < bottomLeft[1],
    right: (x: number, y: number) => x > rightEdge && y > topRight[1] && y < bottomRight[1],
  };
  /** Colour of a zone and most common finish, only where the scene shows the surface. */
  const read = (isZone: (x: number, y: number) => boolean, isSurface: (label: string) => boolean) => {
    const counts = new Map<string, number>();
    const color = medianColor(image, (x, y) => {
      if (!isZone(x, y)) return false;
      if (!scene) return true;
      const label = scene.labelAt(x, y);
      if (!label || !isSurface(label)) return false;
      counts.set(label, (counts.get(label) ?? 0) + 1);
      return true;
    });
    const [most] = [...counts].sort((a, b) => b[1] - a[1]);
    return { color, label: most?.[0] };
  };

  const [back, left, right] = [zones.back, zones.left, zones.right].map((zone) => read(zone, isWall)) as [
    ReturnType<typeof read>,
    ReturnType<typeof read>,
    ReturnType<typeof read>,
  ];
  // A wall that is not seen takes the colour of the one opposite, or of the back one.
  const known = back.color ?? left.color ?? right.color ?? [239, 233, 223];
  const side = left.color ?? right.color ?? known;
  const walls = {
    back: toHex(toPaint(known)),
    left: toHex(toPaint(side)),
    right: toHex(toPaint(right.color ?? side)),
    front: toHex(toPaint(side)),
  };
  const seen: Partial<Record<Wall, string>> = { back: back.label, left: left.label, right: right.label };
  const coverings = Object.fromEntries(
    WALLS.flatMap((wall) => {
      const covering = COVERED[seen[wall] ?? ""];
      return covering ? [[wall, covering]] : [];
    }),
  );

  // Where the scene shows the floor there is no need to work out its place.
  const { color: ground, label } = scene ? read(() => true, isGround) : read(isFloor, isGround);
  const [max, min] = ground ? [Math.max(...ground), Math.min(...ground)] : [1, 0];
  // Wood is always warm: what has hardly any colour is probably tiled.
  const isGrey = (max - min) / Math.max(1, max) < 0.16;
  const kinds: Record<string, Floor> = { "Wood floor": "wood", "Carpet floor": "carpet", Floor: "tiles" };
  const floor = kinds[label ?? ""] ?? (isGrey ? "tiles" : "wood");
  return { walls, coverings, floor, ground: ground ? toHex(ground) : "#c4a27c" };
};
