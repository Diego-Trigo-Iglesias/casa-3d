import type { Finish } from "../data/objects";
import { sizeOf } from "./design";
import type { Item } from "./design";

/** What each thing costs, in euros. Every workshop has its own: these are only an example to start with. */
export const EXAMPLE_RATES = {
  board: 38,
  back: 12,
  wood: 78,
  lacquer: 145,
  drawer: 48,
  rail: 9,
  hinged: 16,
  sliding: 65,
  work: 40,
  tax: 21,
};
export type Rates = typeof EXAMPLE_RATES;
export const RATE_NAMES: Record<keyof Rates, string> = {
  board: "Tablero (€/m²)",
  back: "Trasera (€/m²)",
  wood: "Frente de madera (€/m²)",
  lacquer: "Frente lacado (€/m²)",
  drawer: "Cajón con guías (€)",
  rail: "Barra de colgar (€)",
  hinged: "Bisagras y tirador (€/puerta)",
  sliding: "Carril y ruedas (€/puerta)",
  work: "Fabricación y montaje (%)",
  tax: "IVA (%)",
};

export const checkRates = (value: unknown): Rates => {
  const given = (value ?? {}) as Partial<Record<keyof Rates, unknown>>;
  const entries = Object.entries(EXAMPLE_RATES).map(([name, usual]) => {
    const rate = given[name as keyof Rates];
    return [name, typeof rate === "number" && rate >= 0 && rate < 100_000 ? rate : usual];
  });
  return Object.fromEntries(entries) as Rates;
};

/** Metres. */
export const BOARD = 0.019;
export const PLINTH = 0.07;
/** A wider door weighs too much for its hinges. */
const WIDEST_DOOR = 0.6;
const SHELF_GAP = 0.36;
export const DRAWER = 0.2;

export const isFitted = (item: Item) => item.modules !== undefined;

/** How a fitted wardrobe is divided. The drawing and the price use the same numbers. */
export const planOf = (item: Item) => {
  const [width, height, depth] = sizeOf(item);
  const modules = item.modules!;
  const inner = (width - BOARD * (modules.length + 1)) / modules.length;
  const tall = height - PLINTH - BOARD * 2;
  const doors = item.doors ?? "hinged";
  const perModule = inner > WIDEST_DOOR ? 2 : 1;
  const leaves = {
    hinged: modules.length * perModule,
    sliding: Math.max(2, Math.round(width / 0.9)),
    none: 0,
  }[doors];
  const parts = modules.map((module) => {
    // In every module but the one with shelves there is one at the top, for boxes and suitcases.
    if (module === "shelves")
      return { shelves: Math.max(1, Math.round(tall / SHELF_GAP) - 1), rails: 0, drawers: 0 };
    if (module === "double") return { shelves: 1, rails: 2, drawers: 0 };
    if (module === "drawers") return { shelves: 2, rails: 1, drawers: 3 };
    return { shelves: 1, rails: 1, drawers: 0 };
  });
  return { width, height, depth, inner, tall, doors, leaves, parts };
};

export interface Line {
  text: string;
  amount: number;
  unit: "m²" | "ud.";
  price: number;
}

/** Materials of a fitted wardrobe. */
export const linesOf = (item: Item, rates: Rates): Line[] => {
  const { width, height, depth, inner, tall, doors, leaves, parts } = planOf(item);
  const count = (name: "shelves" | "rails" | "drawers") => parts.reduce((sum, part) => sum + part[name], 0);
  const finish = (item.finish ?? "wood") as Finish & ("wood" | "lacquer");
  const boards =
    2 * height * depth +
    (parts.length - 1) * tall * depth +
    2 * width * depth +
    width * PLINTH +
    count("shelves") * inner * depth;
  const lines: Line[] = [
    { text: "Tablero de la estructura", amount: boards, unit: "m²", price: rates.board },
    { text: "Trasera", amount: width * height, unit: "m²", price: rates.back },
    {
      text: finish === "lacquer" ? "Puertas lacadas" : "Puertas de madera",
      amount: leaves ? width * (height - PLINTH) : 0,
      unit: "m²",
      price: rates[finish],
    },
    {
      text: "Herrajes de puerta",
      amount: leaves,
      unit: "ud.",
      price: doors === "sliding" ? rates.sliding : rates.hinged,
    },
    { text: "Cajones", amount: count("drawers"), unit: "ud.", price: rates.drawer },
    { text: "Barras de colgar", amount: count("rails"), unit: "ud.", price: rates.rail },
  ];
  return lines.filter(({ amount }) => amount > 0);
};

const cents = (euros: number) => Math.round(euros * 100) / 100;
/** Each line is rounded, so that the sum printed on the paper is right. */
export const lineTotal = ({ amount, price }: Line) => cents(cents(amount) * price);

export const totalOf = (items: Item[], rates: Rates) => {
  const materials = cents(
    items.flatMap((item) => linesOf(item, rates)).reduce((sum, line) => sum + lineTotal(line), 0),
  );
  const work = cents((materials * rates.work) / 100);
  const tax = cents(((materials + work) * rates.tax) / 100);
  return { materials, work, tax, total: cents(materials + work + tax) };
};

/** What a carpenter would say about it. */
export const adviceFor = (item: Item) => {
  const { inner, depth, doors } = planOf(item);
  const measure = Math.round(inner * 100);
  if (inner > 1) return `Cada módulo mide ${measure} cm: con más de 100 cm las baldas se doblan. Añade otro.`;
  if (inner < 0.3) return `Cada módulo mide ${measure} cm: con menos de 30 cm no cabe la ropa. Quita alguno.`;
  if (depth < 0.55 && item.modules!.some((module) => module !== "shelves"))
    return "Con menos de 55 cm de fondo las perchas no caben de frente.";
  if (doors === "sliding" && depth < 0.6) return "Las puertas correderas necesitan 60 cm de fondo.";
  return `Cada módulo mide ${measure} cm por dentro.`;
};
