import { CanvasTexture, Color, RepeatWrapping, SRGBColorSpace } from "three";
import type { Texture } from "three";
import { createCells, createClouds, createNoise, createRandom, hash, smooth } from "./noise";
import type { Field } from "./noise";

export const paint = (width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
};

const grey = (light: number) => {
  const value = Math.round(255 * light);
  return `rgb(${value} ${value} ${value})`;
};

type Draw = (context: CanvasRenderingContext2D, size: number, random: () => number) => void;

/** `warmth`: how much redder the dark parts are, as in wood and leather. */
const perPixel =
  (create: () => Field, warmth = 0): Draw =>
  (context, size) => {
    const tone = create();
    const image = context.createImageData(size, size);
    const pixels = new Uint32Array(image.data.buffer);
    const colors = Uint32Array.from({ length: 256 }, (_, level) => {
      const [red, green, blue] = [1, 1 + warmth, 1 + warmth * 2.2].map((power) =>
        Math.round((level / 255) ** power * 255),
      ) as [number, number, number];
      return (255 << 24) | (blue << 16) | (green << 8) | red;
    });
    for (let y = 0, at = 0; y < size; y++)
      for (let x = 0; x < size; x++, at++) {
        const level = tone(x / size, y / size) * 255;
        pixels[at] = colors[level < 0 ? 0 : level > 255 ? 255 : level | 0]!;
      }
    context.putImageData(image, 0, 0);
  };

/** Plain weave: threads of uneven thickness that pass over and under each other. */
const drawThreads: Draw = (context, size, random) => {
  const THREADS = 64;
  const thread = size / THREADS;
  const [warp, weft] = [0, 1].map(() => Array.from({ length: THREADS }, () => 0.95 + random() * 0.05));
  for (let row = 0; row < THREADS; row++) {
    for (let column = 0; column < THREADS; column++) {
      const [x, y] = [column * thread, row * thread];
      const isAcross = (row + column) % 2 === 0;
      const tone = (isAcross ? weft![row]! : warp![column]!) * (0.95 + random() * 0.05);
      const round = context.createLinearGradient(x, y, isAcross ? x : x + thread, isAcross ? y + thread : y);
      round.addColorStop(0, grey(tone * 0.72));
      round.addColorStop(0.5, grey(tone));
      round.addColorStop(1, grey(tone * 0.72));
      context.fillStyle = round;
      context.fillRect(x, y, thread, thread);
    }
  }
};

/** Fibres along x, with the lines of the rings. `rings`: how many cross the tile. */
const createWood = (rings: number, seed: number): Field => {
  const [sweep, waver] = [createClouds(1, 2, seed, 3), createNoise(3, 14, seed + 5)];
  const [fine, finer] = [createNoise(5, 200, seed + 9), createNoise(12, 256, seed + 11)];
  const [pores, patches] = [createNoise(26, 240, seed + 13), createClouds(2, 5, seed + 21, 2)];
  return (u, v) => {
    const place = v * rings + sweep(u, v) * 3 + waver(u, v) * 0.6;
    const ring = place - Math.floor(place);
    const year = hash(Math.floor(place) % rings, 1, seed);
    // Each ring darkens little by little and ends at once.
    const late = smooth(0.15, 0.9, ring) * (1 - smooth(0.92, 1, ring)) * (0.35 + year * 0.65);
    const pore = smooth(0.74, 0.92, pores(u, v)) * (0.35 + late * 0.65);
    return 1 - late * 0.17 - fine(u, v) * 0.12 - finer(u, v) * 0.08 - pore * 0.13 - patches(u, v) * 0.1;
  };
};

const PLANKS = 8;
/** Boards along x, each one from another part of the tree, with their ends at different places. */
const createPlanks = (gap: number): Field => {
  const woods = Array.from({ length: 5 }, (_, i) => createWood(40, 40 + i * 9));
  return (u, v) => {
    const row = Math.floor(v * PLANKS);
    const across = v * PLANKS - row;
    const joint = hash(row, 5, 31);
    const board = row * 2 + (u > joint ? 1 : 0);
    const edge = Math.min(across, 1 - across) / PLANKS;
    const end = Math.min(Math.abs(u - joint), u, 1 - u);
    const seam = 1 - 0.6 * (1 - smooth(0, gap, Math.min(edge, end)));
    return woods[board % 5]!(u, v) * (0.84 + hash(board, 3, 33) * 0.16) * seam;
  };
};

/** Rows of blocks, each one shifted half a block from the one below. */
const drawBlocks =
  (
    columns: number,
    rows: number,
    joint: number,
    [darkest, lightest]: [number, number],
    grit: number,
    gap = 1 / 128,
  ): Draw =>
  (context, size, random) => {
    context.fillStyle = grey(joint);
    context.fillRect(0, 0, size, size);
    const [width, height] = [size / columns, size / rows];
    const space = size * gap;
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const tone = darkest + random() * (lightest - darkest);
        const x = (column + (row % 2) / 2) * width;
        // The last block of a shifted row goes on at the start.
        for (const left of [x, x - size]) {
          context.fillStyle = grey(tone);
          context.beginPath();
          context.roundRect(
            left + space / 2,
            row * height + space / 2,
            width - space,
            height - space,
            size * 0.006 * grit,
          );
          context.fill();
        }
      }
    if (!grit) return;
    // Rough all over, with some worn parts.
    const image = context.getImageData(0, 0, size, size);
    const [fine, wide] = [createClouds(60, 60, 3, 3), createClouds(7, 7, 8, 3)];
    for (let i = 0; i < size ** 2; i++) {
      const [u, v] = [(i % size) / size, Math.floor(i / size) / size];
      const rough = 1 - grit * (fine(u, v) * 0.2 + wide(u, v) * 0.14);
      for (let channel = 0; channel < 3; channel++) image.data[i * 4 + channel]! *= rough;
    }
    context.putImageData(image, 0, 0);
  };

const createMarble = (): Field => {
  const [drift, shake] = [createClouds(3, 3, 5, 2), createNoise(9, 9, 3)];
  const vein = (turns: number, seed: number, reach: number, width: number): Field => {
    const strength = createClouds(4, 4, seed, 3);
    return (u, v) => {
      const place = u * turns + v * (turns - 1) + (drift(u, v) - 0.5) * reach + shake(u, v) * 0.07;
      return (1 - smooth(0, width, Math.abs(Math.sin(place * 6.2832)))) * smooth(0.38, 0.7, strength(u, v));
    };
  };
  const [thick, thin] = [vein(2, 6, 2, 0.13), vein(3, 11, 2.6, 0.06)];
  return (u, v) => 0.985 - thick(u, v) * 0.4 - thin(u, v) * 0.32 - smooth(0.45, 0.8, drift(u, v)) * 0.12;
};

const drawPile: Draw = perPixel(() => {
  const [tufts, worn] = [createNoise(170, 170, 3), createClouds(5, 5, 9, 3)];
  return (u, v) => 0.66 + tufts(u, v) * 0.26 + worn(u, v) * 0.12;
});

/** Grain of leather: pebbles of every size with fine creases, and some parts more worn than others. */
const drawHide: Draw = perPixel(() => {
  const [pebbles, worn] = [createCells(78, 7), createClouds(3, 3, 12, 3)];
  return (u, v) => {
    const [near, next, id] = pebbles(u, v);
    return 0.64 + smooth(0, 0.24, next - near) * 0.2 + id * 0.04 + (worn(u, v) - 0.3) * 0.2;
  };
}, 0.35);

/** Pile brushed in different directions. */
const drawVelvet: Draw = perPixel(() => {
  const [brushed, tufts] = [createClouds(4, 6, 4), createNoise(180, 180, 6)];
  return (u, v) => 0.7 + brushed(u, v) * 0.34 + (tufts(u, v) - 0.5) * 0.1;
});

/** Loops of curly wool. */
const drawCurls: Draw = perPixel(() => {
  const loops = createCells(34, 3);
  const [shakeX, shakeY, fibres] = [createNoise(48, 48, 2), createNoise(48, 48, 5), createNoise(220, 220, 8)];
  return (u, v) => {
    const [near, next, id] = loops(u + (shakeX(u, v) - 0.5) * 0.03, v + (shakeY(u, v) - 0.5) * 0.03);
    // Each loop turns around its middle.
    const thread = Math.sin(near * 17 + id * 6.28) * 0.5 + 0.5;
    const height = 1 - smooth(0.2, 0.95, near);
    return 0.64 + height * 0.15 + thread * 0.13 + smooth(0, 0.3, next - near) * 0.06 + fibres(u, v) * 0.08;
  };
});

/** Hair that lies in one direction, in locks. */
const drawHair: Draw = (context, size, random) => {
  const flow = createClouds(5, 5, 4, 2);
  context.fillStyle = grey(0.7);
  context.fillRect(0, 0, size, size);
  context.lineCap = "round";
  for (let i = 0; i < 15000; i++) {
    const [x, y] = [random() * size, random() * size];
    const lean = (flow(x / size, y / size) - 0.5) * 2.6;
    const long = size * (0.025 + random() * 0.035);
    const [dx, dy] = [Math.sin(lean) * long, Math.cos(lean) * long];
    context.strokeStyle = grey(0.68 + random() * 0.32);
    context.lineWidth = 0.8 + random() * 1.1;
    for (const left of x > size - long * 2 ? [x, x - size] : x < long * 2 ? [x, x + size] : [x])
      for (const top of y > size - long * 2 ? [y, y - size] : [y]) {
        context.beginPath();
        context.moveTo(left, top);
        context.quadraticCurveTo(left + dx * 0.2, top + dy * 0.6, left + dx, top + dy);
        context.stroke();
      }
  }
};

/** Soft unevenness of a painted wall. */
const drawPlaster: Draw = perPixel(() => createClouds(12, 12, 7, 5));

const drawConcrete: Draw = perPixel(() => {
  const [holes, stains] = [createCells(26, 9), createClouds(3, 3, 14, 6)];
  return (u, v) => {
    const [near, , id] = holes(u, v);
    const hole = id > 0.82 ? 1 - smooth(0.05, 0.11, near) : 0;
    return 0.78 + stains(u, v) * 0.24 - hole * 0.3;
  };
});

/** Two rows of frames with a moulding around, lit from above. */
const drawPanels: Draw = (context, size) => {
  context.fillStyle = grey(0.95);
  context.fillRect(0, 0, size, size);
  const frame = (left: number, top: number, width: number, height: number) => {
    const steps = [0.8, 1, 0.9, 0.62, 1, 0.84];
    steps.forEach((tone, i) => {
      const inset = i * size * 0.006;
      context.lineWidth = size * 0.006;
      context.strokeStyle = grey(tone);
      context.strokeRect(left + inset, top + inset, width - inset * 2, height - inset * 2);
    });
  };
  const side = size * 0.09;
  // The floor is at the bottom of the tile.
  frame(side, size * 0.05, size - side * 2, size * 0.57);
  frame(side, size * 0.7, size - side * 2, size * 0.23);
};

const drawChess: Draw = (context, size, random) => {
  const side = size / 2;
  for (const x of [0, 1])
    for (const y of [0, 1]) {
      context.fillStyle = grey((x + y) % 2 ? 0.2 : 0.96 - random() * 0.03);
      context.fillRect(x * side, y * side, side, side);
      context.strokeStyle = grey(0.55);
      context.lineWidth = 2;
      context.strokeRect(x * side, y * side, side, side);
    }
};

const drawTiles: Draw = (context, size) => {
  context.fillStyle = grey(0.68);
  context.fillRect(0, 0, size, size);
  const side = size / 2;
  for (const x of [0, 1])
    for (const y of [0, 1]) {
      context.fillStyle = grey(0.94 + hash(x, y, 2) * 0.04);
      context.fillRect(x * side + 2, y * side + 2, side - 4, side - 4);
    }
};

/** Polished slabs, each with veins of its own. */
const createSlabs = (): Field => {
  const marble = createMarble();
  return (u, v) => {
    const [x, y] = [(u * 2) % 1, (v * 2) % 1];
    const isTurned = (Math.floor(u * 2) + Math.floor(v * 2)) % 2;
    const edge = Math.min(x, 1 - x, y, 1 - y);
    const tone = isTurned ? marble(1 - y, x) : marble(x, 1 - y);
    return tone * (0.72 + 0.28 * smooth(0, 0.006, edge));
  };
};

/** Without it, white cloth would have no light left to show its threads. */
const HEADROOM = 0.88;
/** What a texture has to be multiplied by for its average to be almost white. */
const measureLift = (canvas: HTMLCanvasElement) => {
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const [sum, pixel] = [new Color(0, 0, 0), new Color()];
  let count = 0;
  // A prime step, so as not to follow the threads.
  for (let i = 0; i < data.length; i += 4 * 61, count++)
    sum.add(pixel.setRGB(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255, SRGBColorSpace));
  return new Color(count / sum.r, count / sum.g, count / sum.b).multiplyScalar(HEADROOM);
};

/** One texture for all the pieces that use it: the graphics card keeps a single copy. */
const shared = (metres: number, draw: Draw, pixels = 512) => {
  let textures: { map: Texture; bumpMap: Texture } | null = null;
  let lift: Color | null = null;
  const get = () => {
    if (textures) return textures;
    const bumpMap = paint(pixels, pixels, (context) => draw(context, pixels, createRandom(7)));
    bumpMap.wrapS = bumpMap.wrapT = RepeatWrapping;
    bumpMap.repeat.setScalar(1 / metres);
    const map = bumpMap.clone();
    map.colorSpace = SRGBColorSpace;
    textures = { map, bumpMap };
    return textures;
  };
  /** Makes up for what the texture darkens, so that the piece has on average the colour that was chosen. */
  const tint = (color: string) => {
    lift ??= measureLift(get().bumpMap.image as HTMLCanvasElement);
    return new Color(color).multiply(lift);
  };
  return Object.assign(get, { metres, tint });
};
export type Surface = ReturnType<typeof shared>;

export const threads = shared(0.3, drawThreads);
export const velvet = shared(0.7, drawVelvet, 384);
export const hide = shared(0.26, drawHide);
export const curls = shared(0.32, drawCurls);
export const hair = shared(0.3, drawHair);
export const grain = shared(
  0.8,
  perPixel(() => createWood(30, 3), 0.5),
);
export const veins = shared(1.1, perPixel(createMarble));
export const pile = shared(0.5, drawPile);
export const plaster = shared(1.6, drawPlaster, 256);

export const planks = shared(
  1.44,
  perPixel(() => createPlanks(0.0022), 0.5),
);
export const tiles = shared(1.2, drawTiles);
export const chess = shared(0.8, drawChess);
export const slabs = shared(1.6, perPixel(createSlabs));
export const concrete = shared(2.4, drawConcrete);

/** Boards from the floor to the ceiling. */
export const boards = shared(
  1.12,
  perPixel(() => {
    const lying = createPlanks(0.004);
    return (u, v) => lying(v, u);
  }, 0.5),
);
export const panels = shared(1.3, drawPanels);
export const stones = shared(1.2, drawBlocks(2, 4, 0.5, [0.84, 1], 1.4));
export const bricks = shared(1, drawBlocks(4, 14, 1, [0.76, 0.96], 1, 1 / 90));
export const metro = shared(0.6, drawBlocks(3, 6, 0.66, [0.93, 1], 0, 1 / 110));
