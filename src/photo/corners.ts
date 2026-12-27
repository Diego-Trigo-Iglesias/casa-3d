import { FOCAL, levelQuad } from "./geometry";
import type { Point, Quad } from "./geometry";
import { CEILINGS } from "./suggest";
import type { Detection, Eye } from "./suggest";

type Box = Detection["box"];

/** Width at which the edges are looked for: enough for a wall, and few enough pixels to be immediate. */
const WIDTH = 160;
/** Difference of colour, per channel on average, from which an edge counts as complete. */
const FULL_EDGE = 22;
/** Samples along each side. */
const SAMPLES = 36;
/** Seams are often hidden by curtains and furniture, so they count less than the sides. */
const SEAM_WEIGHT = 0.6;
/** An edge that goes straight on past a corner means that the corner is not there. */
const OVERRUN = 0.08;
const OVERRUN_WEIGHT = 0.4;
/** How many times the height of the camera fits in the wall: nobody takes a photo from the floor or the ceiling. */
const USUAL_RISE = [1.25, 3.7] as const;
/** Share of the outline that must follow an edge to trust the result. */
const ENOUGH = 0.4;
const ENOUGH_CORNER = 0.6;

/** Whether something takes up so much of the photo that it may be the wall itself. */
export const isWallSized = (box: Box, { width, height }: { width: number; height: number }) =>
  (box.xmax - box.xmin) * (box.ymax - box.ymin) > width * height * 0.3;

/** Reduces the photo by averaging, which also removes noise and textures. */
const reduce = ({ data, width, height }: ImageData) => {
  const scale = Math.min(1, WIDTH / width);
  const [columns, rows] = [Math.round(width * scale), Math.round(height * scale)];
  const pixels = new Float32Array(columns * rows * 3);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const [x0, x1] = [Math.floor(x / scale), Math.min(width, Math.ceil((x + 1) / scale))];
      const [y0, y1] = [Math.floor(y / scale), Math.min(height, Math.ceil((y + 1) / scale))];
      let count = 0;
      const at = (y * columns + x) * 3;
      for (let row = y0; row < y1; row++) {
        for (let column = x0; column < x1; column++) {
          count++;
          for (let i = 0; i < 3; i++) pixels[at + i]! += data[(row * width + column) * 4 + i]!;
        }
      }
      for (let i = 0; i < 3; i++) pixels[at + i]! /= count;
    }
  }
  return { pixels, columns, rows, scale };
};

/**
 * Left and right x, the y of the four corners (top left, top right, bottom right, bottom left) and the
 * point towards which the sides of the room run away.
 */
type Outline = [
  left: number,
  right: number,
  ...ys: [number, number, number, number],
  farX: number,
  farY: number,
];

/** Edges of a photo and how well a line follows them. What is inside the boxes hides the wall and does not count. */
const readEdges = (image: ImageData, boxes: Box[]) => {
  const { pixels, columns, rows, scale } = reduce(image);
  const hidden = new Uint8Array(columns * rows);
  for (const { xmin, ymin, xmax, ymax } of boxes.filter((box) => !isWallSized(box, image))) {
    for (let y = Math.max(0, Math.floor(ymin * scale)); y < Math.min(rows, ymax * scale); y++)
      hidden.fill(
        1,
        y * columns + Math.max(0, Math.floor(xmin * scale)),
        y * columns + Math.min(columns, Math.ceil(xmax * scale)),
      );
  }

  /** Change of colour across each pixel, from 0 to 1, for edges in each direction. */
  const edges = (dx: number, dy: number) => {
    const strength = new Float32Array(columns * rows);
    for (let y = dy * 2; y < rows - dy * 2; y++) {
      for (let x = dx * 2; x < columns - dx * 2; x++) {
        let change = 0;
        for (let i = 0; i < 3; i++)
          change += Math.abs(
            pixels[((y - dy) * columns + x - dx) * 3 + i]! - pixels[((y + dy) * columns + x + dx) * 3 + i]!,
          );
        strength[y * columns + x] = Math.min(1, change / 3 / FULL_EDGE);
      }
    }
    return strength;
  };
  const [upright, level] = [edges(1, 0), edges(0, 1)];
  const slanted = upright.map((value, i) => Math.max(value, level[i]!));

  /** Share of a side that follows an edge. */
  const follow = (strength: Float32Array, [x0, y0]: Point, [x1, y1]: Point) => {
    let [sum, seen] = [0, 0];
    for (let i = 0; i < SAMPLES; i++) {
      const share = (i + 0.5) / SAMPLES;
      const x = Math.round(x0 + (x1 - x0) * share);
      const y = Math.round(y0 + (y1 - y0) * share);
      if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
      const at = y * columns + x;
      if (hidden[at]) continue;
      seen++;
      sum += strength[at]!;
    }
    // A side that is almost all hidden says little.
    return sum / Math.max(seen, SAMPLES * 0.35);
  };
  /** The seam that leaves a corner, up to the edge of the photo. */
  const followSeam = ([x, y]: Point, [farX, farY]: Point) => {
    const [dx, dy] = [x - farX, y - farY];
    const reach = Math.min(
      (dx > 0 ? columns - 3 - x : x - 2) / Math.max(1e-6, Math.abs(dx)),
      (dy > 0 ? rows - 3 - y : y - 2) / Math.max(1e-6, Math.abs(dy)),
    );
    // Too short to tell.
    if (reach * Math.hypot(dx, dy) < columns * 0.04) return 0;
    return follow(slanted, [x, y], [x + dx * reach, y + dy * reach]);
  };
  /** Whether an edge goes on past a corner in the direction it had, which real corners do not do. */
  const followPast = (strength: Float32Array, [x, y]: Point, dx: number, dy: number) =>
    follow(strength, [x + dx * 0.25, y + dy * 0.25], [x + dx, y + dy]);
  return { columns, rows, scale, upright, level, follow, followSeam, followPast };
};

/**
 * Looks for the back wall as the outline with the most change of colour along its four sides and
 * along the seams that leave its corners. Null when no outline is clear enough. What is inside the
 * boxes does not count. `foot`: height at which the wall probably ends. `eye`: from where the photo was
 * taken, if it is known.
 */
export const findWall = (
  image: ImageData,
  boxes: Box[] = [],
  foot?: number,
  eye?: Eye | null,
): Quad | null => {
  const { columns, rows, scale, upright, level, follow, followSeam, followPast } = readEdges(image, boxes);
  const toQuad = ([left, right, topLeft, topRight, bottomRight, bottomLeft]: Outline): Quad => [
    [left, topLeft],
    [right, topRight],
    [right, bottomRight],
    [left, bottomLeft],
  ];
  // Phones are held almost level, which leaves the horizon in the middle.
  const horizon = eye ? eye.horizon * scale : rows / 2;
  const [lowest, highest] = eye
    ? (CEILINGS.map((ceiling) => ceiling / eye.height) as [number, number])
    : USUAL_RISE;
  const score = (outline: Outline) => {
    const [left, right, topLeft, topRight, bottomRight, bottomLeft, farX, farY] = outline;
    const isUsual =
      left >= 0 &&
      right < columns &&
      right - left > columns * 0.5 &&
      Math.min(bottomLeft - topLeft, bottomRight - topRight) > rows * 0.3 &&
      Math.min(topLeft, topRight) >= 0 &&
      Math.max(bottomLeft, bottomRight) < rows &&
      Math.abs(topLeft - topRight) < rows * 0.15 &&
      Math.abs(bottomLeft - bottomRight) < rows * 0.15 &&
      Math.abs(farX / columns - 0.5) < 0.3 &&
      Math.abs(farY / rows - 0.5) < 0.2;
    const end = (bottomLeft + bottomRight) / 2;
    const rise = (end - (topLeft + topRight) / 2) / (end - horizon);
    if (!isUsual || rise < lowest || rise > highest) return -1;
    const [a, b, c, d] = toQuad(outline);
    const sides = follow(level, a, b) + follow(upright, b, c) + follow(level, c, d) + follow(upright, d, a);
    const seams = [a, b, c, d].reduce((sum, corner) => sum + followSeam(corner, [farX, farY]), 0);
    const reach = columns * OVERRUN;
    const past = [a, b, c, d].reduce(
      (sum, corner, i) =>
        sum +
        followPast(level, corner, i % 3 === 0 ? -reach : reach, 0) +
        followPast(upright, corner, 0, i < 2 ? -reach : reach),
      0,
    );
    const miss =
      foot === undefined ? 0 : Math.abs(bottomLeft - foot * scale) + Math.abs(bottomRight - foot * scale);
    // Seen from one side, the top and the bottom lean by the same amount in opposite directions.
    const twist = Math.abs(topRight - topLeft + bottomRight - bottomLeft);
    return (
      (sides + seams * SEAM_WEIGHT) / (4 + 4 * SEAM_WEIGHT) -
      (past / 8) * OVERRUN_WEIGHT -
      (miss * 0.75 + twist) / rows
    );
  };

  let best: Outline | null = null;
  let record = 0;
  const improve = (start: Outline) => {
    let outline = start;
    let value = score(outline);
    const tryOut = (moves: number[]) => {
      const next = outline.map((side, i) => side + moves[i]!) as Outline;
      const result = score(next);
      if (result <= value) return false;
      [outline, value] = [next, result];
      return true;
    };
    for (let step = 8; step >= 1; step = step >> 1) {
      let isBetter = true;
      while (isBetter) {
        isBetter = false;
        for (const sign of [-step, step])
          for (const moves of [
            [1, 0, 0, 0, 0, 0, 0, 0],
            [0, 1, 0, 0, 0, 0, 0, 0],
            [0, 0, 1, 1, 0, 0, 0, 0],
            [0, 0, 0, 0, 1, 1, 0, 0],
            [0, 0, 1, 0, 0, 0, 0, 0],
            [0, 0, 0, 1, 0, 0, 0, 0],
            [0, 0, 0, 0, 1, 0, 0, 0],
            [0, 0, 0, 0, 0, 1, 0, 0],
            [0, 0, 0, 0, 0, 0, 1, 0],
            [0, 0, 0, 0, 0, 0, 0, 1],
          ])
            isBetter = tryOut(moves.map((move) => move * sign)) || isBetter;
      }
    }
    if (value > record) [best, record] = [outline, value];
  };
  for (const left of [0.04, 0.14, 0.26])
    for (const right of [0.74, 0.86, 0.96])
      for (const top of [0.06, 0.16, 0.28])
        for (const bottom of [0.64, 0.76, 0.88])
          improve(
            [
              left * columns,
              right * columns,
              top * rows,
              top * rows,
              bottom * rows,
              bottom * rows,
              columns / 2,
              rows / 2,
            ].map(Math.round) as Outline,
          );
  if (!best || record < ENOUGH) return null;
  return toQuad(best).map(([x, y]) => [(x + 0.5) / scale, (y + 0.5) / scale] as Point) as unknown as Quad;
};

/** Where two walls meet: x, top and bottom of the edge, angle in degrees and height of the horizon. */
type Edge = [x: number, top: number, bottom: number, turn: number, horizon: number];
/** Turned any less, one of the walls is seen from the front. */
const TURNS = [22, 68] as const;
/** What is lost for each photo width away from the middle. */
const CENTRED = 0.3;

/**
 * Looks for the corner between two walls in a photo that shows neither of them from the front. The angle
 * of the camera decides at once how the four seams that leave the corner run. Returns the wall that is seen
 * best, up to the edge of the photo.
 */
export const findCorner = (image: ImageData, boxes: Box[] = [], eye?: Eye | null): Quad | null => {
  const { columns, rows, scale, upright, follow, followSeam, followPast } = readEdges(image, boxes);
  const focal = Math.max(columns, rows) * FOCAL;
  const middle = eye ? eye.horizon * scale : rows / 2;
  /** Points of the horizon towards which the right and the left wall run away. */
  const runTo = (turn: number) => {
    const slope = Math.tan((turn * Math.PI) / 180);
    return [columns / 2 - focal * slope, columns / 2 + focal / slope] as const;
  };
  const score = ([x, top, bottom, turn, horizon]: Edge) => {
    const rise = (bottom - top) / (bottom - horizon);
    const isUsual =
      turn >= TURNS[0] &&
      turn <= TURNS[1] &&
      Math.abs(x / columns - 0.5) < 0.38 &&
      top > rows * -0.1 &&
      bottom < rows * 1.05 &&
      bottom - top > rows * 0.3 &&
      Math.abs(horizon - middle) < rows * 0.15 &&
      rise > USUAL_RISE[0] &&
      rise < USUAL_RISE[1];
    if (!isUsual) return -1;
    const [right, left] = runTo(turn);
    if (right > x - 5 || left < x + 5) return -1;
    const [high, low] = [Math.max(2, top), Math.min(rows - 3, bottom)];
    const seams = [top, bottom].flatMap((y) =>
      [right, left].map((farX) => followSeam([x, y], [farX, horizon])),
    );
    const past =
      followPast(upright, [x, top], 0, -rows * OVERRUN) + followPast(upright, [x, bottom], 0, rows * OVERRUN);
    return (
      (follow(upright, [x, high], [x, low]) + seams.reduce((sum, seam) => sum + seam, 0)) / 5 -
      past * 0.05 -
      (Math.abs(horizon - middle) / rows) * 0.4 -
      // Whoever takes a photo of a corner aims at it.
      Math.abs(x / columns - 0.5) * CENTRED
    );
  };

  const starts: { edge: Edge; value: number }[] = [];
  for (let x = 0.15; x < 0.86; x += 0.035)
    for (let turn = 26; turn <= 66; turn += 8)
      for (const lift of [-0.08, 0, 0.08])
        for (let top = -0.02; top < 0.45; top += 0.05)
          for (let bottom = 0.55; bottom < 1; bottom += 0.05) {
            const edge: Edge = [x * columns, top * rows, bottom * rows, turn, middle + lift * rows];
            starts.push({ edge, value: score(edge) });
          }
  let best = { edge: starts[0]!.edge, value: -1 };
  for (const start of starts.sort((a, b) => b.value - a.value).slice(0, 40)) {
    let { edge, value } = start;
    for (const step of [4, 2, 1, 0.5]) {
      let isBetter = true;
      while (isBetter) {
        isBetter = false;
        for (const [i, side] of edge.entries())
          for (const move of [-step, step]) {
            const next = edge.with(i, side + move) as Edge;
            const result = score(next);
            if (result > value) [edge, value, isBetter] = [next, result, true];
          }
      }
    }
    if (value > best.value) best = { edge, value };
  }
  if (best.value < ENOUGH_CORNER) return null;

  const [x, top, bottom, turn, horizon] = best.edge;
  const [right, left] = runTo(turn);
  const angle = (turn * Math.PI) / 180;
  const isRight = (columns - x) * Math.sin(angle) > x * Math.cos(angle);
  const farX = isRight ? right : left;
  // Up to the edge of the photo, or less if the seams leave it before.
  const growth = Math.min(
    ((isRight ? columns - 1 : 0) - farX) / (x - farX),
    (horizon + rows * 0.08) / Math.max(1, horizon - top),
    (rows * 1.08 - horizon) / (bottom - horizon),
  );
  const at = (y: number): Point => [farX + (x - farX) * growth, horizon + (y - horizon) * growth];
  const quad: Quad = isRight
    ? [[x, top], at(top), at(bottom), [x, bottom]]
    : [at(top), [x, top], [x, bottom], at(bottom)];
  const full = quad.map(([a, b]) => [(a + 0.5) / scale, (b + 0.5) / scale] as Point) as unknown as Quad;
  return levelQuad(full, image, horizon / scale);
};
