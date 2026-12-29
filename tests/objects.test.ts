import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import { catalog, customObjects, findObject, objects } from "../src/data/objects";
import { ideas } from "../src/data/ideas";
import { builders } from "../src/scene/pieces";

describe("catálogo de objetos", () => {
  it("no repite identificadores", () => {
    expect(new Set(catalog.map(({ id }) => id)).size).toBe(catalog.length);
  });

  it("sabe construir cada pieza propia, con medidas dentro de sus límites", () => {
    const ids = customObjects.map(({ id }) => id).filter((id) => id !== "rug" && id !== "picture");
    expect(Object.keys(builders).sort()).toEqual(ids.sort());
    for (const { size, min, max, colors, colorNames } of customObjects) {
      expect(size.every((side, axis) => side >= min[axis]! && side <= max[axis]!)).toBe(true);
      expect(colorNames).toHaveLength(colors.length);
    }
  });

  it("relaciona cada forma con una pieza básica de su misma clase", () => {
    for (const { like, category, mount } of customObjects) {
      if (!like) continue;
      const basic = customObjects.find(({ id }) => id === like)!;
      expect([basic.category, basic.mount, basic.like]).toEqual([category, mount, undefined]);
    }
  });

  it("tiene una miniatura por pieza y por idea", () => {
    expect(readdirSync("public/thumbs").sort()).toEqual(
      [...catalog, ...ideas].map(({ id }) => `${id}.webp`).sort(),
    );
  });

  it("tiene un modelo por objeto y ningún modelo sin usar", () => {
    const files = readdirSync("public/models").sort();
    expect(files).toEqual(objects.map(({ id }) => `${id}.glb`).sort());
  });

  it.each(objects)("$id tiene nombre y autoría", ({ name, author, asset }) => {
    for (const text of [name, author, asset]) expect(text.trim()).not.toBe("");
  });

  it("carga alguna pieza grande antes de mostrar la escena", () => {
    expect(objects.some(({ priority }) => priority)).toBe(true);
  });

  it("no encuentra objetos que no existen", () => {
    expect(findObject("constructor")).toBeUndefined();
  });

  it("incluye las imágenes de respaldo y de redes", () => {
    for (const file of ["poster.webp", "og.jpg", "favicon.svg"])
      expect(existsSync(`public/${file}`)).toBe(true);
  });
});
