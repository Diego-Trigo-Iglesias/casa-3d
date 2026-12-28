import { describe, expect, it } from "bun:test";
import { hitPlane, solveView } from "../src/photo/geometry";
import type { Point, Quad } from "../src/photo/geometry";
import { copyRug, placeRug } from "../src/photo/rug";

// The browser has it; the tests run without one.
globalThis.ImageData ??= class {
  data: Uint8ClampedArray;
  constructor(
    public width: number,
    public height: number,
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }
} as unknown as typeof ImageData;

const photo = { width: 600, height: 450 };
const wall: Quad = [
  [100, 60],
  [500, 60],
  [500, 310],
  [100, 310],
];
const view = solveView(wall, photo, 2.5)!;
const rug = { left: 1, right: 3, far: 0.6, near: 1.8 };

const isOnRug = (x: number, y: number) => {
  const hit = hitPlane(view, [x, y], 1, 0);
  return Boolean(hit && hit[0] > rug.left && hit[0] < rug.right && hit[2] > rug.far && hit[2] < rug.near);
};
/** A table hides one of the ends of the rug. */
const isHidden = ([x]: Point) => x > view.toPhoto([2.6, 0, 1.2])![0];
const has = (x: number, y: number) => isOnRug(x, y) && !isHidden([x, y]);
const corners = [
  [rug.left, rug.far],
  [rug.right, rug.far],
  [rug.right, rug.near],
  [rug.left, rug.near],
].map(([x, z]) => view.toPhoto([x!, 0, z!])!);
const box = {
  xmin: Math.min(...corners.map(([x]) => x)),
  xmax: Math.max(...corners.map(([x]) => x)),
  ymin: Math.min(...corners.map(([, y]) => y)),
  ymax: Math.max(...corners.map(([, y]) => y)),
};

describe("alfombra de la foto", () => {
  it("vuelve a la foto desde el punto del suelo que se ve en ella", () => {
    const [x, y] = view.toPhoto(hitPlane(view, [320, 400], 1, 0)!)!;
    expect(x).toBeCloseTo(320, 4);
    expect(y).toBeCloseTo(400, 4);
    expect(view.toPhoto([1, 1, view.camera[2] + 1])).toBeNull();
  });

  it("la mide por su contorno", () => {
    const place = placeRug(view, { id: "rug", box, has: isOnRug })!;
    for (const side of ["left", "right", "far", "near"] as const)
      expect(Math.abs(place[side] - rug[side])).toBeLessThan(0.08);
  });

  it("copia su dibujo desde arriba y completa por simetría lo que tapa un mueble", () => {
    const image = new ImageData(photo.width, photo.height);
    for (let y = 0; y < photo.height; y++)
      for (let x = 0; x < photo.width; x++) {
        const hit = hitPlane(view, [x, y], 1, 0);
        // Red border of 30 cm on the short sides, and blue in the middle.
        const isBorder = hit && (hit[0] < rug.left + 0.3 || hit[0] > rug.right - 0.3);
        const color = isHidden([x, y]) ? [0, 255, 0] : isBorder ? [200, 0, 0] : [0, 0, 200];
        image.data.set([...color, 255], (y * photo.width + x) * 4);
      }
    const copy = copyRug(image, view, rug, has)!;
    const at = (u: number, v: number) => {
      const start = (Math.floor(v * copy.height) * copy.width + Math.floor(u * copy.width)) * 4;
      return [...copy.data.slice(start, start + 3)];
    };
    expect(copy.width / copy.height).toBeCloseTo(2 / 1.2, 1);
    expect(at(0.08, 0.5)).toEqual([200, 0, 0]);
    expect(at(0.5, 0.5)).toEqual([0, 0, 200]);
    expect(at(0.92, 0.5)).toEqual([200, 0, 0]);
  });

  it("no la copia si casi no se ve", () => {
    const image = new ImageData(photo.width, photo.height);
    expect(copyRug(image, view, rug, (x, y) => isOnRug(x, y) && x < corners[3]![0] + 40)).toBeNull();
  });
});
