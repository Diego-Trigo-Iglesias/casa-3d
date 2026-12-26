import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findObject, objects } from "../src/data/objects";

describe("catálogo de objetos", () => {
  it("no repite identificadores", () => {
    expect(new Set(objects.map(({ id }) => id)).size).toBe(objects.length);
  });

  it("tiene un modelo por objeto y ningún modelo sin usar", () => {
    const files = readdirSync("public/models").sort();
    expect(files).toEqual(objects.map(({ id }) => `${id}.glb`).sort());
  });

  it.each(objects)("$id tiene nombre, descripción y autoría", ({ name, description, author, asset }) => {
    for (const text of [name, description, author, asset]) expect(text.trim()).not.toBe("");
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
