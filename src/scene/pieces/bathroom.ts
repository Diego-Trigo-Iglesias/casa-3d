import { CylinderGeometry } from "three";
import { plain, wood } from "../materials";
import { disc, tube, vessel } from "../shapes";
import { ceramic, chrome, glass, METAL, SIDES } from "./workshop";
import type { Builder } from "./workshop";

const toilet: Builder = ({ size: [width, height, depth], colors, soft, part }) => {
  const white = ceramic(colors[0]!);
  const seat = 0.42;
  const tank = 0.17;
  const long = depth - tank + 0.03;
  const z = depth / 2 - long / 2;
  soft(
    [width, height - seat + 0.03, tank],
    [0, (height + seat) / 2 - 0.015, -depth / 2 + tank / 2],
    white,
    0.03,
  );
  soft([width * 0.62, seat, depth * 0.5], [0, seat / 2, -depth / 2 + depth * 0.27], white, 0.05);
  part(
    vessel(
      [
        [0, 0],
        [0.5, 0],
        [0.52, 0.1],
        [0.6, 0.45],
        [0.94, 0.86],
        [0.97, 0.94],
        [0, 0.94],
      ],
      [width, seat, long],
    ),
    [0, 0, z],
    white,
  );
  part(disc(width, 0.022, long, 0.01), [0, seat - 0.024, z], white);
  part(disc(width * 0.97, 0.022, long * 0.98, 0.01), [0, seat, z], white);
  part(new CylinderGeometry(0.02, 0.02, 0.012, 24), [0, height - 0.004, -depth / 2 + tank / 2], chrome());
};

/** Cabinet with drawers and a bowl on top. */
const washbasin: Builder = ({ size: [width, height, depth], colors, box, part }) => {
  const bowl = 0.13;
  const top = height - bowl;
  const low = 0.22;
  const front = wood(colors[0]!);
  const metal = plain(METAL, 0.35, 0.7);
  box([width - 0.02, top - low - 0.03, depth - 0.03], [0, (top + low - 0.03) / 2, -0.015], front);
  box([width, 0.03, depth], [0, top - 0.015, 0], plain(colors[1]!, 0.3));
  for (const x of SIDES)
    for (const z of SIDES)
      box([0.03, low, 0.03], [x * (width / 2 - 0.05), low / 2, z * (depth / 2 - 0.06)], metal);
  const columns = Math.max(1, Math.round(width / 0.7));
  const [wide, tall] = [(width - 0.03) / columns, (top - low - 0.05) / 2];
  for (let i = 0; i < columns; i++) {
    const x = (i + 0.5) * wide - (width - 0.03) / 2;
    for (const row of [0, 1]) {
      const y = low + 0.005 + (row + 0.5) * tall;
      box([wide - 0.006, tall - 0.006, 0.02], [x, y, depth / 2 - 0.022], front);
      box([wide * 0.35, 0.012, 0.018], [x, y + tall * 0.3, depth / 2 - 0.008], metal);
    }
    part(
      vessel(
        [
          [0, 0],
          [0.6, 0],
          [0.85, 0.35],
          [1, 1],
          [0.95, 1],
          [0.78, 0.4],
          [0.5, 0.14],
          [0, 0.12],
        ],
        [Math.min(0.42, wide * 0.8), bowl, Math.min(0.34, depth * 0.72)],
      ),
      [x, top, 0.03],
      ceramic("#f4f4f1"),
    );
    const rear = -depth / 2 + 0.045;
    part(
      tube(
        [
          [x, top, rear],
          [x, top + 0.12, rear],
          [x, top + 0.165, rear + 0.03],
          [x, top + 0.15, rear + 0.11],
        ],
        0.011,
      ),
      [0, 0, 0],
      chrome(),
    );
  }
};

const bathtub: Builder = ({ size, colors, part }) => {
  const white = ceramic(colors[0]!);
  part(
    vessel(
      [
        [0, 0],
        [0.78, 0],
        [0.84, 0.04],
        [0.92, 0.5],
        [0.98, 0.94],
        [1, 0.97],
        [0.99, 1],
        [0.95, 1],
        [0.92, 0.96],
        [0.86, 0.5],
        [0.74, 0.22],
        [0.6, 0.17],
        [0, 0.16],
      ],
      size,
    ),
    [0, 0, 0],
    white,
  );
};

/** Corner shower: the back and the left side go against the walls. */
const shower: Builder = ({ size: [width, height, depth], colors, box, part }) => {
  const metal = plain(colors[1]!, 0.3, 0.7);
  const pane = glass();
  const tray = 0.05;
  box([width, tray, depth], [0, tray / 2, 0], ceramic(colors[0]!));
  part(new CylinderGeometry(0.045, 0.045, 0.004, 24), [0, tray + 0.002, 0], chrome());
  const tall = height - tray;
  const y = tray + tall / 2;
  box([0.008, tall, depth - 0.03], [width / 2 - 0.015, y, 0], pane);
  box([width * 0.52, tall, 0.008], [width * 0.24 - 0.015, y, depth / 2 - 0.015], pane);
  for (const [x, z] of [
    [width / 2 - 0.015, depth / 2 - 0.015],
    [width / 2 - 0.015, -depth / 2 + 0.015],
    [-width * 0.02 - 0.015, depth / 2 - 0.015],
  ] as const)
    box([0.022, tall, 0.022], [x, y, z], metal);
  box([0.022, 0.022, depth - 0.03], [width / 2 - 0.015, height - 0.011, 0], metal);
  box([width - 0.03, 0.022, 0.022], [0, height - 0.011, depth / 2 - 0.015], metal);
  const [x, wall] = [-width * 0.05, -depth / 2 + 0.03];
  part(
    tube(
      [
        [x, 1, wall],
        [x, height * 0.7, wall],
        [x, height * 0.96, wall + 0.02],
        [x, height * 0.97, wall + 0.2],
        [x, height * 0.95, wall + 0.28],
      ],
      0.011,
    ),
    [0, 0, 0],
    chrome(),
  );
  part(new CylinderGeometry(0.02, 0.1, 0.02, 32), [x, height * 0.94, wall + 0.28], chrome());
  box([0.2, 0.04, 0.04], [x, 1.05, wall], chrome());
};

export const bathroom: Record<string, Builder> = { toilet, washbasin, bathtub, shower };
