import { hitPlane } from "./geometry";
import type { PhotoView } from "./geometry";
import type { Suggestion } from "./suggest";

/** Part of the floor, in metres from the bottom left corner of the back wall. */
export interface Place {
  left: number;
  right: number;
  /** Distance to the back wall of the edge next to it and of the one next to the camera. */
  far: number;
  near: number;
}

/** Metres. What the photo cuts goes on outside it, up to a usual size. */
const USUAL = { width: 2.4, depth: 1.7 };
const ROWS = 24;

/** Where a rug is, from its outline: things on it hide a part, but not all of its edges. */
export const placeRug = (view: PhotoView, { box, has }: Suggestion): Place | null => {
  const { width, height } = view.image;
  const slack = Math.max(width, height) * 0.015;
  const at = (x: number, y: number) => hitPlane(view, [x, y], 1, 0);
  const middle = (box.xmin + box.xmax) / 2;
  const [back, front] = [at(middle, box.ymin), at(middle, box.ymax)];
  if (!back || !front) return null;
  const far = Math.max(0, back[2]);
  let near = Math.max(front[2], far + 0.4);

  const [lefts, rights]: [number[], number[]] = [[], []];
  let [isCutLeft, isCutRight] = [false, false];
  for (let row = 0; row < ROWS; row++) {
    const y = box.ymin + ((row + 0.5) / ROWS) * (box.ymax - box.ymin);
    const step = (box.xmax - box.xmin) / 80;
    const columns = Array.from({ length: 81 }, (_, i) => box.xmin + i * step).filter(
      (x) => !has || has(x, y),
    );
    if (!columns.length) continue;
    const [from, to] = [columns[0]!, columns.at(-1)!];
    const [start, end] = [at(from, y), at(to, y)];
    if (!start || !end) continue;
    if (from < slack) isCutLeft = true;
    if (to > width - slack) isCutRight = true;
    lefts.push(start[0]);
    rights.push(end[0]);
  }
  if (!lefts.length) return null;
  // Few rows reach the true edge when there are things on it, and one alone may be a mistake.
  let left = lefts.sort((a, b) => a - b)[Math.floor(lefts.length * 0.12)]!;
  let right = rights.sort((a, b) => b - a)[Math.floor(rights.length * 0.12)]!;
  if (isCutLeft) left = Math.min(left, right - USUAL.width);
  if (isCutRight) right = Math.max(right, left + USUAL.width);
  if (box.ymax > height - slack) near = Math.max(near, far + USUAL.depth, far + (right - left) * 0.6);
  return right - left > 0.3 ? { left, right, far, near } : null;
};

/** Pixels in the longest side of the copy. */
const COPY = 512;
/** Share of the rug that must be seen, directly or by its symmetry, to copy it. */
const ENOUGH = 0.6;

/**
 * Copies the drawing of a rug as seen from above. Rugs are almost always symmetric, so what the
 * furniture or the edge of the photo hides is taken from the same place on another quarter.
 */
export const copyRug = (
  photo: ImageData,
  view: PhotoView,
  { left, right, far, near }: Place,
  has: NonNullable<Suggestion["has"]>,
): ImageData | null => {
  const [wide, deep] = [right - left, near - far];
  const scale = COPY / Math.max(wide, deep);
  const [width, height] = [Math.round(wide * scale), Math.round(deep * scale)];
  const copy = new ImageData(width, height);
  // The outline is not exact: its last pixels are already something else.
  const margin = Math.max(photo.width, photo.height) * 0.006;
  const isRug = (x: number, y: number) =>
    [-margin, margin].every((shift) => has(x + shift, y) && has(x, y + shift));

  const read = (u: number, v: number) => {
    const point = view.toPhoto([left + u * wide, 0, far + v * deep]);
    if (!point) return -1;
    const [x, y] = [Math.floor(point[0]), Math.floor(point[1])];
    if (x < 0 || y < 0 || x >= photo.width || y >= photo.height || !isRug(x, y)) return -1;
    return (y * photo.width + x) * 4;
  };
  const missing: number[] = [];
  const sum = [0, 0, 0];
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      const [u, v] = [(column + 0.5) / width, (row + 0.5) / height];
      const quarters = [
        [u, v],
        [1 - u, v],
        [u, 1 - v],
        [1 - u, 1 - v],
      ] as const;
      const to = (row * width + column) * 4;
      copy.data[to + 3] = 255;
      let from = -1;
      for (const quarter of quarters) if ((from = read(...quarter)) >= 0) break;
      if (from < 0) {
        missing.push(to);
        continue;
      }
      for (let i = 0; i < 3; i++) {
        copy.data[to + i] = photo.data[from + i]!;
        sum[i]! += photo.data[from + i]!;
      }
    }
  const seen = width * height - missing.length;
  if (seen < width * height * ENOUGH) return null;
  for (const to of missing) for (let i = 0; i < 3; i++) copy.data[to + i] = sum[i]! / seen;
  return copy;
};
