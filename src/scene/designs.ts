import type { Art, RugDesign } from "../data/patterns";
import { createClouds, createNoise, createRandom, smooth } from "./noise";
import type { Field } from "./noise";
import { circle, createCow, frond, mix, polygon } from "./prints";
import type { Context } from "./prints";

/** Draws in metres, from the top left corner. */
type Design = (context: Context, width: number, depth: number, paper: string, ink: string) => void;

const ROAD = 0.2;

/** Town seen from above, with roads as wide as toy cars need. */
const roads: Design = (context, width, depth, grass, asphalt) => {
  const random = createRandom(5);
  const columns = Math.max(1, Math.round((width - ROAD) / 0.62));
  const rows = Math.max(1, Math.round((depth - ROAD) / 0.62));
  const [wide, deep] = [(width - ROAD) / columns, (depth - ROAD) / rows];
  const edge = ROAD / 2;

  context.fillStyle = mix(grass, "#ffffff", 0.12);
  for (let i = 0; i < width * depth * 60; i++)
    circle(context, random() * width, random() * depth, 0.006 + random() * 0.01);

  const box = (x: number, y: number, w: number, h: number, radius: number, color: string) => {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, w, h, radius);
    context.fill();
  };
  const tree = (x: number, y: number, size: number) => {
    context.fillStyle = mix(grass, "#123d1c", 0.55);
    circle(context, x + size * 0.12, y + size * 0.14, size);
    context.fillStyle = mix(grass, "#1f6b33", 0.6);
    circle(context, x, y, size);
    context.fillStyle = mix(grass, "#3f9a50", 0.6);
    circle(context, x - size * 0.25, y - size * 0.25, size * 0.5);
  };
  const house = (x: number, y: number, w: number, h: number, roof: string) => {
    box(x + 0.008, y + 0.01, w, h, 0.008, "rgb(0 0 0 / 22%)");
    box(x, y, w, h, 0.008, roof);
    context.fillStyle = "rgb(0 0 0 / 14%)";
    context.fillRect(x, y + h / 2, w, h / 2);
    context.fillStyle = "rgb(255 255 255 / 45%)";
    context.fillRect(x, y + h / 2 - 0.004, w, 0.008);
    box(x + w * 0.68, y + h * 0.16, w * 0.14, h * 0.18, 0.004, "#5b4636");
  };
  const sign = (x: number, y: number, size: number, text: string, color: string) => {
    box(x, y, size, size, 0.012, "#fbf8f1");
    context.fillStyle = color;
    context.font = `800 ${size * 0.8}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, x + size / 2, y + size * 0.54);
  };

  const blocks: ((x: number, y: number, w: number, h: number) => void)[] = [
    // Houses with their gardens.
    (x, y, w, h) => {
      house(x + w * 0.08, y + h * 0.1, w * 0.36, h * 0.32, "#d9614c");
      house(x + w * 0.56, y + h * 0.12, w * 0.34, h * 0.3, "#e7a03c");
      house(x + w * 0.1, y + h * 0.58, w * 0.34, h * 0.32, "#4f86c0");
      tree(x + w * 0.66, y + h * 0.74, w * 0.09);
      tree(x + w * 0.86, y + h * 0.66, w * 0.07);
    },
    // Park with a pond.
    (x, y, w, h) => {
      context.fillStyle = "#ead9b0";
      context.beginPath();
      context.ellipse(x + w * 0.52, y + h * 0.54, w * 0.35, h * 0.3, 0.3, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#58b0d8";
      context.beginPath();
      context.ellipse(x + w * 0.52, y + h * 0.54, w * 0.29, h * 0.24, 0.3, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#fff";
      circle(context, x + w * 0.45, y + h * 0.5, 0.012);
      circle(context, x + w * 0.6, y + h * 0.6, 0.012);
      for (const [a, b] of [
        [0.1, 0.12],
        [0.9, 0.14],
        [0.1, 0.88],
        [0.9, 0.86],
        [0.32, 0.1],
      ] as const)
        tree(x + w * a, y + h * b, w * 0.08);
    },
    // Hospital and car park.
    (x, y, w, h) => {
      box(x + 0.01, y + h * 0.08 + 0.012, w * 0.96, h * 0.42, 0.01, "rgb(0 0 0 / 22%)");
      box(x + w * 0.04, y + h * 0.08, w * 0.92, h * 0.42, 0.01, "#e8e4da");
      sign(x + w * 0.5 - h * 0.14, y + h * 0.15, h * 0.28, "H", "#d8433b");
      box(x + w * 0.04, y + h * 0.6, w * 0.92, h * 0.34, 0.01, mix(asphalt, "#ffffff", 0.15));
      context.fillStyle = "#fff";
      for (let i = 0; i <= 5; i++) context.fillRect(x + w * (0.07 + i * 0.17), y + h * 0.63, 0.006, h * 0.28);
      ["#d8433b", "#f2b632", "#3f7fc4"].forEach((color, i) => {
        const left = x + w * (0.105 + i * 0.34);
        box(left, y + h * 0.67, w * 0.1, h * 0.2, 0.012, color);
        box(left + w * 0.012, y + h * 0.71, w * 0.076, h * 0.045, 0.004, "#20303c");
      });
    },
    // Football pitch.
    (x, y, w, h) => {
      box(x + w * 0.05, y + h * 0.12, w * 0.9, h * 0.76, 0.01, mix(grass, "#2c8a43", 0.65));
      context.strokeStyle = "#fff";
      context.lineWidth = 0.008;
      context.strokeRect(x + w * 0.1, y + h * 0.18, w * 0.8, h * 0.64);
      context.strokeRect(x + w * 0.1, y + h * 0.36, w * 0.12, h * 0.28);
      context.strokeRect(x + w * 0.78, y + h * 0.36, w * 0.12, h * 0.28);
      context.beginPath();
      context.moveTo(x + w / 2, y + h * 0.18);
      context.lineTo(x + w / 2, y + h * 0.82);
      context.stroke();
      context.beginPath();
      context.arc(x + w / 2, y + h / 2, h * 0.13, 0, Math.PI * 2);
      context.stroke();
    },
    // School with its playground.
    (x, y, w, h) => {
      house(x + w * 0.06, y + h * 0.08, w * 0.88, h * 0.34, "#b5533f");
      sign(x + w * 0.5 - h * 0.08, y + h * 0.17, h * 0.16, "A", "#2f6fb0");
      box(x + w * 0.06, y + h * 0.54, w * 0.88, h * 0.4, 0.02, "#e6cf9a");
      ["#e0564b", "#4b8fd0", "#f0b93a"].forEach((color, i) => {
        context.fillStyle = color;
        circle(context, x + w * (0.22 + i * 0.28), y + h * 0.74, h * 0.09);
        context.fillStyle = "#fbf8f1";
        circle(context, x + w * (0.22 + i * 0.28), y + h * 0.74, h * 0.045);
      });
    },
  ];
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const [x, y] = [ROAD + column * wide, ROAD + row * deep];
      const [w, h] = [wide - ROAD, deep - ROAD];
      box(x - 0.022, y - 0.022, w + 0.044, h + 0.044, 0.045, "#d8d3c8");
      box(x, y, w, h, 0.03, grass);
      blocks[(column + row * 3) % blocks.length]!(x, y, w, h);
    }

  // Everything that is not a block is road.
  const street = (draw: () => void) => {
    context.save();
    context.beginPath();
    context.rect(0, 0, width, depth);
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++)
        context.roundRect(
          ROAD + column * wide - 0.022,
          ROAD + row * deep - 0.022,
          wide - ROAD + 0.044,
          deep - ROAD + 0.044,
          0.045,
        );
    context.clip("evenodd");
    draw();
    context.restore();
  };
  street(() => {
    context.fillStyle = asphalt;
    context.fillRect(0, 0, width, depth);
  });
  context.strokeStyle = "#fbf8f1";
  context.lineWidth = 0.01;
  context.setLineDash([0.05, 0.045]);
  context.beginPath();
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column < columns; column++) {
      context.moveTo(ROAD + column * wide + 0.07, edge + row * deep);
      context.lineTo((column + 1) * wide - 0.07, edge + row * deep);
    }
  for (let column = 0; column <= columns; column++)
    for (let row = 0; row < rows; row++) {
      context.moveTo(edge + column * wide, ROAD + row * deep + 0.07);
      context.lineTo(edge + column * wide, (row + 1) * deep - 0.07);
    }
  context.stroke();
  context.setLineDash([]);
  // Zebra crossings at the way into each street.
  context.fillStyle = "#fbf8f1";
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column < columns; column++)
      for (let i = 0; i < 5; i++)
        context.fillRect(ROAD + column * wide + 0.012, row * deep + 0.03 + i * 0.03, 0.045, 0.016);
  // A roundabout where the streets in the middle cross.
  if (columns > 1 && rows > 1) {
    const [x, y] = [edge + Math.floor(columns / 2) * wide, edge + Math.floor(rows / 2) * deep];
    context.fillStyle = asphalt;
    circle(context, x, y, ROAD * 0.86);
    context.fillStyle = "#d8d3c8";
    circle(context, x, y, ROAD * 0.36);
    context.fillStyle = grass;
    circle(context, x, y, ROAD * 0.29);
    tree(x, y, ROAD * 0.17);
  }
};

const hopscotch: Design = (context, width, depth, _paper, ink) => {
  // From the bottom up: one, one, two…
  const layout = [1, 1, 2, 1, 2, 1, 1];
  const isTall = depth >= width;
  if (!isTall) {
    context.translate(0, depth);
    context.rotate(-Math.PI / 2);
  }
  const [w, d] = isTall ? [width, depth] : [depth, width];
  const step = Math.min((d * 0.94) / layout.length, w * 0.46);
  const colors = ["#e76f51", "#f4a261", "#e9c46a", "#6a994e", "#4a8fb5", "#8e6bbf"];
  let number = 1;
  let y = (d + step * layout.length) / 2;
  for (const count of layout) {
    y -= step;
    for (let i = 0; i < count; i++) {
      const x = w / 2 + (i - count / 2) * step;
      context.fillStyle = colors[number % colors.length]!;
      context.beginPath();
      context.roundRect(x + step * 0.03, y + step * 0.03, step * 0.94, step * 0.94, step * 0.12);
      context.fill();
      context.strokeStyle = context.fillStyle = ink;
      context.lineWidth = step * 0.04;
      context.stroke();
      context.font = `800 ${step * 0.62}px system-ui, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(String(number++), x + step / 2, y + step * 0.54);
    }
  }
};

/** Same drawing in the four corners. */
const mirrored = (context: Context, width: number, depth: number, draw: () => void) => {
  for (const x of [1, -1])
    for (const y of [1, -1]) {
      context.save();
      context.translate(width / 2, depth / 2);
      context.scale(x, y);
      draw();
      context.restore();
    }
};

const persian: Design = (context, width, depth, paper, ink) => {
  const gold = "#d9b36c";
  const cream = "#efe3cb";
  const unit = Math.min(width, depth) / 18;
  const flower = (x: number, y: number, size: number, color: string) => {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      context.fillStyle = color;
      circle(context, x + Math.cos(angle) * size * 0.62, y + Math.sin(angle) * size * 0.62, size * 0.34);
    }
    context.fillStyle = gold;
    circle(context, x, y, size * 0.36);
  };
  const band = (inset: number, thickness: number, color: string) => {
    context.strokeStyle = color;
    context.lineWidth = thickness;
    const middle = inset + thickness / 2;
    context.strokeRect(middle, middle, width - middle * 2, depth - middle * 2);
  };
  band(0, unit * 0.5, cream);
  band(unit * 0.5, unit * 0.25, ink);
  band(unit * 0.75, unit * 2, ink);
  band(unit * 0.8, unit * 0.12, gold);
  band(unit * 2.6, unit * 0.12, gold);
  band(unit * 2.75, unit * 0.3, cream);
  // Flowers along the border, joined by a stem.
  const line = (from: number, to: number, place: (along: number) => [number, number]) => {
    const count = Math.max(2, Math.round((to - from) / (unit * 1.7)));
    for (let i = 0; i <= count; i++) {
      const [x, y] = place(from + ((to - from) * i) / count);
      flower(x, y, unit * (i % 2 ? 0.42 : 0.62), i % 2 ? cream : paper);
    }
  };
  const middle = unit * 1.75;
  for (const y of [middle, depth - middle]) line(middle, width - middle, (along) => [along, y]);
  for (const x of [middle, width - middle]) line(middle, depth - middle, (along) => [x, along]);

  const [a, b] = [width / 2 - unit * 3.05, depth / 2 - unit * 3.05];
  mirrored(context, width, depth, () => {
    // Corner with its curve towards the field.
    context.fillStyle = ink;
    context.beginPath();
    context.moveTo(a, b);
    context.lineTo(a - unit * 4, b);
    context.bezierCurveTo(
      a - unit * 3.4,
      b - unit * 1.6,
      a - unit * 1.6,
      b - unit * 1.4,
      a - unit * 1.5,
      b - unit * 1.5,
    );
    context.bezierCurveTo(a - unit * 1.4, b - unit * 1.6, a - unit * 1.6, b - unit * 3.4, a, b - unit * 4);
    context.fill();
    context.strokeStyle = gold;
    context.lineWidth = unit * 0.12;
    context.stroke();
    flower(a - unit * 0.95, b - unit * 0.95, unit * 0.6, cream);
    // Sprigs over the field.
    context.fillStyle = context.strokeStyle = gold;
    const random = createRandom(3);
    for (let x = unit * 0.9; x < a - unit * 0.6; x += unit * 1.9)
      for (let y = unit * 0.9; y < b - unit * 0.6; y += unit * 1.9) {
        const isFree = Math.hypot(x / (a * 0.62), y / (b * 0.7)) > 1.05;
        const isInCorner = a - x + (b - y) < unit * 4.4;
        if (isFree && !isInCorner) flower(x, y, unit * (0.3 + random() * 0.16), random() < 0.5 ? cream : ink);
      }
  });
  // Medallion with points at both ends.
  context.save();
  context.translate(width / 2, depth / 2);
  [ink, gold, cream, paper, ink].forEach((color, i) => {
    const share = [1, 0.9, 0.86, 0.66, 0.34][i]!;
    const POINTS = 16;
    context.fillStyle = color;
    context.beginPath();
    for (let step = 0; step <= 160; step++) {
      const angle = (step / 160) * Math.PI * 2;
      const lobe = 1 + 0.07 * Math.cos(angle * POINTS);
      context.lineTo(Math.cos(angle) * a * 0.56 * share * lobe, Math.sin(angle) * b * 0.62 * share * lobe);
    }
    context.fill();
  });
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    flower(Math.cos(angle) * a * 0.42, Math.sin(angle) * b * 0.465, unit * 0.42, i % 2 ? paper : ink);
    flower(Math.cos(angle) * a * 0.27, Math.sin(angle) * b * 0.3, unit * 0.34, cream);
  }
  flower(0, 0, unit * 0.9, cream);
  context.restore();
};

const berber: Design = (context, width, depth, _paper, ink) => {
  const random = createRandom(9);
  const columns = Math.max(2, Math.round(width / 0.55));
  const rows = Math.max(2, Math.round(depth / 0.6));
  const [wide, deep] = [width / columns, depth / rows];
  context.strokeStyle = ink;
  context.lineCap = "round";
  context.lineWidth = 0.022;
  // By hand: each line shakes a little.
  const line = (x: number, y: number, toX: number, toY: number) => {
    context.beginPath();
    for (let i = 0; i <= 9; i++) {
      const shake = () => (i === 0 || i === 9 ? 0 : (random() - 0.5) * 0.022);
      context.lineTo(x + ((toX - x) * i) / 9 + shake(), y + ((toY - y) * i) / 9 + shake());
    }
    context.stroke();
  };
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const [x, y] = [column * wide, row * deep];
      line(x + wide / 2, y, x + wide, y + deep / 2);
      line(x + wide, y + deep / 2, x + wide / 2, y + deep);
      line(x + wide / 2, y + deep, x, y + deep / 2);
      line(x, y + deep / 2, x + wide / 2, y);
      if ((row * 2 + column) % 3 === 0) {
        const [middleX, middleY] = [x + wide / 2, y + deep / 2];
        line(middleX - 0.06, middleY - 0.07, middleX + 0.06, middleY + 0.07);
        line(middleX + 0.06, middleY - 0.07, middleX - 0.06, middleY + 0.07);
      }
    }
};

const border: Design = (context, width, depth, _paper, ink) => {
  context.strokeStyle = ink;
  context.lineWidth = 0.07;
  context.strokeRect(0.12, 0.12, width - 0.24, depth - 0.24);
  context.lineWidth = 0.015;
  context.strokeRect(0.2, 0.2, width - 0.4, depth - 0.4);
};

/** Outline of a hide from the neck, at the top, over a square from -0.5 to 0.5. Only its right side. */
const HIDE: [x: number, y: number][] = [
  [0, -0.47],
  [0.07, -0.5],
  [0.13, -0.4],
  [0.2, -0.33],
  [0.33, -0.42],
  [0.46, -0.46],
  [0.5, -0.4],
  [0.42, -0.28],
  [0.33, -0.15],
  [0.32, 0.02],
  [0.34, 0.15],
  [0.43, 0.27],
  [0.49, 0.4],
  [0.44, 0.47],
  [0.32, 0.41],
  [0.19, 0.36],
  [0.08, 0.41],
  [0.03, 0.5],
  [0, 0.5],
];
export const hideOutline = () => [
  ...HIDE,
  ...HIDE.slice(1, -1)
    .reverse()
    .map(([x, y]) => [-x, y] as const),
];

/** Marks of an animal on its whole skin, the same on both sides of the back. */
const skin =
  (create: () => Field): Design =>
  (context, _width, _depth, paper, ink) => {
    const [mark, hairs] = [create(), createNoise(180, 60, 5)];
    const { width, height } = context.canvas;
    const small = document.createElement("canvas");
    small.width = small.height = 512;
    const pen = small.getContext("2d")!;
    const image = pen.createImageData(512, 512);
    const colors = [paper, ink].map((color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)));
    for (let y = 0, at = 0; y < 512; y++)
      for (let x = 0; x < 512; x++, at += 4) {
        const [u, v] = [x / 511 - 0.5, y / 511];
        const hair = 0.93 + hairs(x / 512, v) * 0.09;
        const share = Math.min(1, Math.max(0, mark(u, v)));
        for (let channel = 0; channel < 3; channel++)
          image.data[at + channel] =
            (colors[0]![channel]! * (1 - share) + colors[1]![channel]! * share) * hair;
        image.data[at + 3] = 255;
      }
    pen.putImageData(image, 0, 0);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(small, 0, 0, width, height);
  };

/** Bands that come out of the back towards the legs. */
const createZebraSkin = (): Field => {
  const [drift, width] = [createClouds(3, 3, 13, 3), createNoise(6, 6, 8)];
  return (side, along) => {
    const out = Math.abs(side);
    const lean = out * (along < 0.5 ? -3.4 : 3.4) * Math.abs(along - 0.5) * 2;
    const wave = Math.sin((along * 13 + lean + (drift(out, along) - 0.5) * 1.9) * Math.PI * 2);
    const spine = 1 - smooth(0.006, 0.014, out);
    return Math.max(spine, smooth(-0.14, 0.14, wave + 0.15 - out * 0.6 + (width(out, along) - 0.5) * 0.8));
  };
};
const createCowSkin = (): Field => {
  const [spots, edge] = [createCow(), createNoise(9, 9, 3)];
  return (side, along) => {
    const isSpine = Math.abs(side) + (edge(side + 0.5, along) - 0.5) * 0.09 < 0.035;
    return isSpine ? 0 : spots(side * 0.95 + 0.62, along * 0.95 + 0.1);
  };
};

export const RUGS: Record<RugDesign, Design> = {
  roads,
  hopscotch,
  persian,
  berber,
  border,
  "zebra-skin": skin(createZebraSkin),
  "cow-skin": skin(createCowSkin),
};

const CREAM = "#f4efe6";
const ridge = (
  context: Context,
  width: number,
  height: number,
  level: number,
  roughness: number,
  seed: number,
) => {
  const line = createClouds(4, 1, seed, roughness > 0.2 ? 4 : 2);
  context.beginPath();
  context.moveTo(0, height);
  for (let i = 0; i <= 80; i++) {
    const lift = (line(i / 80, 0.5) - 0.5) * roughness;
    context.lineTo((width * i) / 80, height * (level - lift));
  }
  context.lineTo(width, height);
  context.fill();
};

/** Pictures. They are drawn over a cream paper, whatever their shape is. */
export const PICTURES: Record<Art, Design> = {
  sun: (context, w, h, paper, ink) => {
    context.fillStyle = paper;
    circle(context, w * 0.58, h * 0.4, Math.min(w, h) * 0.24);
    [0.45, 0.2, 0].forEach((light, i) => {
      context.fillStyle = mix(ink, CREAM, light);
      ridge(context, w, h, 0.66 + i * 0.1, 0.24, 3 + i * 5);
    });
  },
  mountains: (context, w, h, paper, ink) => {
    const sky = context.createLinearGradient(0, 0, 0, h * 0.8);
    sky.addColorStop(0, mix(paper, "#ffffff", 0.15));
    sky.addColorStop(1, mix(paper, "#fff3df", 0.75));
    context.fillStyle = sky;
    context.fillRect(0, 0, w, h);
    context.fillStyle = "#fff6e4";
    circle(context, w * 0.7, h * 0.28, Math.min(w, h) * 0.09);
    [0.72, 0.52, 0.32, 0.12, 0].forEach((light, i) => {
      context.fillStyle = mix(ink, mix(paper, "#ffffff", 0.4), light);
      ridge(context, w, h, 0.5 + i * 0.11, 0.62 - i * 0.09, 20 + i * 7);
    });
  },
  sea: (context, w, h, paper, ink) => {
    const sky = context.createLinearGradient(0, 0, 0, h * 0.45);
    sky.addColorStop(0, mix(paper, "#ffffff", 0.5));
    sky.addColorStop(1, paper);
    context.fillStyle = sky;
    context.fillRect(0, 0, w, h);
    context.fillStyle = "#fbe7bd";
    circle(context, w * 0.36, h * 0.36, Math.min(w, h) * 0.12);
    const random = createRandom(8);
    context.fillStyle = mix(ink, "#ffffff", 0.12);
    context.fillRect(0, h * 0.42, w, h * 0.58);
    // Short strokes, larger the closer they are.
    for (let i = 0; i < 1500; i++) {
      const near = random() ** 1.4;
      const y = h * (0.42 + near * 0.58);
      const x = random() * w;
      const isGlint = Math.abs(x - w * 0.36) < w * (0.05 + near * 0.12) && random() < 0.5;
      const tone = random();
      context.fillStyle = isGlint ? "#fbe7bd" : mix(ink, tone > 0.5 ? "#ffffff" : "#0b2530", tone * 0.45);
      context.globalAlpha = 0.5;
      context.beginPath();
      context.ellipse(x, y, w * (0.01 + near * 0.05), h * (0.002 + near * 0.008), 0, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    context.fillStyle = "#fdfaf2";
    const [x, y, size] = [w * 0.7, h * 0.44, Math.min(w, h) * 0.13];
    polygon(context, [
      [x, y - size * 1.5],
      [x, y - size * 0.25],
      [x + size * 0.7, y - size * 0.25],
    ]);
    polygon(context, [
      [x - size * 0.08, y - size * 1.25],
      [x - size * 0.08, y - size * 0.25],
      [x - size * 0.5, y - size * 0.25],
    ]);
    context.fillStyle = "#5b3b2a";
    polygon(context, [
      [x - size * 0.6, y - size * 0.18],
      [x + size * 0.75, y - size * 0.18],
      [x + size * 0.45, y + size * 0.08],
      [x - size * 0.4, y + size * 0.08],
    ]);
  },
  botanical: (context, w, h, paper, ink) => {
    context.fillStyle = paper;
    context.fillRect(0, 0, w, h);
    const size = Math.min(w, h * 0.75);
    for (const [turn, share, light] of [
      [-0.42, 0.72, 0.35],
      [0.45, 0.68, 0.2],
      [0, 1.05, 0],
    ] as const) {
      context.save();
      context.translate(w / 2, h * 0.9);
      context.rotate(turn);
      context.fillStyle = context.strokeStyle = mix(ink, paper, light);
      frond(context, size * share, 10);
      context.restore();
    }
  },
  shapes: (context, w, h, paper, ink) => {
    const size = Math.min(w, h);
    const [x, y] = [w / 2, h / 2];
    context.fillStyle = mix(paper, CREAM, 0.72);
    circle(context, x + size * 0.12, y - size * 0.16, size * 0.3);
    context.fillStyle = paper;
    context.beginPath();
    context.ellipse(x - size * 0.16, y + size * 0.12, size * 0.21, size * 0.28, 0.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = ink;
    context.beginPath();
    context.arc(x + size * 0.14, y + size * 0.16, size * 0.18, Math.PI, 0);
    context.fill();
    context.fillStyle = "#d9b45f";
    circle(context, x + size * 0.25, y - size * 0.24, size * 0.075);
    context.strokeStyle = ink;
    context.lineWidth = size * 0.012;
    context.beginPath();
    context.moveTo(x - size * 0.36, y - size * 0.3);
    context.bezierCurveTo(
      x - size * 0.05,
      y - size * 0.42,
      x - size * 0.2,
      y + size * 0.05,
      x + size * 0.1,
      y - size * 0.02,
    );
    context.bezierCurveTo(
      x + size * 0.3,
      y - size * 0.08,
      x + size * 0.2,
      y + size * 0.3,
      x + size * 0.36,
      y + size * 0.34,
    );
    context.stroke();
  },
  arches: (context, w, h, paper, ink) => {
    const size = Math.min(w, h);
    context.fillStyle = "#e9c063";
    circle(context, w / 2 + size * 0.2, h / 2 - size * 0.28, size * 0.09);
    [0.36, 0.28, 0.2, 0.12].forEach((radius, i) => {
      context.fillStyle = [ink, CREAM, paper, mix(ink, "#000000", 0.35)][i]!;
      const [x, top] = [w / 2 - size * 0.06, h / 2 + size * 0.02];
      context.beginPath();
      context.arc(x, top, size * radius, Math.PI, 0);
      context.lineTo(x + size * radius, h * 0.88);
      context.lineTo(x - size * radius, h * 0.88);
      context.fill();
    });
  },
  city: (context, w, h, paper, ink) => {
    const sky = context.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, mix(ink, paper, 0.45));
    sky.addColorStop(0.75, paper);
    context.fillStyle = sky;
    context.fillRect(0, 0, w, h);
    const random = createRandom(12);
    for (const [layer, light] of [0.55, 0.28, 0].entries()) {
      const color = mix(ink, paper, light);
      for (let x = -0.02 * w; x < w;) {
        const wide = w * (0.05 + random() * 0.07);
        const tall = h * (0.62 - layer * 0.13) * (0.55 + random() * 0.6);
        context.fillStyle = color;
        context.fillRect(x, h - tall, wide, tall);
        if (random() < 0.25) context.fillRect(x + wide * 0.46, h - tall * 1.12, wide * 0.08, tall * 0.13);
        const step = w * 0.013;
        context.fillStyle = "#ffe3a3";
        for (let a = x + step; a < x + wide - step; a += step * 1.7)
          for (let b = h - tall + step; b < h - step; b += step * 2.2)
            if (random() < 0.12 + layer * 0.16) context.fillRect(a, b, step * 0.75, step);
        x += wide * 1.02;
      }
    }
  },
  rainbow: (context, w, h, paper, ink) => {
    context.fillStyle = paper;
    context.fillRect(0, 0, w, h);
    const size = Math.min(w, h);
    const [x, y] = [w / 2, h / 2 + size * 0.2];
    [ink, "#f2b06a", "#f3d48b", "#8fb59a", "#7ba5c4"].forEach((color, i) => {
      context.strokeStyle = color;
      context.lineWidth = size * 0.052;
      context.lineCap = "round";
      context.beginPath();
      context.arc(x, y, size * (0.38 - i * 0.066), Math.PI, 0);
      context.stroke();
    });
    context.fillStyle = mix(paper, "#ffffff", 0.75);
    for (const side of [-1, 1])
      for (const [a, b, radius] of [
        [-0.07, 0.02, 0.06],
        [0, -0.02, 0.08],
        [0.08, 0.02, 0.06],
      ] as const)
        circle(context, x + side * size * 0.26 + a * size, y + size * 0.05 + b * size, radius * size);
  },
  rocket: (context, w, h, paper, ink) => {
    context.fillStyle = paper;
    context.fillRect(0, 0, w, h);
    const random = createRandom(6);
    context.fillStyle = "#fff8e6";
    for (let i = 0; i < 46; i++) circle(context, random() * w, random() * h, w * (0.003 + random() * 0.007));
    const size = Math.min(w, h * 0.8);
    context.fillStyle = mix(ink, "#ffffff", 0.35);
    circle(context, w * 0.8, h * 0.17, size * 0.12);
    context.fillStyle = mix(ink, "#ffffff", 0.1);
    circle(context, w * 0.77, h * 0.15, size * 0.03);
    circle(context, w * 0.83, h * 0.2, size * 0.02);
    context.save();
    context.translate(w * 0.47, h * 0.55);
    context.rotate(0.35);
    context.scale(size, size);
    context.fillStyle = "#f0803c";
    polygon(context, [
      [-0.07, 0.26],
      [0, 0.48],
      [0.07, 0.26],
    ]);
    context.fillStyle = ink;
    polygon(context, [
      [-0.035, 0.26],
      [0, 0.38],
      [0.035, 0.26],
    ]);
    context.fillStyle = "#e2543f";
    polygon(context, [
      [-0.1, 0.05],
      [-0.2, 0.27],
      [-0.08, 0.22],
    ]);
    polygon(context, [
      [0.1, 0.05],
      [0.2, 0.27],
      [0.08, 0.22],
    ]);
    context.fillStyle = "#f7f3ea";
    context.beginPath();
    context.moveTo(0, -0.36);
    context.bezierCurveTo(0.17, -0.18, 0.14, 0.1, 0.09, 0.26);
    context.lineTo(-0.09, 0.26);
    context.bezierCurveTo(-0.14, 0.1, -0.17, -0.18, 0, -0.36);
    context.fill();
    context.fillStyle = "#e2543f";
    context.beginPath();
    context.moveTo(0, -0.36);
    context.bezierCurveTo(0.08, -0.28, 0.105, -0.21, 0.118, -0.16);
    context.lineTo(-0.118, -0.16);
    context.bezierCurveTo(-0.105, -0.21, -0.08, -0.28, 0, -0.36);
    context.fill();
    context.fillStyle = "#33536f";
    circle(context, 0, -0.03, 0.06);
    context.fillStyle = "#a9dcec";
    circle(context, 0, -0.03, 0.043);
    context.restore();
  },
};

/** The paper that a picture is drawn on. */
export const PAPER = CREAM;
