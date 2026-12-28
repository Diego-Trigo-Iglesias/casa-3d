import { describe, expect, it } from "bun:test";
import { Pace } from "../src/scene/Pace";

const repeat = (times: number, action: () => void) => {
  for (let i = 0; i < times; i++) action();
};
const move = (pace: Pace, elapsed: number, times = 60) => {
  let scale = 1;
  repeat(times, () => (scale = pace.previewScale(scale, elapsed)));
  return scale;
};
const CYCLE = 8;
/** Scale of the still image when each sample takes that long. */
const settle = (pace: Pace, sample: number, pause = 0) => {
  let scale = 1;
  for (let done = 0, time = 5000; done <= CYCLE * 2; done++, time += sample) {
    const isPaused = pause > 0 && done === CYCLE + 2;
    if (isPaused) time += pause;
    scale = pace.stillScale(scale, done, 96, CYCLE, time, isPaused ? pause : sample);
  }
  return scale;
};

describe("ritmo de dibujo", () => {
  it("no baja la resolución si lo lento es la pantalla", () => {
    const pace = new Pace();
    repeat(60, () => pace.rest(34.5));
    expect(move(pace, 34.5)).toBe(1);
  });

  it("baja la resolución si la gráfica no llega, pero no sin fin", () => {
    expect(move(new Pace(), 60, 3)).toBeLessThan(1);
    expect(move(new Pace(), 60)).toBe(0.4);
  });

  it("no se fía de un solo fotograma lento ni de las pausas largas", () => {
    const pace = new Pace();
    expect(move(pace, 60, 2)).toBe(1);
    expect(move(pace, 16, 1)).toBe(1);
    expect(move(pace, 60, 2)).toBe(1);
    expect(move(pace, 5000)).toBe(1);
  });

  it("da más muestras a una gráfica libre y menos a una retrasada", () => {
    const pace = new Pace();
    expect(pace.samples(false)).toBe(1);
    repeat(40, () => pace.samples(true));
    expect(pace.samples(true)).toBe(8);
    repeat(40, () => pace.slowDown());
    expect(pace.samples(false)).toBe(1);
  });

  it("dibuja la imagen final con menos píxeles solo si tardaría demasiado", () => {
    expect(settle(new Pace(), 20)).toBe(1);
    expect(settle(new Pace(), 80)).toBeCloseTo(Math.sqrt(4000 / (80 * 96)));
    expect(settle(new Pace(), 900)).toBe(0.6);
  });

  it("no confunde una pestaña oculta con una gráfica lenta", () => {
    expect(settle(new Pace(), 20, 60_000)).toBe(1);
  });
});
