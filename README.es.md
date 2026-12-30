# Casa 3D

[English](README.md) · **Español**

Convierte la foto de una habitación en una versión en 3D que puedes recorrer, redecorar y ver en plano. Todo ocurre en el navegador: la foto no sale de tu dispositivo.

**[Ver la demo](https://diego-trigo-iglesias.github.io/casa-3d/)**

> **© 2026 Diego Trigo Iglesias. Todos los derechos reservados.**
> Este repositorio es público para poder verlo, no para copiarlo. No está permitido copiar, modificar, redistribuir, vender ni presentar como propio este proyecto, entero o en parte, sin mi permiso por escrito. [Más detalles](#derechos-de-autor).

![La portada: qué se puede hacer a la izquierda y una sala que se decora sola a la derecha](docs/home.webp)

![Un salón en el editor, con los materiales y los colores del sofá a la derecha](docs/editor.jpg)

## Qué se puede hacer

**Entenderla al entrar.** La portada enseña el programa en marcha: una sala vacía se amuebla, cambia de telas, se pinta y se ve en plano y de noche. No es un vídeo, es la propia aplicación, y cada paso se puede abrir. Desde ahí haces una foto, empiezas de cero, sigues con esa sala o vuelves a la tuya.

**Partir de una foto.** Haz una foto de tu habitación con el móvil o elige una que tengas, vacía o con muebles. Casa 3D busca la pared del fondo y te propone sus cuatro esquinas para que las corrijas si hace falta. Después encuentra los muebles, las puertas y las ventanas, calcula dónde están y cuánto miden, y construye cada uno con esas medidas y los colores de la foto. El suelo y las paredes también toman su color. Los cuadros y las alfombras conservan su imagen. Ningún mueble queda dentro de otro: las sillas rodean su mesa, y lo que no tiene un sitio lógico se deja fuera. La vista «Dentro» la enseña desde donde se hizo la foto. Si se le escapa algo, lo señalas tú con un recuadro sobre la foto. Si la foto es de una esquina, un botón busca la arista entre las dos paredes. Antes de crear la sala eliges qué se queda, o la dejas vacía para decorarla desde cero.

**Decorarla.**

- Añadir entre 66 piezas de salón, dormitorio, cocina, baño y decoración, con buscador, y 20 ideas ya vestidas: sofá de cuero, butaca de cebra, alfombra infantil de carreteras, cuadros.
- Tocar un mueble para verlo de cerca y cambiarle el color, el material y el estampado con muestras. Hay nueve materiales (tela, terciopelo, cuero, borreguillo, pelo, madera, lacado, mármol y cristal) y 16 estampados, de las rayas a la cebra.
- Elegir entre 7 diseños de alfombra y 9 láminas para los cuadros, o poner una imagen tuya.
- Poner puertas y ventanas: abren su hueco en la pared, llevan sus cortinas y deciden por dónde entra el sol.
- Arrastrar, girar, duplicar y quitar. Lo que está sobre una mesa o una balda se mueve con ella.
- Mover sin que nada acabe dentro de otro mueble: lo que choca va al hueco libre más cercano, también en las habitaciones guardadas con versiones anteriores.
- Cambiar un sofá, una silla o una mesa por otra de sus formas sin perder el color ni las medidas.
- Empezar con una habitación vacía a medida y dar a cada pared su color y su acabado: pintura, papel pintado, madera, molduras, azulejo, piedra o ladrillo.
- Añadir un artículo desde su foto: Casa 3D propone qué es, te deja elegir la forma más parecida, toma sus colores y crea la pieza con las medidas que indiques.
- Guardar esos artículos en «Mis artículos» para usarlos en otras habitaciones.
- Cambiar el suelo y las medidas de la sala.
- Verla desde fuera, desde dentro, en plano, de día y de noche.
- Guardar varias habitaciones, que se quedan en el navegador, y seguir sin conexión después de la primera visita.
- Deshacer y rehacer, y llevarte una copia de todo a otro equipo.

**Saber si cabe.** «¿Cabe?» repasa la habitación en cada cambio: muebles que chocan, puertas que tropiezan al abrirse, armarios sin sitio delante, ventanas tapadas y piezas a las que no se llega desde la puerta con 60 cm de paso.

**Hacerlo a medida.** El armario a medida se divide en módulos con barras, baldas o cajones, con puertas batientes, correderas o sin ellas. El precio cambia mientras lo diseñas, con las tarifas de cada taller, y el presupuesto se imprime o se guarda en PDF.

![Un armario a medida: se abre, gana un módulo, cambia a puertas correderas y se ve de noche](docs/demo.gif)

**Enseñarlo.** Compara la foto con la habitación desde el mismo punto de vista, comparte un enlace que lleva la sala dentro, descarga una imagen o el modelo en 3D (GLB), y mira una pieza en tu casa con la cámara del móvil.

![La misma habitación en plano](docs/plan.jpg)

**Usarla sin aprender nada.** Hay un solo modo y cuatro botones: Añadir, Paredes y suelo, Mis muebles y Guardar. Lo que tocas es lo que cambias. En el móvil el panel sube desde abajo y la habitación sigue a la vista.

<img src="docs/mobile.webp" alt="El mismo editor en un móvil: el sofá de cerca y sus muestras debajo" width="300">

**Probar con objetos escaneados.** El salón de «Más formas de empezar» tiene 20 objetos escaneados que se mueven como los demás. El sofá, la butaca, los cojines, las mesas, la estantería, el flexo y el jarrón también cambian de color y de material.

| Día                                                            | Noche                                                                 |
| -------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![El salón con el sol que entra por la ventana](docs/day.webp) | ![El mismo salón con la lámpara de techo y el flexo](docs/night.webp) |

## Cómo funciona

**De la foto a la sala.**

1. La pared del fondo se busca como el contorno que mejor sigue los cambios de color de la foto, sin contar lo que tapan los muebles. En la foto de una esquina se busca la arista, y el ángulo de la cámara decide cómo salen de ella las cuatro juntas. Está en `src/photo/corners.ts`.
2. Las cuatro esquinas dan la posición de la cámara y el ancho de la pared, a partir de la altura del techo. Si hay sillas enteras a la vista, su tamaño, que casi no varía, da también la altura del techo y la inclinación de la cámara. Está en `src/photo/geometry.ts` y `src/photo/suggest.ts`.
3. Un detector trabaja aparte, sin frenar la página, y devuelve la silueta de cada mueble, del suelo y de las paredes en una sola pasada. La silueta dice de dónde leer los colores y qué parte de la foto es alfombra. Está en `src/photo/detector.worker.ts` y `src/photo/segments.ts`.
4. Cada pieza se prueba en muchos sitios, giros y tamaños, y se queda donde su contorno, visto desde la cámara de la foto, más se parece al detectado. Se tiene en cuenta lo que la tapa, las medidas habituales, las paredes y las piezas ya colocadas, en las que no puede meterse (`src/photo/locate.ts` y `src/photo/suggest.ts`).

**De un artículo a una pieza.** Si el fondo de la foto es liso, el artículo se separa de él para leer sus colores y sus proporciones (`src/photo/image.ts` y `src/photo/dress.ts`). El mismo detector propone el tipo y tú lo confirmas.

**Muebles.** Las piezas se generan con código, no se descargan: `src/scene/pieces/` construye las formas, `src/scene/surfaces.ts` dibuja los materiales con su relieve, y `src/scene/prints.ts` y `src/scene/designs.ts`, los estampados, las alfombras y las láminas. Todo se mide en metros, así que un dibujo tiene el mismo tamaño en un cojín que en un sofá.

**Tapizar un modelo escaneado.** `src/scene/dye.ts` separa los triángulos de la tela de los de la madera o el metal por el color de su textura, y solo cambia los primeros. Las sombras y las costuras del original se conservan.

**Luz.** Mientras algo se mueve se dibuja una imagen por fotograma. Cuando se detiene, la escena se dibuja hasta 96 veces más (48 en móvil) y se calcula la media. En cada una cambian la posición de las luces dentro de su tamaño real y el desplazamiento de la cámara dentro del píxel. La media da sombras suaves, oclusión ambiental y bordes limpios. La luz que rebota se mide en una rejilla de puntos por toda la sala, así que una pared de color tiñe lo que tiene cerca. El sol entra por la ventana más grande, y sin ventanas se encienden las lámparas.

**Comprobaciones y precio.** Son cálculos sin dibujo, con sus tests: `src/design/fit.ts` recorre el suelo libre desde las puertas con el ancho de una persona, y `src/design/quote.ts` da a la vez las piezas del armario y su precio, para que lo que se ve y lo que se cobra coincidan.

**Velocidad.**

- La primera visita descarga unos 270 KB. El detector (unos 30 MB) solo se carga con la primera foto, y los modelos del salón de ejemplo (11 MB) solo al abrirlo.
- La aplicación mide el refresco de la pantalla y espera a la tarjeta gráfica antes de darle más trabajo, para que la página responda siempre (`src/scene/Pace.ts`).
- La resolución baja sola durante el movimiento si el equipo no mantiene la fluidez. La imagen quieta solo la reduce si tardaría más de unos 4 segundos, y la que se descarga la conserva entera.
- Las sombras solo se redibujan cuando algo cambia, y cada material de una pieza se dibuja en una única llamada.

**Accesibilidad.** Las piezas se eligen en una lista y se mueven con las flechas. Las esquinas de la foto también se mueven con el teclado y se respeta la preferencia de movimiento reducido. Sin WebGL se muestra una imagen y un aviso.

## Privacidad

No hay servidor, cuentas ni analítica. El detector se sirve con la propia web, y la página tiene bloqueada la conexión con cualquier otra (`Content-Security-Policy`). Un enlace para compartir lleva la sala escrita dentro, sin tus fotos. Más en el [aviso legal y la privacidad](https://diego-trigo-iglesias.github.io/casa-3d/legal.html). Las fotos y los proyectos se quedan en tu navegador.

## Límites

- Recrea muebles parecidos, no una copia exacta: las formas salen del catálogo y lo que la foto no enseña se supone.
- Funciona mejor con una foto tomada de frente, con la pared del fondo y el suelo a la vista. Las medidas son estimaciones que dependen de la altura del techo; se pueden corregir.
- Las esquinas propuestas aciertan más en habitaciones vistas de frente. Con muchas ventanas, techos inclinados o la pared casi tapada hay que recolocarlas a mano.
- Un artículo creado desde su foto es una pieza parecida, no una copia: conserva el tipo, los colores y las medidas, no los detalles de su diseño.
- Las salas son rectangulares. De la foto se lee el color de las paredes, pero no su acabado, que se elige a mano. Una ventana pequeña puede salir como cuadro.
- «¿Cabe?» usa medidas habituales y no sustituye a la normativa. Las tarifas de inicio son un ejemplo, y un presupuesto necesita medir en casa.
- Ver una pieza con la cámara necesita un iPhone, un iPad o un Android compatible con ARCore.
- En la foto de una esquina solo se acierta si la arista se ve con claridad. Si no, la aplicación lo dice y hay que colocar los puntos.
- Solo dan luz las tres primeras lámparas.

## Desarrollo

Requiere [Bun](https://bun.com) 1.5 y Node.js 22.12 o superior, que usa Vite para compilar.

```bash
bun install
bun run dev
```

| Comando          | Qué hace                                 |
| ---------------- | ---------------------------------------- |
| `bun run build`  | Comprueba los tipos y compila en `dist/` |
| `bun run verify` | Comprueba formato, reglas, tipos y tests |
| `bun test`       | Ejecuta los tests                        |
| `bun fmt`        | Da formato al código                     |

La demo se publica en GitHub Pages desde la rama `gh-pages`.

Para añadir una pieza, descríbela en `customObjects` (`src/data/objects.ts`; `like` la marca como otra forma de una pieza básica), escribe cómo se construye en `src/scene/pieces/` y añade una miniatura de 144 px en `public/thumbs`. Las ideas ya vestidas están en `src/data/ideas.ts`, y los estampados, en `src/data/patterns.ts`, con su muestra de 128 px en `public/swatches`. Los tests comprueban que no falte nada.

¿Has visto un fallo o tienes una idea? [Abre un issue](https://github.com/Diego-Trigo-Iglesias/casa-3d/issues).

## Créditos

- Dibujo en 3D: [Three.js](https://threejs.org) (MIT).
- Detector: [EoMT-S](https://huggingface.co/tue-mps/coco_panoptic_eomt_small_640_2x) (MIT), basado en DINOv2 (Apache 2.0) y entrenado con COCO, convertido a 8 bits con `scripts/build-detector.mjs` y ejecutado con [ONNX Runtime Web](https://onnxruntime.ai) (MIT).
- El salón de ejemplo usa modelos y un suelo de [Poly Haven](https://polyhaven.com), con licencia [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.es), comprimidos para la web:

| Objeto                | Modelo                                                                         | Autoría                                |
| --------------------- | ------------------------------------------------------------------------------ | -------------------------------------- |
| Sofá                  | [sofa_02](https://polyhaven.com/a/sofa_02)                                     | Kirill Sannikov                        |
| Cojines               | [throw_pillows_01](https://polyhaven.com/a/throw_pillows_01)                   | Serhii Khromov                         |
| Butaca                | [mid_century_lounge_chair](https://polyhaven.com/a/mid_century_lounge_chair)   | Kuutti Siitonen                        |
| Mesa de centro        | [modern_coffee_table_01](https://polyhaven.com/a/modern_coffee_table_01)       | Amin                                   |
| Ajedrez               | [chess_set](https://polyhaven.com/a/chess_set)                                 | Riley Queen                            |
| Cuenco de madera      | [wooden_bowl_01](https://polyhaven.com/a/wooden_bowl_01)                       | Oliver Harries                         |
| Manzana               | [food_apple_01](https://polyhaven.com/a/food_apple_01)                         | Oliver Harries                         |
| Mesa auxiliar         | [side_table_01](https://polyhaven.com/a/side_table_01)                         | James Ray Cock                         |
| Lámpara de brazo      | [desk_lamp_arm_01](https://polyhaven.com/a/desk_lamp_arm_01)                   | Yann Kervran y Kuutti Siitonen         |
| Despertador           | [alarm_clock_01](https://polyhaven.com/a/alarm_clock_01)                       | Yann Kervran y James Ray Cock          |
| Estantería            | [wooden_display_shelves_01](https://polyhaven.com/a/wooden_display_shelves_01) | James Ray Cock                         |
| Enciclopedia          | [book_encyclopedia_set_01](https://polyhaven.com/a/book_encyclopedia_set_01)   | John Malcolm                           |
| Cámara de fotos       | [Camera_01](https://polyhaven.com/a/Camera_01)                                 | Rajil Jose Macatangay                  |
| Reproductor de casete | [cassette_player](https://polyhaven.com/a/cassette_player)                     | Oday Abuzaeed                          |
| Jarrón                | [ceramic_vase_02](https://polyhaven.com/a/ceramic_vase_02)                     | James Ray Cock                         |
| Planta pequeña        | [potted_plant_04](https://polyhaven.com/a/potted_plant_04)                     | James Ray Cock                         |
| Planta grande         | [potted_plant_02](https://polyhaven.com/a/potted_plant_02)                     | Rico Cilliers                          |
| Televisor             | [Television_01](https://polyhaven.com/a/Television_01)                         | Gabriel Radić                          |
| Cuadro                | [hanging_picture_frame_02](https://polyhaven.com/a/hanging_picture_frame_02)   | James Ray Cock                         |
| Lámpara de techo      | [modern_ceiling_lamp_01](https://polyhaven.com/a/modern_ceiling_lamp_01)       | James Ray Cock                         |
| Suelo                 | [herringbone_parquet](https://polyhaven.com/a/herringbone_parquet)             | Jenelle van Heerden y Sergej Majboroda |

## Derechos de autor

**© 2026 Diego Trigo Iglesias. Todos los derechos reservados.**

Casa 3D es un proyecto original mío, iniciado en diciembre de 2026. Empezó como un salón 3D para explorar y evolucionó a una herramienta para diseñar habitaciones. El código, los muebles generados por código, el diseño de la interfaz, los textos y las imágenes son obra mía, salvo el [material de terceros](public/third-party.txt).

| Puedes                                       | No puedes sin mi permiso por escrito                                       |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| Ver el código en GitHub                      | Copiar el código, los muebles o el diseño en otro proyecto                 |
| Usar la demo                                 | Publicar una copia o una versión modificada, aunque sea gratis             |
| Enlazar el proyecto y citarlo con mi autoría | Venderlo, integrarlo en un producto o servicio, o usarlo en una empresa    |
| Pedirme permiso para otro uso                | Presentarlo como propio en un portfolio, un trabajo de clase o un concurso |

El historial de este repositorio deja constancia de la autoría y de las fechas. Si encuentro una copia no autorizada pediré su retirada.

Las versiones hasta el commit `e550478` se publicaron con licencia MIT y la conservan; todo lo posterior queda bajo esta reserva. El texto completo está en la [licencia](LICENSE). Para pedir permiso, escríbeme desde [mi perfil de GitHub](https://github.com/Diego-Trigo-Iglesias).
