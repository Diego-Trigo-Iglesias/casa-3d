import { describe, expect, it } from "bun:test";
import type { Vec3 } from "../src/data/objects";
import { emptyDesign } from "../src/data/salon";
import { createItem } from "../src/design/design";
import { footprint } from "../src/design/placement";
import { moveApart, seatAround } from "../src/photo/arrange";

const { room } = emptyDesign();
const table = createItem("table", [0, 0, 0]);
const chair = (x: number, z: number) => createItem("wood-chair", [x, 0, z] as Vec3);

describe("sillas alrededor de una mesa", () => {
  it.each([
    ["delante", 0.1, 0.8, 180],
    ["detrás", -0.2, -0.7, 0],
    ["a la izquierda", -1.1, 0.1, 90],
    ["a la derecha", 1, -0.1, 270],
  ])("la que está %s mira a la mesa y queda centrada y pegada a ella", (_, x, z, yaw) => {
    const [, seated] = seatAround([table, chair(x, z)], room);
    expect(seated!.yaw).toBe(yaw);
    const isAcross = yaw % 180 !== 0;
    const [half, own] = [footprint(table), footprint(seated!)];
    const [along, away] = isAcross
      ? [seated!.position[2], Math.abs(seated!.position[0]) - half.x + own.x]
      : [seated!.position[0], Math.abs(seated!.position[2]) - half.z + own.z];
    expect(along).toBeCloseTo(0);
    // Under the table, but only the front of the seat.
    expect(away).toBeGreaterThan(0.2);
    expect(away).toBeLessThan(own.x + own.z);
  });

  it("reparte las del mismo lado sin que se pisen y pasa enfrente la que no cabe", () => {
    const seats = seatAround([table, ...[0, 0.1, 0.2, 0.3].map((x) => chair(x, 0.7))], room).slice(1);
    const front = seats.filter(({ yaw }) => yaw === 180).map(({ position }) => position[0]);
    expect(front).toHaveLength(3);
    front.sort((a, b) => a - b);
    expect(front[1]! - front[0]!).toBeGreaterThanOrEqual(0.44);
    expect(seats.filter(({ yaw }) => yaw === 0)).toHaveLength(1);
  });

  it("separa de la pared la mesa que tiene a alguien detrás", () => {
    const back = createItem("table", [0, 0, -1.8]);
    const [moved, seated] = seatAround([back, chair(0, -2)], room);
    const gap = moved!.position[2] - footprint(moved!).z - (seated!.position[2] - footprint(seated!).z);
    expect(seated!.yaw).toBe(0);
    expect(gap).toBeGreaterThan(0.2);
  });

  it("deja donde está la que no tiene mesa cerca", () => {
    const alone = chair(-1.5, 1.9);
    expect(seatAround([table, alone], room)[1]).toBe(alone);
  });
});

describe("muebles que se pisan", () => {
  it("separa dos mesas por el camino más corto", () => {
    const other = createItem("table", [1.2, 0, 0.1]);
    const moved = moveApart(other, [table], room);
    expect(moved.position[0]).toBeCloseTo(1.3, 1);
    expect(moved.position[2]).toBeCloseTo(0.1);
  });

  it("no separa de la pared lo que está contra ella", () => {
    const back = createItem("table", [0, 0, -1.8]);
    const chest = createItem("drawers", [0.6, 0, -1.98]);
    const moved = moveApart(chest, [back], room);
    expect(moved.position[2]).toBeCloseTo(chest.position[2]);
    expect(moved.position[0] - footprint(moved).x).toBeCloseTo(0.7);
  });
});
