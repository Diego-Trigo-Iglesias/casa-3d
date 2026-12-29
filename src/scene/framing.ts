import { MathUtils, Vector3 } from "three";
import type { Photo, RoomSpec } from "../design/design";
import { BACK } from "../design/placement";

/** Distance at which a sphere fits the view, whichever side of it is narrower. */
export const fitDistance = (radius: number, verticalFov: number, aspect: number, margin = 1.15) => {
  const vertical = MathUtils.degToRad(verticalFov) / 2;
  const horizontal = Math.atan(Math.tan(vertical) * aspect);
  return (radius * margin) / Math.sin(Math.min(vertical, horizontal));
};

/** Unit vector from the object to the camera. Azimuth 0 looks from the front of the room (+z). */
export const viewDirection = (azimuth: number, elevation: number) =>
  new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - elevation), MathUtils.degToRad(azimuth));

/** Metres between the camera and the walls. */
const CLEAR = 0.25;
const EYES = 0.95;

/**
 * Where to stand to see a whole room from inside it, as a person would. What does not fit from the front wall is
 * reached with a wider lens, and narrow screens need it most. A room made from a photo is seen from where it was
 * taken. `limits`: how far the view can turn, in radians, without going through a wall or the ceiling.
 */
export const standInside = (
  { width, depth, height }: Pick<RoomSpec, "width" | "depth" | "height">,
  aspect: number,
  photo?: Pick<Photo, "camera" | "ahead">,
) => {
  const [side, front] = [width / 2 - CLEAR, BACK + depth - CLEAR];
  const half = width * 0.61;
  const [least, most] = aspect < 1 ? [42, 70] : [42, 58];
  const lensFor = (away: number) =>
    MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(half / away / aspect)), least, most);
  const fov = lensFor(depth - CLEAR);
  const away = half / Math.tan(MathUtils.degToRad(fov) / 2) / aspect;

  const fromBack = Math.min(1.2, depth * 0.3);
  const target = new Vector3(0, EYES, BACK + fromBack);
  const position = new Vector3(
    0.14 * (Math.min(away, depth - CLEAR) - fromBack),
    EYES + 0.4,
    Math.min(BACK + away, front),
  );
  if (photo) {
    const [x, , z] = photo.camera;
    const [turn, , ahead] = photo.ahead;
    position.set(MathUtils.clamp(x, -side, side), EYES + 0.4, MathUtils.clamp(z, target.z + 0.8, front));
    target.x = MathUtils.clamp(
      position.x + (turn / Math.max(0.2, -ahead)) * (position.z - target.z),
      -side,
      side,
    );
  }
  // Turning keeps the distance, which may not take the camera through the front wall either.
  const reach = Math.min(position.distanceTo(target), front + CLEAR / 2 - target.z);
  position.sub(target).setLength(reach).add(target);
  const turnTo = (metres: number) => Math.asin(MathUtils.clamp(metres / reach, -1, 1));
  const now = Math.atan2(position.x - target.x, position.z - target.z);
  // When it already looks from a side, at least it can stay there.
  const limits = {
    left: Math.min(now, Math.max(-0.7, turnTo(-side - target.x))),
    right: Math.max(now, Math.min(0.7, turnTo(side - target.x))),
    up: Math.min(0.5, turnTo(height - CLEAR - EYES)),
  };
  return { fov, position, target, limits };
};

/** Low-discrepancy sequence: spreads samples evenly with any number of them. */
export const halton = (index: number, base: number) => {
  let result = 0;
  for (let fraction = 1 / base, i = index; i > 0; i = Math.floor(i / base), fraction /= base) {
    result += fraction * (i % base);
  }
  return result;
};
