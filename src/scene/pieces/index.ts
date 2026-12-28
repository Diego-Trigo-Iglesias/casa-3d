import { seats } from "./seats";
import { beds } from "./beds";
import { tables } from "./tables";
import { storage } from "./storage";
import { lamps } from "./lamps";
import { decoration } from "./decoration";
import { kitchen } from "./kitchen";
import { bathroom } from "./bathroom";
import { openings } from "./openings";
import type { Builder } from "./workshop";

/** How each made-to-measure piece is built, by catalogue id. */
export const builders: Record<string, Builder> = {
  ...openings,
  ...seats,
  ...beds,
  ...tables,
  ...storage,
  ...lamps,
  ...decoration,
  ...kitchen,
  ...bathroom,
};
