import { CylinderGeometry, PlaneGeometry } from "three";
import { plain } from "../materials";
import { SIDES } from "./workshop";
import type { Builder } from "./workshop";
import type { Vec3 } from "../../data/objects";

/** Metres of wall that are seen through the hole. */
export const REVEAL = 0.22;

/** Frame, glazing bars and what is seen through them. The wall is behind the piece, and the hole in it. */
const glazed =
  (isDoor = false): Builder =>
  ({ size: [width, height, depth], colors, box, part, sky }) => {
    const frame = plain(colors[0]!, 0.45);
    const wall = -depth / 2 - 0.003;
    const middle = wall - REVEAL / 2;
    const inWall = (size: Vec3, x: number, y: number, z = middle) => box(size, [x, y, z], frame);
    for (const side of SIDES) inWall([0.03, height, REVEAL], (side * (width + 0.03)) / 2, height / 2);
    inWall([width + 0.06, 0.03, REVEAL], 0, height + 0.015);
    if (isDoor) inWall([width, 0.012, REVEAL], 0, 0.006);
    else inWall([width + 0.06, 0.035, REVEAL + 0.015], 0, -0.0025, middle + 0.0075);

    const glass = wall - 0.14;
    const rail = isDoor ? 0.09 : 0.055;
    const leaves = Math.max(1, Math.round(width / 0.9));
    const leaf = width / leaves;
    for (let i = 0; i <= leaves; i++)
      inWall(
        [0.055, height, 0.05],
        Math.min(width / 2 - 0.027, Math.max(0.027 - width / 2, i * leaf - width / 2)),
        height / 2,
        glass,
      );
    inWall([width, 0.055, 0.05], 0, height - 0.03, glass);
    inWall([width, rail, 0.05], 0, rail / 2, glass);
    if (!isDoor && height > 1.1) inWall([width, 0.03, 0.035], 0, height * 0.68, glass);
    if (isDoor)
      part(
        new CylinderGeometry(0.009, 0.009, 0.14, 12),
        [leaves > 1 ? leaf - width / 2 + 0.05 : width / 2 - 0.05, 1, glass + 0.045],
        plain("#b9b9b6", 0.3, 0.8),
      );
    sky(new PlaneGeometry(width, height), [0, height / 2, wall - REVEAL]);
  };

/** Closed door with its architrave. It has two leaves when it is wide. */
const door: Builder = ({ size: [width, height, depth], colors, main, box, part }) => {
  const metal = plain(colors[1]!, 0.3, 0.8);
  const wall = -depth / 2 - 0.003;
  const trim = 0.07;
  for (const side of SIDES)
    box([trim, height, 0.034], [side * (width / 2 - trim / 2), height / 2, wall + 0.017], main);
  box([width - trim * 2, trim, 0.034], [0, height - trim / 2, wall + 0.017], main);
  const inner = width - trim * 2;
  const leaves = width > 1.15 ? 2 : 1;
  const leaf = inner / leaves;
  const tall = height - trim;
  for (let i = 0; i < leaves; i++) {
    const x = (i + 0.5) * leaf - inner / 2;
    box([leaf - 0.005, tall - 0.012, 0.016], [x, tall / 2 + 0.004, wall + 0.008], main);
    // Raised borders that draw two panels.
    const [stile, front] = [Math.min(0.12, leaf * 0.18), wall + 0.019];
    for (const side of SIDES)
      box(
        [stile, tall - 0.012, 0.007],
        [x + side * (leaf / 2 - stile / 2 - 0.003), tall / 2 + 0.004, front],
        main,
      );
    for (const y of [0.09, 0.9, tall - stile / 2 - 0.008])
      box([leaf - stile * 2, y < 0.2 ? 0.17 : stile, 0.007], [x, y, front], main);
    // Two leaves open from the middle.
    const side = leaves > 1 && i > 0 ? -1 : 1;
    const handle = x + side * (leaf / 2 - stile / 2);
    part(
      new CylinderGeometry(0.024, 0.024, 0.01, 24).rotateX(Math.PI / 2),
      [handle, 1.02, front + 0.008],
      metal,
    );
    part(
      new CylinderGeometry(0.009, 0.009, 0.045, 12).rotateX(Math.PI / 2),
      [handle, 1.02, front + 0.03],
      metal,
    );
    box([0.12, 0.018, 0.014], [handle - side * 0.05, 1.02, front + 0.05], metal);
  }
};

export const openings: Record<string, Builder> = {
  window: glazed(),
  "balcony-door": glazed(true),
  door,
};
