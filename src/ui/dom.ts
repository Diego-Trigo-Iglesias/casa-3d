import { CATEGORIES, customObjects } from "../data/objects";
import type { Category } from "../data/objects";

export const thumb = (id: string) => `${import.meta.env.BASE_URL}thumbs/${id}.webp`;

export const get = <T extends Element = HTMLElement>(id: string) =>
  document.getElementById(id) as unknown as T;

export const field = <T extends HTMLElement = HTMLInputElement>(form: HTMLFormElement, name: string) =>
  form.elements.namedItem(name) as unknown as T;

export const fillSelect = (select: HTMLSelectElement, options: (readonly [value: string, text: string])[]) =>
  select.replaceChildren(...options.map(([value, text]) => new Option(text, value)));

/** Every piece made to measure, by category. */
export const fillPieces = (select: HTMLSelectElement) => {
  const groups = (Object.entries(CATEGORIES) as [Category, string][]).map(([category, title]) => {
    const group = document.createElement("optgroup");
    group.label = title;
    const pieces = customObjects.filter((piece) => piece.category === category);
    group.append(...pieces.map(({ id, name }) => new Option(name, id)));
    return group;
  });
  select.append(...groups);
};

/** Text to compare in searches: without accents or capitals. */
export const plainText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Button of the catalogue: a picture with its name. */
export const pieceButton = (source: string, name: string, onClick: () => void) => {
  const button = document.createElement("button");
  button.type = "button";
  const image = new Image(72, 72);
  image.loading = "lazy";
  image.alt = "";
  image.src = source;
  button.append(image, name);
  button.addEventListener("click", onClick);
  return button;
};

export const download = (blob: Blob, name: string) => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // The browser needs the address until the download has started.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
};
