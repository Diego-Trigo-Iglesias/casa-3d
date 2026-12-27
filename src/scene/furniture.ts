import {
  CylinderGeometry,
  DoubleSide,
  LatheGeometry,
  MeshStandardMaterial,
  PlaneGeometry,
  TorusGeometry,
  Vector2,
} from "three";
import type { BufferGeometry, Material } from "three";
import type { Vec3 } from "../data/objects";
import { SEAT_HEIGHT } from "../photo/suggest";
import { cloth, plain, wood } from "./materials";
import { buttoned, disc, tub } from "./shapes";

/** Tools that a builder uses to add parts. Positions are the centre of each part. */
export interface Workshop {
  size: Vec3;
  colors: string[];
  box: (size: Vec3, position: Vec3, material: Material, turn?: Vec3) => void;
  /** Box with round edges. */
  soft: (size: Vec3, position: Vec3, material: Material, radius: number, turn?: Vec3) => void;
  part: (geometry: BufferGeometry, position: Vec3, material: Material, turn?: Vec3) => void;
  /** Lampshade: lets light through at night. */
  shade: (geometry: BufferGeometry, position: Vec3, color: string) => void;
}
type Builder = (workshop: Workshop) => void;

const SIDES = [-1, 1] as const;
const METAL = "#3a3633";
const LINEN = "#f3efe8";
const DARK_WOOD = "#4a3a2e";

const legs = (
  { size: [width, , depth], box }: Workshop,
  height: number,
  thickness: number,
  material: Material,
) => {
  for (const x of SIDES)
    for (const z of SIDES)
      box(
        [thickness, height, thickness],
        [x * (width / 2 - thickness), height / 2, z * (depth / 2 - thickness)],
        material,
      );
};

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

/** Lean of the legs that open towards the floor, in radians. */
const LEAN = 0.16;

/** Four legs that open towards the floor, under a round top. `spread`: share of the piece they take there. */
const splayedLegs = (
  { size: [width, , depth], part }: Workshop,
  height: number,
  thickness: number,
  spread: number,
  material: Material,
) => {
  const drop = height * Math.tan(LEAN);
  for (const x of SIDES)
    for (const z of SIDES) {
      const footX = (x * (width * spread - thickness)) / 2;
      const footZ = (z * (depth * spread - thickness)) / 2;
      const turn: Vec3 = [-z * LEAN, 0, x * LEAN];
      part(
        new CylinderGeometry(thickness / 2, thickness * 0.35, height / Math.cos(LEAN), 16),
        [footX - (x * drop) / 2, height / 2, footZ - (z * drop) / 2],
        material,
        turn,
      );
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

/** Round table on a single flared foot. */
const roundTable: Builder = ({ size: [width, height, depth], colors, part }) => {
  part(disc(width, 0.03, depth, 0.012), [0, height - 0.03, 0], wood(colors[0]!));
  const foot = Math.min(width, depth) * 0.29;
  const profile = [
    [0, 0],
    [1, 0],
    [1, 0.012],
    [0.82, 0.03],
    [0.5, 0.075],
    [0.27, 0.16],
    [0.17, 0.32],
    [0.15, 0.55],
    [0.18, 0.78],
    [0.29, 0.93],
    [0.42, 1],
  ].map(([out, up]) => new Vector2(out! * foot, up! * (height - 0.03)));
  part(new LatheGeometry(profile, 48), [0, 0, 0], plain(colors[1]!, 0.35));
};

const roundCoffeeTable: Builder = (workshop) => {
  const { size, colors, part } = workshop;
  const [width, height, depth] = size;
  splayedLegs(workshop, height - 0.03, 0.045, 0.7, wood(colors[1]!));
  part(disc(width, 0.035, depth, 0.014), [0, height - 0.035, 0], wood(colors[0]!));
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

const pouf: Builder = (workshop) => {
  const [width, height, depth] = workshop.size;
  legs(workshop, 0.08, 0.04, wood(workshop.colors[1]!));
  workshop.soft([width, height - 0.07, depth], [0, height / 2 + 0.035, 0], cloth(workshop.colors[0]!), 0.06);
};

const bed =
  (isPadded = false): Builder =>
  (workshop) => {
    const { size, colors, box, soft } = workshop;
    const [width, height, depth] = size;
    const frame = (isPadded ? cloth : wood)(colors[1]!);
    const linen = cloth(LINEN);
    const headboard = isPadded ? 0.1 : 0.06;
    const length = depth - headboard;
    const base = 0.3;
    const mattress = 0.22;
    const top = base + mattress;
    if (isPadded) {
      const channels = Math.max(2, Math.round(width / 0.19));
      const wide = width / channels;
      box([width - 0.03, height - 0.03, 0.05], [0, height / 2, -depth / 2 + 0.025], frame);
      for (let i = 0; i < channels; i++)
        soft(
          [wide, height, headboard - 0.01],
          [(i + 0.5) * wide - width / 2, height / 2, -depth / 2 + headboard / 2 + 0.005],
          frame,
          0.035,
        );
      soft([width, base - 0.06, length], [0, base / 2 + 0.03, headboard / 2], frame, 0.03);
    } else {
      box([width, height, headboard], [0, height / 2, -depth / 2 + headboard / 2], frame);
      box([width, 0.18, length], [0, base - 0.09, headboard / 2], frame);
    }
    legs(workshop, base - 0.18, 0.06, isPadded ? wood(DARK_WOOD) : frame);
    soft([width - 0.04, mattress, length - 0.04], [0, base + mattress / 2, headboard / 2], linen, 0.06);
    const covered = length * 0.68;
    soft(
      [width + 0.02, 0.24, covered],
      [0, top - 0.07, depth / 2 - covered / 2 - 0.005],
      cloth(colors[0]!),
      0.045,
    );
    soft([width + 0.028, 0.246, 0.26], [0, top - 0.064, depth / 2 - covered + 0.1], linen, 0.045);
    const pillows = width > 1.2 ? 2 : 1;
    for (let i = 0; i < pillows; i++) {
      const x = (i - (pillows - 1) / 2) * (width / 2);
      const wide = Math.min(0.68, width / pillows - 0.08);
      soft([wide, 0.15, 0.42], [x, top + 0.08, -depth / 2 + headboard + 0.27], linen, 0.07, [0.28, 0, 0]);
    }
  };

const table: Builder = (workshop) => {
  const { size, colors, box } = workshop;
  const [width, height, depth] = size;
  const frame = wood(colors[1]!);
  const thickness = 0.035;
  box([width, thickness, depth], [0, height - thickness / 2, 0], wood(colors[0]!));
  legs(workshop, height - thickness, 0.055, frame);
  const apron = Math.min(0.08, height * 0.15);
  for (const side of SIDES) {
    box([width - 0.16, apron, 0.02], [0, height - thickness - apron / 2, side * (depth / 2 - 0.055)], frame);
    box([0.02, apron, depth - 0.16], [side * (width / 2 - 0.055), height - thickness - apron / 2, 0], frame);
  }
};

const coffeeTable: Builder = (workshop) => {
  const { size, colors, box } = workshop;
  const [width, height, depth] = size;
  box([width, 0.04, depth], [0, height - 0.02, 0], wood(colors[0]!));
  box([width - 0.14, 0.02, depth - 0.14], [0, 0.13, 0], wood(colors[0]!));
  legs(workshop, height - 0.04, 0.05, wood(colors[1]!));
};

/** Piece with a body and fronts in a grid: chests, bedside tables, sideboards and wardrobes. */
const cabinet =
  ({
    foot,
    column,
    row,
    isDoor = false,
  }: {
    foot: number;
    column: number;
    row: number;
    isDoor?: boolean;
  }): Builder =>
  (workshop) => {
    const { size, colors, box } = workshop;
    const [width, height, depth] = size;
    const body = wood(colors[1]!);
    const front = wood(colors[0]!);
    const metal = plain(METAL, 0.35, 0.7);
    legs(workshop, foot, 0.04, body);
    box([width, height - foot, depth - 0.02], [0, (height + foot) / 2, -0.01], body);
    const columns = Math.max(1, Math.round(width / column));
    const rows = isDoor ? 1 : Math.max(1, Math.round((height - foot) / row));
    const wide = (width - 0.03) / columns;
    const tall = (height - foot - 0.03) / rows;
    for (let i = 0; i < columns; i++) {
      const x = (i + 0.5) * wide - (width - 0.03) / 2;
      for (let j = 0; j < rows; j++) {
        const y = foot + 0.015 + (j + 0.5) * tall;
        box([wide - 0.006, tall - 0.006, 0.02], [x, y, depth / 2 - 0.01], front);
        // The handles of each pair of doors meet in the middle.
        const side = i % 2 === 0 ? 1 : -1;
        if (isDoor)
          box(
            [0.012, Math.min(0.2, tall * 0.4), 0.02],
            [x + side * (wide / 2 - 0.04), y, depth / 2 + 0.01],
            metal,
          );
        else box([Math.min(0.14, wide * 0.4), 0.012, 0.02], [x, y + tall * 0.18, depth / 2 + 0.01], metal);
      }
    }
  };

const bookcase: Builder = ({ size: [width, height, depth], colors, box }) => {
  const boards = wood(colors[0]!);
  const thickness = 0.022;
  for (const side of SIDES)
    box([thickness, height, depth], [(side * (width - thickness)) / 2, height / 2, 0], boards);
  box([width - thickness * 2, height, 0.01], [0, height / 2, -depth / 2 + 0.005], wood(colors[1]!));
  const levels = Math.max(1, Math.round((height - 0.06) / 0.36));
  for (let i = 0; i <= levels; i++) {
    const y = 0.05 + (i * (height - 0.05 - thickness)) / levels + thickness / 2;
    box([width - thickness * 2, thickness, depth - 0.012], [0, y, 0.005], boards);
  }
  const columns = Math.max(1, Math.round(width / 0.8));
  for (let i = 1; i < columns; i++)
    box(
      [thickness, height - 0.05, depth - 0.02],
      [(i / columns - 0.5) * width, height / 2 + 0.025, 0.002],
      boards,
    );
};

const television: Builder = ({ size: [width, height, depth], box, part }) => {
  const foot = 0.05;
  const plastic = plain("#141414", 0.5);
  box([width, height - foot, 0.03], [0, (height + foot) / 2, 0], plastic);
  const screen = new PlaneGeometry(width - 0.02, height - foot - 0.02);
  part(screen, [0, (height + foot) / 2, 0.0155], plain("#050607", 0.12));
  for (const side of SIDES) box([0.03, foot, depth], [side * width * 0.32, foot / 2, 0], plastic);
};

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

export const builders: Record<string, Builder> = {
  sofa: sofa(),
  chester,
  "chaise-right": sofa(1),
  "chaise-left": sofa(-1),
  armchair: sofa(),
  "swivel-armchair": swivelArmchair,
  chair,
  "office-chair": officeChair,
  "bar-stool": barStool,
  pouf,
  bed: bed(),
  "padded-bed": bed(true),
  table,
  "round-table": roundTable,
  "coffee-table": coffeeTable,
  "round-coffee-table": roundCoffeeTable,
  nightstand: cabinet({ foot: 0.12, column: 0.8, row: 0.22 }),
  drawers: cabinet({ foot: 0.1, column: 0.6, row: 0.22 }),
  sideboard: cabinet({ foot: 0.12, column: 0.5, row: 1, isDoor: true }),
  wardrobe: cabinet({ foot: 0.05, column: 0.5, row: 1, isDoor: true }),
  bookcase,
  tv: television,
  "floor-lamp": standingLamp(0.2, 0.011),
  "table-lamp": standingLamp(0.45, 0.012),
  "ceiling-lamp": ceilingLamp,
  "wall-lamp": wallLamp,
  plant,
  "small-plant": plant,
  vase,
  mirror,
  cushion,
};
