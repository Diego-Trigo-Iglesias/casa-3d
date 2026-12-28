import { Scene, ShaderChunk } from "three";
import { LightProbeGridWebGL } from "three/addons/lighting/LightProbeGridWebGL.js";
import type { WebGLRenderer } from "three";
import type { RoomSpec } from "../design/design";
import { BACK } from "../design/placement";

// The grid replaces the soft light of the environment, which is the same everywhere: it only reflects.
ShaderChunk.lights_fragment_maps = ShaderChunk.lights_fragment_maps.replace(
  /irradiance \+= getIBLIrradiance\([^;]*;/,
  (line) => `#if NUM_LIGHT_PROBE_GRIDS == 0\n${line}\n#endif`,
);
// There is one grid and it lights everything, also what sticks out of the room.
ShaderChunk.lightprobes_pars_fragment = ShaderChunk.lightprobes_pars_fragment.replace(
  /return all\([^;]*;/,
  "return true;",
);

/** Metres between points, more or less. */
const GAP = 1.2;
const across = (side: number) => Math.max(2, Math.round(side / GAP));

/**
 * Light that bounces off the walls, the floor and the furniture, measured at points all over the room:
 * strong next to the window, weak in the corners and with the colour of what is near.
 */
export const createBounce = (renderer: WebGLRenderer, scene: Scene) => {
  let grid = new LightProbeGridWebGL(1, 1, 1, 1, 1, 1);
  // There is always a grid, so that shaders are not compiled first without it and then with it.
  grid.bake(renderer, new Scene(), { cubemapSize: 8 });
  scene.add(grid);
  let shape = "";

  return {
    set intensity(value: number) {
      grid.intensity = value;
    },
    /**
     * shortcut: every point is measured again in one go, about 0.2 s in an old laptop;
     * measure a few per frame if it is too slow for some tablets.
     */
    update({ width, height, depth }: RoomSpec) {
      const wanted = [width, height, depth].join();
      if (wanted !== shape) {
        grid.removeFromParent();
        grid.dispose();
        grid = new LightProbeGridWebGL(width, height, depth, across(width), 2, across(depth));
        grid.position.set(0, height / 2, BACK + depth / 2);
        scene.add(grid);
        shape = wanted;
      }
      grid.intensity = 1;
      grid.bake(renderer, scene, { cubemapSize: 8, near: 0.05, far: 30, bounces: 1 });
    },
  };
};
