export const get = <T extends Element = HTMLElement>(id: string) =>
  document.getElementById(id) as unknown as T;

export const field = <T extends HTMLElement = HTMLInputElement>(form: HTMLFormElement, name: string) =>
  form.elements.namedItem(name) as unknown as T;

export const fillSelect = (select: HTMLSelectElement, options: (readonly [value: string, text: string])[]) =>
  select.replaceChildren(...options.map(([value, text]) => new Option(text, value)));

export const download = (blob: Blob, name: string) => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // The browser needs the address until the download has started.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
};
