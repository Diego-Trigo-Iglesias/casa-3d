import { CylinderGeometry, SphereGeometry } from "three";
import type { Vec3 } from "../../data/objects";
import { METAL } from "./workshop";
import { plain, wood } from "../materials";
import { disc, tube } from "../shapes";
import type { Builder } from "./workshop";

/** Lamp on a stem, for the floor or for a table. */
const standingLamp =
  (shadeShare: number, stem: number): Builder =>
  ({ size: [width, height], colors, part, shade }) => {
    const metal = plain(colors[1]!, 0.4, 0.7);
    const tall = height * shadeShare;
    part(new CylinderGeometry(width * 0.34, width * 0.36, 0.022, 40), [0, 0.011, 0], metal);
    part(new CylinderGeometry(stem, stem, height - tall * 0.6, 14), [0, (height - tall * 0.6) / 2, 0], metal);
    shade(
      new CylinderGeometry(width * 0.36, width / 2, tall, 40, 1, true),
      [0, height - tall / 2, 0],
      colors[0]!,
    );
  };

const ceilingLamp: Builder = ({ size: [width, height], colors, part, shade }) => {
  const metal = plain(colors[1]!, 0.4, 0.7);
  const tall = Math.min(width * 0.6, height * 0.6);
  part(new CylinderGeometry(0.05, 0.05, 0.02, 24), [0, height - 0.01, 0], metal);
  part(new CylinderGeometry(0.004, 0.004, height - tall, 8), [0, (height + tall) / 2, 0], metal);
  shade(new CylinderGeometry(width * 0.22, width / 2, tall, 48, 1, true), [0, tall / 2, 0], colors[0]!);
};

const wallLamp: Builder = ({ size: [width, height, depth], colors, box, shade }) => {
  const metal = plain(colors[1]!, 0.4, 0.7);
  box([width * 0.5, height * 0.5, 0.02], [0, height * 0.4, -depth / 2 + 0.01], metal);
  box([0.015, 0.015, depth * 0.5], [0, height * 0.4, -depth * 0.25], metal);
  const radius = Math.min(width, depth * 0.9) / 2;
  shade(
    new CylinderGeometry(radius * 0.7, radius, height * 0.75, 32, 1, true),
    [0, height * 0.62, depth / 2 - radius],
    colors[0]!,
  );
};

/** Lamp that reaches over a sofa or a table. */
const arcLamp: Builder = ({ size: [width, height, depth], colors, part, shade }) => {
  const metal = plain(colors[1]!, 0.35, 0.7);
  const [from, to] = [-width * 0.36, width * 0.33];
  const radius = Math.min(width * 0.17, depth / 2);
  const tall = radius * 0.9;
  const hang = height * 0.86;
  part(disc(width * 0.28, 0.04, Math.min(depth, width * 0.28), 0.012), [from, 0, 0], metal);
  part(
    tube(
      [
        [from, 0.02, 0],
        [from, height * 0.45, 0],
        [from + width * 0.07, height * 0.8, 0],
        [(from + to) / 2, height - 0.014, 0],
        [to - width * 0.05, height * 0.93, 0],
        [to, hang, 0],
      ],
      0.013,
    ),
    [0, 0, 0],
    metal,
  );
  shade(new CylinderGeometry(radius * 0.45, radius, tall, 40, 1, true), [to, hang - tall / 2, 0], colors[0]!);
};

const tripodLamp: Builder = ({ size: [width, height, depth], colors, part, shade }) => {
  const frame = wood(colors[1]!);
  const tall = height * 0.22;
  const top = height - tall * 0.8;
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const foot: Vec3 = [Math.sin(angle) * width * 0.45, 0.012, Math.cos(angle) * depth * 0.45];
    part(
      tube([foot, [foot[0] * 0.53, top / 2, foot[2] * 0.53], [foot[0] * 0.06, top, foot[2] * 0.06]], 0.013),
      [0, 0, 0],
      frame,
    );
  }
  part(new CylinderGeometry(0.03, 0.03, 0.05, 20), [0, top, 0], plain(METAL, 0.35, 0.7));
  shade(
    new CylinderGeometry(width * 0.42, width / 2, tall, 40, 1, true),
    [0, height - tall / 2, 0],
    colors[0]!,
  );
};

const globeLamp: Builder = ({ size: [width, height], colors, part, shade }) => {
  const metal = plain(colors[1]!, 0.4, 0.7);
  part(new CylinderGeometry(0.05, 0.05, 0.02, 24), [0, height - 0.01, 0], metal);
  part(new CylinderGeometry(0.004, 0.004, height - width, 8), [0, (height + width) / 2, 0], metal);
  part(new CylinderGeometry(width * 0.16, width * 0.16, 0.03, 24), [0, width, 0], metal);
  shade(new SphereGeometry(width / 2, 40, 28), [0, width / 2, 0], colors[0]!);
};

export const lamps: Record<string, Builder> = {
  "floor-lamp": standingLamp(0.2, 0.011),
  "arc-lamp": arcLamp,
  "tripod-lamp": tripodLamp,
  "table-lamp": standingLamp(0.45, 0.012),
  "ceiling-lamp": ceilingLamp,
  "globe-lamp": globeLamp,
  "wall-lamp": wallLamp,
};
