import type { Detection } from "./suggest";

/** Pixels of the photo, as the network receives it, in each side of a square of the map. */
export const SQUARE = 4;

/** What the network can recognise and is used here, by its position in the output. The rest is ignored. */
const LABELS: Record<number, string> = {
  13: "Bench",
  56: "Chair",
  57: "Couch",
  58: "Plant",
  59: "Bed",
  60: "Table",
  61: "Toilet",
  62: "Television",
  69: "Oven",
  71: "Sink",
  72: "Refrigerator",
  74: "Clock",
  75: "Vase",
  84: "Counter",
  85: "Curtain",
  86: "Door",
  87: "Wood floor",
  92: "Lamp",
  93: "Mirror",
  95: "Pillow",
  104: "Shelf",
  109: "Brick wall",
  110: "Stone wall",
  111: "Tiled wall",
  112: "Wood wall",
  114: "Window",
  115: "Window",
  118: "Ceiling",
  120: "Cabinet",
  121: "Table",
  122: "Floor",
  131: "Wall",
  132: "Carpet",
};
/** From this kind on, everything of the same kind shares a single mask: each separate part is a thing. */
const FIRST_JOINED = 80;
export const isWall = (label: string) => /wall$/i.test(label);
export const isGround = (label: string) => /floor$/i.test(label);
export const isSurface = (label: string) => isWall(label) || isGround(label) || label === "Ceiling";

/** Lowest score, from 0 to 1, for a mask to compete for its place in the photo. */
const LEAST_MASK = 0.35;
/** Squares. Anything smaller is noise at the edges. */
const LEAST_AREA = 14;

export interface Segment extends Detection {
  /** Squares it takes. */
  area: number;
}
/** What each small square of the photo belongs to. */
export interface SceneMap {
  columns: number;
  rows: number;
  /** Position in `segments`, or -1. */
  owner: Int16Array;
  segments: Segment[];
}

/** Groups of neighbouring squares that pass the filter. */
const findParts = (columns: number, rows: number, isPart: (cell: number) => boolean) => {
  const seen = new Uint8Array(columns * rows);
  const parts: number[][] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !isPart(start)) continue;
    const part = [start];
    seen[start] = 1;
    // It grows while it is being read.
    for (const cell of part) {
      const x = cell % columns;
      const around = [cell - columns, cell + columns, x > 0 ? cell - 1 : -1, x < columns - 1 ? cell + 1 : -1];
      for (const next of around) {
        if (next < 0 || next >= seen.length || seen[next] || !isPart(next)) continue;
        seen[next] = 1;
        part.push(next);
      }
    }
    parts.push(part);
  }
  return parts;
};

const boxOf = (cells: number[], columns: number) => {
  const box = { xmin: Infinity, ymin: Infinity, xmax: 0, ymax: 0 };
  for (const cell of cells) {
    const [x, y] = [cell % columns, Math.floor(cell / columns)];
    box.xmin = Math.min(box.xmin, x);
    box.ymin = Math.min(box.ymin, y);
    box.xmax = Math.max(box.xmax, x + 1);
    box.ymax = Math.max(box.ymax, y + 1);
  }
  return box;
};

/**
 * Turns the output of the network into things with their silhouette.
 * `classes`: score of each kind for each mask. `masks`: presence of each mask in each square.
 */
export const readSegments = (
  { classes, masks, count }: { classes: Float32Array; masks: Float32Array; count: number },
  columns: number,
  rows: number,
): SceneMap => {
  const area = columns * rows;
  const kinds = classes.length / count;
  const rivals: { kind: number; score: number; mask: Float32Array }[] = [];
  for (let query = 0; query < count; query++) {
    const scores = classes.subarray(query * kinds, (query + 1) * kinds);
    const best = scores.reduce((top, value, i) => (value > scores[top]! ? i : top), 0);
    // The last kind means that there is nothing.
    if (best === kinds - 1) continue;
    const score = 1 / scores.reduce((sum, value) => sum + Math.exp(value - scores[best]!), 0);
    if (score < LEAST_MASK) continue;
    rivals.push({ kind: best, score, mask: masks.subarray(query * area, (query + 1) * area) });
  }

  const winner = new Int16Array(area).fill(-1);
  for (let cell = 0; cell < area; cell++) {
    let most = 0;
    rivals.forEach(({ score, mask }, i) => {
      const value = mask[cell]! > 0 ? score / (1 + Math.exp(-mask[cell]!)) : 0;
      if (value > most) [most, winner[cell]] = [value, i];
    });
  }

  const owner = new Int16Array(area).fill(-1);
  const segments: Segment[] = [];
  rivals.forEach(({ kind, score }, i) => {
    const label = LABELS[kind];
    if (!label) return;
    let parts = findParts(columns, rows, (cell) => winner[cell] === i).filter(
      ({ length }) => length >= LEAST_AREA,
    );
    const isWhole = kind < FIRST_JOINED || isSurface(label) || label === "Carpet";
    if (isWhole && parts.length) {
      // What is in front splits a thing, but loose crumbs far from it would stretch its box.
      const largest = Math.max(...parts.map(({ length }) => length));
      parts = [parts.filter(({ length }) => isSurface(label) || length > largest * 0.08).flat()];
    }
    for (const cells of parts) {
      for (const cell of cells) owner[cell] = segments.length;
      segments.push({ label, score, box: boxOf(cells, columns), area: cells.length });
    }
  });
  return { columns, rows, owner, segments };
};

/** Change of colour between neighbouring squares, per channel on average, that is an edge and not a shadow. */
const EDGE = 12;
/** Share of the largest plain area from which another one is also wall, and not the background of a picture. */
const PLAIN_SHARE = 0.15;

/**
 * The network has no pictures among its kinds. They are what is left of a wall after painting it
 * from its plain areas up to the first clear edge: shadows and the glow of a lamp have none.
 */
export const findPictures = (
  { columns, rows, owner, segments }: SceneMap,
  /** Three channels for each square. */
  colors: Float32Array,
): SceneMap => {
  const isWallAt = (cell: number) => owner[cell]! >= 0 && isWall(segments[owner[cell]!]!.label);
  const contrast = (a: number, b: number) =>
    [0, 1, 2].reduce((sum, i) => sum + Math.abs(colors[a * 3 + i]! - colors[b * 3 + i]!), 0) / 3;
  const isPlain = (cell: number) =>
    isWallAt(cell) &&
    (cell % columns === columns - 1 || contrast(cell, cell + 1) < EDGE) &&
    (cell >= columns * (rows - 1) || contrast(cell, cell + columns) < EDGE);
  const isPainted = new Uint8Array(columns * rows);
  const plain = findParts(columns, rows, isPlain);
  const largest = Math.max(0, ...plain.map(({ length }) => length));
  for (const part of plain)
    if (part.length > largest * PLAIN_SHARE) for (const cell of part) isPainted[cell] = 1;

  const isLeft = (cell: number) => !isPainted[cell] && (owner[cell] === -1 || isWallAt(cell));
  // Without their outermost squares, the lines along the corners of the room disappear.
  const isCore = (cell: number) => {
    const x = cell % columns;
    return (
      [0, -columns, columns].every(
        (step) => cell + step < 0 || cell + step >= columns * rows || isLeft(cell + step),
      ) &&
      (x === 0 || isLeft(cell - 1)) &&
      (x === columns - 1 || isLeft(cell + 1))
    );
  };
  const pictures = findParts(columns, rows, isCore).flatMap((cells): Segment[] => {
    const core = boxOf(cells, columns);
    const box = {
      xmin: Math.max(0, core.xmin - 1),
      ymin: Math.max(0, core.ymin - 1),
      xmax: Math.min(columns, core.xmax + 1),
      ymax: Math.min(rows, core.ymax + 1),
    };
    const [width, height] = [box.xmax - box.xmin, box.ymax - box.ymin];
    const isSized = width >= 6 && height >= 6 && width < columns * 0.5 && height < rows * 0.6;
    const isFull = cells.length > (core.xmax - core.xmin) * (core.ymax - core.ymin) * 0.6;
    if (!isSized || !isFull || width > height * 4 || height > width * 4) return [];
    let [walls, ring] = [0, 0];
    for (let y = box.ymin - 2; y < box.ymax + 2; y++)
      for (let x = box.xmin - 2; x < box.xmax + 2; x++) {
        const isInside = x >= box.xmin && x < box.xmax && y >= box.ymin && y < box.ymax;
        if (isInside || x < 0 || y < 0 || x >= columns || y >= rows) continue;
        ring++;
        if (isWallAt(y * columns + x)) walls++;
      }
    return walls > ring * 0.8 ? [{ label: "Picture", score: 0.6, box, area: width * height }] : [];
  });

  const taken = owner.slice();
  pictures.forEach(({ box }, i) => {
    for (let y = box.ymin; y < box.ymax; y++)
      taken.fill(segments.length + i, y * columns + box.xmin, y * columns + box.xmax);
  });
  return { columns, rows, owner: taken, segments: [...segments, ...pictures] };
};

/** What there is in a photo, in its own pixels. */
export interface Scene {
  /** Things, without the walls, the floor and the ceiling. */
  detections: Detection[];
  /** Kind of what is seen at a point. */
  labelAt: (x: number, y: number) => string | undefined;
}

export const openScene = (
  { columns, rows, owner, segments }: SceneMap,
  photo: { width: number; height: number },
): Scene => {
  const [wide, tall] = [photo.width / columns, photo.height / rows];
  const ownerAt = (x: number, y: number) => {
    const column = Math.min(columns - 1, Math.max(0, Math.floor(x / wide)));
    return owner[Math.min(rows - 1, Math.max(0, Math.floor(y / tall))) * columns + column]!;
  };
  // A carpet from wall to wall leaves no other floor in sight.
  const isCarpeted = !segments.some(({ label }) => isGround(label));
  const nameOf = (label: string) => (label === "Carpet" && isCarpeted ? "Carpet floor" : label);
  return {
    detections: segments.flatMap(({ label, score, box }, i) =>
      isSurface(nameOf(label))
        ? []
        : [
            {
              label,
              score,
              box: {
                xmin: box.xmin * wide,
                ymin: box.ymin * tall,
                xmax: box.xmax * wide,
                ymax: box.ymax * tall,
              },
              has: (x: number, y: number) => ownerAt(x, y) === i,
            },
          ],
    ),
    labelAt: (x, y) => {
      const segment = segments[ownerAt(x, y)];
      return segment && nameOf(segment.label);
    },
  };
};
