import type { Item } from "../design/design";
import type { Category } from "./objects";

/** Piece of the catalogue with its look already chosen, to be found at a glance. */
export interface Idea {
  id: string;
  name: string;
  piece: string;
  category: Category;
  look: Partial<Item>;
}

export const ideas: Idea[] = [
  {
    id: "sofa-leather",
    name: "Sofá de cuero",
    piece: "sofa",
    category: "asientos",
    look: { finish: "leather", colors: ["#a5673a", "#3d2b22"] },
  },
  {
    id: "sofa-velvet",
    name: "Sofá de terciopelo",
    piece: "sofa",
    category: "asientos",
    look: { finish: "velvet", colors: ["#3f6350", "#b08d57"] },
  },
  {
    id: "armchair-zebra",
    name: "Butaca de cebra",
    piece: "armchair",
    category: "asientos",
    look: { finish: "fur", pattern: "zebra", colors: ["#f0e9dc", "#2b2826"], ink: "#1f1a17" },
  },
  {
    id: "armchair-boucle",
    name: "Butaca de borreguillo",
    piece: "swivel-armchair",
    category: "asientos",
    look: { finish: "boucle", colors: ["#f4f1ea", "#b08d57"] },
  },
  {
    id: "pouf-cow",
    name: "Puf de vaca",
    piece: "pouf",
    category: "asientos",
    look: { finish: "fur", pattern: "cow", colors: ["#f2ece1", "#3d2b22"], ink: "#3b2a20" },
  },
  {
    id: "rug-roads",
    name: "Alfombra de carreteras",
    piece: "rug",
    category: "textiles",
    look: { pattern: "roads", colors: ["#8fbf6d", "#5a5f68"], size: [2, 0.012, 1.5] },
  },
  {
    id: "rug-hopscotch",
    name: "Alfombra de rayuela",
    piece: "rug",
    category: "textiles",
    look: { pattern: "hopscotch", colors: ["#8ec6c5", "#f7f3e8"], size: [0.9, 0.012, 2.2] },
  },
  {
    id: "rug-zebra",
    name: "Piel de cebra",
    piece: "rug",
    category: "textiles",
    look: { pattern: "zebra-skin", colors: ["#f0e9dc", "#1f1a17"], size: [2.2, 0.012, 1.7] },
  },
  {
    id: "rug-cow",
    name: "Piel de vaca",
    piece: "rug",
    category: "textiles",
    look: { pattern: "cow-skin", colors: ["#f2ece1", "#4a3022"], size: [2.2, 0.012, 1.8] },
  },
  {
    id: "rug-persian",
    name: "Alfombra persa",
    piece: "rug",
    category: "textiles",
    look: { pattern: "persian", colors: ["#8c2f2b", "#1f2f4d"] },
  },
  {
    id: "rug-berber",
    name: "Alfombra bereber",
    piece: "rug",
    category: "textiles",
    look: { pattern: "berber", colors: ["#f1eadc", "#35302c"] },
  },
  {
    id: "cushion-leopard",
    name: "Cojín de leopardo",
    piece: "cushion",
    category: "textiles",
    look: { finish: "velvet", pattern: "leopard", colors: ["#cf9f62"], ink: "#2a1b12" },
  },
  {
    id: "cushion-flowers",
    name: "Cojín de flores",
    piece: "cushion",
    category: "textiles",
    look: { pattern: "flowers", colors: ["#f3ece2"], ink: "#c4687a" },
  },
  {
    id: "curtain-stripes",
    name: "Cortinas de rayas",
    piece: "curtain",
    category: "textiles",
    look: { pattern: "stripes", colors: ["#f4f1ea", "#b08d57"], ink: "#8fa9c4" },
  },
  {
    id: "picture-botanical",
    name: "Lámina botánica",
    piece: "picture",
    category: "decoracion",
    look: { pattern: "botanical", colors: ["#f4efe4", "#c49a6c"], ink: "#47694c", size: [0.5, 0.7, 0.03] },
  },
  {
    id: "picture-shapes",
    name: "Cuadro abstracto",
    piece: "picture",
    category: "decoracion",
    look: { pattern: "shapes", colors: ["#d98a5b", "#2b2826"], ink: "#2f4858", size: [0.9, 0.9, 0.03] },
  },
  {
    id: "picture-mountains",
    name: "Cuadro de montañas",
    piece: "picture",
    category: "decoracion",
    look: { pattern: "mountains", colors: ["#e6b48c", "#6b4630"], ink: "#3f5566", size: [1.2, 0.7, 0.03] },
  },
  {
    id: "picture-sea",
    name: "Cuadro del mar",
    piece: "picture",
    category: "decoracion",
    look: { pattern: "sea", colors: ["#e9d3b0", "#ece8e0"], ink: "#2f6f86", size: [1.1, 0.75, 0.03] },
  },
  {
    id: "picture-city",
    name: "Cuadro de ciudad",
    piece: "picture",
    category: "decoracion",
    look: { pattern: "city", colors: ["#e8c9a5", "#2b2826"], ink: "#34435a", size: [1.2, 0.7, 0.03] },
  },
  {
    id: "picture-rocket",
    name: "Cuadro infantil",
    piece: "picture",
    category: "decoracion",
    look: { pattern: "rocket", colors: ["#27406b", "#ece8e0"], ink: "#f2b84b", size: [0.5, 0.7, 0.03] },
  },
];
