import { describe, expect, it } from "bun:test";
import { fitDistance, halton, standInside, viewDirection } from "../src/scene/framing";
import type { Vec3 } from "../src/data/objects";
import { BACK, roomBounds } from "../src/design/placement";
import { formatCount, formatSize } from "../src/ui/format";

describe("encuadre", () => {
  it("se aleja más cuando la pantalla es estrecha", () => {
    expect(fitDistance(1, 42, 0.5)).toBeGreaterThan(fitDistance(1, 42, 1.6));
  });

  it("no depende del ancho cuando la pantalla es apaisada", () => {
    expect(fitDistance(1, 42, 1.6)).toBeCloseTo(fitDistance(1, 42, 2.4));
  });

  it.each([
    [5, 4.8, 2.6],
    [12, 12, 4.5],
    [1.8, 1.8, 2],
    [3, 9, 2.4],
  ])("no sale de una habitación de %d × %d × %d m, mire hacia donde mire", (width, depth, height) => {
    const room = { width, depth, height };
    const { left, right, back, front } = roomBounds(room);
    const photo = { camera: [width, 1.5, back + depth * 2] as Vec3, ahead: [-0.4, 0, -1] as Vec3 };
    for (const aspect of [0.46, 0.6, 1.33, 2.2])
      for (const from of [undefined, photo]) {
        const { position, target, limits, fov } = standInside(room, aspect, from);
        const reach = position.distanceTo(target);
        for (const turn of [limits.left, 0, limits.right]) {
          if (turn < limits.left || turn > limits.right) continue;
          const x = target.x + reach * Math.sin(turn);
          expect(x).toBeGreaterThan(left);
          expect(x).toBeLessThan(right);
          expect(target.z + reach * Math.cos(turn)).toBeLessThan(front);
        }
        expect(position.z).toBeLessThan(front);
        expect(target.y + reach * Math.sin(limits.up)).toBeLessThan(height);
        expect(fov).toBeLessThanOrEqual(70);
      }
  });

  it("en un móvil enseña casi toda la pared del fondo", () => {
    const { fov, position } = standInside({ width: 4.5, depth: 4.8, height: 2.6 }, 390 / 664);
    const seen = 2 * (position.z - BACK) * Math.tan((fov * Math.PI) / 360) * (390 / 664);
    expect(seen).toBeGreaterThan(3.4);
  });

  it("mira de frente con azimut y elevación cero", () => {
    const { x, y, z } = viewDirection(0, 0);
    expect([x, y, z].map((value) => Math.round(value * 1e6) / 1e6)).toEqual([0, 0, 1]);
  });

  it("reparte las muestras en [0, 1) sin repetirlas", () => {
    const values = Array.from({ length: 64 }, (_, i) => halton(i + 1, 2));
    expect(new Set(values).size).toBe(64);
    expect(values.every((value) => value > 0 && value < 1)).toBe(true);
    expect(values.reduce((sum, value) => sum + value) / 64).toBeCloseTo(0.5, 1);
  });
});

describe("textos de la ficha", () => {
  it("da las medidas en centímetros: ancho, fondo y alto", () => {
    expect(formatSize({ x: 1.81, y: 0.71, z: 0.82 })).toBe("181 × 82 × 71 cm");
  });

  it("separa los miles", () => {
    expect(formatCount(1234567)).toBe("1.234.567");
  });
});
