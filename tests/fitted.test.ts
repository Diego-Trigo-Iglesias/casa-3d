import { describe, expect, it } from "bun:test";
import { createItem } from "../src/design/design";
import {
  adviceFor,
  checkRates,
  EXAMPLE_RATES,
  linesOf,
  lineTotal,
  planOf,
  totalOf,
} from "../src/design/quote";

const wardrobe = createItem("fitted-wardrobe", [0, 0, 0]);
const amountOf = (item: typeof wardrobe, text: string) =>
  linesOf(item, EXAMPLE_RATES).find((line) => line.text.startsWith(text))?.amount;

describe("armario a medida", () => {
  it("reparte el ancho entre los módulos y los tableros", () => {
    const { inner, parts, width } = planOf(wardrobe);
    expect(inner * parts.length + 0.019 * (parts.length + 1)).toBeCloseTo(width);
  });

  it("cuenta los cajones, las barras y las puertas de lo que se ha elegido", () => {
    expect(amountOf(wardrobe, "Cajones")).toBe(3);
    expect(amountOf(wardrobe, "Barras")).toBe(3);
    // Modules of more than 60 cm have two doors each.
    expect(amountOf(wardrobe, "Herrajes")).toBe(6);
    expect(amountOf({ ...wardrobe, doors: "sliding" }, "Herrajes")).toBe(3);
  });

  it("no cobra puertas ni herrajes si no las lleva", () => {
    const names = linesOf({ ...wardrobe, doors: "none" }, EXAMPLE_RATES).map(({ text }) => text);
    expect(names.some((name) => /Puertas|Herrajes/.test(name))).toBe(false);
  });

  it("suma lo mismo que se lee en el presupuesto", () => {
    const { materials, work, tax, total } = totalOf([wardrobe], EXAMPLE_RATES);
    const sum = linesOf(wardrobe, EXAMPLE_RATES).reduce((all, line) => all + lineTotal(line), 0);
    expect(materials).toBeCloseTo(sum, 2);
    expect(work).toBeCloseTo(materials * 0.4, 1);
    expect(tax).toBeCloseTo((materials + work) * 0.21, 1);
    expect(total).toBeCloseTo(materials + work + tax, 2);
  });

  it("cobra más por el lacado y por cada armario", () => {
    const wood = totalOf([wardrobe], EXAMPLE_RATES).total;
    expect(totalOf([{ ...wardrobe, finish: "lacquer" }], EXAMPLE_RATES).total).toBeGreaterThan(wood);
    expect(totalOf([wardrobe, wardrobe], EXAMPLE_RATES).total).toBeCloseTo(wood * 2, 0);
  });

  it("no se fía de las tarifas guardadas", () => {
    expect(checkRates(null)).toEqual(EXAMPLE_RATES);
    expect(checkRates({ board: "gratis", tax: -3, work: Number.NaN })).toEqual(EXAMPLE_RATES);
    expect(checkRates({ board: 50 }).board).toBe(50);
  });

  it("avisa de lo que un carpintero no haría", () => {
    expect(adviceFor({ ...wardrobe, modules: ["hanging"] })).toContain("se doblan");
    expect(adviceFor({ ...wardrobe, size: [2.4, 2.4, 0.4] })).toContain("perchas");
  });
});
