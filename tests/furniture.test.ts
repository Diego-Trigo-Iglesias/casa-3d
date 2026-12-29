import { Box3, ShaderChunk, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it, vi } from "bun:test";
import { customObjects } from "../src/data/objects";
import { createItem } from "../src/design/design";
import "../src/scene/bounce";
import { createDecor } from "../src/scene/decor";
import { cushion } from "../src/scene/shapes";

// Their textures are drawn on a canvas, which does not exist here.
vi.mock("../src/scene/materials", async (original) => {
  const material = () => new MeshStandardMaterial();
  return {
    ...(await original<object>()),
    cloth: material,
    wood: material,
    finishes: { fabric: material, leather: material, wood: material, lacquer: material },
  };
});

const built = customObjects.filter(({ id }) => id !== "rug" && id !== "picture");

describe("muebles propios", () => {
  it.each(built)(
    "$id ocupa lo que dice medir, también en sus límites",
    async ({ id, size, min, max, opening }) => {
      for (const wanted of [size, min, max]) {
        const box = new Box3().setFromObject(await createDecor(createItem(id, [0, 0, 0], { size: wanted })));
        const real = box.getSize(new Vector3()).toArray();
        expect(box.min.y).toBeGreaterThan(-0.02);
        real.forEach((side, axis) => {
          // The tap stands above the worktop, which is what is measured.
          const isTap = id === "kitchen-sink" && axis === 1;
          // The frame of a window goes into the wall, which is not measured either.
          const slack = isTap ? 0.24 : opening ? 0.25 : 0.06;
          expect(side).toBeLessThan(wanted[axis]! + slack);
          expect(side).toBeGreaterThan(wanted[axis]! * 0.6);
        });
      }
    },
  );
});

describe("cojín", () => {
  it("mide lo pedido, algo más lleno en el centro, y no se dobla sobre sí mismo", () => {
    const geometry = cushion([0.7, 0.16, 0.6], 0.045);
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new Vector3());
    expect(size.x).toBeCloseTo(0.7, 1);
    expect(size.z).toBeCloseTo(0.6, 1);
    expect(size.y).toBeGreaterThan(0.18);
    expect(size.y).toBeLessThan(0.21);
    const [position, normal] = [geometry.attributes.position!, geometry.attributes.normal!];
    // Every face of the body looks outwards.
    for (let i = 0; i < position.count - 96 * 6 * 6; i++) {
      const outwards = new Vector3().fromBufferAttribute(position, i);
      expect(outwards.dot(new Vector3().fromBufferAttribute(normal, i))).toBeGreaterThan(0);
    }
  });
});

describe("luz que rebota", () => {
  it("encuentra en three.js las líneas que cambia", () => {
    expect(ShaderChunk.lights_fragment_maps).toContain("#if NUM_LIGHT_PROBE_GRIDS == 0");
    expect(ShaderChunk.lightprobes_pars_fragment).toContain("return true;");
  });
});
