import { MathUtils, Vector3 } from "three";

/** Distance at which a sphere fits the view, whichever side of it is narrower. */
export const fitDistance = (radius: number, verticalFov: number, aspect: number, margin = 1.15) => {
  const vertical = MathUtils.degToRad(verticalFov) / 2;
  const horizontal = Math.atan(Math.tan(vertical) * aspect);
  return (radius * margin) / Math.sin(Math.min(vertical, horizontal));
};

/** Unit vector from the object to the camera. Azimuth 0 looks from the front of the room (+z). */
export const viewDirection = (azimuth: number, elevation: number) =>
  new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - elevation), MathUtils.degToRad(azimuth));

/** Low-discrepancy sequence: spreads samples evenly with any number of them. */
export const halton = (index: number, base: number) => {
  let result = 0;
  for (let fraction = 1 / base, i = index; i > 0; i = Math.floor(i / base), fraction /= base) {
    result += fraction * (i % base);
  }
  return result;
};
