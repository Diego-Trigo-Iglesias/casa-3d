# Casa 3D

[![CI](https://github.com/Diego-Trigo-Iglesias/casa-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/Diego-Trigo-Iglesias/casa-3d/actions/workflows/ci.yml)

**English** · [Español](README.es.md)

A realistic living room you can explore in the browser, built with Three.js and TypeScript.

**[Open the live demo](https://diego-trigo-iglesias.github.io/casa-3d/)** (the interface is in Spanish)

![Orbiting the living room, inspecting the chess set as clay and wireframe, then switching to night](docs/demo.gif)

| Day                                                                                    | Night                                                                       |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![The living room lit by the sun through the window](docs/day.webp)                    | ![The same room lit by the ceiling lamp and the desk lamp](docs/night.webp) |
| **Close-up**                                                                           | **Wireframe**                                                               |
| ![Close-up of the chess set with its size, triangle count and author](docs/chess.webp) | ![The same chess set drawn as a wireframe](docs/wireframe.webp)             |

## What you can do

- Look around and zoom with mouse, touch or wheel.
- Select any of the 20 objects to see it up close, with its size, triangle count and author.
- View each object textured, as clay or as a wireframe.
- Switch between day and night.
- Link to a specific object, for example [`#chess-set`](https://diego-trigo-iglesias.github.io/casa-3d/#chess-set).

## How it works

**Light.** While the camera moves, the scene is drawn once per frame. When it stops, the scene is drawn up to 96 more times (48 on touch devices) and averaged. Each sample moves the lights within their real size and shifts the camera by less than a pixel; in close-ups it also moves the camera across a lens. The average gives soft shadows, ambient occlusion, clean edges and depth of field. See `src/scene/Refiner.ts` and `src/scene/lighting.ts`.

**Bounces.** The light of the room itself is captured in an environment map, in two passes, so objects light and reflect each other.

**Size.** The original models weigh 92 MB. With meshopt and WebP textures they take 11 MB, without removing polygons. Large pieces load first and the rest appear afterwards.

**Devices.** The resolution drops on its own if the device cannot keep up. Shadow resolution and sample count are lower on touch devices.

**Accessibility.** Every object can be reached with the keyboard, `Esc` returns to the room and the reduced motion preference is respected. Without WebGL, the page shows a picture of the room and a notice.

## Development

Requires Node.js 22.12 or later.

```bash
npm install
npm run dev
```

| Command          | What it does                       |
| ---------------- | ---------------------------------- |
| `npm run build`  | Checks types and builds to `dist/` |
| `npm test`       | Runs the tests                     |
| `npm run format` | Formats the code                   |

## Reuse it

The soft shadows and depth of field do not depend on this room: `src/scene/Refiner.ts` averages the samples and works with any still Three.js scene. It also applies its own tone mapping and colour grading. The light and lens offsets for each sample are in `src/scene/lighting.ts` and `src/scene/Stage.ts`.

To add an object, copy its `.glb` to `public/models` and describe its position in `src/data/objects.ts`.

Found a bug or have an idea? [Open an issue](https://github.com/Diego-Trigo-Iglesias/casa-3d/issues). If the project is useful to you, a star helps other people find it.

## Credits

Models and textures are from [Poly Haven](https://polyhaven.com), under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). They have been compressed for the web.

| Object          | Model                                                                          | Author                                   |
| --------------- | ------------------------------------------------------------------------------ | ---------------------------------------- |
| Sofa            | [sofa_02](https://polyhaven.com/a/sofa_02)                                     | Kirill Sannikov                          |
| Cushions        | [throw_pillows_01](https://polyhaven.com/a/throw_pillows_01)                   | Serhii Khromov                           |
| Lounge chair    | [mid_century_lounge_chair](https://polyhaven.com/a/mid_century_lounge_chair)   | Kuutti Siitonen                          |
| Coffee table    | [modern_coffee_table_01](https://polyhaven.com/a/modern_coffee_table_01)       | Amin                                     |
| Chess set       | [chess_set](https://polyhaven.com/a/chess_set)                                 | Riley Queen                              |
| Wooden bowl     | [wooden_bowl_01](https://polyhaven.com/a/wooden_bowl_01)                       | Oliver Harries                           |
| Apple           | [food_apple_01](https://polyhaven.com/a/food_apple_01)                         | Oliver Harries                           |
| Side table      | [side_table_01](https://polyhaven.com/a/side_table_01)                         | James Ray Cock                           |
| Desk lamp       | [desk_lamp_arm_01](https://polyhaven.com/a/desk_lamp_arm_01)                   | Yann Kervran and Kuutti Siitonen         |
| Alarm clock     | [alarm_clock_01](https://polyhaven.com/a/alarm_clock_01)                       | Yann Kervran and James Ray Cock          |
| Shelves         | [wooden_display_shelves_01](https://polyhaven.com/a/wooden_display_shelves_01) | James Ray Cock                           |
| Encyclopedia    | [book_encyclopedia_set_01](https://polyhaven.com/a/book_encyclopedia_set_01)   | John Malcolm                             |
| Camera          | [Camera_01](https://polyhaven.com/a/Camera_01)                                 | Rajil Jose Macatangay                    |
| Cassette player | [cassette_player](https://polyhaven.com/a/cassette_player)                     | Oday Abuzaeed                            |
| Vase            | [ceramic_vase_02](https://polyhaven.com/a/ceramic_vase_02)                     | James Ray Cock                           |
| Small plant     | [potted_plant_04](https://polyhaven.com/a/potted_plant_04)                     | James Ray Cock                           |
| Large plant     | [potted_plant_02](https://polyhaven.com/a/potted_plant_02)                     | Rico Cilliers                            |
| Television      | [Television_01](https://polyhaven.com/a/Television_01)                         | Gabriel Radić                            |
| Picture frame   | [hanging_picture_frame_02](https://polyhaven.com/a/hanging_picture_frame_02)   | James Ray Cock                           |
| Ceiling lamp    | [modern_ceiling_lamp_01](https://polyhaven.com/a/modern_ceiling_lamp_01)       | James Ray Cock                           |
| Floor           | [herringbone_parquet](https://polyhaven.com/a/herringbone_parquet)             | Jenelle van Heerden and Sergej Majboroda |
| Walls           | [white_plaster_02](https://polyhaven.com/a/white_plaster_02)                   | Rob Tuytel                               |

The code is under the [MIT](LICENSE) license.
