import { CylinderGeometry, DoubleSide, TorusGeometry } from "three";
import { SEAT_HEIGHT } from "../../photo/suggest";
import { cloth, plain, wood } from "../materials";
import { buttoned, disc, shell, tub } from "../shapes";
import { SIDES, METAL, legs, LEAN, splayedLegs } from "./workshop";
import type { Builder } from "./workshop";
import type { Vec3 } from "../../data/objects";

/** Sofa or armchair. The seat of the `chaise` side, if any, reaches the front of the piece. */
const sofa =
  (chaise: -1 | 0 | 1 = 0): Builder =>
  (workshop) => {
    const { size, colors, box, soft } = workshop;
    const [width, height, full] = size;
    const depth = chaise ? Math.min(0.95, full * 0.62) : full;
    const rear = -full / 2;
    const fabric = cloth(colors[0]!);
    const arm = Math.min(0.2, width * 0.16);
    const back = 0.2;
    const inner = width - arm * 2;
    const seats = Math.max(1, Math.round(inner / 0.75));
    const seat = inner / seats;
    if (chaise) {
      const feet = wood(colors[1]!);
      const x = (chaise * (inner - seat)) / 2;
      for (const side of SIDES) {
        box([0.05, 0.12, 0.05], [side * (width / 2 - 0.05), 0.06, rear + 0.05], feet);
        box([0.05, 0.12, 0.05], [x + side * (seat / 2 - 0.06), 0.06, full / 2 - 0.06], feet);
      }
      box([0.05, 0.12, 0.05], [-chaise * (width / 2 - 0.05), 0.06, rear + depth - 0.05], feet);
      soft([seat, 0.2, full - 0.04], [x, 0.2, 0], fabric, 0.03);
    } else legs(workshop, 0.12, 0.05, wood(colors[1]!));
    soft([width - 0.02, 0.2, depth - 0.04], [0, 0.2, rear + depth / 2], fabric, 0.03);
    for (const side of SIDES)
      soft(
        [arm, height * 0.72 - 0.1, depth],
        [side * (width - arm) * 0.5, height * 0.36 + 0.05, rear + depth / 2],
        fabric,
        0.06,
      );
    soft([width - arm, height - 0.12, back], [0, height / 2 + 0.06, rear + back / 2], fabric, 0.06);
    for (let i = 0; i < seats; i++) {
      const x = (i + 0.5) * seat - inner / 2;
      const isLong = chaise !== 0 && i === (chaise > 0 ? seats - 1 : 0);
      const long = (isLong ? full : depth) - back - 0.02;
      soft([seat - 0.008, 0.16, long], [x, SEAT_HEIGHT - 0.08, rear + back + 0.03 + long / 2], fabric, 0.05);
      const tall = height - SEAT_HEIGHT + 0.02;
      soft(
        [seat - 0.012, tall, 0.17],
        [x, SEAT_HEIGHT + tall / 2, rear + back + 0.05],
        fabric,
        0.07,
        [-0.14, 0, 0],
      );
    }
  };

/** Chester sofa: arms as high as the back, both buttoned and rolled outwards. */
const chester: Builder = ({ size: [width, height, depth], colors, soft, part }) => {
  const leather = plain(colors[0]!, 0.42);
  const feet = wood(colors[1]!);
  const radius = Math.min(0.13, width * 0.08);
  const foot = 0.1;
  const rise = height - radius - 0.3;
  const wall = radius * 1.5;
  for (const x of SIDES)
    for (const z of SIDES)
      part(
        new CylinderGeometry(0.035, 0.022, foot, 16),
        [x * (width / 2 - 0.09), foot / 2, z * (depth / 2 - 0.07)],
        feet,
      );
  const inner = width - radius * 4;
  soft([width - radius, 0.2, depth - 0.04], [0, foot + 0.1, 0], leather, 0.03);
  part(buttoned(width - radius * 2, rise, radius), [0, 0.3, -depth / 2 + radius * 2], leather);
  soft(
    [width - radius * 2, height - radius - foot, wall],
    [0, (height - radius + foot) / 2, -depth / 2 + radius * 1.9 - wall / 2],
    leather,
    0.02,
  );
  for (const side of SIDES) {
    const face = side * (width / 2 - radius * 2);
    part(buttoned(depth - 0.03, rise, radius), [face, 0.3, 0], leather, [0, (-side * Math.PI) / 2, 0]);
    soft(
      [wall, height - radius - foot, depth - 0.02],
      [face + side * (radius * 0.1 + wall / 2), (height - radius + foot) / 2, 0],
      leather,
      0.02,
    );
    // The front of the roll, with its button.
    const roll: Vec3 = [side * (width / 2 - radius), height - radius, 0];
    part(new CylinderGeometry(radius * 0.94, radius * 0.94, depth - 0.02, 32), roll, leather, [
      Math.PI / 2,
      0,
      0,
    ]);
    part(new CylinderGeometry(radius * 0.3, radius * 0.4, depth, 24), roll, leather, [Math.PI / 2, 0, 0]);
  }
  const seats = Math.max(1, Math.round(inner / 0.62));
  const long = depth - radius * 2 - 0.02;
  for (let i = 0; i < seats; i++)
    soft(
      [inner / seats - 0.006, 0.15, long],
      [((i + 0.5) / seats - 0.5) * inner, SEAT_HEIGHT - 0.075, depth / 2 - long / 2],
      leather,
      0.05,
    );
};

/** Round armchair on a column. */
const swivelArmchair: Builder = ({ size: [width, height, depth], colors, part }) => {
  const fabric = cloth(colors[0]!);
  const metal = plain(colors[1]!, 0.3, 0.8);
  const base = 0.2;
  const thickness = Math.min(width, depth) * 0.14;
  const arm = SEAT_HEIGHT + (height - SEAT_HEIGHT) * 0.42;
  const foot = Math.min(width, depth) * 0.62;
  part(disc(foot, 0.02, foot, 0.008), [0, 0, 0], metal);
  part(new CylinderGeometry(0.03, 0.03, base, 24), [0, base / 2, 0], metal);
  part(disc(width * 0.9, 0.12, depth * 0.9, 0.06), [0, base - 0.01, 0], fabric);
  part(tub([width, depth], thickness, { base, back: height, arm }), [0, 0, 0], fabric);
  const [wide, deep] = [width - thickness * 1.7, depth - thickness * 1.7];
  part(disc(wide, 0.17, deep, 0.06), [0, SEAT_HEIGHT - 0.17, thickness * 0.4], fabric);
};

const chair: Builder = ({ size: [width, height, depth], colors, box, soft }) => {
  const frame = wood(colors[1]!);
  const fabric = cloth(colors[0]!);
  const seat = 0.46;
  const leg = 0.035;
  for (const x of SIDES) {
    box([leg, seat - 0.04, leg], [x * (width / 2 - leg), (seat - 0.04) / 2, depth / 2 - leg], frame);
    box([leg, height, leg], [x * (width / 2 - leg), height / 2, -depth / 2 + leg], frame);
    box([leg * 0.7, leg, depth - leg * 2], [x * (width / 2 - leg), 0.2, 0], frame);
  }
  box([width - leg, 0.04, depth - leg], [0, seat - 0.05, 0], frame);
  soft([width, 0.06, depth - 0.02], [0, seat, 0.01], fabric, 0.025);
  soft(
    [width - leg, height - seat - 0.16, 0.05],
    [0, (height + seat + 0.12) / 2, -depth / 2 + leg + 0.02],
    fabric,
    0.022,
  );
};

/** Desk chair with five wheels. */
const officeChair: Builder = ({ size: [width, height, depth], colors, box, soft, part }) => {
  const fabric = cloth(colors[0]!);
  const frame = plain(colors[1]!, 0.45);
  const seat = 0.48;
  const reach = Math.min(width, depth) / 2 - 0.03;
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    box([0.045, 0.03, reach], [(x * reach) / 2, 0.085, (z * reach) / 2], frame, [0, angle, 0]);
    part(new CylinderGeometry(0.03, 0.03, 0.045, 20), [x * reach, 0.03, z * reach], frame, [
      0,
      angle,
      Math.PI / 2,
    ]);
  }
  part(new CylinderGeometry(0.03, 0.035, 0.08, 24), [0, 0.1, 0], frame);
  part(new CylinderGeometry(0.02, 0.02, seat - 0.16, 20), [0, seat / 2, 0], plain(METAL, 0.3, 0.8));
  box([0.2, 0.03, 0.24], [0, seat - 0.085, 0], frame);
  const wide = width - 0.14;
  soft([wide, 0.08, depth - 0.12], [0, seat - 0.035, 0.03], fabric, 0.035);
  const low = seat + 0.1;
  soft(
    [wide - 0.03, height - low, 0.06],
    [0, (height + low) / 2, -depth / 2 + 0.08],
    fabric,
    0.028,
    [-0.08, 0, 0],
  );
  box([0.07, low - seat + 0.24, 0.02], [0, seat + 0.09, -depth / 2 + 0.04], frame);
  box([0.07, 0.02, 0.2], [0, seat - 0.08, -depth / 2 + 0.13], frame);
  const rest = Math.min(seat + 0.2, height - 0.1);
  for (const side of SIDES) {
    const x = side * (width / 2 - 0.035);
    box([0.025, rest - seat + 0.07, 0.04], [x, (rest + seat - 0.07) / 2, 0.02], frame);
    box([0.09, 0.02, 0.04], [x - side * 0.045, seat - 0.075, 0.02], frame);
    soft([0.06, 0.03, 0.25], [x, rest, 0.02], frame, 0.012);
  }
};

const barStool: Builder = (workshop) => {
  const { size, colors, part } = workshop;
  const [width, height, depth] = size;
  const frame = wood(colors[1]!);
  const spread = 0.82;
  splayedLegs(workshop, height - 0.05, 0.036, spread, frame);
  part(disc(width, 0.06, depth, 0.025), [0, height - 0.06, 0], cloth(colors[0]!));
  const step = height * 0.32;
  // It joins the legs, which are closer together the higher up.
  const reach = Math.SQRT2 * ((width * spread) / 2 - 0.018 - step * Math.tan(LEAN));
  const ring = new TorusGeometry(reach, 0.009, 10, 48).rotateX(Math.PI / 2).scale(1, 1, depth / width);
  part(ring, [0, step, 0], plain(METAL, 0.3, 0.8));
};

const pouf: Builder = (workshop) => {
  const [width, height, depth] = workshop.size;
  legs(workshop, 0.08, 0.04, wood(workshop.colors[1]!));
  workshop.soft([width, height - 0.07, depth], [0, height / 2 + 0.035, 0], cloth(workshop.colors[0]!), 0.06);
};

/** High armchair with sides at the height of the head. */
const wingChair: Builder = (workshop) => {
  const {
    size: [width, height, depth],
    colors,
    soft,
  } = workshop;
  const fabric = cloth(colors[0]!);
  legs(workshop, 0.2, 0.045, wood(colors[1]!));
  const arm = 0.62;
  const rear = -depth / 2;
  soft([width - 0.04, 0.16, depth - 0.04], [0, 0.26, 0], fabric, 0.03);
  soft([width - 0.24, 0.13, depth - 0.2], [0, SEAT_HEIGHT - 0.06, 0.09], fabric, 0.05);
  soft(
    [width - 0.14, height - 0.24, 0.14],
    [0, (height + 0.24) / 2, rear + 0.1],
    fabric,
    0.06,
    [-0.06, 0, 0],
  );
  for (const side of SIDES) {
    const x = side * (width / 2 - 0.06);
    soft([0.12, arm - 0.2, depth - 0.06], [x, (arm + 0.2) / 2, 0.02], fabric, 0.055);
    soft(
      [0.09, height - arm + 0.06, depth * 0.36],
      [x - side * 0.012, (height + arm) / 2 - 0.05, rear + depth * 0.2],
      fabric,
      0.044,
      [0, -side * 0.12, 0],
    );
  }
};

/** Dining chair with a back of horizontal slats. */
const woodChair: Builder = ({ size: [width, height, depth], colors, box }) => {
  const frame = wood(colors[0]!);
  const seat = 0.45;
  const leg = 0.034;
  const [x, front, back] = [(width - leg) / 2, (depth - leg) / 2, -(depth - leg) / 2];
  for (const side of SIDES) {
    box([leg, seat, leg], [side * x, seat / 2, front], frame);
    box([leg, height, leg], [side * x, height / 2, back], frame);
    box([leg * 0.6, leg * 0.7, depth - leg], [side * x, 0.2, 0], frame);
  }
  for (const z of [front, back]) box([width - leg, leg * 0.7, leg * 0.6], [0, 0.26, z], frame);
  box([width - leg, 0.05, depth - leg], [0, seat - 0.035, 0], frame);
  box([width, 0.022, depth - leg * 0.6], [0, seat, leg * 0.3], wood(colors[1]!));
  const SLATS = 4;
  const gap = (height - seat - 0.04) / SLATS;
  for (let i = 0; i < SLATS; i++)
    box([width - leg, gap * 0.5, 0.016], [0, height - gap * (i + 0.35), back], frame);
};

/** Moulded chair on wooden legs. */
const shellChair: Builder = (workshop) => {
  const { size, colors, part } = workshop;
  const [width, height, depth] = size;
  const seat = 0.44;
  const plastic = plain(colors[0]!, 0.42);
  plastic.side = DoubleSide;
  splayedLegs(workshop, seat - 0.01, 0.034, 0.86, wood(colors[1]!));
  part(shell(width, height, depth, seat), [0, 0, 0], plastic);
};

const bench: Builder = (workshop) => {
  const { size, colors, box, soft } = workshop;
  const [width, height, depth] = size;
  const frame = wood(colors[1]!);
  const pad = 0.06;
  legs(workshop, height - pad - 0.03, 0.05, frame);
  box([width, 0.035, depth], [0, height - pad - 0.0175, 0], frame);
  soft([width - 0.01, pad, depth - 0.01], [0, height - pad / 2, 0], cloth(colors[0]!), 0.025);
};

export const seats: Record<string, Builder> = {
  sofa: sofa(),
  chester,
  "chaise-right": sofa(1),
  "chaise-left": sofa(-1),
  armchair: sofa(),
  "swivel-armchair": swivelArmchair,
  "wing-chair": wingChair,
  chair,
  "wood-chair": woodChair,
  "shell-chair": shellChair,
  "office-chair": officeChair,
  "bar-stool": barStool,
  pouf,
  bench,
};
