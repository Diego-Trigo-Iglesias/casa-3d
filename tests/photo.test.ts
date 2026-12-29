import { customObjects } from "../src/data/objects";
import { paintAll, sizeOf } from "../src/design/design";
import { isWindow } from "../src/design/openings";
import { describe, expect, it } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three";
import { BACK, footprint, roomBounds } from "../src/design/placement";
import { findCorner, findWall } from "../src/photo/corners";
import { hitPlane, levelQuad, solveView } from "../src/photo/geometry";
import type { Point, Quad } from "../src/photo/geometry";
import { colorOf, findSubject, gainsOf } from "../src/photo/image";
import {
  buildDesign as buildRoom,
  eyeOf,
  findEye,
  guessCeiling,
  guessPieces,
  suggestPieces,
  suggestSize,
  trust,
} from "../src/photo/suggest";
import type { Detection, Suggestion } from "../src/photo/suggest";

const image = { width: 1200, height: 900 };
/** Without the window that every room has when there is none in the photo. */
const buildDesign = (...[view, seen, look]: Parameters<typeof buildRoom>) => {
  const { room, items } = buildRoom(view, seen, look);
  return { room, items: items.filter(({ id }) => id !== "window" && id !== "curtain") };
};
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

  it("mira la habitación desde donde se hizo la foto", () => {
    const { camera: place, ahead, up, fov } = eyeOf(view);
    const eye = new PerspectiveCamera(fov, image.width / image.height);
    eye.position.set(...place);
    eye.up.set(...up);
    eye.lookAt(new Vector3(...place).add(new Vector3(...ahead)));
    eye.updateMatrixWorld();
    for (const [x, y, z] of [
      [0.5, 0, 0],
      [3.2, 2.1, 0.4],
      [2, 0.7, 1.5],
    ] as const) {
      const seen = new Vector3(x - view.wallWidth / 2, y, z + BACK).project(eye);
      const [px, py] = shoot(x, y, z);
      expect(((seen.x + 1) / 2) * image.width).toBeCloseTo(px, 0);
      expect(((1 - seen.y) / 2) * image.height).toBeCloseTo(py, 0);
    }
  });

  it("coloca el sofá donde está, con su ancho", () => {
    const { room, items } = buildDesign(view, suggestPieces([boxAt("Couch", 2, 1, 2, 0.8)], wall), look);
    expect(room.width).toBeCloseTo(4, 2);
    expect(items[0]!.id).toBe("sofa");
    expect(items[0]!.size![0]).toBeCloseTo(2, 2);
    expect(items[0]!.position[0]).toBeCloseTo(0, 1);
  });

  it("apoya la lámpara en la mesita y distingue la de techo, la de pie y el aplique", () => {
    const seen = [
      boxAt("Table", 1, 0.5, 0.5, 0.6),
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

  it("reconoce una cocina: encimera con fregadero, armarios altos y nevera, sin repetir las puertas", () => {
    const seen = [
      boxAt("Cabinet", 0.4, 0.6, 0.6, 1.9),
      boxAt("Oven", 1.1, 0.6, 0.6, 0.9),
      boxAt("Cabinet", 2.4, 0.6, 1.8, 0.85),
      boxAt("Cabinet", 2, 0.6, 0.6, 0.8),
      boxAt("Cabinet", 2.6, 0.6, 0.6, 0.8),
      boxAt("Cabinet", 2.4, 0.3, 1.8, 0.7, 1.5),
      boxAt("Sink", 2.4, 0.4, 0.5, 0.05, 0.88),
    ];
    const { items } = buildDesign(view, suggestPieces(seen, wall), look);
    expect(items.map(({ id }) => id).sort()).toEqual(["cooker", "fridge", "kitchen-sink", "kitchen-wall"]);
    const backs = items.map((item) => item.position[2] - footprint(item).z);
    expect(Math.max(...backs) - Math.min(...backs)).toBeLessThan(0.05);
    expect(suggestPieces([seen[2]!], wall)[0]!.id).toBe("sideboard");
  });

  it("saca la mesa de centro de dentro del sofá", () => {
    const seen = [boxAt("Table", 2, 0.9, 1, 0.08, 0.27), boxAt("Couch", 2, 1, 2, 0.8)];
    const { items } = buildDesign(view, suggestPieces(seen, wall), look);
    const [sofa, table] = ["sofa", "coffee-table"].map((id) => items.find((item) => item.id === id)!);
    const gap = table!.position[2] - footprint(table!).z - (sofa!.position[2] + footprint(sofa!).z);
    expect(gap).toBeGreaterThan(0.1);
  });

  it("coloca las otras formas de un mueble como a la básica", () => {
    const seen = suggestPieces([boxAt("Couch", 2, 1, 2, 0.8), boxAt("Table", 2, 0.9, 1, 0.08, 0.27)], wall);
    const place = (sofa: string, table: string) =>
      buildDesign(
        view,
        seen.map((suggestion) => ({ ...suggestion, id: suggestion.id === "sofa" ? sofa : table })),
        look,
      ).items;
    const [basic] = place("sofa", "coffee-table");
    const [chester, round] = place("chester", "round-coffee-table");
    const back = (item: typeof basic) => item!.position[2] - footprint(item!).z;
    expect(back(chester)).toBeCloseTo(back(basic), 2);
    expect(round!.size![2]).toBe(round!.size![0]);
    expect(round!.position[2] - footprint(round!).z).toBeGreaterThan(
      chester!.position[2] + footprint(chester!).z + 0.1,
    );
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

/** Picture of 200 x 200 pixels, painted by `paint`. */
const picture = (paint: (x: number, y: number) => number[]) => {
  const [width, height] = [200, 200];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.set([...paint(x, y), 255], (y * width + x) * 4);
  return { data, width, height } as unknown as ImageData;
};
const WHITE = [250, 250, 250];
const isIn = (x: number, y: number, [left, top, right, bottom]: number[]) =>
  x >= left! && x < right! && y >= top! && y < bottom!;

describe("color sin la luz de la foto", () => {
  // Dim yellow light, with a window that shines as white as can be.
  const room = picture((x, y) => (x < 40 ? [255, 255, 255] : y < 60 ? [150, 130, 95] : [110, 90, 60]));
  const labelAt = (x: number, y: number) => (x < 40 ? "Window" : y < 60 ? "Ceiling" : "Wall");

  it("deja blanco el techo aunque la foto sea oscura y amarilla", () => {
    const [red, green, blue] = gainsOf(room, labelAt).map((gain, i) => gain * [150, 130, 95][i]!);
    expect(Math.min(red!, green!, blue!)).toBeGreaterThan(190);
    expect(Math.max(red!, green!, blue!) - Math.min(red!, green!, blue!)).toBeLessThan(50);
  });

  it("no se deja engañar por la ventana si no se ve el techo", () => {
    const gains = gainsOf(room, (x) => (x < 40 ? "Window" : "Wall"));
    expect(Math.min(...gains)).toBeGreaterThan(1.4);
  });
});

describe("un comedor", () => {
  /** Box in the photo of something that takes this place in the room. */
  const see = (
    shoot: ReturnType<typeof camera>,
    label: string,
    [x, z]: [number, number],
    [wide, tall, deep]: [number, number, number],
    hidden = 0,
  ) => {
    const corners = [-0.5, 0.5].flatMap((i) =>
      [-0.5, 0.5].flatMap((k) => [hidden, tall].map((y) => shoot(x + i * wide, y, z + k * deep))),
    );
    const [xs, ys] = [corners.map(([px]) => px), corners.map(([, py]) => py)];
    return detection(label, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
  };
  // Thin, as the detector sees the back of a chair right over its feet.
  const CHAIR: [number, number, number] = [0.42, 0.88, 0.02];

  it("saca de las sillas el horizonte, la altura de la cámara y la del techo", () => {
    const shoot = camera(0, 0.06);
    const [topLeft, topRight, bottomRight, bottomLeft] = wallOf(shoot);
    const [top, foot] = [(topLeft[1] + topRight[1]) / 2, (bottomLeft[1] + bottomRight[1]) / 2];
    const seen = [
      see(shoot, "Chair", [1, 0.3], CHAIR),
      see(shoot, "Chair", [3.2, 0.8], CHAIR),
      see(shoot, "Chair", [2.2, 1.2], CHAIR),
    ];
    const eye = findEye(seen, image, foot)!;
    expect(Math.abs(eye.horizon - shoot(2.2, 1.5, -1e6)[1])).toBeLessThan(25);
    expect(eye.height).toBeCloseTo(1.5, 0);
    expect(Math.abs(guessCeiling(eye, { top, foot }) - 2.5)).toBeLessThan(0.25);
  });

  it("no saca nada sin una silla entera", () => {
    const cut = detection("Chair", 100, 600, 400, 900);
    expect(findEye([cut, detection("Couch", 0, 500, 600, 800)], image, 600)).toBeNull();
  });

  it("corrige con el horizonte unas esquinas puestas a ojo", () => {
    const shoot = camera(0, 0.1);
    const [a, b, c, d] = wallOf(shoot);
    const byHand: Quad = [
      [a[0] + 6, a[1]],
      [b[0] - 6, b[1]],
      [c[0] + 6, c[1]],
      [d[0] - 6, d[1]],
    ];
    const horizon = shoot(2.2, 1.5, -1e6)[1];
    const error = (quad: Quad) => Math.abs(solveView(quad, image, 2.5)!.camera[1] - 1.5);
    expect(error(levelQuad(byHand, image, horizon))).toBeLessThan(0.03);
    expect(error(levelQuad(byHand, image, horizon))).toBeLessThan(error(byHand) / 4);
  });

  it("coloca una mesa y sus sillas aunque no se les vean las patas", () => {
    const shoot = camera(0, 0);
    const view = solveView(wallOf(shoot), image, 2.5)!;
    const pieces = suggestPieces(
      [
        see(shoot, "Table", [1.6, 1.5], [1.2, 0.75, 0.8], 0.4),
        see(shoot, "Chair", [1.6, 2.1], CHAIR, 0.5),
        see(shoot, "Chair", [1.6, 0.9], CHAIR, 0.5),
      ],
      { middle: 450, foot: 775 },
    );
    expect(pieces.map(({ id }) => id).sort()).toEqual(["table", "wood-chair", "wood-chair"]);
    const { items } = buildDesign(view, pieces, look);
    const table = items.find(({ id }) => id === "table")!;
    // The room is centred, and its back wall is at -2.2.
    expect(table.position[0]).toBeCloseTo(1.6 - 2, 0);
    expect(Math.abs(table.position[2] - (1.5 - 2.2))).toBeLessThan(0.2);
    expect(Math.abs(table.size![0] - 1.2)).toBeLessThan(0.2);
    const yaws = items.filter(({ id }) => id === "wood-chair").map(({ yaw }) => yaw);
    expect(yaws.sort((a, b) => a - b)).toEqual([0, 180]);
  });

  it("solo se fía de una silla dudosa si está junto a una mesa y no repite otra", () => {
    const seen = (label: string, score: number, xmin: number, xmax: number) => ({
      ...detection(label, xmin, 500, xmax, 700),
      score,
    });
    const table = seen("Table", 0.8, 100, 500);
    const [sure, beside] = [seen("Chair", 0.7, 100, 200), seen("Chair", 0.32, 300, 400)];
    const [repeated, alone] = [seen("Chair", 0.32, 120, 220), seen("Chair", 0.32, 700, 800)];
    const lamp = seen("Lamp", 0.32, 300, 400);
    expect(trust([table, sure, beside, repeated, alone, lamp])).toEqual([table, sure, beside]);
  });

  it("quita la ventana de donde cuelga un cuadro", () => {
    const shoot = camera(0, 0);
    const view = solveView(wallOf(shoot), image, 2.5)!;
    const [x, y] = shoot(0, 1.5, 1.5);
    const picture = { id: "picture", box: { xmin: x - 20, xmax: x + 20, ymin: y - 60, ymax: y + 60 } };
    const wallOfWindow = (seen: Suggestion[]) => buildRoom(view, seen, look).items.find(isWindow)!.yaw;
    expect(wallOfWindow([picture])).toBe(180);
    expect(wallOfWindow([])).toBe(90);
  });

  it("copia la ventana de la foto, con sus cortinas y sin cuadros dentro", () => {
    const shoot = camera(0, 0);
    const view = solveView(wallOf(shoot), image, 2.5)!;
    const boxOf = (x: number, y: number, wide: number, tall: number) => {
      const [[xmin, ymax], [xmax, ymin]] = [shoot(x, y, 0), shoot(x + wide, y + tall, 0)];
      return { xmin, ymin, xmax, ymax } as Detection["box"];
    };
    const see = (label: string, box: Detection["box"]) => ({ label, score: 0.9, box });
    const seen = [
      see("Picture", boxOf(1, 0.9, 1.4, 1.2)),
      see("Window", boxOf(1.1, 1, 0.55, 1)),
      see("Window", boxOf(1.75, 1, 0.55, 1)),
      see("Curtain", boxOf(0.7, 0.1, 0.4, 2.2)),
      see("Curtain", boxOf(2.3, 0.1, 0.4, 2.2)),
      see("Door", boxOf(3, 0, 0.9, 2.1)),
    ];
    const [top, foot] = [shoot(1, 2.5, 0)[1]!, shoot(1, 0, 0)[1]!];
    const { items } = buildRoom(view, suggestPieces(seen, { middle: (top + foot) / 2, foot }), look);
    expect(items.map(({ id }) => id).sort()).toEqual(["curtain", "door", "window"]);
    const sizes = Object.fromEntries(items.map((item) => [item.id, sizeOf(item)]));
    expect(sizes.window![0]).toBeCloseTo(1.4, 1);
    expect(sizes.window![1]).toBeCloseTo(1.2, 1);
    expect(sizes.curtain![0]).toBeCloseTo(2, 1);
    expect(sizes.door![0]).toBeCloseTo(0.9, 1);
    expect(items.every(({ yaw }) => yaw === 0)).toBe(true);
  });

  it("pone la ventana que tapan unas cortinas cerradas", () => {
    const shoot = camera(0, 0);
    const view = solveView(wallOf(shoot), image, 2.5)!;
    const [[xmin, ymax], [xmax, ymin]] = [shoot(1, 0.1, 0), shoot(3, 2.3, 0)] as [Point, Point];
    const { items } = buildRoom(view, [{ id: "curtain", box: { xmin, ymin, xmax, ymax } }], look);
    const [curtain, window] = items;
    expect(items).toHaveLength(2);
    expect(window!.id).toBe("window");
    expect(window!.position[0]).toBeCloseTo(curtain!.position[0]);
  });
});

describe("artículo desde una foto", () => {
  it("separa el artículo del fondo, sin su sombra ni el ruido", () => {
    const shop = picture((x, y) => {
      if (isIn(x, y, [40, 60, 160, 140])) return [180, 40, 40];
      if (isIn(x, y, [30, 140, 170, 150])) return [232, 232, 232];
      return x === 20 && y === 20 ? [0, 0, 0] : WHITE;
    });
    const subject = findSubject(shop)!;
    expect(subject.box).toEqual({ xmin: 40, xmax: 160, ymin: 60, ymax: 140 });
    const whole = { xmin: 0, xmax: 200, ymin: 0, ymax: 200 };
    expect(colorOf(shop, whole)).toBe("#fafafa");
    expect(colorOf(shop, whole, subject.has)).toBe("#b42828");
  });

  it("no inventa un artículo si el fondo no es liso o no hay nada", () => {
    expect(findSubject(picture((x, y) => [(x * 37) % 256, (y * 53) % 256, (x * y) % 256]))).toBeNull();
    expect(findSubject(picture(() => WHITE))).toBeNull();
  });

  it.each([
    ["Couch", 400, 150, "sofa"],
    ["Couch", 200, 200, "armchair"],
    ["Bench", 160, 90, "sofa"],
    ["Bench", 200, 70, "bench"],
    ["Refrigerator", 60, 180, "fridge"],
    ["Toilet", 60, 90, "toilet"],
    ["Cabinet", 100, 220, "bookcase"],
    ["Cabinet", 300, 100, "sideboard"],
    ["Lamp", 40, 200, "floor-lamp"],
    ["Lamp", 100, 160, "table-lamp"],
    ["Picture", 100, 100, "picture"],
  ])("reconoce %s de %i x %i", (label, width, height, id) => {
    const seen = [detection("Dog", 0, 0, 500, 500), detection(label, 0, 0, width, height)];
    expect(guessPieces(seen).map((guess) => guess.id)).toEqual([id]);
  });

  it("no propone nada si no conoce lo que ve", () => {
    expect(guessPieces([detection("constructor", 0, 0, 100, 100)])).toEqual([]);
  });

  it("da a cada pieza las proporciones de la foto, dentro de sus límites", () => {
    const box = { xmin: 0, ymin: 0, xmax: 300, ymax: 200 };
    const [width, height] = suggestSize("picture", box);
    expect(width / height).toBeCloseTo(1.5);
    const [across, thick, deep] = suggestSize("rug", box);
    expect(across / deep).toBeCloseTo(1.5);
    expect(thick).toBe(0.012);
    const [wide, , long] = suggestSize("round-table", box);
    expect(long).toBe(wide);
    for (const { id, min, max } of customObjects)
      for (const xmax of [1, 200, 90_000])
        suggestSize(id, { ...box, xmax }).forEach((side, axis) => {
          expect(side).toBeGreaterThanOrEqual(min[axis]!);
          expect(side).toBeLessThanOrEqual(max[axis]!);
        });
  });
});

describe("pared del fondo", () => {
  const [width, height] = [320, 240];
  const wall: Quad = [
    [60, 50],
    [250, 40],
    [250, 190],
    [60, 180],
  ];
  const far: Point = [160, 115];
  /** An empty room seen from the front: each plane of a colour, as seen from the point it runs towards. */
  const paint = (colors: number[][]) => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const isPast = wall.map(([ax, ay], i) => {
          const [bx, by] = wall[(i + 1) % 4]!;
          return (bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0;
        });
        const isAfter = wall.map(
          ([ax, ay]) => (ax - far[0]) * (y - far[1]) - (ay - far[1]) * (x - far[0]) >= 0,
        );
        const side = isPast.some(Boolean)
          ? [0, 1, 2, 3].find((i) => isAfter[i] && !isAfter[(i + 1) % 4])!
          : 4;
        data.set([...colors[side]!, 255], (y * width + x) * 4);
      }
    return { data, width, height } as unknown as ImageData;
  };

  it.each([
    [
      "de varios colores",
      [
        [235, 235, 230],
        [190, 90, 70],
        [150, 110, 70],
        [215, 165, 70],
        [60, 110, 115],
      ],
    ],
    [
      "blanca",
      [
        [240, 240, 238],
        [205, 205, 200],
        [160, 120, 85],
        [225, 225, 222],
        [185, 183, 178],
      ],
    ],
  ])("encuentra la de una habitación vacía %s", (_, colors) => {
    const found = findWall(paint(colors))!;
    found.forEach(([x, y], i) => {
      expect(Math.abs(x - wall[i]![0]) / width).toBeLessThan(0.03);
      expect(Math.abs(y - wall[i]![1]) / height).toBeLessThan(0.03);
    });
  });

  it("no toma por esquina el final de un panel si la junta del techo sigue", () => {
    const picture = paint([
      [240, 240, 238],
      [205, 205, 200],
      [160, 120, 85],
      [225, 225, 222],
      [150, 150, 150],
    ]);
    // Wood on most of the wall, with an edge much clearer than the one of the corner.
    for (let y = 50; y < 180; y++)
      for (let x = 61; x < 215; x++)
        if (y > 50 - ((x - 60) * 10) / 190 + 1) picture.data.set([190, 110, 40], (y * width + x) * 4);
    const right = findWall(picture)![1][0];
    expect(Math.abs(right - 250) / width).toBeLessThan(0.03);
  });

  it("en la foto de una esquina encuentra la arista y la pared que mejor se ve", () => {
    // Walls at 40 and 50 degrees, seen by a level camera of 26 mm.
    const focal = (width * 26) / 36;
    const slope = Math.tan((50 * Math.PI) / 180);
    const [x0, top, bottom, middle] = [150, 60, 185, height / 2];
    const [right, left] = [width / 2 - focal * slope, width / 2 + focal / slope];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const farX = x > x0 ? right : left;
        const reach = (x - farX) / (x0 - farX);
        const [high, low] = [middle + (top - middle) * reach, middle + (bottom - middle) * reach];
        const wall = x > x0 ? [205, 200, 190] : [150, 150, 160];
        data.set(
          [...(y < high ? [245, 245, 245] : y > low ? [120, 80, 50] : wall), 255],
          (y * width + x) * 4,
        );
      }
    const image = { data, width, height } as unknown as ImageData;
    const quad = findCorner(image)!;
    expect(Math.abs(quad[0][0] - x0) / width).toBeLessThan(0.03);
    expect(Math.abs(quad[0][1] - top) / height).toBeLessThan(0.05);
    expect(Math.abs(quad[3][1] - bottom) / height).toBeLessThan(0.05);
    expect(quad[1][0]).toBeGreaterThan(width * 0.8);
    // The room goes at least as far as the camera.
    const view = solveView(quad, image, 2.5)!;
    expect(view.camera[0]).toBeGreaterThan(0);
    expect(view.wallWidth).toBeGreaterThan(view.camera[0]);
  });

  it("no se inventa una pared en una foto lisa", () => {
    expect(findCorner(paint(Array(5).fill([180, 180, 180])))).toBeNull();
    expect(findWall(paint(Array(5).fill([180, 180, 180])))).toBeNull();
  });
});
