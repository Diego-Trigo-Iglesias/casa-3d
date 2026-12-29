import { describe, expect, it } from "bun:test";
import { gaps, wallGeometry } from "../src/scene/room";

type Point = [x: number, y: number];

const area = (holes: Parameters<typeof wallGeometry>[2]) => {
  const { index, attributes } = wallGeometry(4, 2.5, holes);
  const { position } = attributes;
  let sum = 0;
  for (let i = 0; i < index!.count; i += 3) {
    const [[ax, ay], [bx, by], [cx, cy]] = [0, 1, 2].map((corner) => {
      const at = index!.getX(i + corner);
      return [position!.getX(at), position!.getY(at)];
    }) as [Point, Point, Point];
    const twice = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    // Seen from inside, every triangle turns the same way.
    expect(twice).toBeGreaterThan(0);
    sum += twice / 2;
  }
  return sum;
};

describe("huecos de las paredes", () => {
  it("recorta puertas y ventanas, también si se tocan o se salen", () => {
    expect(area([])).toBeCloseTo(10);
    expect(area([{ wall: "back", x: [-1, 0], y: [1, 2] }])).toBeCloseTo(9);
    expect(
      area([
        { wall: "back", x: [-1, 0], y: [1, 2] },
        { wall: "back", x: [-0.5, 0.5], y: [1, 2] },
      ]),
    ).toBeCloseTo(8.5);
    expect(area([{ wall: "back", x: [1.5, 3], y: [0, 2] }])).toBeCloseTo(9);
  });

  it("deja el rodapié entre las puertas", () => {
    expect(gaps(4, [])).toEqual([[-2, 2]]);
    expect(gaps(4, [{ x: [0, 1] }, { x: [-2, -1] }])).toEqual([
      [-1, 0],
      [1, 2],
    ]);
  });
});
