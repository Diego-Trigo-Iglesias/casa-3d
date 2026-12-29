import { CylinderGeometry } from "three";
import { BOARD, DRAWER, planOf, PLINTH } from "../../design/quote";
import { plain, wood } from "../materials";
import { METAL, SIDES } from "./workshop";
import type { Builder } from "./workshop";

/** Metres that the doors take from the depth. */
const FRONT = 0.02;
const RUNNERS = 0.06;

/** Fitted wardrobe: as many modules as wanted, each with its own inside. */
export const fittedWardrobe: Builder = ({ item, colors, main: front, box, part }) => {
  const { width, height, depth, inner, tall, doors, leaves, parts } = planOf(item);
  const body = wood(colors[1]!);
  const metal = plain(METAL, 0.35, 0.7);
  const chrome = plain("#c9ccce", 0.25, 0.9);
  const isOpen = item.isOpen || !leaves;
  const inset = doors === "sliding" ? RUNNERS : FRONT;
  const deep = depth - inset;
  const z = -inset / 2;
  const floor = PLINTH + BOARD;

  box([width, PLINTH, deep - 0.04], [0, PLINTH / 2, z - 0.02], body);
  box([width, height - PLINTH, 0.008], [0, (height + PLINTH) / 2, -depth / 2 + 0.004], body);
  for (const y of [PLINTH + BOARD / 2, height - BOARD / 2]) box([width, BOARD, deep], [0, y, z], body);
  for (let i = 0; i <= parts.length; i++) {
    const isSide = i === 0 || i === parts.length;
    const x = -width / 2 + BOARD / 2 + i * (inner + BOARD);
    // The sides reach the front, to hide the edge of the doors.
    box(
      [BOARD, tall, isSide && doors === "sliding" ? depth : deep],
      [x, floor + tall / 2, isSide && doors === "sliding" ? 0 : z],
      body,
    );
  }

  parts.forEach(({ shelves, rails, drawers }, i) => {
    const x = -width / 2 + BOARD + inner / 2 + i * (inner + BOARD);
    const shelf = (y: number) => box([inner, BOARD, deep - 0.03], [x, y, z - 0.01], body);
    const rail = (y: number) =>
      part(new CylinderGeometry(0.0125, 0.0125, inner, 20).rotateZ(Math.PI / 2), [x, y, z], chrome);
    const top = floor + tall - Math.min(0.36, tall * 0.2);
    if (!rails) {
      for (let j = 1; j <= shelves; j++) shelf(floor + (j * tall) / (shelves + 1));
      return;
    }
    shelf(top);
    rail(top - 0.07);
    if (rails > 1) rail(floor + (top - floor) / 2 - 0.03);
    for (let j = 0; j < drawers; j++) {
      const y = floor + (j + 0.5) * DRAWER;
      box([inner - 0.006, DRAWER - 0.006, deep - 0.06], [x, y, z - 0.02], body);
      box([Math.min(0.14, inner * 0.4), 0.012, 0.014], [x, y + 0.05, z + deep / 2 - 0.043], metal);
    }
    if (drawers) shelf(floor + drawers * DRAWER + BOARD / 2);
  });

  if (isOpen) return;
  const wide = width / leaves;
  const leafHeight = height - PLINTH - 0.004;
  const y = PLINTH + leafHeight / 2;
  for (let i = 0; i < leaves; i++) {
    const x = (i + 0.5) * wide - width / 2;
    if (doors === "sliding") {
      // One behind the other, with a little of each hidden.
      box([wide + 0.02 - BOARD, leafHeight, 0.018], [x, y, depth / 2 - (i % 2 ? 0.012 : 0.038)], front);
      box(
        [0.022, leafHeight, 0.004],
        [x + (i % 2 ? 1 : -1) * (wide / 2 - 0.03), y, depth / 2 - (i % 2 ? 0.001 : 0.027)],
        metal,
      );
      continue;
    }
    box([wide - 0.004, leafHeight, 0.018], [x, y, depth / 2 - 0.009], front);
    const side = leaves === 1 ? 1 : SIDES[(i + 1) % 2]!;
    box([0.012, 0.22, 0.02], [x + side * (wide / 2 - 0.04), Math.min(y, 1.05), depth / 2 + 0.01], metal);
  }
};
