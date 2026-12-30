import { paintAll } from "../design/design";
import type { Design, RoomSpec } from "../design/design";
import { usualWindow } from "../design/openings";

type Placed = Omit<Design["items"][number], "uid" | "scale">;

const place = (pieces: Placed[]) =>
  pieces.map((piece, index) => ({ uid: `salon-${index}`, scale: 1, ...piece }));

/** Room with its window and nothing else. */
export const emptyDesign = (): Design => {
  const room: RoomSpec = {
    width: 4,
    depth: 4.5,
    height: 2.6,
    walls: paintAll("#efe9df"),
    floor: "wood",
    ground: "#c4a27c",
  };
  return { version: 3, room, items: usualWindow(room) };
};

const studioRoom: RoomSpec = {
  width: 5,
  depth: 4.8,
  height: 2.6,
  walls: { ...paintAll("#efe9df"), back: "#8fa39a" },
  floor: "wood",
  ground: "#c9a27a",
};

/** What a first visit shows: only pieces built here, so there is no model to download. */
export const studio: Design = {
  version: 3,
  room: studioRoom,
  items: [
    ...usualWindow(studioRoom),
    ...place([
      {
        id: "rug",
        position: [0, 0, -0.35],
        yaw: 0,
        size: [2.9, 0.012, 2],
        colors: ["#ded3c2", "#a8674a"],
        pattern: "diamonds",
      },
      {
        id: "sofa",
        position: [0.05, 0, -1.65],
        yaw: 0,
        size: [2.2, 0.82, 0.92],
        colors: ["#4f6f78", "#4a3a2e"],
      },
      { id: "cushion", position: [-0.65, 0.43, -1.67], yaw: 0, size: [0.45, 0.42, 0.2], colors: ["#d08a4e"] },
      { id: "cushion", position: [0.72, 0.43, -1.67], yaw: 0, size: [0.42, 0.4, 0.2], colors: ["#efe6d6"] },
      {
        id: "coffee-table",
        position: [0, 0, -0.35],
        yaw: 0,
        size: [1.1, 0.4, 0.6],
        colors: ["#a97b52", "#6f4e36"],
      },
      { id: "vase", position: [0.25, 0.4, -0.35], yaw: 0, size: [0.16, 0.28, 0.16], colors: ["#e7e1d6"] },
      {
        id: "armchair",
        position: [-1.55, 0, 0.15],
        yaw: 60,
        size: [0.85, 0.85, 0.85],
        colors: ["#c98a5a", "#4a3a2e"],
      },
      {
        id: "bookcase",
        position: [1.9, 0, -2.02],
        yaw: 0,
        size: [0.9, 1.95, 0.32],
        colors: ["#cbb393", "#e6dccb"],
      },
      {
        id: "floor-lamp",
        position: [-1.38, 0, -1.8],
        yaw: 0,
        size: [0.42, 1.6, 0.42],
        colors: ["#efe3cd", "#2b2826"],
      },
      {
        id: "plant",
        position: [-2.01, 0, -1.8],
        yaw: 0,
        size: [0.7, 1.3, 0.7],
        colors: ["#4f7a45", "#b0785a"],
      },
      {
        id: "sideboard",
        position: [2.27, 0, 0.3],
        yaw: 270,
        size: [1.7, 0.5, 0.42],
        colors: ["#cbb393", "#8a6a4d"],
      },
      { id: "tv", position: [2.27, 0.5, 0.3], yaw: 270, size: [1.2, 0.74, 0.2], colors: [] },
      {
        id: "picture",
        position: [-0.38, 1.35, -2.18],
        yaw: 0,
        size: [0.6, 0.8, 0.03],
        colors: ["#e0a468", "#2b2826"],
      },
      {
        id: "picture",
        position: [0.45, 1.35, -2.18],
        yaw: 0,
        size: [0.6, 0.8, 0.03],
        colors: ["#cf6f4c", "#2b2826"],
      },
      {
        id: "ceiling-lamp",
        position: [0, 2.05, -0.3],
        yaw: 0,
        size: [0.5, 0.55, 0.5],
        colors: ["#efe3cd", "#2b2826"],
      },
    ]),
  ],
};

const pieces: Placed[] = [
  {
    id: "rug",
    position: [0, 0, -0.3],
    yaw: 0,
    size: [2.5, 0.012, 1.8],
    colors: ["#ded4c4", "#8a6f58"],
    pattern: "plain",
  },
  { id: "sofa-02", position: [0, 0, -1.62], yaw: 0 },
  { id: "throw-pillows-01", position: [0, 0.41, -1.64], yaw: 0 },
  { id: "mid-century-lounge-chair", position: [1.95, 0, 0.15], yaw: 300 },
  { id: "modern-coffee-table-01", position: [0, 0.012, -0.35], yaw: 0 },
  { id: "chess-set", position: [-0.24, 0.402, -0.35], yaw: 12 },
  { id: "wooden-bowl-01", position: [0.38, 0.402, -0.33], yaw: 0 },
  { id: "food-apple-01", position: [0.38, 0.43, -0.33], yaw: 0 },
  { id: "side-table-01", position: [1.32, 0, -1.72], yaw: 0 },
  { id: "side-table-01", position: [-2.3, 0, 1.25], yaw: 90 },
  { id: "desk-lamp-arm-01", position: [1.36, 0.55, -1.78], yaw: 0 },
  { id: "alarm-clock-01", position: [1.18, 0.55, -1.56], yaw: 10 },
  { id: "wooden-display-shelves-01", position: [-1.8, 0, -2], yaw: 0 },
  { id: "book-encyclopedia-set-01", position: [-2.04, 1.54, -2], yaw: 0 },
  { id: "camera-01", position: [-1.54, 1.17, -1.96], yaw: 15 },
  { id: "cassette-player", position: [-2.06, 1.17, -1.96], yaw: 8 },
  { id: "ceramic-vase-02", position: [-1.5, 1.54, -2], yaw: 0 },
  { id: "potted-plant-04", position: [-2.06, 0.79, -1.98], yaw: 0 },
  { id: "potted-plant-02", position: [2.22, 0, -1.78], yaw: 0 },
  { id: "television-01", position: [-2.3, 0.55, 1.25], yaw: 105 },
  { id: "hanging-picture-frame-02", position: [0, 1.35, -2.18], yaw: 0 },
  { id: "modern-ceiling-lamp-01", position: [0, 2.048, -0.35], yaw: 0 },
];

const salonRoom: RoomSpec = {
  width: 5.4,
  depth: 6.6,
  height: 3,
  walls: { ...paintAll("#efe9df"), back: "#a9b39c" },
  floor: "parquet",
  ground: "#b08d68",
};

/** The example room, with scanned objects to look at up close. */
export const salon: Design = {
  version: 3,
  room: salonRoom,
  items: [...usualWindow(salonRoom), ...place(pieces)],
};
