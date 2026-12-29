import {
  BoxGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  LatheGeometry,
  PlaneGeometry,
  SplineCurve,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { BufferGeometry } from "three";
import type { Vec3 } from "../data/objects";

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

/**
 * Cushion with round edges, fuller in the middle, and with piping around its upper face. It is centred,
 * and faces up.
 */
export const cushion = ([width, height, depth]: Vec3, radius: number): BufferGeometry => {
  const half = [width / 2, height / 2, depth / 2] as const;
  const PUFF = Math.min(0.022, height * 0.14);
  const STEPS = 14;
  const box = new BoxGeometry(2, 2, 2, STEPS, 6, STEPS);
  box.deleteAttribute("normal");
  box.deleteAttribute("uv");
  const body = mergeVertices(box);
  box.dispose();
  const position = body.attributes.position!;
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    // Closer together next to the edges, which are the part that bends.
    const place = point
      .fromBufferAttribute(position, i)
      .toArray()
      .map((t) => Math.sin((t * Math.PI) / 2));
    const inner = place.map((t, axis) =>
      Math.max(-1, Math.min(1, (t * half[axis]!) / (half[axis]! - radius))),
    );
    const core = inner.map((t, axis) => t * (half[axis]! - radius)) as Vec3;
    const out = new Vector3(...(place.map((t, axis) => t * half[axis]! - core[axis]!) as Vec3));
    const [x, , z] = place as Vec3;
    const puff = PUFF * (1 - x ** 4) * (1 - z ** 4) * Math.sign(core[1]);
    position.setXYZ(
      i,
      ...out
        .setLength(radius)
        .add(new Vector3(...core))
        .toArray(),
    );
    position.setY(i, position.getY(i) + puff);
  }
  body.computeVertexNormals();
  body.setAttribute("uv", new Float32BufferAttribute(position.count * 2, 2));

  // On the bend of the upper edge.
  const inset = radius * (1 - Math.SQRT1_2);
  const [right, front] = [width / 2 - inset, depth / 2 - inset];
  const corner = radius * 0.8;
  const line = [0, 1, 2, 3].flatMap((quarter) =>
    [0, 1, 2, 3, 4].map((step) => {
      const angle = ((quarter + step / 4) * Math.PI) / 2;
      const [x, z] = [quarter === 0 || quarter === 3 ? 1 : -1, quarter < 2 ? 1 : -1];
      return new Vector3(
        x * (right - corner) + Math.cos(angle) * corner,
        height / 2 - inset,
        z * (front - corner) + Math.sin(angle) * corner,
      );
    }),
  );
  const piping = new TubeGeometry(new CatmullRomCurve3(line, true, "centripetal"), 96, 0.0055, 6, true);
  return mergeGeometries([body.toNonIndexed(), piping.toNonIndexed()]);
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

/** Seat and back in a single curved sheet, as in moulded plastic chairs. Its lowest point is at `seat`. */
export const shell = (width: number, height: number, depth: number, seat: number): BufferGeometry => {
  const profile = new SplineCurve([
    new Vector2(0.5, -0.02),
    new Vector2(0.34, 0.02),
    new Vector2(0, 0),
    new Vector2(-0.27, 0.06),
    new Vector2(-0.38, 0.3),
    new Vector2(-0.44, 0.65),
    new Vector2(-0.5, 1),
  ]);
  return bend(20, 32, (across, along) => {
    const side = across * 2 - 1;
    const { x: out, y: up } = profile.getPoint(along);
    // Round corners at both ends, and sides that curve towards the person.
    const narrow = 1 - 0.32 * Math.max(0, Math.abs(along * 2 - 1) - 0.72) ** 1.3 * 6 * Math.abs(side);
    const curl = Math.abs(side) ** 2.6;
    const isBack = Math.min(1, Math.max(0, (along - 0.35) / 0.3));
    return [
      side * (width / 2) * (0.96 - 0.1 * isBack) * narrow,
      seat + Math.max(0, up) * (height - seat) + up * 0.05 * (1 - isBack) + curl * 0.07 * (1 - isBack),
      out * depth + curl * 0.09 * isBack,
    ];
  });
};

/** Hanging cloth with folds, thicker towards the bottom. It hangs from y = height. */
export const folds = (width: number, height: number, depth: number): BufferGeometry => {
  const waves = Math.max(2, Math.round(width / 0.13));
  const geometry = bend(waves * 8, 6, (across, along) => {
    const turn = across * waves * Math.PI * 2;
    const size = (depth / 2) * (1 - along * 0.35);
    return [(across - 0.5) * width + Math.sin(turn * 2) * 0.006, along * height, Math.sin(turn) * size];
  });
  // The drawing follows the cloth through its folds, not the side that each one faces.
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) uv!.setXY(i, position!.getX(i) * 1.6, position!.getY(i));
  geometry.userData.isInMetres = true;
  return geometry;
};

/** Bent tube through some points. */
export const tube = (points: Vec3[], radius: number): BufferGeometry =>
  new TubeGeometry(new CatmullRomCurve3(points.map((point) => new Vector3(...point))), 40, radius, 10);

/** Hollow solid of revolution, open at the top, from its outline as shares of the radius and the height. */
export const vessel = (outline: [out: number, up: number][], [width, height, depth]: Vec3): BufferGeometry =>
  new LatheGeometry(
    outline.map(([out, up]) => new Vector2((out * width) / 2, up * height)),
    56,
  ).scale(1, 1, depth / width);
