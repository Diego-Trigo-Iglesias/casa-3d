/** They repeat in every direction: for cloth, rugs and wallpaper. */
export const PRINTS = {
  stripes: "Rayas",
  gingham: "Vichy",
  tartan: "Escocés",
  checks: "Damero",
  diamonds: "Rombos",
  houndstooth: "Pata de gallo",
  herringbone: "Espiga",
  triangles: "Geométrico",
  scallops: "Abanicos",
  dots: "Lunares",
  stars: "Estrellas",
  flowers: "Flores",
  leaves: "Hojas",
  zebra: "Cebra",
  leopard: "Leopardo",
  cow: "Vaca",
} as const;
export type Print = keyof typeof PRINTS;

/** Drawn for the whole rug. */
export const RUG_DESIGNS = {
  roads: "Carreteras",
  hopscotch: "Rayuela",
  persian: "Persa",
  berber: "Bereber",
  border: "Cenefa",
  "zebra-skin": "Piel de cebra",
  "cow-skin": "Piel de vaca",
} as const;
export type RugDesign = keyof typeof RUG_DESIGNS;

/** What a picture shows. */
export const ARTS = {
  sun: "Sol y colinas",
  mountains: "Montañas",
  sea: "Mar",
  botanical: "Botánica",
  shapes: "Abstracto",
  arches: "Arcos",
  city: "Ciudad",
  rainbow: "Arcoíris",
  rocket: "Cohete",
} as const;
export type Art = keyof typeof ARTS;

export const PATTERNS = { plain: "Liso", ...PRINTS, ...RUG_DESIGNS, ...ARTS } as const;
export type Pattern = keyof typeof PATTERNS;

/** Background and drawing that some of them are known by. */
export const USUAL_COLORS: Partial<Record<Pattern, [background: string, ink: string]>> = {
  zebra: ["#f0e9dc", "#1f1a17"],
  "zebra-skin": ["#f0e9dc", "#1f1a17"],
  leopard: ["#cf9f62", "#2a1b12"],
  cow: ["#f2ece1", "#3b2a20"],
  "cow-skin": ["#f2ece1", "#4a3022"],
  roads: ["#8fbf6d", "#5a5f68"],
  hopscotch: ["#8ec6c5", "#f7f3e8"],
  persian: ["#8c2f2b", "#1f2f4d"],
  berber: ["#f1eadc", "#35302c"],
  tartan: ["#9c2f2c", "#1f3a34"],
  leaves: ["#f1ede2", "#4f7355"],
  flowers: ["#f3ece2", "#c4687a"],
  mountains: ["#e6b48c", "#3f5566"],
  sea: ["#e9d3b0", "#2f6f86"],
  botanical: ["#f4efe4", "#47694c"],
  shapes: ["#d98a5b", "#2f4858"],
  arches: ["#e2b79a", "#a4553a"],
  city: ["#e8c9a5", "#34435a"],
  rainbow: ["#f4efe6", "#e07a5f"],
  rocket: ["#27406b", "#f2b84b"],
};

/** Dark over light and light over dark, so that a drawing is always seen. */
export const contrastOf = (color: string) => {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
  return red * 0.3 + green * 0.59 + blue * 0.11 > 125 ? "#4a4038" : "#efe6d8";
};

type Palette = Record<string, string>;

/** Name of each colour by its value. */
export const COLORS: Palette = {
  "#f4f1ea": "Blanco roto",
  "#dcd2c0": "Arena",
  "#b9ab97": "Topo",
  "#8b8f8c": "Gris",
  "#3b3f42": "Antracita",
  "#1f1d1c": "Negro",
  "#d8a23a": "Mostaza",
  "#c4683c": "Terracota",
  "#a63d36": "Rojo teja",
  "#d9a7a0": "Rosa palo",
  "#7a4a63": "Ciruela",
  "#8fa38a": "Salvia",
  "#3f6350": "Verde bosque",
  "#7fb0b5": "Aguamarina",
  "#8fa9c4": "Azul cielo",
  "#2f4a6b": "Azul marino",
};
export const LEATHERS: Palette = {
  "#a5673a": "Coñac",
  "#7a4428": "Castaño",
  "#4a2c1f": "Chocolate",
  "#c79a6b": "Camel",
  "#1f1c1a": "Negro",
  "#efe7da": "Crema",
  "#6d2b2a": "Burdeos",
  "#41533f": "Verde botella",
  "#34465a": "Azul petróleo",
  "#8a8178": "Piedra",
};
export const WOODS: Palette = {
  "#d9bd94": "Arce",
  "#c49a6c": "Roble",
  "#a9763f": "Pino miel",
  "#8a5a34": "Cerezo",
  "#6b4630": "Nogal",
  "#3d2b22": "Wengué",
  "#b9a994": "Roble gris",
  "#ece8e0": "Blanco",
  "#2b2826": "Negro",
  "#b9b9b6": "Acero",
  "#b08d57": "Latón",
};
/** For walls and floors. */
export const PAINTS: Palette = {
  "#f6f3ec": "Blanco",
  "#efe9df": "Crema",
  "#ddd3c3": "Arena",
  "#c9bba6": "Lino",
  "#b9b7b0": "Gris perla",
  "#7d8286": "Gris",
  "#3f454b": "Grafito",
  "#e3bdb0": "Rosa empolvado",
  "#c98767": "Terracota",
  "#d9b25f": "Ocre",
  "#a9b39c": "Salvia",
  "#5d7463": "Verde musgo",
  "#a9c3c9": "Azul bruma",
  "#6f8fa6": "Azul gris",
  "#2f4657": "Azul noche",
  "#6b3f45": "Vino",
};
