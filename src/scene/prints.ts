import { Color } from "three";
import type { Print } from "../data/patterns";
import { createClouds, createNoise, createRandom, hash, smooth } from "./noise";
import type { Field } from "./noise";

export type Context = CanvasRenderingContext2D;

/** Between two colours: 0 is the first one. */
export const mix = (from: string, to: string, share: number) =>
  `#${new Color(from).lerp(new Color(to), share).getHexString()}`;

interface Tile {
  /** Side in metres. */
  metres: number;
  /** Draws over the background, from 0 to 1 in both directions. */
  draw: (context: Context, paper: string, ink: string, random: () => number) => void;
}

/** Share of ink of each pixel. */
const perPixel =
  (create: () => Field): Tile["draw"] =>
  (context, paper, ink) => {
    const share = create();
    const { width, height } = context.canvas;
    const image = context.createImageData(width, height);
    const [from, to] = [paper, ink].map((color) =>
      [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)),
    );
    for (let y = 0, at = 0; y < height; y++)
      for (let x = 0; x < width; x++, at += 4) {
        const t = Math.min(1, Math.max(0, share(x / width, y / height)));
        for (let channel = 0; channel < 3; channel++)
          image.data[at + channel] = from![channel]! * (1 - t) + to![channel]! * t;
        image.data[at + 3] = 255;
      }
    context.putImageData(image, 0, 0);
  };

/** Draws the same around, so that what goes out on one side comes in on the other one. */
const around = (context: Context, x: number, y: number, draw: () => void) => {
  for (const left of [-1, 0, 1])
    for (const top of [-1, 0, 1]) {
      context.save();
      context.translate(x + left, y + top);
      draw();
      context.restore();
    }
};

/** Points of an uneven grid, never too close to each other. */
const scatter = (
  count: number,
  random: () => number,
  draw: (x: number, y: number, index: number) => void,
) => {
  for (let i = 0; i < count ** 2; i++) {
    const [column, row] = [i % count, Math.floor(i / count)];
    const x = (column + (row % 2) * 0.5 + 0.25 + random() * 0.35) / count;
    draw(x, (row + 0.3 + random() * 0.35) / count, i);
  }
};

export const polygon = (context: Context, points: (readonly [x: number, y: number])[]) => {
  context.beginPath();
  for (const [x, y] of points) context.lineTo(x, y);
  context.closePath();
  context.fill();
};
export const circle = (context: Context, x: number, y: number, radius: number) => {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
};

/** From the origin upwards. */
const petal = (context: Context, length: number, width: number) => {
  context.beginPath();
  context.moveTo(0, 0);
  context.bezierCurveTo(-width, -length * 0.35, -width * 0.8, -length, 0, -length);
  context.bezierCurveTo(width * 0.8, -length, width, -length * 0.35, 0, 0);
  context.fill();
};

/** Leaf split in fingers along its rib, from the origin upwards. */
export const frond = (context: Context, length: number, fingers = 7) => {
  context.lineWidth = length * 0.025;
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(0, -length);
  context.stroke();
  for (let i = 0; i < fingers; i++) {
    const along = 0.12 + (i / fingers) * 0.86;
    const reach = length * 0.42 * Math.sin(Math.PI * (0.18 + along * 0.74));
    for (const side of [-1, 1]) {
      context.save();
      context.translate(0, -length * along);
      context.rotate(side * (1.15 - along * 0.55));
      petal(context, reach, reach * 0.17);
      context.restore();
    }
  }
};

const star = (context: Context, radius: number) =>
  polygon(
    context,
    Array.from({ length: 10 }, (_, i) => {
      const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const reach = i % 2 ? radius * 0.45 : radius;
      return [Math.cos(angle) * reach, Math.sin(angle) * reach] as const;
    }),
  );

/** Uneven round shape. */
const blot = (context: Context, radius: number, random: () => number) => {
  const points = Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 9) * Math.PI * 2;
    const reach = radius * (0.78 + random() * 0.4);
    return [Math.cos(angle) * reach, Math.sin(angle) * reach] as const;
  });
  context.beginPath();
  points.forEach(([x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length]!;
    if (i === 0) context.moveTo((points.at(-1)![0] + x) / 2, (points.at(-1)![1] + y) / 2);
    context.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  });
  context.closePath();
};

/** Dark and light bands that fork, thinner at their ends. */
const createZebra = (): Field => {
  const [drift, shake, width] = [createClouds(2, 2, 17, 2), createNoise(5, 6, 4), createNoise(3, 6, 23)];
  return (u, v) => {
    const turns = v * 8 + (drift(u, v) - 0.5) * 3.4 + (shake(u, v) - 0.5) * 0.7;
    const wave = Math.sin(turns * Math.PI * 2);
    return smooth(-0.12, 0.12, wave + (width(u, v) - 0.5) * 1.3);
  };
};
/** Few large spots with uneven edges. */
export const createCow = (): Field => {
  const [spots, edge] = [createClouds(3, 3, 6, 4), createNoise(60, 60, 2)];
  return (u, v) => smooth(0.56, 0.575, spots(u, v) + (edge(u, v) - 0.5) * 0.025);
};

export const TILES: Record<Print, Tile> = {
  stripes: {
    metres: 0.24,
    draw: (context, _paper, ink) => {
      context.fillStyle = ink;
      for (const x of [0.12, 0.62]) context.fillRect(x, 0, 0.24, 1);
      context.fillRect(0.45, 0, 0.03, 1);
      context.fillRect(0.95, 0, 0.03, 1);
    },
  },
  gingham: {
    metres: 0.12,
    draw: (context, _paper, ink) => {
      context.fillStyle = ink;
      context.globalAlpha = 0.5;
      for (const at of [0, 0.5]) {
        context.fillRect(at, 0, 0.25, 1);
        context.fillRect(0, at, 1, 0.25);
      }
    },
  },
  tartan: {
    metres: 0.28,
    draw: (context, paper, ink) => {
      const band = (at: number, width: number, color: string, alpha: number) => {
        context.fillStyle = color;
        context.globalAlpha = alpha;
        context.fillRect(at, 0, width, 1);
        context.fillRect(0, at, 1, width);
      };
      band(0.08, 0.34, ink, 0.55);
      band(0.58, 0.05, ink, 0.55);
      band(0.84, 0.05, ink, 0.55);
      band(0.235, 0.022, "#e9d9a6", 0.8);
      band(0.725, 0.022, mix(paper, "#ffffff", 0.8), 0.75);
      // Threads that cross at a slant.
      context.globalAlpha = 0.14;
      context.strokeStyle = "#000";
      context.lineWidth = 0.006;
      context.beginPath();
      for (let x = -1; x < 1; x += 1 / 32) {
        context.moveTo(x, 0);
        context.lineTo(x + 1, 1);
      }
      context.stroke();
    },
  },
  checks: {
    metres: 0.5,
    draw: (context, _paper, ink) => {
      context.fillStyle = ink;
      context.fillRect(0, 0, 0.5, 0.5);
      context.fillRect(0.5, 0.5, 0.5, 0.5);
    },
  },
  diamonds: {
    metres: 0.4,
    draw: (context, _paper, ink) => {
      context.strokeStyle = ink;
      context.lineWidth = 0.06;
      context.beginPath();
      for (const x of [-1, 0, 1]) {
        context.moveTo(x - 0.1, -0.1);
        context.lineTo(x + 1.1, 1.1);
        context.moveTo(x + 1.1, -0.1);
        context.lineTo(x - 0.1, 1.1);
      }
      context.stroke();
    },
  },
  houndstooth: {
    metres: 0.1,
    draw: (context, _paper, ink) => {
      context.fillStyle = ink;
      const check = [
        [0, 0.5],
        [0, 0.25],
        [0.25, 0.5],
        [0.5, 0.5],
        [0.5, 0.25],
        [0.25, 0],
        [0.5, 0],
        [0.75, 0.25],
        [0.75, 0.5],
        [1, 0.5],
        [0.75, 0.75],
        [1, 1],
        [0.75, 1],
        [0.5, 0.75],
        [0.5, 1],
        [0.25, 0.75],
        [0, 0.75],
        [0.25, 0.75],
        [0.25, 0.5],
      ] as const;
      around(context, 0, 0, () => polygon(context, [...check]));
    },
  },
  herringbone: {
    metres: 0.16,
    draw: (context, _paper, ink) => {
      context.strokeStyle = ink;
      context.lineWidth = 0.055;
      context.beginPath();
      for (let y = -0.5; y < 1.5; y += 0.125)
        for (const x of [0, 0.5]) {
          context.moveTo(x, y);
          context.lineTo(x + 0.25, y + 0.25);
          context.lineTo(x + 0.5, y);
        }
      context.stroke();
    },
  },
  triangles: {
    metres: 0.54,
    draw: (context, paper, ink) => {
      const COUNT = 6;
      const side = 1 / COUNT;
      for (let row = 0; row < COUNT; row++)
        for (let column = 0; column < COUNT; column++)
          for (const half of [0, 1]) {
            const [x, y] = [column * side, row * side];
            context.fillStyle = mix(
              paper,
              ink,
              [0, 0.18, 0.5, 1][Math.floor(hash(column * 2 + half, row, 5) * 4)]!,
            );
            const [a, b] = [x + side, y + side];
            polygon(
              context,
              half
                ? [
                    [x, y],
                    [a, y],
                    [x, b],
                  ]
                : [
                    [a, y],
                    [a, b],
                    [x, b],
                  ],
            );
          }
    },
  },
  scallops: {
    metres: 0.24,
    draw: (context, paper, ink) => {
      const radius = 0.25;
      // From the bottom up, each row over the one behind.
      for (let row = 5; row >= -1; row--)
        for (let column = -1; column <= 2; column++) {
          const [x, y] = [(column + (row & 1 ? 0.5 : 0)) * 0.5 + 0.25, row * 0.25];
          [1, 0.8, 0.6, 0.4, 0.2].forEach((share, i) => {
            context.fillStyle = i % 2 ? paper : ink;
            circle(context, x, y, radius * share);
          });
        }
    },
  },
  dots: {
    metres: 0.12,
    draw: (context, _paper, ink) => {
      context.fillStyle = ink;
      circle(context, 0.25, 0.25, 0.13);
      circle(context, 0.75, 0.75, 0.13);
    },
  },
  stars: {
    metres: 0.42,
    draw: (context, _paper, ink, random) =>
      scatter(4, random, (x, y) => {
        const [size, turn] = [0.05 + random() * 0.05, random()];
        context.fillStyle = ink;
        around(context, x, y, () => {
          context.rotate(turn);
          star(context, size);
        });
      }),
  },
  flowers: {
    metres: 0.5,
    draw: (context, paper, ink, random) => {
      const green = mix("#5f7d55", paper, 0.15);
      scatter(4, random, (x, y, i) => {
        const [size, turn, petals] = [0.075 + random() * 0.045, random() * 6, 5 + (i % 2)];
        const color = mix(ink, paper, [0, 0.3, 0.55][i % 3]!);
        around(context, x, y, () => {
          context.rotate(turn);
          context.fillStyle = context.strokeStyle = green;
          for (const side of [-0.5, 0.6]) {
            context.save();
            context.rotate(side + Math.PI);
            petal(context, size * 1.9, size * 0.42);
            context.restore();
          }
          for (let p = 0; p < petals; p++) {
            context.save();
            context.rotate((p / petals) * Math.PI * 2);
            context.fillStyle = mix(color, "#000000", p % 2 ? 0.05 : 0);
            petal(context, size, size * 0.5);
            context.restore();
          }
          context.fillStyle = "#e5b84b";
          circle(context, 0, 0, size * 0.2);
        });
      });
    },
  },
  leaves: {
    metres: 0.8,
    draw: (context, paper, ink, random) => {
      for (const [layer, count] of [4, 4].entries())
        scatter(count, random, (x, y) => {
          const [size, turn] = [0.2 + random() * 0.12, random() * Math.PI * 2];
          const color = mix(ink, paper, layer ? random() * 0.2 : 0.5 + random() * 0.2);
          around(context, x, y, () => {
            context.fillStyle = context.strokeStyle = color;
            context.rotate(turn);
            context.translate(0, size / 2);
            frond(context, size);
          });
        });
    },
  },
  zebra: { metres: 0.62, draw: perPixel(createZebra) },
  leopard: {
    metres: 0.36,
    draw: (context, paper, ink, random) => {
      const COUNT = 8;
      const middle = mix(paper, ink, 0.38);
      for (let i = 0; i < COUNT ** 2; i++) {
        const [column, row] = [i % COUNT, Math.floor(i / COUNT)];
        const x = (column + (row % 2) * 0.5 + random() * 0.3) / COUNT;
        const y = (row + random() * 0.25) / COUNT;
        const [radius, seed, turn] = [0.034 + random() * 0.016, random() * 1e9, random() * 6];
        around(context, x, y, () => {
          context.rotate(turn);
          context.scale(1.15, 0.9);
          blot(context, radius, createRandom(seed));
          context.fillStyle = middle;
          context.fill();
          // The ring is open in two or three places.
          context.strokeStyle = ink;
          context.lineWidth = radius * 0.55;
          context.lineCap = "round";
          const gap = radius * 1.1;
          context.setLineDash([gap * 1.5, gap * 0.95, gap * 1.1, gap * 0.8]);
          context.stroke();
        });
      }
    },
  },
  cow: { metres: 1.1, draw: perPixel(createCow) },
};

/** Tile of cloth or paper, with its pixels measured from 0 to 1. */
export const drawTile = (print: Print, paper: string, ink: string, pixels: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = pixels;
  const context = canvas.getContext("2d")!;
  context.fillStyle = paper;
  context.fillRect(0, 0, pixels, pixels);
  context.save();
  context.scale(pixels, pixels);
  TILES[print].draw(context, paper, ink, createRandom(11));
  context.restore();
  return canvas;
};
