import { get } from "./dom";

/** Sample that is chosen by touching it. */
export interface Sample {
  value: string;
  name: string;
  /** File of `public`, without its ending. Without it, the sample is a plain colour. */
  image?: string;
}

/** Row of samples with its title, which also says the name of the chosen one. */
export const createLook = (id: string, onPick: (value: string) => void) => {
  const box = get(id);
  const title = document.createElement("h3");
  const chosen = document.createElement("span");
  const row = document.createElement("div");
  row.className = "samples";
  box.append(title, row);
  row.addEventListener("click", ({ target }) => {
    const button = (target as Element).closest<HTMLButtonElement>("button[data-value]");
    if (button) onPick(button.dataset.value!);
  });

  /** Any other colour, with the picker of the device. */
  const other = document.createElement("label");
  other.className = "sample any-color";
  other.title = "Otro color";
  const input = document.createElement("input");
  input.type = "color";
  input.setAttribute("aria-label", "Otro color");
  other.append(input);
  input.addEventListener("change", () => onPick(input.value));

  let shown = "";
  /** Null hides the row. */
  const show = (text: string, samples: Sample[] | null, value = "") => {
    box.hidden = !samples;
    if (!samples) return;
    const key = JSON.stringify(samples);
    const isColor = samples.every(({ image }) => !image);
    // The same samples stay where they are, with their place in the row.
    if (key !== shown) {
      shown = key;
      row.classList.toggle("is-color", isColor);
      row.replaceChildren(
        ...(isColor ? [other] : []),
        ...samples.map(({ value: option, name, image }) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "sample";
          button.dataset.value = option;
          if (image) {
            const picture = new Image(64, 64);
            picture.src = `${import.meta.env.BASE_URL}${image}.webp`;
            picture.alt = "";
            button.append(picture, name);
          } else {
            button.style.setProperty("--color", option);
            button.setAttribute("aria-label", name);
            button.title = name;
          }
          return button;
        }),
      );
      row.scrollLeft = 0;
    }
    const current = samples.find((sample) => sample.value === value);
    title.replaceChildren(text, chosen);
    chosen.textContent = current?.name ?? "";
    for (const button of row.querySelectorAll<HTMLButtonElement>("button"))
      button.setAttribute("aria-pressed", String(button.dataset.value === value));
    if (!isColor) return;
    // A model with its original colours has none of these.
    other.classList.toggle("is-chosen", value !== "" && !current);
    input.value = value || samples[0]!.value;
    other.style.setProperty("--color", value || "transparent");
  };
  return { show };
};

/** The colours of a palette, by value. */
export const colorSamples = (palette: Record<string, string>): Sample[] =>
  Object.entries(palette).map(([value, name]) => ({ value, name }));
