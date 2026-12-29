import { DOORS, MODULES } from "../data/objects";
import type { Doors, Module } from "../data/objects";
import { MAX_MODULES, sizeOf } from "../design/design";
import type { Design, Item } from "../design/design";
import {
  adviceFor,
  checkRates,
  EXAMPLE_RATES,
  isFitted,
  linesOf,
  lineTotal,
  RATE_NAMES,
  totalOf,
} from "../design/quote";
import type { Rates } from "../design/quote";
import { field, fillSelect, get } from "./dom";
import { formatMoney } from "./format";

const RATES_KEY = "casa-3d:tarifas";
const readRates = () => {
  try {
    return checkRates(JSON.parse(localStorage.getItem(RATES_KEY) ?? "null"));
  } catch {
    return EXAMPLE_RATES;
  }
};

const cell = (tag: "th" | "td", text: string, scope?: "row" | "col" | "colgroup") => {
  const element = document.createElement(tag);
  element.textContent = text;
  if (scope) element.setAttribute("scope", scope);
  return element;
};
const row = (...cells: HTMLElement[]) => {
  const element = document.createElement("tr");
  element.append(...cells);
  return element;
};

/** Inside, doors and price of the fitted wardrobes. */
export const createFitted = (
  design: () => Design,
  roomName: () => string,
  change: (edit: Partial<Item>) => void,
) => {
  const form = get<HTMLFormElement>("piece");
  const dialog = get<HTMLDialogElement>("quote");
  const ratesForm = get<HTMLFormElement>("rates");
  const modulesBox = get("modules");
  let rates = readRates();
  let shown: Item | null = null;

  const refresh = (item: Item) => {
    shown = item;
    const modules = item.modules!;
    // The same fields are kept, so that the keyboard does not lose its place.
    while (modulesBox.children.length > modules.length) modulesBox.lastElementChild!.remove();
    while (modulesBox.children.length < modules.length) {
      const label = document.createElement("label");
      label.className = "field";
      const select = document.createElement("select");
      fillSelect(select, Object.entries(MODULES));
      label.append(`Módulo ${modulesBox.children.length + 1} `, select);
      modulesBox.append(label);
    }
    modulesBox.querySelectorAll("select").forEach((select, i) => (select.value = modules[i]!));
    get<HTMLButtonElement>("add-module").disabled = modules.length === MAX_MODULES;
    get<HTMLButtonElement>("remove-module").disabled = modules.length === 1;
    field(form, "doors").value = item.doors ?? "hinged";
    field(form, "isOpen").checked = Boolean(item.isOpen);
    field(form, "isOpen").disabled = item.doors === "none";
    get("fitted-advice").textContent = adviceFor(item);
    get("fitted-price").textContent = formatMoney(totalOf([item], rates).total);
  };

  const refreshQuote = () => {
    const items = design().items.filter(isFitted);
    const { materials, work, tax, total } = totalOf(items, rates);
    get("quote-title").textContent = `Presupuesto: ${roomName()}`;
    get("quote-date").textContent = new Date().toLocaleDateString("es-ES", { dateStyle: "long" });
    get("quote-lines").replaceChildren(
      ...items.flatMap((item, i) => {
        const [width, height, depth] = sizeOf(item).map((side) => Math.round(side * 100));
        const doors = DOORS[item.doors ?? "hinged"].toLowerCase();
        const inside = item.modules!.map((module) => MODULES[module].toLowerCase()).join(", ");
        const title = cell(
          "th",
          `Armario ${i + 1}: ${width} × ${height} × ${depth} cm. Puertas: ${doors}. Interior: ${inside}.`,
          "colgroup",
        ) as HTMLTableCellElement;
        title.colSpan = 4;
        return [
          row(title),
          ...linesOf(item, rates).map((line) =>
            row(
              cell("th", line.text, "row"),
              cell("td", `${line.amount.toLocaleString("es-ES", { maximumFractionDigits: 2 })} ${line.unit}`),
              cell("td", formatMoney(line.price)),
              cell("td", formatMoney(lineTotal(line))),
            ),
          ),
        ];
      }),
    );
    get("quote-totals").replaceChildren(
      ...(
        [
          ["Materiales", materials],
          [`Fabricación y montaje (${rates.work} %)`, work],
          [`IVA (${rates.tax} %)`, tax],
          ["Total", total],
        ] as const
      ).map(([name, euros]) => {
        const title = cell("th", name, "row") as HTMLTableCellElement;
        title.colSpan = 3;
        return row(title, cell("td", formatMoney(euros)));
      }),
    );
  };

  for (const [name, text] of Object.entries(RATE_NAMES)) {
    const label = document.createElement("label");
    label.className = "field";
    const input = Object.assign(document.createElement("input"), {
      type: "number",
      name,
      min: "0",
      step: "any",
    });
    label.append(`${text} `, input);
    ratesForm.append(label);
  }
  const showRates = () => {
    for (const [name, rate] of Object.entries(rates)) field(ratesForm, name).value = String(rate);
  };
  const setRates = (next: Rates) => {
    rates = next;
    try {
      localStorage.setItem(RATES_KEY, JSON.stringify(rates));
    } catch (error) {
      console.warn("[casa-3d] No se guardaron las tarifas", error);
    }
    showRates();
    refreshQuote();
    if (shown) refresh(shown);
  };
  ratesForm.addEventListener("submit", (event) => event.preventDefault());
  ratesForm.addEventListener("change", ({ target }) => {
    const { name, valueAsNumber } = target as HTMLInputElement;
    setRates(checkRates({ ...rates, [name]: valueAsNumber }));
  });
  get("reset-rates").addEventListener("click", () => setRates(EXAMPLE_RATES));

  fillSelect(field<HTMLSelectElement>(form, "doors"), Object.entries(DOORS));
  get("fitted").addEventListener("change", (event) => {
    // The form would take it for a change of its own fields.
    event.stopPropagation();
    const { name, value, checked } = event.target as HTMLInputElement;
    if (name === "doors") return change({ doors: value as Doors });
    if (name === "isOpen") return change({ isOpen: checked });
    change({ modules: [...modulesBox.querySelectorAll("select")].map((select) => select.value as Module) });
  });
  get("add-module").addEventListener("click", () => change({ modules: [...shown!.modules!, "hanging"] }));
  get("remove-module").addEventListener("click", () => change({ modules: shown!.modules!.slice(0, -1) }));
  get("open-quote").addEventListener("click", () => {
    showRates();
    refreshQuote();
    dialog.showModal();
  });
  get("print-quote").addEventListener("click", () => print());

  return { refresh };
};
