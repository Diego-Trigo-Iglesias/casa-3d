import { CylinderGeometry, TorusGeometry } from "three";
import { plain } from "../materials";
import { tube } from "../shapes";
import { chrome, SIDES } from "./workshop";
import type { Builder, Workshop } from "./workshop";

const CARCASS = "#e9e6e0";
const TOP = 0.04;
const PLINTH = 0.1;
const DARK_GLASS = "#101214";

/** Doors with a bar handle, side by side. `isHigh`: handles at the top, for units on the floor. */
const doors = (
  { size: [width, , depth], colors, box }: Workshop,
  from: number,
  to: number,
  isHigh: boolean,
) => {
  const front = plain(colors[0]!, 0.45);
  const metal = chrome();
  const columns = Math.max(1, Math.round(width / 0.55));
  const wide = width / columns;
  for (let i = 0; i < columns; i++) {
    const x = (i + 0.5) * wide - width / 2;
    box([wide - 0.005, to - from - 0.005, 0.02], [x, (from + to) / 2, depth / 2 - 0.03], front);
    box([wide * 0.4, 0.01, 0.018], [x, isHigh ? to - 0.05 : from + 0.05, depth / 2 - 0.012], metal);
  }
};

/** Base unit with its worktop. With a sink, the worktop has a hole for it. */
const unit =
  (hasSink = false): Builder =>
  (workshop) => {
    const { size, colors, box, part } = workshop;
    const [width, height, depth] = size;
    const body = plain(CARCASS, 0.6);
    const stone = plain(colors[1]!, 0.25);
    const under = height - TOP;
    box([width - 0.02, PLINTH, depth - 0.12], [0, PLINTH / 2, -0.04], plain("#2b2b2b", 0.7));
    doors(workshop, PLINTH, under - 0.01, true);
    const bowl = hasSink ? 0.17 : 0;
    const tall = under - bowl - PLINTH;
    box([width, tall, depth - 0.05], [0, PLINTH + tall / 2, -0.02], body);
    if (!hasSink) return box([width, TOP, depth], [0, height - TOP / 2, 0], stone);

    const [wide, deep] = [Math.min(0.56, width - 0.12), depth - 0.2];
    const sideX = (width - wide) / 2;
    const z = 0.02;
    for (const side of SIDES) {
      box([sideX, TOP, depth], [side * (wide / 2 + sideX / 2), height - TOP / 2, 0], stone);
      const edge = side * (deep / 2) + z;
      const strip = side * (depth / 2) - edge;
      box([wide, TOP, Math.abs(strip)], [0, height - TOP / 2, edge + strip / 2], stone);
      box([0.018, bowl, depth - 0.05], [side * (width / 2 - 0.009), under - bowl / 2, -0.02], body);
    }
    box([width, bowl, 0.018], [0, under - bowl / 2, -depth / 2 + 0.014], body);
    const steel = chrome();
    box([wide, 0.004, deep], [0, under - bowl + 0.012, z], steel);
    for (const side of SIDES) {
      box([0.004, bowl + TOP - 0.01, deep], [side * (wide / 2 - 0.002), height - (bowl + TOP) / 2, z], steel);
      box(
        [wide, bowl + TOP - 0.01, 0.004],
        [0, height - (bowl + TOP) / 2, z + side * (deep / 2 - 0.002)],
        steel,
      );
    }
    const back = z - deep / 2 - 0.03;
    // The tap stands above the worktop, so it is not part of the measured height.
    part(
      tube(
        [
          [0, height, back],
          [0, height + 0.16, back],
          [0, height + 0.215, back + 0.05],
          [0, height + 0.2, back + 0.13],
          [0, height + 0.15, back + 0.16],
        ],
        0.01,
      ),
      [0, 0, 0],
      steel,
    );
  };

const wallUnit: Builder = (workshop) => {
  const [width, height, depth] = workshop.size;
  workshop.box([width, height, depth - 0.04], [0, height / 2, -0.02], plain(workshop.colors[1]!, 0.5));
  doors(workshop, 0, height, false);
};

const fridge: Builder = ({ size: [width, height, depth], colors, box, soft }) => {
  const door = plain(colors[0]!, 0.3, 0.25);
  const metal = plain(colors[1]!, 0.3, 0.8);
  box([width - 0.01, height - 0.03, depth - 0.07], [0, height / 2 + 0.015, -0.035], plain("#a9acae", 0.5));
  const split = height * 0.36;
  for (const [from, to] of [
    [0.04, split],
    [split, height],
  ] as const) {
    soft([width, to - from - 0.008, 0.06], [0, (from + to) / 2, depth / 2 - 0.045], door, 0.012);
    const grip = Math.min(0.4, (to - from) * 0.5);
    const y = from === split ? from + 0.05 + grip / 2 : to - 0.05 - grip / 2;
    box([0.018, grip, 0.022], [-width / 2 + 0.05, y, depth / 2 - 0.006], metal);
  }
};

const cooker: Builder = ({ size: [width, height, depth], colors, box, part }) => {
  const body = plain(colors[0]!, 0.35, 0.3);
  const dark = plain(colors[1]!, 0.1);
  const metal = chrome();
  box([width, height - 0.07, depth - 0.03], [0, (height - 0.03) / 2 + 0.02, -0.015], body);
  box([width - 0.06, 0.06, depth - 0.1], [0, 0.03, -0.03], plain("#2b2b2b", 0.7));
  box([width, 0.012, depth], [0, height - 0.006, 0], plain(DARK_GLASS, 0.08));
  const front = depth / 2 - 0.022;
  box([width - 0.05, height * 0.5, 0.02], [0, height * 0.42, front], dark);
  box([width * 0.7, 0.016, 0.016], [0, height * 0.7, depth / 2 - 0.004], metal);
  for (let i = 0; i < 5; i++)
    part(
      new CylinderGeometry(0.017, 0.019, 0.02, 20).rotateX(Math.PI / 2),
      [(i / 4 - 0.5) * width * 0.7, height * 0.84, depth / 2 - 0.022],
      metal,
    );
  const ring = plain("#6a6d70", 0.4);
  for (const x of SIDES)
    for (const z of SIDES)
      part(
        new TorusGeometry(Math.min(width, depth) * (x === z ? 0.15 : 0.11), 0.002, 6, 48).rotateX(
          Math.PI / 2,
        ),
        [x * width * 0.24, height, z * depth * 0.23],
        ring,
      );
};

const washingMachine: Builder = ({ size: [width, height, depth], colors, box, soft, part }) => {
  const body = plain(colors[0]!, 0.35);
  const metal = plain(colors[1]!, 0.25, 0.7);
  soft([width, height, depth - 0.04], [0, height / 2, -0.02], body, 0.015);
  const front = depth / 2 - 0.04;
  const radius = Math.min(width, height) * 0.27;
  const middle = height * 0.45;
  const round = (size: number, thickness: number) =>
    new CylinderGeometry(size, size, thickness, 48).rotateX(Math.PI / 2);
  part(round(radius, 0.05), [0, middle, front], metal);
  part(round(radius * 0.78, 0.06), [0, middle, front], plain(DARK_GLASS, 0.06));
  box([width - 0.04, 0.004, 0.004], [0, height * 0.86, front], metal);
  box([width * 0.26, 0.05, 0.006], [-width * 0.3, height * 0.93, front], metal);
  part(round(0.024, 0.03), [width * 0.08, height * 0.93, front], metal);
  box([width * 0.22, 0.045, 0.006], [width * 0.32, height * 0.93, front], plain(DARK_GLASS, 0.1));
};

export const kitchen: Record<string, Builder> = {
  "kitchen-unit": unit(),
  "kitchen-sink": unit(true),
  "kitchen-wall": wallUnit,
  cooker,
  fridge,
  "washing-machine": washingMachine,
};
