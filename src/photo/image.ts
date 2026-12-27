import type { Floor } from "../design/design";
import type { Quad } from "./geometry";
import type { Detection } from "./suggest";

type Box = Detection["box"];

/** Side of the square image that the detector expects. */
export const DETECTOR_SIZE = 640;

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const toDetector = (photo: HTMLCanvasElement, { x, y, width, height }: Region) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = DETECTOR_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, x, y, width, height, 0, 0, DETECTOR_SIZE, DETECTOR_SIZE);
  return context.getImageData(0, 0, DETECTOR_SIZE, DETECTOR_SIZE).data;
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
const MAX_GAIN = 1.8;

/** Takes the brightest parts as white, to get the colour of things without the tint of the lamps. */
export const balance = (image: ImageData) => {
  const { data, width, height } = image;
  const histograms = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  for (let i = 0; i < data.length; i += 4)
    histograms.forEach((histogram, channel) => histogram[data[i + channel]!]!++);
  const gains = histograms.map((histogram) => {
    let level = 255;
    for (let brighter = 0; level > 1 && brighter < width * height * 0.03; level--)
      brighter += histogram[level]!;
    return Math.min(MAX_GAIN, 255 / level);
  });
  // Only half of the tint: a warm wall under a warm lamp must not turn blue.
  const mean = gains.reduce((sum, gain) => sum + gain, 0) / 3;
  gains.forEach((gain, channel) => (gains[channel] = (gain + mean) / 2));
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

/** Median colour of the pixels that pass the filter: a few odd ones do not change it. */
const medianColor = ({ data, width, height }: ImageData, filter: (x: number, y: number) => boolean) => {
  const channels: number[][] = [[], [], []];
  const step = Math.max(1, Math.round(Math.sqrt((width * height) / 20_000)));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (filter(x, y)) channels.forEach((values, i) => values.push(data[(y * width + x) * 4 + i]!));
    }
  }
  if (channels[0]!.length < 20) return null;
  return channels.map((values) => values.sort((a, b) => a - b)[values.length >> 1]!);
};
const toHex = (color: number[]) => `#${color.map((value) => value.toString(16).padStart(2, "0")).join("")}`;

export const colorOf = (
  image: ImageData,
  { xmin, ymin, xmax, ymax }: Box,
  isWanted: (x: number, y: number) => boolean = () => true,
) => {
  const color = medianColor(
    image,
    (x, y) => x >= xmin && x <= xmax && y >= ymin && y <= ymax && isWanted(x, y),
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

/** Colours of the walls and kind of floor, leaving out what is in front of them. */
export const readLook = (
  image: ImageData,
  quad: Quad,
  boxes: Box[],
  isFloor: (x: number, y: number) => boolean,
) => {
  const isClear = (x: number, y: number) =>
    !boxes.some(({ xmin, ymin, xmax, ymax }) => x >= xmin && x <= xmax && y >= ymin && y <= ymax);
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const back = medianColor(image, (x, y) => isInside(quad, x, y) && isClear(x, y));
  const leftEdge = Math.min(topLeft[0], bottomLeft[0]);
  const rightEdge = Math.max(topRight[0], bottomRight[0]);
  const left = medianColor(
    image,
    (x, y) => x < leftEdge && y > topLeft[1] && y < bottomLeft[1] && isClear(x, y),
  );
  const right = medianColor(
    image,
    (x, y) => x > rightEdge && y > topRight[1] && y < bottomRight[1] && isClear(x, y),
  );
  const ground = medianColor(image, (x, y) => isClear(x, y) && isFloor(x, y));

  // A wall that is not seen takes the colour of the one opposite, or of the back one.
  const known = back ?? left ?? right ?? [239, 233, 223];
  const side = left ?? right ?? known;
  const walls = {
    back: toHex(known),
    left: toHex(side),
    right: toHex(right ?? side),
    front: toHex(side),
  };
  const [max, min] = ground ? [Math.max(...ground), Math.min(...ground)] : [1, 0];
  // Wood is always warm: what has hardly any colour is probably tiled.
  const floor: Floor = (max - min) / Math.max(1, max) < 0.16 ? "tiles" : "wood";
  return { walls, floor, ground: ground ? toHex(ground) : "#c4a27c" };
};
