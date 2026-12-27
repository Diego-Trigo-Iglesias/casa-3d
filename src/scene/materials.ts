import {
  CanvasTexture,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { BufferGeometry, MeshStandardMaterialParameters, Texture } from "three";
import type { Covering } from "../design/design";

/** Repeatable numbers: the same grain is drawn on every visit. */
const createRandom = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  return (seed >>> 0) / 2 ** 32;
};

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

/** Plain weave: threads that pass over and under each other, round and lit along their middle. */
const drawThreads: Draw = (context, size, random) => {
  const thread = size / 32;
  for (let row = 0; row < 32; row++) {
    for (let column = 0; column < 32; column++) {
      const [x, y] = [column * thread, row * thread];
      const isAcross = (row + column) % 2 === 0;
      const tone = 0.94 + random() * 0.06;
      const round = context.createLinearGradient(x, y, isAcross ? x : x + thread, isAcross ? y + thread : y);
      round.addColorStop(0, grey(tone * 0.78));
      round.addColorStop(0.5, grey(tone));
      round.addColorStop(1, grey(tone * 0.78));
      context.fillStyle = round;
      context.fillRect(x, y, thread, thread);
      // Fibres along the thread.
      context.fillStyle = "rgb(0 0 0 / 9%)";
      for (let fibre = 0; fibre < 3; fibre++) {
        const offset = Math.floor(random() * thread);
        if (isAcross) context.fillRect(x, y + offset, thread, 1);
        else context.fillRect(x + offset, y, 1, thread);
      }
    }
  }
};

/** Fibres along x. They wrap around, so the joint between repetitions does not show. */
const drawGrain = (
  context: CanvasRenderingContext2D,
  top: number,
  height: number,
  tone: number,
  random: () => number,
) => {
  const { width } = context.canvas;
  context.save();
  context.beginPath();
  context.rect(0, top, width, height);
  context.clip();
  context.fillStyle = grey(tone);
  context.fillRect(0, top, width, height);
  const phase = random() * Math.PI * 2;
  for (let y = top; y < top + height; y += 1 + random() * 3) {
    context.strokeStyle = `rgb(40 20 5 / ${0.03 + random() * 0.11})`;
    context.lineWidth = 0.6 + random() * 1.4;
    context.beginPath();
    for (let x = 0; x <= width; x += width / 16) {
      const wave = Math.sin((x / width) * Math.PI * 2 + phase + y * 0.02) * height * 0.03;
      context.lineTo(x, y + wave);
    }
    context.stroke();
  }
  context.restore();
};

const PLANKS = 8;
const drawPlanks: Draw = (context, size, random) => {
  const height = size / PLANKS;
  for (let row = 0; row < PLANKS; row++) {
    drawGrain(context, row * height, height, 0.84 + random() * 0.14, random);
    context.fillStyle = "rgb(20 10 5 / 55%)";
    context.fillRect(0, row * height, size, 2);
    context.fillRect(random() * size, row * height, 2, height);
  }
};

/** Boards from the floor to the ceiling. */
const drawBoards: Draw = (context, size, random) => {
  const width = size / PLANKS;
  context.translate(0, size);
  context.rotate(-Math.PI / 2);
  for (let board = 0; board < PLANKS; board++) {
    drawGrain(context, board * width, width, 0.8 + random() * 0.18, random);
    context.fillStyle = "rgb(20 10 5 / 60%)";
    context.fillRect(0, board * width, size, 3);
  }
};

/** Rows of blocks, each one shifted half a block from the one below. */
const drawBlocks =
  (columns: number, rows: number, joint: number, [darkest, lightest]: [number, number], grit: number): Draw =>
  (context, size, random) => {
    context.fillStyle = grey(joint);
    context.fillRect(0, 0, size, size);
    const [width, height] = [size / columns, size / rows];
    const gap = size / 128;
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const tone = darkest + random() * (lightest - darkest);
        const x = (column + (row % 2) / 2) * width;
        // The last block of a shifted row goes on at the start.
        for (const left of [x, x - size]) {
          context.fillStyle = grey(tone);
          context.fillRect(left + gap / 2, row * height + gap / 2, width - gap, height - gap);
        }
      }
    for (let i = 0; i < size * grit; i++) {
      context.fillStyle = `rgb(${random() < 0.5 ? "0 0 0" : "255 255 255"} / ${random() * 0.12})`;
      context.fillRect(random() * size, random() * size, 1 + random() * size * 0.03, 1 + random() * 3);
    }
  };

const drawTiles: Draw = (context, size, random) => {
  context.fillStyle = grey(0.68);
  context.fillRect(0, 0, size, size);
  const side = size / 2;
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      context.fillStyle = grey(0.93 + random() * 0.05);
      context.fillRect(x * side + 2, y * side + 2, side - 4, side - 4);
    }
  }
};

const drawPile: Draw = (context, size, random) => {
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      context.fillStyle = grey(0.72 + random() * 0.28);
      context.fillRect(x, y, 2, 2);
    }
  }
};

/** Soft unevenness of a painted wall: coarse noise enlarged, repeated around so that the edges meet. */
const drawPlaster: Draw = (context, size, random) => {
  for (const cells of [12, 48, 160]) {
    const noise = document.createElement("canvas");
    noise.width = noise.height = cells;
    const dots = noise.getContext("2d")!;
    for (let i = 0; i < cells ** 2; i++) {
      dots.fillStyle = grey(random());
      dots.fillRect(i % cells, Math.floor(i / cells), 1, 1);
    }
    context.globalAlpha = cells === 12 ? 1 : 0.4;
    context.imageSmoothingQuality = "high";
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1]) context.drawImage(noise, x * size, y * size, size, size);
  }
};

/** One texture for all the pieces that use it: the graphics card keeps a single copy. */
const shared = (metres: number, draw: Draw) => {
  let textures: { map: Texture; bumpMap: Texture } | null = null;
  return () => {
    if (textures) return textures;
    const bumpMap = paint(512, 512, (context) => draw(context, 512, createRandom(7)));
    bumpMap.wrapS = bumpMap.wrapT = RepeatWrapping;
    bumpMap.repeat.setScalar(1 / metres);
    const map = bumpMap.clone();
    map.colorSpace = SRGBColorSpace;
    textures = { map, bumpMap };
    return textures;
  };
};

const threads = shared(0.16, drawThreads);
const grain = shared(0.8, (context, size, random) => drawGrain(context, 0, size, 0.95, random));
const planks = shared(1.44, drawPlanks);
const tiles = shared(1.2, drawTiles);
const pile = shared(0.5, drawPile);
const plaster = shared(1.6, drawPlaster);

const boards = shared(1.12, drawBoards);
const stones = shared(1.2, drawBlocks(2, 4, 0.45, [0.72, 0.95], 12));
const bricks = shared(1, drawBlocks(4, 14, 0.98, [0.66, 0.86], 4));

/** Finishes of a wall that is not just painted. They take its colour. */
export const wallCoverings: Record<Covering, () => MeshStandardMaterialParameters> = {
  wood: () => ({ ...boards(), roughness: 0.6, bumpScale: 1.5 }),
  stone: () => ({ ...stones(), roughness: 0.9, bumpScale: 3 }),
  brick: () => ({ ...bricks(), roughness: 0.95, bumpScale: 3 }),
};

/** Finishes of the floor that take their colour from the design. */
export const floorFinishes = {
  wood: (color: string): MeshStandardMaterialParameters => ({
    ...planks(),
    color,
    roughness: 0.55,
    bumpScale: 1,
  }),
  tiles: (color: string): MeshStandardMaterialParameters => ({
    ...tiles(),
    color,
    roughness: 0.3,
    bumpScale: 1.5,
  }),
  carpet: (color: string): MeshStandardMaterialParameters => ({
    ...pile(),
    color,
    roughness: 1,
    bumpScale: 4,
  }),
};

export const cloth = (color: string) =>
  new MeshPhysicalMaterial({
    ...threads(),
    color,
    bumpScale: 1.5,
    roughness: 0.95,
    sheen: 0.3,
    sheenRoughness: 0.8,
  });
export const plasterBump = () => plaster().bumpMap;
export const threadBump = () => threads().bumpMap;

export const wood = (color: string) =>
  new MeshStandardMaterial({ ...grain(), color, roughness: 0.5, bumpScale: 0.6 });

export const plain = (color: string, roughness: number, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });

/**
 * Texture coordinates in metres, projected from the side that each triangle faces, so that the
 * grain has its real size on any piece. The grain runs along the longest side.
 */
export const mapInMetres = (source: BufferGeometry) => {
  const geometry = source.index ? source.toNonIndexed() : source;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new Vector3()).toArray();
  const position = geometry.attributes.position!;
  const uv = geometry.attributes.uv!;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    const normal = b.cross(c).toArray().map(Math.abs);
    const facing = normal.indexOf(Math.max(...normal));
    const [first, second] = [0, 1, 2].filter((axis) => axis !== facing) as [number, number];
    const [along, across] = size[first]! >= size[second]! ? [first, second] : [second, first];
    for (let corner = i; corner < i + 3; corner++)
      uv.setXY(corner, position.getComponent(corner, along), position.getComponent(corner, across));
  }
  return geometry;
};
