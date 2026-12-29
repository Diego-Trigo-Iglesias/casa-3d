import {
  CylinderGeometry,
  DoubleSide,
  LatheGeometry,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from "three";
import { folds, vessel } from "../shapes";
import { cloth, plain, wood } from "../materials";
import { SIDES } from "./workshop";
import type { Builder } from "./workshop";

const television: Builder = ({ size: [width, height, depth], box, part }) => {
  const foot = 0.05;
  const plastic = plain("#141414", 0.5);
  box([width, height - foot, 0.03], [0, (height + foot) / 2, 0], plastic);
  const screen = new PlaneGeometry(width - 0.02, height - foot - 0.02);
  part(screen, [0, (height + foot) / 2, 0.0155], plain("#050607", 0.12));
  for (const side of SIDES) box([0.03, foot, depth], [side * width * 0.32, foot / 2, 0], plastic);
};

const plant: Builder = ({ size: [width, height], colors, part }) => {
  const pot = Math.min(height * 0.32, 0.4);
  const radius = Math.min(width * 0.32, pot * 0.6);
  part(new CylinderGeometry(radius, radius * 0.76, pot, 32), [0, pot / 2, 0], plain(colors[1]!, 0.7));
  part(new CylinderGeometry(radius * 0.92, radius * 0.92, 0.01, 32), [0, pot, 0], plain("#2e2219", 1));
  const foliage = plain(colors[0]!, 0.6);
  foliage.side = DoubleSide;
  const LEAVES = 34;
  for (let i = 0; i < LEAVES; i++) {
    // The golden angle spreads the leaves without lining them up.
    const angle = i * 2.39996;
    const rise = i / LEAVES;
    const length = (height - pot) * (0.55 + rise * 0.42);
    const lean = Math.min(1.1, Math.atan((width * 0.44) / length)) * (1.15 - rise);
    const leaf = new PlaneGeometry(Math.min(0.14, width * 0.2), length, 2, 7);
    const position = leaf.attributes.position!;
    for (let v = 0; v < position.count; v++) {
      const along = Math.max(0, position.getY(v) / length + 0.5);
      const x = position.getX(v) * Math.sin(Math.PI * Math.min(1, 0.06 + along ** 1.6 * 0.94));
      position.setXYZ(v, x, position.getY(v) + length / 2, along ** 2 * length * 0.12 - Math.abs(x) * 0.5);
    }
    leaf.computeVertexNormals();
    leaf.rotateX(lean);
    leaf.rotateY(angle);
    part(leaf, [0, pot, 0], foliage);
  }
};

const vase: Builder = ({ size: [width, height], colors, part }) => {
  const profile = [0.5, 0.62, 0.9, 1, 0.92, 0.66, 0.42, 0.4, 0.52].map(
    (radius, i, { length }) => new Vector2((radius * width) / 2, (i / (length - 1)) * height),
  );
  const glaze = plain(colors[0]!, 0.25);
  glaze.side = DoubleSide;
  part(new LatheGeometry([new Vector2(0, 0), ...profile], 40), [0, 0, 0], glaze);
};

const mirror: Builder = ({ size: [width, height, depth], colors, box, part }) => {
  const frame = wood(colors[0]!);
  const border = 0.03;
  for (const side of SIDES) {
    box([width, border, depth], [0, height / 2 + (side * (height - border)) / 2, 0], frame);
    box([border, height - border * 2, depth], [(side * (width - border)) / 2, height / 2, 0], frame);
  }
  const glass = new MeshStandardMaterial({ color: "#dfe5e6", metalness: 1, roughness: 0.03 });
  part(new PlaneGeometry(width - border, height - border), [0, height / 2, 0], glass);
};

const cushion: Builder = ({ size: [width, height, depth], colors, soft }) =>
  soft(
    [width, height * 0.98, depth * 0.62],
    [0, height / 2, 0],
    cloth(colors[0]!),
    depth * 0.3,
    [-0.22, 0, 0],
  );

/** Flat round piece that hangs: its face looks at the room. */
const onWall = (width: number, height: number, thickness: number) =>
  new CylinderGeometry(width / 2, width / 2, thickness, 64).rotateX(Math.PI / 2).scale(1, height / width, 1);

const roundMirror: Builder = ({ size: [width, height, depth], colors, part }) => {
  part(onWall(width, height, depth), [0, height / 2, 0], wood(colors[0]!));
  const glass = new MeshStandardMaterial({ color: "#dfe5e6", metalness: 1, roughness: 0.03 });
  part(onWall(width - 0.05, height - 0.05, 0.002), [0, height / 2, depth / 2 + 0.001], glass);
};

const clock: Builder = ({ size: [width, height, depth], colors, box, part }) => {
  const rim = plain(colors[1]!, 0.4);
  const middle = height / 2;
  const face = depth / 2 + 0.002;
  part(onWall(width, height, depth), [0, middle, 0], rim);
  part(onWall(width * 0.9, height * 0.9, 0.002), [0, middle, depth / 2], plain(colors[0]!, 0.6));
  const mark = (turn: number, from: number, to: number, thickness: number) => {
    const angle = turn * Math.PI * 2;
    const reach = (from + to) / 2;
    box(
      [thickness, ((to - from) * height) / 2, 0.002],
      [(Math.sin(angle) * reach * width) / 2, middle + (Math.cos(angle) * reach * height) / 2, face],
      rim,
      [0, 0, -angle],
    );
  };
  for (let hour = 0; hour < 12; hour++) mark(hour / 12, 0.72, 0.82, hour % 3 === 0 ? 0.008 : 0.004);
  // Ten past ten, as in every shop.
  mark(10.17 / 12, -0.08, 0.45, 0.009);
  mark(10 / 60, -0.08, 0.68, 0.006);
};

const books: Builder = ({ size: [width, height, depth], colors, box }) => {
  const covers = [colors[0]!, colors[1]!, "#d8cfbf"].map((color) => plain(color, 0.7));
  const paper = plain("#efe8da", 0.9);
  const count = Math.max(2, Math.round(width / 0.034));
  const wide = width / count;
  for (let i = 0; i < count; i++) {
    // Uneven heights and depths that repeat late enough not to be noticed.
    const tall = height * (0.8 + 0.2 * Math.abs(Math.cos(i * 2.4)));
    const deep = depth * (0.86 + 0.14 * Math.abs(Math.sin(i * 1.7 + 1)));
    const x = (i + 0.5) * wide - width / 2;
    const cover = covers[(i * 7 + (i >> 2)) % 3]!;
    const front = (depth - deep) / 2;
    for (const side of SIDES)
      box([0.003, tall, deep], [x + side * (wide / 2 - 0.002), tall / 2, -front], cover);
    box([wide - 0.002, tall, 0.003], [x, tall / 2, deep / 2 - front], cover);
    box([wide - 0.007, tall - 0.01, deep - 0.01], [x, tall / 2, -front - 0.002], paper);
  }
};

const basket: Builder = ({ size, colors, part }) => {
  const wicker = cloth(colors[0]!);
  wicker.side = DoubleSide;
  part(
    vessel(
      [
        [0, 0],
        [0.76, 0],
        [0.86, 0.06],
        [1, 0.6],
        [0.94, 1],
        [0.89, 1],
        [0.94, 0.6],
        [0.8, 0.08],
        [0, 0.05],
      ],
      size,
    ),
    [0, 0, 0],
    wicker,
  );
  const [width, height, depth] = size;
  const rim = new TorusGeometry(width * 0.46, 0.012, 10, 48).rotateX(Math.PI / 2).scale(1, 1, depth / width);
  part(rim, [0, height - 0.01, 0], cloth(colors[1]!));
};

/** Pair of curtains on their rod, half open. */
const curtain: Builder = ({ size: [width, height, depth], colors, part }) => {
  const metal = plain(colors[1]!, 0.4, 0.6);
  const fabric = cloth(colors[0]!);
  fabric.side = DoubleSide;
  const rod = height - 0.02;
  part(new CylinderGeometry(0.012, 0.012, width, 16).rotateZ(Math.PI / 2), [0, rod, 0], metal);
  const wide = Math.min(0.5, width * 0.36);
  for (const side of SIDES) {
    part(new SphereGeometry(0.02, 16, 12), [side * (width / 2 - 0.02), rod, 0], metal);
    part(folds(wide, height - 0.03, depth * 0.8), [side * (width / 2 - 0.03 - wide / 2), 0, 0], fabric);
  }
};

export const decoration: Record<string, Builder> = {
  tv: television,
  plant,
  "small-plant": plant,
  vase,
  mirror,
  "round-mirror": roundMirror,
  clock,
  books,
  basket,
  curtain,
  cushion,
};
