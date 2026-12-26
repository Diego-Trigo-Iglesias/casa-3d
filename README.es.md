# Casa 3D

[English](README.md) · **Español**

Un salón realista que se explora desde el navegador, hecho con Three.js y TypeScript.

**[Ver la demo](https://diego-trigo-iglesias.github.io/casa-3d/)**

![Recorrido por el salón, el ajedrez en arcilla y en malla, y el cambio a la noche](docs/demo.gif)

| Día                                                                            | Noche                                                                 |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| ![El salón con el sol que entra por la ventana](docs/day.webp)                 | ![El mismo salón con la lámpara de techo y el flexo](docs/night.webp) |
| **De cerca**                                                                   | **Malla**                                                             |
| ![El ajedrez de cerca, con sus medidas, triángulos y autoría](docs/chess.webp) | ![El mismo ajedrez dibujado con la malla](docs/wireframe.webp)        |

## Qué se puede hacer

- Girar la vista y acercarse con ratón, dedo o rueda.
- Seleccionar cualquiera de los 20 objetos para verlo de cerca, con sus medidas, sus triángulos y su autoría.
- Ver cada objeto con sus texturas, en arcilla o con la malla.
- Cambiar entre el día y la noche.
- Enlazar a un objeto concreto, por ejemplo [`#chess-set`](https://diego-trigo-iglesias.github.io/casa-3d/#chess-set).

## Cómo funciona

**Luz.** Mientras la cámara se mueve se dibuja una imagen por fotograma. Cuando se detiene, la escena se dibuja hasta 96 veces (48 en móvil). En cada una cambia la posición de las luces dentro de su tamaño real, el desplazamiento de la cámara dentro del píxel y el punto de la lente. La media da sombras suaves, oclusión ambiental, bordes limpios y desenfoque de profundidad. Está en `src/scene/Refiner.ts` y `src/scene/lighting.ts`.

**Rebotes.** La luz del propio salón se captura en un mapa de entorno, en dos pasadas, para que los objetos se iluminen y se reflejen entre sí.

**Peso.** Los modelos originales ocupan 92 MB. Con meshopt y texturas WebP se quedan en 11 MB sin quitar polígonos. Las piezas grandes cargan primero y el resto aparece después.

**Dispositivos.** La resolución baja sola si el equipo no mantiene la fluidez. Las sombras y el número de muestras se reducen en pantallas táctiles.

**Accesibilidad.** Todos los objetos se alcanzan con el teclado, `Esc` vuelve al salón y se respeta la preferencia de movimiento reducido. Sin WebGL se muestra una imagen del salón y un aviso.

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

## Reutilízalo

Las sombras suaves y el desenfoque no dependen de este salón: `src/scene/Refiner.ts` promedia las muestras y sirve para cualquier escena de Three.js en reposo. También aplica su propio mapeo de tonos y ajuste de color. El desplazamiento de las luces y de la lente en cada muestra está en `src/scene/lighting.ts` y `src/scene/Stage.ts`.

Para añadir un objeto, copia su `.glb` en `public/models` y describe su posición en `src/data/objects.ts`.

¿Has visto un fallo o tienes una idea? [Abre un issue](https://github.com/Diego-Trigo-Iglesias/casa-3d/issues). Si el proyecto te resulta útil, una estrella ayuda a que otros lo encuentren.

## Créditos

Los modelos y las texturas son de [Poly Haven](https://polyhaven.com), con licencia [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.es). Se han comprimido para la web.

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
| Paredes               | [white_plaster_02](https://polyhaven.com/a/white_plaster_02)                   | Rob Tuytel                             |

El código tiene licencia [MIT](LICENSE).
