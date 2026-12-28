import { LatheGeometry, Vector2 } from "three";
import { plain, wood } from "../materials";
import { disc } from "../shapes";
import { legs, METAL, SIDES, splayedLegs } from "./workshop";
import type { Builder } from "./workshop";

const table: Builder = (workshop) => {
  const { size, colors, box } = workshop;
  const [width, height, depth] = size;
  const frame = wood(colors[1]!);
  const thickness = 0.035;
  box([width, thickness, depth], [0, height - thickness / 2, 0], wood(colors[0]!));
  legs(workshop, height - thickness, 0.055, frame);
  const apron = Math.min(0.08, height * 0.15);
  for (const side of SIDES) {
    box([width - 0.16, apron, 0.02], [0, height - thickness - apron / 2, side * (depth / 2 - 0.055)], frame);
    box([0.02, apron, depth - 0.16], [side * (width / 2 - 0.055), height - thickness - apron / 2, 0], frame);
  }
};

/** Round table on a single flared foot. */
const roundTable: Builder = ({ size: [width, height, depth], colors, part }) => {
  part(disc(width, 0.03, depth, 0.012), [0, height - 0.03, 0], wood(colors[0]!));
  const foot = Math.min(width, depth) * 0.29;
  const profile = [
    [0, 0],
    [1, 0],
    [1, 0.012],
    [0.82, 0.03],
    [0.5, 0.075],
    [0.27, 0.16],
    [0.17, 0.32],
    [0.15, 0.55],
    [0.18, 0.78],
    [0.29, 0.93],
    [0.42, 1],
  ].map(([out, up]) => new Vector2(out! * foot, up! * (height - 0.03)));
  part(new LatheGeometry(profile, 48), [0, 0, 0], plain(colors[1]!, 0.35));
};

const coffeeTable: Builder = (workshop) => {
  const { size, colors, box } = workshop;
  const [width, height, depth] = size;
  box([width, 0.04, depth], [0, height - 0.02, 0], wood(colors[0]!));
  box([width - 0.14, 0.02, depth - 0.14], [0, 0.13, 0], wood(colors[0]!));
  legs(workshop, height - 0.04, 0.05, wood(colors[1]!));
};

const roundCoffeeTable: Builder = (workshop) => {
  const { size, colors, part } = workshop;
  const [width, height, depth] = size;
  splayedLegs(workshop, height - 0.03, 0.045, 0.7, wood(colors[1]!));
  part(disc(width, 0.035, depth, 0.014), [0, height - 0.035, 0], wood(colors[0]!));
};

/** Desk with drawers on its right. */
const desk: Builder = ({ size: [width, height, depth], colors, box }) => {
  const top = wood(colors[0]!);
  const frame = wood(colors[1]!);
  const thickness = 0.03;
  const chest = Math.min(0.42, width * 0.36);
  const x = width / 2 - chest / 2 - 0.02;
  box([width, thickness, depth], [0, height - thickness / 2, 0], top);
  for (const z of SIDES)
    box(
      [0.045, height - thickness, 0.045],
      [-width / 2 + 0.045, (height - thickness) / 2, z * (depth / 2 - 0.045)],
      frame,
    );
  box([width - chest, 0.08, 0.02], [-chest / 2, height - thickness - 0.04, -depth / 2 + 0.05], frame);
  const tall = height - thickness - 0.06;
  box([chest, tall, depth - 0.06], [x, 0.06 + tall / 2, -0.01], frame);
  box([chest - 0.06, 0.06, depth - 0.12], [x, 0.03, -0.01], frame);
  const drawers = 3;
  for (let i = 0; i < drawers; i++) {
    const y = 0.06 + ((i + 0.5) / drawers) * tall;
    box([chest - 0.012, tall / drawers - 0.008, 0.018], [x, y, depth / 2 - 0.031], top);
    box([chest * 0.4, 0.012, 0.018], [x, y + tall * 0.08, depth / 2 - 0.014], plain(METAL, 0.35, 0.7));
  }
};

export const tables: Record<string, Builder> = {
  table,
  "round-table": roundTable,
  desk,
  "coffee-table": coffeeTable,
  "round-coffee-table": roundCoffeeTable,
};
