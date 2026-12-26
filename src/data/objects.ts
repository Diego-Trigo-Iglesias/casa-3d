export interface HomeObject {
  /** File name in /public/models and URL hash (#sofa-02). */
  id: string;
  name: string;
  description: string;
  /** Poly Haven asset the model comes from. */
  asset: string;
  author: string;
  /** Bottom centre of the model, in metres. */
  position: [x: number, y: number, z: number];
  /** Rotation around the vertical axis, in degrees. */
  yaw?: number;
  /** Places where the same model is repeated. */
  copies?: { position: [x: number, y: number, z: number]; yaw: number }[];
  /** Which side of the bounding box `position` refers to. Default: bottom. */
  anchor?: "bottom" | "top";
  /** Close-up camera: degrees around the object (0 = from the front of the room) and above it. */
  view: { azimuth: number; elevation: number };
  /** Large pieces that must be ready before the scene is shown. */
  priority?: boolean;
}

export const objects: HomeObject[] = [
  {
    id: "sofa-02",
    name: "Sofá",
    description: "Tapizado con costuras y pliegues en relieve. El tejido se aprecia al acercarse.",
    asset: "sofa_02",
    author: "Kirill Sannikov",
    position: [0, 0, -1.62],
    view: { azimuth: 24, elevation: 14 },
    priority: true,
  },
  {
    id: "throw-pillows-01",
    name: "Cojines",
    description: "Cuatro cojines con telas distintas y arrugas modeladas.",
    asset: "throw_pillows_01",
    author: "Serhii Khromov",
    position: [0, 0.41, -1.64],
    view: { azimuth: -18, elevation: 18 },
  },
  {
    id: "mid-century-lounge-chair",
    name: "Butaca",
    description: "Butaca de estilo años cincuenta con estructura de madera y asiento acolchado.",
    asset: "mid_century_lounge_chair",
    author: "Kuutti Siitonen",
    position: [1.95, 0, -0.5],
    yaw: -52,
    view: { azimuth: -38, elevation: 16 },
    priority: true,
  },
  {
    id: "modern-coffee-table-01",
    name: "Mesa de centro",
    description: "Mesa baja de madera. El barniz refleja la luz de la ventana.",
    asset: "modern_coffee_table_01",
    author: "Amin",
    position: [0, 0.012, -0.35],
    yaw: 90,
    view: { azimuth: 28, elevation: 24 },
    priority: true,
  },
  {
    id: "chess-set",
    name: "Ajedrez",
    description: "Tablero con las 32 piezas talladas, cada una con su propia forma.",
    asset: "chess_set",
    author: "Riley Queen",
    position: [-0.24, 0.402, -0.35],
    yaw: 12,
    view: { azimuth: 24, elevation: 30 },
  },
  {
    id: "wooden-bowl-01",
    name: "Cuenco de madera",
    description: "Cuenco torneado, con la veta y las marcas de uso.",
    asset: "wooden_bowl_01",
    author: "Oliver Harries",
    position: [0.38, 0.402, -0.33],
    view: { azimuth: -20, elevation: 32 },
  },
  {
    id: "food-apple-01",
    name: "Manzana",
    description: "Escaneada de una manzana real, con las motas y el brillo de la piel.",
    asset: "food_apple_01",
    author: "Oliver Harries",
    position: [0.38, 0.43, -0.33],
    view: { azimuth: -24, elevation: 34 },
  },
  {
    id: "side-table-01",
    name: "Mesa auxiliar",
    description: "Mesa auxiliar de madera con el canto desgastado.",
    asset: "side_table_01",
    author: "James Ray Cock",
    position: [1.32, 0, -1.72],
    copies: [{ position: [-2.28, 0, 0.55], yaw: 90 }],
    view: { azimuth: 18, elevation: 18 },
    priority: true,
  },
  {
    id: "desk-lamp-arm-01",
    name: "Lámpara de brazo",
    description: "Flexo articulado de metal. De noche ilumina la mesa auxiliar.",
    asset: "desk_lamp_arm_01",
    author: "Yann Kervran y Kuutti Siitonen",
    position: [1.36, 0.55, -1.78],
    view: { azimuth: 26, elevation: 10 },
  },
  {
    id: "alarm-clock-01",
    name: "Despertador",
    description: "Despertador mecánico de campanas, con el metal rayado.",
    asset: "alarm_clock_01",
    author: "Yann Kervran y James Ray Cock",
    position: [1.18, 0.55, -1.56],
    yaw: 10,
    view: { azimuth: 14, elevation: 10 },
  },
  {
    id: "wooden-display-shelves-01",
    name: "Estantería",
    description: "Estantería abierta de madera con cuatro baldas.",
    asset: "wooden_display_shelves_01",
    author: "James Ray Cock",
    position: [-1.8, 0, -2],
    yaw: -90,
    view: { azimuth: 20, elevation: 8 },
    priority: true,
  },
  {
    id: "book-encyclopedia-set-01",
    name: "Enciclopedia",
    description: "Tomos encuadernados, con el lomo gastado y las hojas marcadas.",
    asset: "book_encyclopedia_set_01",
    author: "John Malcolm",
    position: [-2.04, 1.54, -2],
    view: { azimuth: 16, elevation: 8 },
  },
  {
    id: "camera-01",
    name: "Cámara de fotos",
    description: "Cámara analógica con la óptica, los diales y la correa modelados.",
    asset: "Camera_01",
    author: "Rajil Jose Macatangay",
    position: [-1.54, 1.17, -1.96],
    yaw: 15,
    view: { azimuth: 20, elevation: 12 },
  },
  {
    id: "cassette-player",
    name: "Reproductor de casete",
    description: "Reproductor portátil con botones y rejilla de altavoz.",
    asset: "cassette_player",
    author: "Oday Abuzaeed",
    position: [-2.06, 1.17, -1.96],
    yaw: 8,
    view: { azimuth: 16, elevation: 8 },
  },
  {
    id: "ceramic-vase-02",
    name: "Jarrón",
    description: "Jarrón de cerámica esmaltada con pequeñas irregularidades.",
    asset: "ceramic_vase_02",
    author: "James Ray Cock",
    position: [-1.5, 1.54, -2],
    view: { azimuth: 18, elevation: 4 },
  },
  {
    id: "potted-plant-04",
    name: "Planta pequeña",
    description: "Planta de interior en maceta de barro.",
    asset: "potted_plant_04",
    author: "James Ray Cock",
    position: [-2.06, 0.79, -1.98],
    view: { azimuth: 18, elevation: 6 },
  },
  {
    id: "potted-plant-02",
    name: "Planta grande",
    description: "Planta de hoja ancha. Cada hoja es geometría, no una imagen plana.",
    asset: "potted_plant_02",
    author: "Rico Cilliers",
    position: [2.22, 0, -1.78],
    view: { azimuth: -24, elevation: 14 },
  },
  {
    id: "television-01",
    name: "Televisor",
    description: "Televisor de tubo con carcasa de plástico y pantalla curva.",
    asset: "Television_01",
    author: "Gabriel Radić",
    position: [-2.28, 0.55, 0.55],
    yaw: 74,
    view: { azimuth: 40, elevation: 10 },
  },
  {
    id: "hanging-picture-frame-02",
    name: "Cuadro",
    description: "Lámina enmarcada en madera. El cristal refleja la habitación.",
    asset: "hanging_picture_frame_02",
    author: "James Ray Cock",
    position: [0, 1.35, -2.18],
    view: { azimuth: 14, elevation: 2 },
  },
  {
    id: "modern-ceiling-lamp-01",
    name: "Lámpara de techo",
    description: "Lámpara colgante. De noche es la luz principal del salón.",
    asset: "modern_ceiling_lamp_01",
    author: "James Ray Cock",
    position: [0, 3, -0.35],
    anchor: "top",
    view: { azimuth: 22, elevation: -8 },
  },
];

export const findObject = (id: string) => objects.find((object) => object.id === id);
