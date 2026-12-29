import { findPiece, kindOf } from "../data/objects";
import type { CustomObject, Vec3 } from "../data/objects";
import { createItem, ROOM_LIMITS, sizeOf } from "../design/design";
import type { Design, Item, Photo, RoomSpec } from "../design/design";
import { isWindow, usualWindow, windowBehind } from "../design/openings";
import { BACK, isTouching, settle, settleInGap } from "../design/placement";
import { FOCAL, hitPlane } from "./geometry";
import type { PhotoView, Point } from "./geometry";
import { locate } from "./locate";
import { placeRug } from "./rug";

/** Where sofas are sat on: cushions rest at this height. */
export const SEAT_HEIGHT = 0.43;

export interface Detection {
  label: string;
  score: number;
  box: { xmin: number; ymin: number; xmax: number; ymax: number };
  /** Whether a point of the photo belongs to it, when its outline is known. */
  has?: (x: number, y: number) => boolean;
}

/** Something seen in the photo and the piece of the catalogue that stands for it. */
export interface Suggestion {
  id: string;
  box: Detection["box"];
  has?: Detection["has"];
  colors?: string[];
  image?: string;
}

const width = ({ xmin, xmax }: Detection["box"]) => xmax - xmin;
const height = ({ ymin, ymax }: Detection["box"]) => ymax - ymin;
export const bottom = ({ xmin, xmax, ymax }: Detection["box"]): Point => [(xmin + xmax) / 2, ymax];
const centre = ({ xmin, xmax, ymin, ymax }: Detection["box"]): Point => [
  (xmin + xmax) / 2,
  (ymin + ymax) / 2,
];
export const contains = ({ xmin, ymin, xmax, ymax }: Detection["box"], [x, y]: Point) =>
  x >= xmin && x <= xmax && y >= ymin && y <= ymax;

const overlap = (a: Detection["box"], b: Detection["box"]) => {
  const across = Math.min(a.xmax, b.xmax) - Math.max(a.xmin, b.xmin);
  const down = Math.min(a.ymax, b.ymax) - Math.max(a.ymin, b.ymin);
  if (across <= 0 || down <= 0) return 0;
  const shared = across * down;
  return shared / (width(a) * height(a) + width(b) * height(b) - shared);
};

/** Part of a box that is inside another. */
const inside = (box: Detection["box"], other: Detection["box"]) => {
  const across = Math.min(box.xmax, other.xmax) - Math.max(box.xmin, other.xmin);
  const down = Math.min(box.ymax, other.ymax) - Math.max(box.ymin, other.ymin);
  return (Math.max(0, across) * Math.max(0, down)) / (width(box) * height(box));
};

/** How far below the top of its box a thing starts, from left to right, as a share of its height. */
const PROFILE_POINTS = 9;
const profileOf = ({ box, has }: Pick<Detection, "box" | "has">) => {
  if (!has) return null;
  const STEPS = 40;
  return Array.from({ length: PROFILE_POINTS }, (_, i) => {
    const x = box.xmin + ((i + 0.5) / PROFILE_POINTS) * width(box);
    const isTop = (step: number) => has(x, box.ymin + ((step + 0.5) / STEPS) * height(box));
    return Array.from({ length: STEPS }, (_, step) => step).findIndex(isTop) / STEPS;
  });
};
/** The far edge of a round top is highest in the middle and falls the same on both sides. */
const isRoundTable = (table: Pick<Detection, "box" | "has">) => {
  const profile = profileOf(table);
  if (!profile) return false;
  const [left, right] = [profile[0]!, profile.at(-1)!];
  const middle = Math.min(...profile.slice(3, 6));
  return Math.min(left, right) - middle > 0.1 && Math.abs(left - right) < 0.2;
};
/** Chester sofas have the arms as high as the back. */
const hasHighArms = (sofa: Pick<Detection, "box" | "has">) => {
  const profile = profileOf(sofa);
  const isFront = width(sofa.box) > height(sofa.box) * 1.9;
  return (
    isFront && profile !== null && Math.max(profile[0]!, profile.at(-1)!) < 0.17 && !profile.includes(-1)
  );
};

/** `tall`: height of the back wall in the photo, which tells big things from small ones. */
const FURNITURE: Record<string, (box: Detection["box"], tall: number) => string> = {
  Couch: (box) => (width(box) > height(box) * 1.35 ? "sofa" : "armchair"),
  Chair: (box) => (width(box) > height(box) * 0.85 ? "armchair" : "chair"),
  // Sofas with thin legs are often taken for benches, which are much lower.
  Bench: (box) => (height(box) > width(box) * 0.48 ? "sofa" : "bench"),
  Bed: () => "bed",
  Table: (box, tall) => (width(box) < tall * 0.32 ? "nightstand" : "table"),
  Cabinet: (box, tall) => {
    if (height(box) > tall * 0.85) return "wardrobe";
    if (height(box) > tall * 0.55) return "bookcase";
    return height(box) < width(box) * 0.5 ? "sideboard" : "drawers";
  },
  Shelf: (box, tall) => {
    if (height(box) > tall * 0.45) return "bookcase";
    return height(box) < width(box) * 0.6 ? "sideboard" : "cube-shelf";
  },
  Carpet: () => "rug",
  Refrigerator: () => "fridge",
  Oven: () => "cooker",
  Toilet: () => "toilet",
};
const OTHERS: Record<string, string> = {
  Picture: "picture",
  Mirror: "mirror",
  Television: "tv",
  Clock: "clock",
};
const MAX_SUGGESTIONS = 40;
/** Metres. */
const USUAL_CEILING = 2.5;

/** In a kitchen the low cabinets are the counter, the high ones hang, and the narrow tall one is the fridge. */
const inKitchen = (id: string, box: Detection["box"], middle: number) => {
  if (box.ymax < middle) return "kitchen-wall";
  if (id === "sideboard" || id === "drawers") return "kitchen-unit";
  return width(box) < height(box) * 0.6 ? "fridge" : id;
};

/** The shape of a piece that looks most like its outline. */
const shapeOf = (id: string, seen: Pick<Detection, "box" | "has">) => {
  if (id === "sofa" && hasHighArms(seen)) return "chester";
  if ((id === "table" || id === "coffee-table") && isRoundTable(seen)) return `round-${id}`;
  return id;
};

/** Shop photos have no room around to compare with: only the shape helps. */
const ALONE: typeof FURNITURE = {
  ...FURNITURE,
  ...Object.fromEntries(Object.entries(OTHERS).map(([label, id]) => [label, () => id])),
  Table: () => "table",
  Cabinet: (box) => {
    if (height(box) > width(box) * 1.3) return "bookcase";
    return height(box) < width(box) * 0.5 ? "sideboard" : "drawers";
  },
  Lamp: (box) => (height(box) > width(box) * 2.4 ? "floor-lamp" : "table-lamp"),
  Plant: () => "plant",
  Vase: () => "vase",
  Sink: () => "washbasin",
  Pillow: () => "cushion",
};

/** What a photo of a single article may show, the most likely first. */
export const guessPieces = (detections: Detection[]): Suggestion[] => {
  // The cushions of a sofa are seen as clearly as the sofa, but they are smaller.
  const weight = ({ score, box }: Detection) => score * width(box) * height(box);
  return detections
    .filter(({ label }) => Object.hasOwn(ALONE, label))
    .sort((a, b) => weight(b) - weight(a))
    .map(({ label, box, has }) => ({ id: shapeOf(ALONE[label]!(box, 0), { box, has }), box, has }));
};

/** Usual size of a piece with the proportions of the photo. The real one is in the shop's details. */
export const suggestSize = (id: string, box: Detection["box"]): Vec3 => {
  const piece = findPiece(id) as CustomObject;
  // Rugs are photographed from above.
  const up = id === "rug" ? 2 : 1;
  const side = Math.sqrt(piece.size[0] * piece.size[up]);
  const stretch = Math.sqrt(width(box) / height(box));
  const size = piece.size
    .with(0, limit(side * stretch, [piece.min[0], piece.max[0]]))
    .with(up, limit(side / stretch, [piece.min[up], piece.max[up]])) as Vec3;
  return piece.isRound ? [size[0], size[1], size[0]] : size;
};

const isSeat = ({ id }: Suggestion) => ["sofa", "armchair"].includes(kindOf(id));
const TALL_FURNITURE = ["wardrobe", "bookcase", "coat-rack", "fridge"];
const isSupport = ({ id }: Suggestion) => {
  const { category } = findPiece(id)!;
  // What is seen on a tall piece is usually in front of it.
  return ["mesas", "almacenaje", "cocina"].includes(category) && !TALL_FURNITURE.includes(kindOf(id));
};
/** Closest furniture in the photo with the foot of the box inside it. */
const supportOf = (box: Detection["box"], suggestions: Suggestion[]) =>
  suggestions
    .filter((suggestion) => {
      const slack = height(suggestion.box) * 0.12;
      return (
        isSupport(suggestion) &&
        contains({ ...suggestion.box, ymin: suggestion.box.ymin - slack }, bottom(box))
      );
    })
    .sort((a, b) => width(a.box) * height(a.box) - width(b.box) * height(b.box))[0];

/** Lowest score to believe something without anything else that supports it. */
const SURE = 0.4;

/** Next to a table, a wide seat is a chair with the legs hidden, and a doubtful one is a chair half hidden. */
const isAtTable = (box: Detection["box"], detections: Detection[]) =>
  detections.some(({ label, score, box: table }) => {
    if (label !== "Table" || score < SURE) return false;
    // A chair may be just beside its table.
    const beside = width(table) * 0.12;
    return inside(box, { ...table, xmin: table.xmin - beside, xmax: table.xmax + beside }) > 0.1;
  });

/** What a mirror may show, and is not there. */
const REFLECTED = /Couch|Bed|Table|Chair|Cabinet|Shelf|Carpet|Lamp|Window|Door/;

/** Leaves out what the detector doubts about and what is only a reflection. */
export const trust = (detections: Detection[]) =>
  detections.filter(({ label, score, box }) => {
    const isReflection =
      REFLECTED.test(label) &&
      detections.some((other) => other.label === "Mirror" && inside(box, other.box) > 0.9);
    if (isReflection) return false;
    if (score >= SURE) return true;
    // Often it is a piece of a chair that is already there.
    const isNew = !detections.some(
      (other) => other.label === "Chair" && other.score > score && overlap(other.box, box) > 0.2,
    );
    return label === "Chair" && isNew && isAtTable(box, detections);
  });

const isGlass = ({ id }: Suggestion) => findPiece(id)!.opening === "glass";
/** `slack`: distance to the sides at which they still count as touching, as a share of the first box. */
const touches = (a: Detection["box"], b: Detection["box"], slack: number) => {
  const margin = width(a) * slack;
  const across = Math.min(a.xmax + margin, b.xmax) - Math.max(a.xmin - margin, b.xmin);
  return across > 0 && Math.min(a.ymax, b.ymax) > Math.max(a.ymin, b.ymin);
};
const around = (boxes: Detection["box"][]): Detection["box"] => ({
  xmin: Math.min(...boxes.map(({ xmin }) => xmin)),
  xmax: Math.max(...boxes.map(({ xmax }) => xmax)),
  ymin: Math.min(...boxes.map(({ ymin }) => ymin)),
  ymax: Math.max(...boxes.map(({ ymax }) => ymax)),
});

/** The panes of a window are often recognised one by one. */
const joinPanes = (boxes: Detection["box"][]) =>
  boxes
    .toSorted((a, b) => a.xmin - b.xmin)
    .reduce<Detection["box"][]>((joined, box) => {
      const last = joined.at(-1);
      const least = last && Math.min(height(last), height(box));
      const isSame = last && touches(last, box, 0.2) && Math.abs(last.ymin - box.ymin) < least! * 0.2;
      return isSame ? [...joined.slice(0, -1), around([last, box])] : [...joined, box];
    }, []);

/** Doors, windows and their curtains. */
const openingsIn = (detections: Detection[], wall: { middle: number; foot: number }): Suggestion[] => {
  const reach = wall.foot - wall.middle;
  const of = (label: string) => detections.filter((seen) => seen.label === label);
  // A small one is often taken for a picture with a window inside.
  const panes = of("Window").map(
    ({ box }) => of("Picture").find((picture) => inside(box, picture.box) > 0.8)?.box ?? box,
  );
  const windows = joinPanes(panes)
    .filter((box) => Math.min(width(box), height(box)) > reach * 0.25)
    .map((box) => {
      const isDoor = box.ymax > wall.foot - reach * 0.2 && height(box) > reach * 1.3;
      return { id: isDoor ? "balcony-door" : "window", box };
    });
  const furniture = [...of("Cabinet"), ...of("Refrigerator"), ...of("Shelf")];
  const doors = of("Door").filter(({ box }) => {
    // Those of the furniture are often recognised on their own.
    const isPart = furniture.some((other) => inside(box, other.box) > 0.5);
    return !isPart && height(box) > reach * 1.1 && height(box) > width(box) * 1.1;
  });
  // The one of the bath is not in a window.
  let loose = of("Toilet").length ? [] : of("Curtain").filter(({ box }) => height(box) > reach * 0.5);
  const curtains: Suggestion[] = [];
  const hang = (first: Detection["box"], slack: number) => {
    const pair = loose.filter(({ box }) => touches(first, box, slack));
    if (!pair.length) return;
    loose = loose.filter((curtain) => !pair.includes(curtain));
    curtains.push({
      id: "curtain",
      box: around([first, ...pair.map(({ box }) => box)]),
      has: (x, y) => pair.some(({ has }) => has?.(x, y)),
    });
  };
  for (const { box } of windows) hang(box, 0.15);
  // The rest hide their window.
  while (loose[0]) hang(loose[0].box, 1.5);
  return [
    ...windows,
    ...doors.map(({ box, has }) => ({ id: "door", box, ...(has && { has }) })),
    ...curtains,
  ];
};

/** Turns what the detector saw into pieces of the catalogue. `wall`: middle and foot of the back wall, in pixels. */
export const suggestPieces = (
  detections: Detection[],
  wall: { middle: number; foot: number },
): Suggestion[] => {
  const has = (...labels: string[]) => detections.some(({ label }) => labels.includes(label));
  const isKitchen = has("Oven", "Refrigerator", "Counter");
  const sofas = detections.filter(({ label }) => label === "Couch");
  const isDiningChair = ({ label, box }: Detection) => label === "Chair" && height(box) > width(box) * 1.1;
  const isDiningRoom = !sofas.length && detections.filter(({ label }) => label === "Chair").length > 2;
  /** A table in front of a sofa, with its top lower than the back, and hardly any chairs. */
  const isLowTable = (table: Detection) =>
    sofas.some(({ box }) => table.box.ymin > box.ymin + height(box) * 0.3) &&
    detections.filter((chair) => isDiningChair(chair) && inside(chair.box, table.box) > 0.1).length < 2;
  // Each door of a kitchen is also seen as a cabinet: the largest ones cover the rest.
  const rank = ({ label, score, box }: Detection) =>
    isKitchen && label === "Cabinet" ? width(box) * height(box) * 1e-9 : score;
  const sorted = [...detections].sort((a, b) => rank(b) - rank(a));
  const result: Suggestion[] = [];
  const add = (id: string, { box, has: isOn }: Pick<Detection, "box" | "has">) => {
    const isRepeated = result.some((other) => {
      const sameKind = findPiece(other.id)!.category === findPiece(id)!.category;
      // The drawers of a bed, or each half of a pair of lamps, are also detected on their own.
      const isPart =
        (kindOf(other.id) === kindOf(id) || other.id === "bed" || other.id === "fridge") &&
        inside(box, other.box) > (id === "kitchen-unit" ? 0.4 : 0.85);
      // What is seen between the legs of a table.
      const isBelow = id === "nightstand" && kindOf(other.id) === "table" && inside(box, other.box) > 0.6;
      // The back or the cushions of a sofa, taken for another seat.
      const isBack =
        isSeat(other) &&
        isSeat({ id, box }) &&
        inside(box, other.box) > 0.8 &&
        box.ymax < other.box.ymax - height(other.box) * 0.3;
      return isPart || isBelow || isBack || overlap(other.box, box) > (sameKind ? 0.4 : 0.75);
    });
    if (!isRepeated && result.length < MAX_SUGGESTIONS) result.push({ id, box, ...(isOn && { has: isOn }) });
  };

  const reach = wall.foot - wall.middle;
  const pieceOf = (seen: Detection) => {
    const { label, box } = seen;
    const usual = FURNITURE[label]!(box, reach * 2);
    // In front of a sofa a wide seat is an armchair, even if the low table hides part of it.
    const isDining =
      label === "Chair" &&
      ((isAtTable(box, detections) && (isDiningChair(seen) || !sofas.length)) ||
        ((usual === "chair" || isDiningRoom) && has("Table")));
    if (isDining) return "wood-chair";
    if (label === "Cabinet" && isKitchen) return inKitchen(usual, box, wall.middle);
    if (label === "Cabinet" && has("Bed") && Math.max(width(box), height(box)) < reach * 0.8)
      return "nightstand";
    if (label === "Shelf" && box.ymax < wall.foot - reach * 0.7) return "wall-shelf";
    if (usual === "table" && isLowTable(seen)) return "coffee-table";
    if (label === "Table" && isDiningRoom) return "table";
    return usual;
  };
  for (const seen of sorted) {
    if (!Object.hasOwn(FURNITURE, seen.label)) continue;
    const id = shapeOf(pieceOf(seen), seen);
    // Nothing is further away than the back wall: anything this small is a loose piece of something else.
    const [wide, tall] = findPiece(id)!.size.map((side) => (side / USUAL_CEILING) * reach * 2 * 0.5);
    if (width(seen.box) > wide! || height(seen.box) > tall!) add(id, seen);
  }
  for (const seen of openingsIn(sorted, wall)) {
    // Curtains take about the same place as their window.
    if (seen.id === "curtain") result.push(seen);
    else add(seen.id, seen);
  }
  for (const seen of sorted) {
    const { label, box } = seen;
    // What is seen through a window, or the wall between its bars.
    if (label === "Picture" && result.some((other) => isGlass(other) && touches(other.box, box, 0))) continue;
    // The doors of a wardrobe are often mirrors.
    const isWardrobe = label === "Mirror" && height(box) > reach * 1.6 && width(box) > reach;
    if (Object.hasOwn(OTHERS, label)) add(isWardrobe ? "wardrobe" : OTHERS[label]!, seen);
    const isHeld = Boolean(supportOf(box, result));
    if (label === "Vase" && isHeld) add("vase", seen);
    if (label === "Sink") {
      const counter = supportOf(box, result);
      if (counter?.id === "kitchen-unit") counter.id = "kitchen-sink";
      else if (has("Toilet")) add("washbasin", seen);
    }
    if (label === "Plant") add(isHeld ? "small-plant" : "plant", seen);
    if (label === "Lamp") {
      if (isHeld) add("table-lamp", seen);
      // Spotlights in the ceiling.
      else if (height(box) < reach * 0.2) continue;
      else if (box.ymax < wall.middle - reach * 0.6) add("ceiling-lamp", seen);
      else add(box.ymax > wall.foot - reach * 0.3 ? "floor-lamp" : "wall-lamp", seen);
    }
    if (label === "Pillow" && result.some((other) => isSeat(other) && contains(other.box, centre(box))))
      add("cushion", seen);
  }
  return result;
};

const limit = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));
/** Floor seen beyond the walls or above the horizon is not usable. */
const onFloor = (view: PhotoView, point: Point): Vec3 => {
  const hit = hitPlane(view, point, 1, 0);
  if (hit && hit[2] >= 0) return hit;
  const wall = hitPlane(view, point, 2, 0);
  return wall ? [wall[0], 0, 0] : [view.wallWidth / 2, 0, 0];
};

/** Usual heights of a ceiling, in metres. */
export const CEILINGS = [2.2, 4] as const;
/** Homes hardly ever have a higher one, and the size of everything else depends on it. */
const HIGHEST_GUESS = 3;

/** From where the photo was taken: height in the photo of the horizon, and height of the camera in metres. */
export interface Eye {
  horizon: number;
  height: number;
}

/**
 * Chairs are the only thing in a room that is always about as tall. How they shrink with the distance
 * gives the horizon, and their size gives the height of the camera. Null without a chair seen from head to foot.
 * `foot`: where the back wall ends, in pixels.
 */
export const findEye = (
  detections: Detection[],
  photo: { width: number; height: number },
  foot: number,
): Eye | null => {
  const [, usual] = findPiece("chair")!.size;
  const sure = detections.filter(({ score }) => score >= SURE);
  const seats = sure.filter(({ label }) => label === "Chair");
  const chairs = seats.filter(({ box }) => {
    const isWhole = height(box) > width(box) * 1.5 && box.ymax < photo.height * 0.985;
    const isHidden = sure.some(
      ({ label: other, box: front }) =>
        Object.hasOwn(FURNITURE, other) &&
        front.ymax > box.ymax + height(box) * 0.1 &&
        contains(front, bottom(box)),
    );
    return isWhole && !isHidden;
  });
  if (!chairs.length) return null;

  let best: Eye | null = null;
  let least = Infinity;
  for (let share = 0.3; share <= 0.7; share += 0.01) {
    const horizon = share * photo.height;
    const heights = chairs
      .map(({ box }) => (usual * (box.ymax - horizon)) / height(box))
      .sort((a, b) => a - b);
    const middle = heights[heights.length >> 1]!;
    if (heights[0]! < 0.3 || middle < 0.6 || middle > 2.2) continue;
    const spread = heights.map((value) => Math.min(0.3, Math.abs(value / middle - 1)));
    const typical = [...spread].sort((a, b) => a - b)[spread.length >> 1]!;
    const mean = spread.reduce((sum, value) => sum + value, 0) / spread.length;
    // The back of a chair against the wall. Seen any higher, the chair would be behind the wall.
    const highest = horizon + (foot - horizon) * (1 - usual / middle);
    const beyond = seats.reduce((sum, { box }) => sum + Math.max(0, highest - box.ymin), 0) / seats.length;
    // Phones are held almost level, which decides when nothing else does.
    const cost = typical + mean + (beyond / photo.height) * 20 + Math.abs(share - 0.5) * 0.3;
    if (cost < least) [best, least] = [{ horizon, height: middle }, cost];
  }
  return best;
};

/** Height of the ceiling when the camera was at a known height. */
export const guessCeiling = ({ horizon, height: eye }: Eye, wall: { top: number; foot: number }) =>
  Math.round(
    limit((eye * (wall.foot - wall.top)) / Math.max(1, wall.foot - horizon), [CEILINGS[0], HIGHEST_GUESS]) *
      10,
  ) / 10;

const isLow = ({ id }: { id: string }) => ["coffee-table", "pouf"].includes(kindOf(id));

/** A photo is not more precise than 5 cm. */
const toStep = (metres: number) => Math.round(metres * 20) / 20;

/** Where the photo was taken from, in the axes of the room. */
export const eyeOf = (view: PhotoView): Omit<Photo, "image"> => {
  const { width: wide, height: tall } = view.image;
  const ahead = view.ray([wide / 2, tall / 2]);
  const top = view.ray([wide / 2, 0]);
  const half = Math.atan(tall / 2 / (Math.max(wide, tall) * FOCAL));
  return {
    camera: [view.camera[0] - view.wallWidth / 2, view.camera[1], view.camera[2] + BACK],
    ahead,
    up: top.map((side, i) => side - ahead[i]!) as Vec3,
    fov: (half * 360) / Math.PI,
  };
};

const distance = (a: Item, b: Item) => Math.hypot(...a.position.map((value, i) => value - b.position[i]!));

/** Builds the room of the photo with the pieces the person has confirmed. */
export const buildDesign = (
  view: PhotoView,
  suggestions: Suggestion[],
  look: Pick<RoomSpec, "walls" | "coverings" | "floor" | "ground">,
): Design => {
  const room: RoomSpec = {
    ...look,
    width: limit(toStep(view.wallWidth), ROOM_LIMITS.width),
    depth: limit(toStep(view.camera[2] + 0.3), ROOM_LIMITS.depth),
    height: limit(view.height, ROOM_LIMITS.height),
  };
  const toRoom = ([x, y, z]: Vec3): Vec3 => [x - view.wallWidth / 2, y, z + BACK];

  /** Size for a piece that measures this in the photo, within what makes sense for it. */
  const fit = (id: string, real: number, tall?: number, deep?: number): Partial<Item> => {
    const piece = findPiece(id)! as CustomObject;
    const wanted = [real, tall ?? piece.size[1], piece.isRound ? real : (deep ?? piece.size[2])];
    return { size: wanted.map((side, axis) => limit(side, [piece.min[axis]!, piece.max[axis]!])) as Vec3 };
  };

  const placed = new Map<Suggestion, Item>();
  const layRug = (suggestion: Suggestion): Item => {
    const { id, box } = suggestion;
    const front = onFloor(view, bottom(box));
    const real = Math.abs(onFloor(view, [box.xmax, box.ymax])[0] - onFloor(view, [box.xmin, box.ymax])[0]);
    const { left, right, far, near } = placeRug(view, suggestion) ?? {
      left: front[0] - real / 2,
      right: front[0] + real / 2,
      far: onFloor(view, [centre(box)[0], box.ymin])[2],
      near: front[2],
    };
    const size = fit(id, Math.min(right - left, room.width), undefined, Math.min(near - far, room.depth));
    return settle(createItem(id, toRoom([(left + right) / 2, 0, (far + near) / 2]), size), room);
  };
  /** What is lower in the photo is closer, and may hide a part. */
  const hidersOf = ({ box }: Suggestion) =>
    suggestions.filter((other) => other.id !== "rug" && other.box.ymax > box.ymax).map((other) => other.box);

  const hang = ({ id, box }: Suggestion): Item => {
    const middle = centre(box);
    const back = hitPlane(view, middle, 2, 0);
    const isBack = back && back[0] >= 0 && back[0] <= view.wallWidth;
    const sideX = middle[0] < 0 || (back && back[0] < 0) ? 0 : view.wallWidth;
    const hit = (isBack ? back : hitPlane(view, middle, 0, sideX)) ?? [sideX, 1.5, view.camera[2] / 2];
    const edge = (x: number, y: number) => hitPlane(view, [x, y], isBack ? 2 : 0, isBack ? 0 : sideX);
    const [from, to] = [edge(box.xmin, box.ymin), edge(box.xmax, box.ymax)];
    const along = isBack ? 0 : 2;
    const extra =
      from && to
        ? fit(
            id,
            Math.abs(to[along] - from[along]),
            edge(middle[0], box.ymin)![1] - edge(middle[0], box.ymax)![1],
          )
        : {};
    const item = createItem(id, toRoom(hit), { ...extra, yaw: isBack ? 0 : sideX === 0 ? 90 : 270 });
    return { ...item, position: [item.position[0], hit[1] - sizeOf(item)[1] / 2, item.position[2]] };
  };

  /** Cushions keep their place along the sofa, leaning on its back. */
  const onSeat = ({ id, box }: Suggestion, seatBox: Detection["box"], seat: Item): Item => {
    const [wide, , depth] = sizeOf(seat);
    const share = (centre(box)[0] - centre(seatBox)[0]) / width(seatBox);
    const along = limit(share, [-0.32, 0.32]) * wide;
    const angle = (seat.yaw * Math.PI) / 180;
    const back = -depth * 0.02;
    const [x, , z] = seat.position;
    const position: Vec3 = [
      x + along * Math.cos(angle) + back * Math.sin(angle),
      SEAT_HEIGHT,
      z - along * Math.sin(angle) + back * Math.cos(angle),
    ];
    return createItem(id, position, { yaw: seat.yaw });
  };

  /** Free place on a piece of furniture, the closest to where it was seen. */
  const standOn = (item: Item, support: Item): Item | null => {
    const [reach] = sizeOf(support);
    const turn = (support.yaw * Math.PI) / 180;
    const [x, , z] = support.position;
    const seen = (item.position[0] - x) * Math.cos(turn) - (item.position[2] - z) * Math.sin(turn);
    const most = Math.max(0, (reach - sizeOf(item)[0]) / 2);
    const others = [...placed.values()].filter((other) => other !== support);
    const spots = Array.from({ length: 21 }, (_, i) => (i / 10 - 1) * most)
      .sort((a, b) => Math.abs(a - seen) - Math.abs(b - seen))
      .map((along): Item => {
        const position: Vec3 = [x + along * Math.cos(turn), sizeOf(support)[1], z - along * Math.sin(turn)];
        return { ...item, position, yaw: support.yaw };
      });
    const isFree = (spot: Item) => others.every((other) => !isTouching(spot, other));
    return spots.find(isFree) ?? null;
  };

  /** Null when there is no sensible place for it: better without it than floating or inside something else. */
  const place = (suggestion: Suggestion): Item | null => {
    const { id, box } = suggestion;
    const { mount, opening } = findPiece(id)!;
    const items = [...placed.values()];
    if (id === "rug") return layRug(suggestion);
    if (mount === "floor") return locate(view, { id, box, hiders: hidersOf(suggestion) }, items, room);
    if (mount === "ceiling") {
      const hit = hitPlane(view, bottom(box), 1, view.height - findPiece(id)!.size[1]);
      const isInside = hit && hit[2] >= 0 && hit[2] <= view.camera[2];
      const item = settle(createItem(id, isInside ? toRoom(hit) : [0, 0, BACK + room.depth / 2]), room);
      return items.some((other) => isTouching(item, other)) ? null : item;
    }
    if (id === "cushion") {
      const seat = [...placed].find(([other]) => isSeat(other) && contains(other.box, centre(box)));
      return seat ? onSeat(suggestion, seat[0].box, seat[1]) : null;
    }
    const hung = hang(suggestion);
    if (id === "curtain") {
      const item = settle(hung, room);
      return items.some((other) => other.id === "curtain" && isTouching(item, other)) ? null : item;
    }
    const support = mount === "surface" && placed.get(supportOf(box, [...placed.keys()])!);
    if (support) {
      // It was measured as if it were on the wall, but it is closer.
      const closeness = 1 - (support.position[2] - BACK) / view.camera[2];
      return standOn({ ...hung, ...fit(id, hung.size![0] * closeness, hung.size![1] * closeness) }, support);
    }
    // Without furniture under it, a television hangs on the wall.
    if (mount === "surface" && id !== "tv") return null;
    const wanted = settle(hung, room);
    const free = settleInGap(hung, { version: 3, room, items });
    const isNear = distance(free, wanted) < (opening ? 0.6 : 1);
    return isNear && items.every((other) => !isTouching(free, other)) ? free : null;
  };

  // What is part of the walls comes first, and what leans on something else, last.
  const turnOf = ({ id }: Suggestion) => {
    const { mount, opening } = findPiece(id)!;
    if (opening) return 0;
    if (id === "curtain" || id === "rug") return 1;
    if (mount === "floor") return kindOf(id) === "chair" ? 4 : isLow({ id }) ? 3 : 2;
    return mount === "surface" ? 5 : 6;
  };
  const isLarger = (a: Suggestion, b: Suggestion) =>
    width(b.box) * height(b.box) - width(a.box) * height(a.box);
  for (const suggestion of [...suggestions].sort((a, b) => turnOf(a) - turnOf(b) || isLarger(a, b))) {
    const { colors, image } = suggestion;
    const item = place(suggestion);
    if (item) placed.set(suggestion, { ...item, ...(colors && { colors }), ...(image && { image }) });
  }
  const items = [...placed.values()];
  if (items.some(isWindow)) return { version: 3, room, items };
  const curtain = items.find(({ id }) => id === "curtain");
  if (curtain) return { version: 3, room, items: [...items, windowBehind(curtain, room)] };
  // The photo does not show where the light comes from: any wall will do if nothing is in front of it.
  const pairs = (["left", "front", "right"] as const).map((wall) => usualWindow(room, wall));
  const options: Item[][] = [...pairs, ...pairs.map(([window]) => [window])];
  const isClear = (pair: Item[]) => pair.every((one) => items.every((other) => !isTouching(one, other)));
  return { version: 3, room, items: [...items, ...(options.find(isClear) ?? [])] };
};
