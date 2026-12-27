import { Box3, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it, vi } from "bun:test";
import { customObjects } from "../src/data/objects";
import { createItem } from "../src/design/design";
import { createDecor } from "../src/scene/decor";

// Their textures are drawn on a canvas, which does not exist here.
vi.mock("../src/scene/materials", async (original) => ({
  ...(await original<object>()),
  cloth: () => new MeshStandardMaterial(),
  wood: () => new MeshStandardMaterial(),
}));

const built = customObjects.filter(({ id }) => id !== "rug" && id !== "picture");

describe("muebles propios", () => {
  it.each(built)("$id ocupa lo que dice medir, también en sus límites", async ({ id, size, min, max }) => {
    for (const wanted of [size, min, max]) {
      const box = new Box3().setFromObject(await createDecor(createItem(id, [0, 0, 0], { size: wanted })));
      const real = box.getSize(new Vector3()).toArray();
      expect(box.min.y).toBeGreaterThan(-0.02);
      real.forEach((side, axis) => {
        // The tap stands above the worktop, which is what is measured.
        const slack = id === "kitchen-sink" && axis === 1 ? 0.24 : 0.06;
        expect(side).toBeLessThan(wanted[axis]! + slack);
        expect(side).toBeGreaterThan(wanted[axis]! * 0.6);
      });
    }
  });
});
