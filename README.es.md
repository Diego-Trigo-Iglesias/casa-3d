# Casa 3D

[English](README.md) · **Español**

Convierte la foto de una habitación en una versión en 3D que puedes recorrer, redecorar y ver en plano. Todo ocurre en el navegador: la foto no sale de tu dispositivo.

**[Ver la demo](https://diego-trigo-iglesias.github.io/casa-3d/)**

![Un salón en el editor, con el catálogo de piezas a la derecha](docs/editor.jpg)

## Qué se puede hacer

**Partir de una foto.** Elige una imagen de tu habitación y lleva cuatro puntos a las esquinas de la pared del fondo. Casa 3D encuentra los muebles, calcula dónde están y cuánto miden, y construye cada uno con esas medidas y los colores de la foto. Los cuadros conservan su imagen. Antes de crear la sala eliges qué se queda.

**Decorarla.**

- Añadir alfombras, sofás, camas, mesas, almacenaje, lámparas, plantas, cuadros y espejos: 33 tipos de piezas, de cualquier tamaño y color.
- Arrastrar, girar, cambiar, duplicar y quitar. Lo que está sobre una mesa se mueve con ella.
- Poner una imagen tuya en una alfombra o en un cuadro.
- Empezar con una habitación vacía a medida y dar a cada pared su color.
- Añadir un artículo desde su foto: Casa 3D propone qué es, toma sus colores y crea una pieza parecida con las medidas que indiques.
- Guardar esos artículos en «Mis artículos» para usarlos en otras habitaciones.
- Cambiar el suelo y las medidas de la sala.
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

1. Las cuatro esquinas dan la posición de la cámara y el ancho de la pared, a partir de la altura del techo. Está en `src/photo/geometry.ts`.
2. Un detector trabaja en un hilo aparte y devuelve un recuadro por mueble. Está en `src/photo/detector.worker.ts`.
3. Cada recuadro se proyecta sobre el suelo o la pared para obtener su sitio y su tamaño en metros. Está en `src/photo/suggest.ts`.

**De un artículo a una pieza.** Si el fondo de la foto es liso, el artículo se separa de él para leer sus colores y sus proporciones (`src/photo/image.ts` y `src/photo/dress.ts`). El mismo detector propone el tipo y tú lo confirmas.

**Muebles.** Las piezas se generan con código, no se descargan: `src/scene/furniture.ts` construye las formas y `src/scene/materials.ts` dibuja la madera, la tela, la baldosa y el yeso.

**Luz.** Mientras algo se mueve se dibuja una imagen por fotograma. Cuando se detiene, la escena se dibuja hasta 96 veces más (48 en móvil) y se calcula la media. En cada una cambian la posición de las luces dentro de su tamaño real y el desplazamiento de la cámara dentro del píxel. La media da sombras suaves, oclusión ambiental y bordes limpios. La luz que rebota en la sala se captura en un mapa de entorno, en dos pasadas.

**Velocidad.**

- La primera visita descarga unos 200 KB. El detector (hasta 36 MB) solo se carga con la primera foto, y los modelos del salón de ejemplo (11 MB) solo al abrirlo.
- La resolución baja sola durante el movimiento si el equipo no mantiene la fluidez. Las imágenes quietas la conservan entera.
- Las sombras solo se redibujan cuando algo cambia, y cada material de una pieza se dibuja en una única llamada.

**Accesibilidad.** Las piezas se eligen en una lista y se mueven con las flechas. Las esquinas de la foto también se mueven con el teclado y se respeta la preferencia de movimiento reducido. Sin WebGL se muestra una imagen y un aviso.

## Privacidad

No hay servidor, cuentas ni analítica. El detector se sirve con la propia web, así que la página no contacta con ninguna otra. Las fotos y los proyectos se quedan en tu navegador.

## Límites

- Recrea muebles parecidos, no una copia exacta: las formas salen del catálogo y lo que la foto no enseña se supone.
- Funciona mejor con una foto tomada de frente, con la pared del fondo y el suelo a la vista. Las medidas son estimaciones que dependen de la altura del techo; se pueden corregir.
- Un artículo creado desde su foto es una pieza parecida, no una copia: conserva el tipo, los colores y las medidas, no los detalles de su diseño.
- Las salas son rectangulares, con la ventana en la pared izquierda.
- Solo dan luz las tres primeras lámparas.

## Desarrollo

Requiere Node.js 22.12 o superior.

```bash
npm install
npm run dev
```

| Comando          | Qué hace                                 |
| ---------------- | ---------------------------------------- |
| `npm run build`  | Comprueba los tipos y compila en `dist/` |
| `npm test`       | Ejecuta los tests                        |
| `npm run format` | Da formato al código                     |

La demo se publica en GitHub Pages desde la rama `gh-pages`.

Para añadir una pieza, descríbela en `customObjects` (`src/data/objects.ts`; `like` la marca como otra forma de una pieza básica), escribe cómo se construye en `src/scene/furniture.ts` y añade una miniatura de 144 px en `public/thumbs`. Los tests comprueban que no falte nada.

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

## Origen y derechos de autor

Casa 3D es un proyecto propio de Diego Trigo Iglesias, iniciado en diciembre de 2026. Empezó como un salón 3D para explorar y evolucionó a una herramienta para diseñar habitaciones.

© 2026 Diego Trigo Iglesias. Todos los derechos reservados. Puedes ver el código y usar la demo; para copiarlo, modificarlo o usarlo en otro producto necesitas permiso por escrito. Las versiones hasta el commit `e550478` se publicaron con licencia MIT. Consulta la [licencia](LICENSE) y el [material de terceros](public/third-party.txt).
