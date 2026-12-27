import type { Vec3 } from "../../data/objects";
import { cloth, wood } from "../materials";
import { DARK_WOOD, legs, SIDES } from "./workshop";
import type { Builder, Workshop } from "./workshop";

const LINEN = "#f3efe8";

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

/** Mattress with its cover and a pillow at the back. `top`: height of the frame that holds it. */
const makeBed = ({ size: [width, , depth], colors, soft }: Workshop, top: number) => {
  const linen = cloth(LINEN);
  const [wide, long] = [width - 0.12, depth - 0.12];
  soft([wide, 0.14, long], [0, top + 0.07, 0], linen, 0.05);
  soft([wide + 0.012, 0.13, long * 0.66], [0, top + 0.09, long * 0.17], cloth(colors[0]!), 0.045);
  soft([wide * 0.7, 0.1, 0.3], [0, top + 0.17, -long / 2 + 0.22], linen, 0.05, [0.2, 0, 0]);
};

const bunkBed: Builder = (workshop) => {
  const { size, colors, box } = workshop;
  const [width, height, depth] = size;
  const frame = wood(colors[1]!);
  const post = 0.06;
  const upper = height - 0.42;
  legs(workshop, height, post, frame);
  for (const level of [0.3, upper]) {
    box([width - post, 0.1, depth - post], [0, level - 0.05, 0], frame);
    makeBed(workshop, level);
  }
  const rail = [height - 0.05, height - 0.17];
  for (const y of rail) {
    for (const z of SIDES) box([width - post, 0.07, 0.025], [0, y, z * (depth / 2 - post)], frame);
    box([0.025, 0.07, depth - post], [-width / 2 + post, y, 0], frame);
    // The side of the ladder is open at the foot.
    box([0.025, 0.07, depth * 0.72], [width / 2 - post, y, -depth * 0.13], frame);
  }
  const ladder = depth / 2 - 0.3;
  for (const side of SIDES)
    box([0.035, height, 0.045], [width / 2 - 0.018, height / 2, ladder + side * 0.19], frame);
  for (let y = 0.28; y < upper; y += 0.26) box([0.03, 0.035, 0.38], [width / 2 - 0.018, y, ladder], frame);
};

const crib: Builder = (workshop) => {
  const { size, colors, box } = workshop;
  const [width, height, depth] = size;
  const frame = wood(colors[1]!);
  const post = 0.045;
  const low = 0.3;
  legs(workshop, height, post, frame);
  box([width - post, 0.05, depth - post], [0, low - 0.025, 0], frame);
  makeBed(workshop, low);
  const bars = (length: number, place: (along: number) => Vec3) => {
    const count = Math.round(length / 0.09);
    for (let i = 1; i < count; i++) {
      const [x, , z] = place((i / count - 0.5) * length);
      box([0.016, height - low, 0.016], [x, (height + low) / 2 - 0.02, z], frame);
    }
  };
  for (const side of SIDES) {
    const [x, z] = [side * (width / 2 - post), side * (depth / 2 - post)];
    box([0.035, 0.045, depth - post], [x, height - 0.03, 0], frame);
    box([width - post, 0.045, 0.035], [0, height - 0.03, z], frame);
    bars(depth - post * 2, (along) => [x, 0, along]);
    bars(width - post * 2, (along) => [along, 0, z]);
  }
};

export const beds: Record<string, Builder> = {
  bed: bed(),
  "padded-bed": bed(true),
  "bunk-bed": bunkBed,
  crib,
};
