import { coverWall, paintAll } from "../design/design";
import type { Design, Item } from "../design/design";
import type { View } from "../scene/Stage";
import type { TimeOfDay } from "../scene/lighting";
import { ideas } from "./ideas";
import { studio } from "./salon";

export interface DemoStep {
  text: string;
  /** One after another. The last one is what stays. */
  designs: Design[];
  view: View;
  time: TimeOfDay;
}

const { room, items } = studio;
const plain: Design = { ...studio, room: { ...room, walls: paintAll("#efe9df") } };
const isBuiltIn = ({ id }: Item) => ["window", "curtain"].includes(id);
const walls = items.filter(isBuiltIn);
const furniture = items.filter((item) => !isBuiltIn(item));

const lookOf = (idea: string) => ideas.find(({ id }) => id === idea)!.look;
const LOOKS: Record<string, Partial<Item>> = {
  sofa: lookOf("sofa-leather"),
  armchair: lookOf("armchair-zebra"),
  rug: { pattern: "berber", colors: ["#f1eadc", "#35302c"] },
};
/** Changes the look of each of those pieces, one by one. */
const restyled = Object.keys(LOOKS).map((_, count, ids) => ({
  ...plain,
  items: items.map((item) =>
    ids.slice(0, count + 1).includes(item.id) ? { ...item, ...LOOKS[item.id] } : item,
  ),
}));
const dressed = restyled.at(-1)!;
const painted: Design = { ...dressed, room: { ...dressed.room, walls: { ...room.walls } } };
const papered: Design = { ...dressed, room: coverWall(dressed.room, "back", "leaves") };

/** The room that the demonstration ends with, to go on from there. */
export const demoRoom = papered;

/** What the program does, on the program itself. */
export const demoSteps: DemoStep[] = [
  {
    text: "Empieza con tu habitación vacía.",
    designs: [{ ...plain, items: walls }],
    view: "orbit",
    time: "day",
  },
  {
    text: "Coloca los muebles donde quieras.",
    designs: furniture.map((_, count) => ({ ...plain, items: [...walls, ...furniture.slice(0, count + 1)] })),
    view: "orbit",
    time: "day",
  },
  {
    text: "Cambia telas y estampados.",
    designs: restyled,
    view: "orbit",
    time: "day",
  },
  { text: "Pinta o empapela cada pared.", designs: [painted, papered], view: "orbit", time: "day" },
  { text: "Compruébalo en plano.", designs: [papered], view: "plan", time: "day" },
  { text: "Y míralo de noche.", designs: [papered], view: "orbit", time: "night" },
];
