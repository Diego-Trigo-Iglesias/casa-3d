/** Repeatable numbers: the same grain is drawn on every visit. */
export const createRandom = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  return (seed >>> 0) / 2 ** 32;
};

export const hash = (x: number, y: number, seed: number) => {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 2 ** 32;
};
/** The remainder is slow, and nearly every point is already inside. */
const wrap = (value: number, period: number) =>
  value >= 0 && value < period ? value : ((value % period) + period) % period;
/** Numbers of a grid, worked out once: they are read millions of times. */
const table = (columns: number, rows: number, seed: number) =>
  Float32Array.from({ length: columns * rows }, (_, i) => hash(i % columns, Math.floor(i / columns), seed));

export const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Value from 0 to 1 at each point of a tile, whose sides go from 0 to 1. It repeats with no visible joint. */
export type Field = (u: number, v: number) => number;

export const createNoise = (columns: number, rows: number, seed: number): Field => {
  const values = table(columns, rows, seed);
  return (u, v) => {
    const x = u * columns;
    const y = v * rows;
    const left = Math.floor(x) | 0;
    const top = Math.floor(y) | 0;
    const a = x - left;
    const b = y - top;
    const across = a * a * (3 - 2 * a);
    const down = b * b * (3 - 2 * b);
    const x0 = wrap(left, columns);
    const x1 = x0 + 1 === columns ? 0 : x0 + 1;
    const y0 = wrap(top, rows);
    const upper = y0 * columns;
    const lower = (y0 + 1 === rows ? 0 : y0 + 1) * columns;
    const above = values[upper + x0]! * (1 - across) + values[upper + x1]! * across;
    const below = values[lower + x0]! * (1 - across) + values[lower + x1]! * across;
    return above * (1 - down) + below * down;
  };
};

/** Noise with detail of several sizes, around 0.5. */
export const createClouds = (columns: number, rows: number, seed: number, octaves = 4): Field => {
  const layers = Array.from({ length: octaves }, (_, octave) =>
    createNoise(columns << octave, rows << octave, seed + octave * 17),
  );
  const total = 2 - 2 ** (1 - octaves);
  return (u, v) => {
    let sum = 0;
    let weight = 1;
    for (const layer of layers) {
      sum += layer(u, v) * weight;
      weight /= 2;
    }
    return sum / total;
  };
};

/** Distances to the two nearest points of an uneven grid, in cells: pores, pebbles, curls. */
export const createCells = (count: number, seed: number) => {
  const [across, down, ids] = [0, 1, 2].map((offset) => table(count, count, seed + offset)) as [
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  return (u: number, v: number): [near: number, next: number, id: number] => {
    const x = u * count;
    const y = v * count;
    const column = Math.floor(x) | 0;
    const row = Math.floor(y) | 0;
    let near = 9;
    let next = 9;
    let id = 0;
    for (let j = row - 1; j <= row + 1; j++)
      for (let i = column - 1; i <= column + 1; i++) {
        const at = wrap(j, count) * count + wrap(i, count);
        const a = i + across[at]! - x;
        const b = j + down[at]! - y;
        const distance = Math.sqrt(a * a + b * b);
        if (distance < near) {
          next = near;
          near = distance;
          id = ids[at]!;
        } else if (distance < next) next = distance;
      }
    return [near, next, id];
  };
};
