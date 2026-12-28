import type { Vec3 } from "../data/objects";

export type Point = readonly [x: number, y: number];
/** Corners of the back wall in the photo: top left, top right, bottom right, bottom left. */
export type Quad = readonly [Point, Point, Point, Point];

/**
 * shortcut: assumes the main camera of a phone (26 mm equivalent), so an ultra-wide photo gives wrong depths;
 * read the focal length from EXIF if that turns out to matter.
 */
export const FOCAL = 26 / 36;
/** Least distance from the camera to the side walls, in metres. */
const FROM_CAMERA = 0.3;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const scaled = (a: Vec3, factor: number): Vec3 => [a[0] * factor, a[1] * factor, a[2] * factor];
const unit = (a: Vec3) => scaled(a, 1 / Math.hypot(...a));

/** Homography that takes the unit square to the quad (Heckbert). Columns: across, down and origin. */
const squareToQuad = ([p0, p1, p2, p3]: Quad): [Vec3, Vec3, Vec3] => {
  const dx1 = p1[0] - p2[0];
  const dx2 = p3[0] - p2[0];
  const dy1 = p1[1] - p2[1];
  const dy2 = p3[1] - p2[1];
  const sx = p0[0] - p1[0] + p2[0] - p3[0];
  const sy = p0[1] - p1[1] + p2[1] - p3[1];
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / determinant;
  const h = (dx1 * sy - sx * dy1) / determinant;
  return [
    [p1[0] - p0[0] + g * p1[0], p1[1] - p0[1] + g * p1[1], g],
    [p3[0] - p0[0] + h * p3[0], p3[1] - p0[1] + h * p3[1], h],
    [p0[0], p0[1], 1],
  ];
};

/** Every corner turns the same way: the outline does not cross itself or collapse. */
const isConvex = (quad: Quad, minimum: number) =>
  quad.every((point, i) => {
    const next = quad[(i + 1) % 4]!;
    const last = quad[(i + 2) % 4]!;
    return (next[0] - point[0]) * (last[1] - next[1]) - (next[1] - point[1]) * (last[0] - next[0]) > minimum;
  });

export interface PhotoView {
  image: { width: number; height: number };
  wallWidth: number;
  height: number;
  /** Position of the camera. Origin: bottom left of the back wall; x right, y up, z towards the camera. */
  camera: Vec3;
  /** Direction seen through a pixel. */
  ray: (point: Point) => Vec3;
  /** Where a point of the room is in the photo, or null when it is behind the camera. */
  toPhoto: (place: Vec3) => Point | null;
}

/**
 * How much the sides of the wall lean says how much the camera was tilted, but a few pixels change it by
 * several degrees. When the horizon is known, leans the sides as they should.
 */
export const levelQuad = (quad: Quad, image: { width: number; height: number }, horizon: number): Quad => {
  const focal = Math.max(image.width, image.height) * FOCAL;
  const [cx, cy] = [image.width / 2, image.height / 2];
  const tilt = (cy - horizon) / focal ** 2;
  const lean = ([x0, y0]: Point, [x1, y1]: Point) => {
    const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const slope = ((cx - x) * tilt) / (1 + tilt * (cy - y));
    return [
      [x + slope * (y0 - y), y0],
      [x + slope * (y1 - y), y1],
    ] as const;
  };
  const [topLeft, bottomLeft] = lean(quad[0], quad[3]);
  const [topRight, bottomRight] = lean(quad[1], quad[2]);
  return [topLeft, topRight, bottomRight, bottomLeft];
};

/** Finds where the photo was taken from, given the back wall and the real height of the ceiling. */
export const solveView = (
  quad: Quad,
  image: { width: number; height: number },
  height: number,
): PhotoView | null => {
  if (!isConvex(quad, image.width * image.height * 0.002)) return null;
  const focal = Math.max(image.width, image.height) * FOCAL;
  const toCamera = ([x, y, w]: Vec3): Vec3 => [
    (x - (w * image.width) / 2) / focal,
    (y - (w * image.height) / 2) / focal,
    w,
  ];
  const [across, down, origin] = squareToQuad(quad).map(toCamera) as [Vec3, Vec3, Vec3];

  const scale = Math.hypot(...down) / height;
  const vertical = unit(down);
  // The corners are placed by hand: keep the walls square to each other.
  const slant = dot(across, vertical);
  const horizontal = unit(across.map((value, i) => value - slant * vertical[i]!) as Vec3);
  const inwards = cross(horizontal, vertical);
  const corner = scaled(origin, 1 / scale);

  const camera: Vec3 = [-dot(corner, horizontal), height + dot(corner, vertical), dot(corner, inwards)];
  // In a photo of a corner the wall goes on beyond what is seen, at least as far as the camera.
  const before = Math.max(0, FROM_CAMERA - camera[0]);
  camera[0] += before;
  const wallWidth = Math.max(before + Math.hypot(...across) / scale, camera[0] + FROM_CAMERA);
  if (![...camera, wallWidth].every(Number.isFinite) || camera[2] <= 0.3) return null;

  return {
    image,
    wallWidth,
    height,
    camera,
    ray: ([x, y]) => {
      const direction = toCamera([x, y, 1]);
      return [dot(direction, horizontal), -dot(direction, vertical), -dot(direction, inwards)];
    },
    toPhoto: (place) => {
      const [right, up, back] = place.map((value, i) => value - camera[i]!) as [number, number, number];
      const [x, y, z] = [0, 1, 2].map(
        (i) => right * horizontal[i]! - up * vertical[i]! - back * inwards[i]!,
      ) as [number, number, number];
      return z > 0.05 ? [(x / z) * focal + image.width / 2, (y / z) * focal + image.height / 2] : null;
    },
  };
};

/** Where a ray meets the plane `axis = value`, or null if it never does. */
export const hitPlane = (view: PhotoView, point: Point, axis: 0 | 1 | 2, value: number): Vec3 | null => {
  const direction = view.ray(point);
  const distance = (value - view.camera[axis]) / direction[axis];
  if (!Number.isFinite(distance) || distance <= 0) return null;
  return view.camera.map((start, i) => start + direction[i]! * distance) as Vec3;
};
