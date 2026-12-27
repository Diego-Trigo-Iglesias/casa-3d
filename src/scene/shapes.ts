import { LatheGeometry, PlaneGeometry, Vector2 } from "three";
import type { BufferGeometry } from "three";

/** Moves each point of a grid. `across` and `along` go from 0 to 1. */
const bend = (columns: number, rows: number, place: (across: number, along: number) => number[]) => {
  const geometry = new PlaneGeometry(1, 1, columns, rows);
  const position = geometry.attributes.position!;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = place(position.getX(i) + 0.5, position.getY(i) + 0.5) as [number, number, number];
    position.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  return geometry;
};

/** Solid of revolution with a round edge, standing on the floor. It can be oval. */
export const disc = (width: number, height: number, depth: number, edge: number): BufferGeometry => {
  const radius = width / 2;
  const round = Math.min(edge, height / 2, radius);
  const corner = (y: number, from: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const angle = from + (i / 5) * (Math.PI / 2);
      return new Vector2(radius - round + Math.cos(angle) * round, y + Math.sin(angle) * round);
    });
  const profile = [
    new Vector2(0, 0),
    ...corner(round, -Math.PI / 2),
    ...corner(height - round, 0),
    new Vector2(0, height),
  ];
  return new LatheGeometry(profile, 56).scale(1, 1, depth / width);
};

/** Distance between the buttons of a padded back. */
const PITCH = 0.17;
const PUFF = 0.024;

/**
 * Buttoned padding that goes up from the seat and rolls backwards, as in a Chester sofa. It faces
 * +z, with the roll behind z = 0 and its base at y = 0.
 */
export const buttoned = (length: number, rise: number, radius: number): BufferGeometry => {
  const roll = radius - PUFF;
  const total = rise + roll * Math.PI;
  const columns = Math.max(2, Math.round(length / PITCH));
  const rows = Math.max(2, Math.round(total / PITCH));
  return bend(columns * 8, rows * 8, (across, along) => {
    const [a, b] = [across * columns, along * rows];
    // The creases join the buttons in diamonds, and are deepest at each button.
    const [first, second] = [(a + b) / 2, (a - b) / 2].map((turn) => Math.abs(Math.sin(turn * Math.PI))) as [
      number,
      number,
    ];
    const puff = PUFF * (0.6 * Math.sqrt(first * second) + 0.4 * Math.max(first, second));
    const x = (across - 0.5) * length;
    const up = along * total;
    if (up < rise) return [x, up, puff - PUFF];
    const angle = (up - rise) / roll;
    return [x, rise + Math.sin(angle) * (roll + puff), Math.cos(angle) * (roll + puff) - radius];
  });
};

/** Padded wall that wraps a round seat, high behind and low at the front, where it is open. */
export const tub = (
  [width, depth]: [number, number],
  thickness: number,
  { base, back, arm }: { base: number; back: number; arm: number },
): BufferGeometry => {
  const REACH = 2.25;
  return bend(56, 20, (across, along) => {
    const side = across * 2 - 1;
    const angle = side * REACH;
    const lift = (1 + Math.cos(Math.min(1, Math.abs(side) * 1.15) * Math.PI)) / 2;
    const top = arm + (back - arm) * lift;
    // The ends close in a curve.
    const close = Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(side) - 0.9) / 0.1) ** 2));
    const turn = -along * Math.PI * 2;
    const [out, up] = [Math.cos(turn), Math.sin(turn)].map(
      (value) => Math.sign(value) * Math.sqrt(Math.abs(value)),
    ) as [number, number];
    const inset = (thickness / 2) * (1 - out * close);
    const y = (top + base) / 2 + ((top - base) / 2) * up * (0.6 + 0.4 * close);
    return [Math.sin(angle) * (width / 2 - inset), y, -Math.cos(angle) * (depth / 2 - inset)];
  });
};
