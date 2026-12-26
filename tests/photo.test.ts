import { paintAll } from "../src/design/design";
import { describe, expect, it } from "vitest";
import { footprint, roomBounds } from "../src/design/placement";
import { hitPlane, solveView } from "../src/photo/geometry";
import type { Point, Quad } from "../src/photo/geometry";
import { buildDesign, suggestPieces } from "../src/photo/suggest";
import type { Detection } from "../src/photo/suggest";

const image = { width: 1200, height: 900 };
const look = { walls: paintAll("#ffffff"), floor: "wood", ground: "#ffffff" } as const;

/** Photographs a room 4 m wide and 2.5 m high: the reverse of what the code has to work out. */
const camera = (turn: number, tilt: number) => {
  const [cx, cy, cz] = [2.2, 1.5, 4];
  const focal = (1200 * 26) / 36;
  return (x: number, y: number, z: number): Point => {
    const [dx, dy, dz] = [x - cx, y - cy, cz - z];
    const side = dx * Math.cos(turn) - dz * Math.sin(turn);
    const ahead = dx * Math.sin(turn) + dz * Math.cos(turn);
    const up = dy * Math.cos(tilt) + ahead * Math.sin(tilt);
    const forward = ahead * Math.cos(tilt) - dy * Math.sin(tilt);
    return [600 + (focal * side) / forward, 450 - (focal * up) / forward];
  };
};
const wallOf = (shoot: ReturnType<typeof camera>): Quad => [
  shoot(0, 2.5, 0),
  shoot(4, 2.5, 0),
  shoot(4, 0, 0),
  shoot(0, 0, 0),
];
const detection = (label: string, xmin: number, ymin: number, xmax: number, ymax: number): Detection => ({
  label,
  score: 0.9,
  box: { xmin, ymin, xmax, ymax },
});

describe("geometría de la foto", () => {
  it.each([
    ["de frente", 0, 0],
    ["girada", 0.3, 0],
    ["girada e inclinada", -0.25, 0.15],
  ])("recupera la sala y la cámara con la foto %s", (_, turn, tilt) => {
    const shoot = camera(turn, tilt);
    const view = solveView(wallOf(shoot), image, 2.5)!;
    expect(view.wallWidth).toBeCloseTo(4, 3);
    [2.2, 1.5, 4].forEach((value, i) => expect(view.camera[i]).toBeCloseTo(value, 3));
    const floor = hitPlane(view, shoot(1, 0, 1.5), 1, 0)!;
    [1, 0, 1.5].forEach((value, i) => expect(floor[i]).toBeCloseTo(value, 3));
  });

  it.each<[string, Quad]>([
    [
      "cruzadas",
      [
        [0, 0],
        [900, 600],
        [900, 0],
        [0, 600],
      ],
    ],
    [
      "alineadas",
      [
        [0, 0],
        [300, 300],
        [600, 600],
        [900, 900],
      ],
    ],
    [
      "en el mismo punto",
      [
        [5, 5],
        [5, 5],
        [5, 5],
        [5, 5],
      ],
    ],
    [
      "al revés",
      [
        [900, 0],
        [0, 0],
        [0, 600],
        [900, 600],
      ],
    ],
  ])("rechaza unas esquinas %s", (_, quad) => {
    expect(solveView(quad, image, 2.5)).toBeNull();
  });
});

describe("de la foto a la sala", () => {
  const shoot = camera(0, 0);
  const view = solveView(wallOf(shoot), image, 2.5)!;
  const wall = { middle: shoot(2, 1.25, 0)[1], foot: shoot(2, 0, 0)[1] };
  /** Box of something `wide` metres wide and `tall` metres high, standing at x, z. */
  const boxAt = (label: string, x: number, z: number, wide: number, tall: number, y = 0) => {
    const [xmin, ymax] = shoot(x - wide / 2, y, z);
    const [xmax, ymin] = shoot(x + wide / 2, y + tall, z);
    return detection(label, xmin, ymin, xmax, ymax);
  };

  it("coloca el sofá donde está, con su ancho", () => {
    const { room, items } = buildDesign(view, suggestPieces([boxAt("Couch", 2, 1, 2, 0.8)], wall), look);
    expect(room.width).toBeCloseTo(4, 2);
    expect(items[0]!.id).toBe("sofa");
    expect(items[0]!.size![0]).toBeCloseTo(2, 2);
    expect(items[0]!.position[0]).toBeCloseTo(0, 1);
  });

  it("apoya la lámpara en la mesita y distingue la de techo, la de pie y el aplique", () => {
    const seen = [
      boxAt("Nightstand", 1, 0.5, 0.5, 0.6),
      boxAt("Lamp", 1, 0.4, 0.25, 0.5, 0.6),
      boxAt("Lamp", 2, 1, 0.4, 0.5, 2),
      boxAt("Lamp", 3.4, 0.6, 0.4, 1.6),
      boxAt("Lamp", 2.8, 0.1, 0.2, 0.3, 1.2),
    ];
    const { items } = buildDesign(view, suggestPieces(seen, wall), look);
    expect(items.map(({ id }) => id).sort()).toEqual([
      "ceiling-lamp",
      "floor-lamp",
      "nightstand",
      "table-lamp",
      "wall-lamp",
    ]);
    expect(items.find(({ id }) => id === "table-lamp")!.position[1]).toBeGreaterThan(0.4);
  });

  it("saca la mesa de centro de dentro del sofá", () => {
    const seen = [boxAt("Coffee table", 2, 0.9, 1, 0.1, 0.4), boxAt("Couch", 2, 1, 2, 0.8)];
    const { items } = buildDesign(view, suggestPieces(seen, wall), look);
    const [sofa, table] = ["sofa", "coffee-table"].map((id) => items.find((item) => item.id === id)!);
    const gap = table!.position[2] - footprint(table!).z - (sofa!.position[2] + footprint(sofa!).z);
    expect(gap).toBeGreaterThan(0.1);
  });

  it("no manda al infinito lo que queda por encima del horizonte o fuera de la foto", () => {
    const strange = [
      detection("Couch", -50, 10, 400, 60),
      detection("Carpet", 300, 100, 900, 200),
      detection("Bed", 1100, 880, 1300, 900),
      detection("Picture", -40, 200, -5, 260),
      detection("Lamp", 0, 0, 40, 90),
      detection("Television", 1190, 440, 1200, 450),
    ];
    const { room, items } = buildDesign(view, suggestPieces(strange, wall), look);
    const bounds = roomBounds(room);
    expect(items).toHaveLength(strange.length);
    for (const { position } of items) {
      expect(position.every(Number.isFinite)).toBe(true);
      expect(position[0]).toBeGreaterThanOrEqual(bounds.left);
      expect(position[2]).toBeLessThanOrEqual(bounds.front);
    }
  });

  it("no repite un mueble detectado dos veces ni inventa lo que no conoce", () => {
    const seen = [
      detection("Couch", 100, 400, 600, 700),
      detection("Chair", 110, 410, 600, 700),
      detection("Dog", 700, 600, 800, 700),
      detection("constructor", 700, 600, 800, 700),
      detection("Vase", 900, 300, 950, 400),
    ];
    expect(suggestPieces(seen, wall)).toHaveLength(1);
  });
});
