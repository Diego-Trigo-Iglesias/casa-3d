# Casa 3D

[English](README.md) · **Español**

Convierte la foto de una habitación en una versión en 3D que puedes recorrer, redecorar y ver en plano. Todo ocurre en el navegador: la foto no sale de tu dispositivo.

**[Ver la demo](https://diego-trigo-iglesias.github.io/casa-3d/)**

> **© 2026 Diego Trigo Iglesias. Todos los derechos reservados.**
> Este repositorio es público para poder verlo, no para copiarlo. No está permitido copiar, modificar, redistribuir, vender ni presentar como propio este proyecto, entero o en parte, sin mi permiso por escrito. [Más detalles](#derechos-de-autor).

![Un salón en el editor, con el catálogo de piezas a la derecha](docs/editor.jpg)

## Qué se puede hacer

**Partir de una foto.** Elige una imagen de tu habitación, vacía o con muebles. Casa 3D busca la pared del fondo y te propone sus cuatro esquinas para que las corrijas si hace falta. Después encuentra los muebles, calcula dónde están y cuánto miden, y construye cada uno con esas medidas y los colores de la foto. Los cuadros conservan su imagen, y las sillas quedan alineadas con su mesa y mirando hacia ella. Si se le escapa algo, lo señalas tú con un recuadro sobre la foto. Si la foto es de una esquina, un botón busca la arista entre las dos paredes. Antes de crear la sala eliges qué se queda, o la dejas vacía para decorarla desde cero.

**Decorarla.**

- Añadir entre 62 piezas de salón, dormitorio, cocina, baño y decoración, con buscador, y ajustar sus medidas y colores.
- Arrastrar, girar, duplicar y quitar. Lo que está sobre una mesa o una balda se mueve con ella.
- Cambiar un sofá, una silla o una mesa por otra de sus formas sin perder el color ni las medidas.
- Poner una imagen tuya en una alfombra o en un cuadro.
- Empezar con una habitación vacía a medida y dar a cada pared su color y su acabado: pintura, madera, piedra o ladrillo.
- Añadir un artículo desde su foto: Casa 3D propone qué es, te deja elegir la forma más parecida, toma sus colores y crea la pieza con las medidas que indiques.
- Guardar esos artículos en «Mis artículos» para usarlos en otras habitaciones.
- Cambiar el suelo, las medidas de la sala y la pared de la ventana.
- Alternar entre la vista 3D, el plano, el día y la noche.
- Deshacer y rehacer, descargar una imagen o exportar el proyecto a un archivo. La sala también se guarda en el navegador.

![La misma habitación en plano](docs/plan.jpg)

**Ver el salón de ejemplo.** Tiene 20 objetos escaneados para mirar de cerca, con sus texturas, en arcilla o con la malla. Cada uno tiene su enlace, por ejemplo [`#chess-set`](https://diego-trigo-iglesias.github.io/casa-3d/#chess-set).

![Recorrido por el salón, el ajedrez en arcilla y en malla, y el cambio a la noche](docs/demo.gif)

| Día                                                                            | Noche                                                                 |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| ![El salón con el sol que entra por la ventana](docs/day.webp)                 | ![El mismo salón con la lámpara de techo y el flexo](docs/night.webp) |
| **De cerca**                                                                   | **Malla**                                                             |
| ![El ajedrez de cerca, con sus medidas, triángulos y autoría](docs/chess.webp) | ![El mismo ajedrez dibujado con la malla](docs/wireframe.webp)        |

## Cómo funciona

**De la foto a la sala.**

1. La pared del fondo se busca como el contorno que mejor sigue los cambios de color de la foto, sin contar lo que tapan los muebles. En la foto de una esquina se busca la arista, y el ángulo de la cámara decide cómo salen de ella las cuatro juntas. Está en `src/photo/corners.ts`.
2. Las cuatro esquinas dan la posición de la cámara y el ancho de la pared, a partir de la altura del techo. Si hay sillas enteras a la vista, su tamaño, que casi no varía, da también la altura del techo y la inclinación de la cámara. Está en `src/photo/geometry.ts` y `src/photo/suggest.ts`.
3. Un detector trabaja aparte, sin frenar la página, y devuelve un recuadro por mueble. Mira la foto entera y después la parte de abajo en dos mitades, para no perder lo que está lejos. Las tres vistas se analizan a la vez, en dos o tres hilos. Está en `src/photo/detector.worker.ts`.
4. Cada recuadro se proyecta sobre el suelo o la pared para obtener su sitio y su tamaño en metros. Las mesas y las sillas se sitúan por su altura cuando no se les ven las patas (`src/photo/suggest.ts`), y al final se alinean entre sí (`src/photo/arrange.ts`).

**De un artículo a una pieza.** Si el fondo de la foto es liso, el artículo se separa de él para leer sus colores y sus proporciones (`src/photo/image.ts` y `src/photo/dress.ts`). El mismo detector propone el tipo y tú lo confirmas.

**Muebles.** Las piezas se generan con código, no se descargan: `src/scene/pieces/` construye las formas y `src/scene/materials.ts` dibuja la madera, la tela, la baldosa y el yeso.

**Luz.** Mientras algo se mueve se dibuja una imagen por fotograma. Cuando se detiene, la escena se dibuja hasta 96 veces más (48 en móvil) y se calcula la media. En cada una cambian la posición de las luces dentro de su tamaño real y el desplazamiento de la cámara dentro del píxel. La media da sombras suaves, oclusión ambiental y bordes limpios. La luz que rebota en la sala se captura en un mapa de entorno, en dos pasadas.

**Velocidad.**

- La primera visita descarga unos 230 KB. El detector (hasta 36 MB) solo se carga con la primera foto, y los modelos del salón de ejemplo (11 MB) solo al abrirlo.
- La aplicación mide el refresco de la pantalla y espera a la tarjeta gráfica antes de darle más trabajo, para que la página responda siempre (`src/scene/Pace.ts`).
- La resolución baja sola durante el movimiento si el equipo no mantiene la fluidez. La imagen quieta solo la reduce si tardaría más de unos 4 segundos, y la que se descarga la conserva entera.
- Las sombras solo se redibujan cuando algo cambia, y cada material de una pieza se dibuja en una única llamada.

**Accesibilidad.** Las piezas se eligen en una lista y se mueven con las flechas. Las esquinas de la foto también se mueven con el teclado y se respeta la preferencia de movimiento reducido. Sin WebGL se muestra una imagen y un aviso.

## Privacidad

No hay servidor, cuentas ni analítica. El detector se sirve con la propia web, así que la página no contacta con ninguna otra. Las fotos y los proyectos se quedan en tu navegador.

## Límites

- Recrea muebles parecidos, no una copia exacta: las formas salen del catálogo y lo que la foto no enseña se supone.
- Funciona mejor con una foto tomada de frente, con la pared del fondo y el suelo a la vista. Las medidas son estimaciones que dependen de la altura del techo; se pueden corregir.
- Las esquinas propuestas aciertan más en habitaciones vistas de frente. Con muchas ventanas, techos inclinados o la pared casi tapada hay que recolocarlas a mano.
- Un artículo creado desde su foto es una pieza parecida, no una copia: conserva el tipo, los colores y las medidas, no los detalles de su diseño.
- Las salas son rectangulares y tienen una ventana, en la pared que elijas. De la foto se lee el color de las paredes, pero no sus ventanas, sus puertas ni su acabado, que se elige a mano.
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

Para añadir una pieza, descríbela en `customObjects` (`src/data/objects.ts`; `like` la marca como otra forma de una pieza básica), escribe cómo se construye en `src/scene/pieces/` y añade una miniatura de 144 px en `public/thumbs`. Los tests comprueban que no falte nada.

¿Has visto un fallo o tienes una idea? [Abre un issue](https://github.com/Diego-Trigo-Iglesias/casa-3d/issues).

## Créditos

- Dibujo en 3D: [Three.js](https://threejs.org) (MIT).
- Detector: [D-FINE](https://github.com/Peterande/D-FINE) entrenado con Objects365, en su [versión ONNX](https://huggingface.co/onnx-community/dfine_s_obj365-ONNX) (Apache 2.0), ejecutado con [ONNX Runtime Web](https://onnxruntime.ai) (MIT).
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
