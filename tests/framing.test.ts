import { describe, expect, it } from "bun:test";
import { fitDistance, halton, viewDirection } from "../src/scene/framing";
import { formatCount, formatSize } from "../src/ui/format";

describe("encuadre", () => {
  it("se aleja más cuando la pantalla es estrecha", () => {
    expect(fitDistance(1, 42, 0.5)).toBeGreaterThan(fitDistance(1, 42, 1.6));
  });

  it("no depende del ancho cuando la pantalla es apaisada", () => {
    expect(fitDistance(1, 42, 1.6)).toBeCloseTo(fitDistance(1, 42, 2.4));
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
