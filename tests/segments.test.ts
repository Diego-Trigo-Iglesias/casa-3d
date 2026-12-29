import { describe, expect, it } from "bun:test";
import { findPictures, openScene, readSegments } from "../src/photo/segments";
import { suggestPieces, trust } from "../src/photo/suggest";
import type { Detection } from "../src/photo/suggest";

const [COLUMNS, ROWS, KINDS] = [80, 60, 134];
const [COUCH, TABLE, LAMP, WALL, FLOOR, CARPET, NOTHING] = [57, 60, 92, 131, 87, 132, 133];
type Shape = (x: number, y: number) => boolean;
const box =
  (left: number, top: number, right: number, bottom: number): Shape =>
  (x, y) =>
    x >= left && x < right && y >= top && y < bottom;

/** What the network would answer if it saw these things. The first ones are seen more clearly. */
const answer = (...things: [kind: number, shape: Shape][]) => {
  const classes = new Float32Array(things.length * KINDS);
  const masks = new Float32Array(things.length * COLUMNS * ROWS).fill(-5);
  things.forEach(([kind, shape], i) => {
    classes[i * KINDS + kind] = 12 - i;
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLUMNS; x++) if (shape(x, y)) masks[(i * ROWS + y) * COLUMNS + x] = 6;
  });
  return readSegments({ classes, masks, count: things.length }, COLUMNS, ROWS);
};
const labels = (map: ReturnType<typeof answer>) => map.segments.map(({ label }) => label);

describe("siluetas", () => {
  const wall = [WALL, box(0, 0, 80, 40)] as const;
  const floor = [FLOOR, box(0, 40, 80, 60)] as const;

  it("da a cada cosa su recuadro y su contorno en los píxeles de la foto", () => {
    const map = answer([COUCH, box(10, 30, 50, 50)], [...wall], [...floor]);
    const { detections, labelAt } = openScene(map, { width: 800, height: 600 });
    expect(detections).toHaveLength(1);
    expect(detections[0]!.box).toEqual({ xmin: 100, ymin: 300, xmax: 500, ymax: 500 });
    expect(detections[0]!.has!(300, 400)).toBe(true);
    expect(detections[0]!.has!(300, 200)).toBe(false);
    expect([labelAt(300, 200), labelAt(300, 400), labelAt(700, 590)]).toEqual([
      "Wall",
      "Couch",
      "Wood floor",
    ]);
  });

  it("separa las lámparas, que la red junta, pero no un sofá que tapa otra cosa", () => {
    const lamps: Shape = (x, y) => box(5, 5, 12, 12)(x, y) || box(60, 5, 67, 12)(x, y);
    const couch: Shape = (x, y) => box(10, 30, 70, 50)(x, y) && !box(35, 30, 40, 50)(x, y);
    expect(labels(answer([LAMP, lamps], [COUCH, couch]))).toEqual(["Lamp", "Lamp", "Couch"]);
  });

  it("no ve nada donde la red dice que no hay nada, ni en las motas", () => {
    expect(labels(answer([NOTHING, box(0, 0, 80, 60)], [COUCH, box(3, 3, 5, 5)]))).toEqual([]);
  });

  it("toma por moqueta una alfombra sin otro suelo a la vista", () => {
    const map = answer([...wall], [CARPET, box(0, 40, 80, 60)]);
    const { detections, labelAt } = openScene(map, { width: 80, height: 60 });
    expect(detections).toEqual([]);
    expect(labelAt(40, 50)).toBe("Carpet floor");
  });

  it("encuentra los cuadros de la pared, pero no las sombras", () => {
    const colors = new Float32Array(COLUMNS * ROWS * 3);
    const frame = box(20, 8, 34, 20);
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLUMNS; x++) {
        // A soft shadow in the right half.
        const shade = 200 - Math.max(0, 40 - Math.abs(x - 60) * 3);
        colors.fill(frame(x, y) ? 60 : shade, (y * COLUMNS + x) * 3, (y * COLUMNS + x + 1) * 3);
      }
    const { segments } = findPictures(answer([...wall], [...floor]), colors);
    const pictures = segments.filter(({ label }) => label === "Picture");
    expect(pictures).toHaveLength(1);
    const { xmin, ymin, xmax, ymax } = pictures[0]!.box;
    [xmin - 20, ymin - 8, xmax - 34, ymax - 20].forEach((miss) => expect(Math.abs(miss)).toBeLessThan(2));
  });
});

describe("formas por la silueta", () => {
  const see = (kind: number, shape: Shape) =>
    openScene(answer([kind, shape]), { width: 800, height: 600 }).detections;
  const pieces = (seen: Detection[]) => suggestPieces(seen, { middle: 250, foot: 420 }).map(({ id }) => id);

  it("distingue una mesa redonda de una rectangular", () => {
    const oval: Shape = (x, y) => ((x - 40) / 25) ** 2 + ((y - 38) / 9) ** 2 < 1 || box(37, 38, 43, 56)(x, y);
    expect(pieces(see(TABLE, oval))).toEqual(["round-table"]);
    expect(pieces(see(TABLE, box(15, 30, 65, 50)))).toEqual(["table"]);
  });

  it("reconoce un Chester por los brazos, tan altos como el respaldo", () => {
    const low: Shape = (x, y) => box(10, 30, 70, 52)(x, y) && (y > 37 || (x > 18 && x < 62));
    expect(pieces(see(COUCH, box(10, 30, 70, 52)))).toEqual(["chester"]);
    expect(pieces(see(COUCH, low))).toEqual(["sofa"]);
  });

  it("no pone los muebles que solo están reflejados en un espejo", () => {
    const at = (label: string, xmin: number, xmax: number) => ({
      label,
      score: 0.9,
      box: { xmin, xmax, ymin: 100, ymax: 300 },
    });
    const seen = [at("Mirror", 100, 500), at("Bed", 200, 400), at("Bed", 600, 900), at("Vase", 200, 220)];
    expect(trust(seen)).toEqual([seen[0]!, seen[2]!, seen[3]!]);
  });
});
