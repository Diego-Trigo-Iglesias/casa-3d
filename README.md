# Casa 3D

[![CI](https://github.com/Diego-Trigo-Iglesias/casa-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/Diego-Trigo-Iglesias/casa-3d/actions/workflows/ci.yml)

**English** · [Español](README.es.md)

Turn a photo of a room into a 3D version you can walk around, redecorate and see from above. Everything runs in the browser: the photo never leaves your device.

**[Open the live demo](https://diego-trigo-iglesias.github.io/casa-3d/)** (the interface is in Spanish)

> **© 2026 Diego Trigo Iglesias. All rights reserved.**
> This repository is public to be viewed, not to be copied. You may not copy, modify, redistribute, sell or present this project as your own, in whole or in part, without my written permission. [Details](#copyright).

![A living room in the editor, with the catalogue of pieces on the right](docs/editor.jpg)

## What you can do

**Start from a photo.** Choose a picture of your room, empty or furnished. Casa 3D looks for the back wall and suggests its four corners, which you can correct. Then it finds the furniture, works out where it stands and how big it is, and builds each piece with those measurements and the colours of the photo. Pictures on the wall keep their image, and chairs are lined up with their table and face it. If something is missed, you point it out by drawing a box on the photo. If the photo is of a corner, a button looks for the edge between the two walls. Before creating the room you choose what to keep, or leave it empty to decorate it from scratch.

**Decorate it.**

- Add any of 62 pieces for the living room, bedroom, kitchen, bathroom and decoration, with a search box, and adjust their size and colours.
- Drag, rotate, duplicate and remove. What stands on a table or a shelf moves with it.
- Swap a sofa, a chair or a table for another of its shapes without losing its colour or size.
- Put your own image on a rug or a picture.
- Start with an empty room made to measure and give each wall its own colour and finish: paint, wood, stone or brick.
- Add an article from its photo: Casa 3D suggests what it is, lets you pick the closest shape, takes its colours and builds the piece with the measurements you give.
- Keep those articles in "Mis artículos" to use them in other rooms.
- Change the floor, the size of the room and the wall with the window.
- Switch between the 3D view, the floor plan, day and night.
- Undo and redo, download a picture, or export the project to a file. The room is also saved in the browser.

![The same room as a floor plan](docs/plan.jpg)

**Look at the example room.** It has 20 scanned objects to see up close, textured, as clay or as a wireframe. Each one has its own link, for example [`#chess-set`](https://diego-trigo-iglesias.github.io/casa-3d/#chess-set).

![Orbiting the living room, inspecting the chess set as clay and wireframe, then switching to night](docs/demo.gif)

| Day                                                                                    | Night                                                                       |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![The living room lit by the sun through the window](docs/day.webp)                    | ![The same room lit by the ceiling lamp and the desk lamp](docs/night.webp) |
| **Close-up**                                                                           | **Wireframe**                                                               |
| ![Close-up of the chess set with its size, triangle count and author](docs/chess.webp) | ![The same chess set drawn as a wireframe](docs/wireframe.webp)             |

## How it works

**From photo to room.**

1. The back wall is found as the outline that best follows the changes of colour in the photo, ignoring what the furniture hides. In a photo of a corner it looks for the edge, and the angle of the camera decides how the four seams leave it. See `src/photo/corners.ts`.
2. The four corners give the position of the camera and the width of the wall, from the height of the ceiling. When whole chairs are in view, their size, which hardly varies, also gives the height of the ceiling and the tilt of the camera. See `src/photo/geometry.ts` and `src/photo/suggest.ts`.
3. A detector runs apart, without holding up the page, and returns a box for each piece of furniture. It looks at the whole photo and then at the lower part in two halves, so as not to miss what is far away. The three views are analysed at once, in two or three threads. See `src/photo/detector.worker.ts`.
4. Each box is projected onto the floor or the wall to get its place and its size in metres. Tables and chairs are placed by their height when their legs are hidden (`src/photo/suggest.ts`), and finally lined up with each other (`src/photo/arrange.ts`).

**From an article to a piece.** When the background of the photo is plain, the article is separated from it to read its colours and proportions (`src/photo/image.ts` and `src/photo/dress.ts`). The same detector suggests the type and you confirm it.

**Furniture.** The pieces are generated by code, not downloaded: `src/scene/pieces/` builds the shapes and `src/scene/materials.ts` draws the wood, fabric, tiles and plaster.

**Light.** While something moves, the scene is drawn once per frame. When it stops, it is drawn up to 96 more times (48 on touch devices) and averaged. Each sample moves the lights within their real size and shifts the camera by less than a pixel. The average gives soft shadows, ambient occlusion and clean edges. The light that bounces around the room is captured in an environment map, in two passes.

**Speed.**

- The first visit downloads about 230 KB. The detector (up to 36 MB) loads only with the first photo, and the models of the example room (11 MB) only when it is opened.
- The app measures the refresh rate of the screen and waits for the graphics card before giving it more work, so that the page always responds (`src/scene/Pace.ts`).
- Resolution drops on its own while moving if the device cannot keep up. The still image only gives some up when it would take more than about 4 seconds, and the downloaded one keeps all of it.
- Shadows are redrawn only when something changes, and each material of a piece is a single draw call.

**Accessibility.** Pieces can be chosen from a list and moved with the arrow keys. The corners of the photo also move with the keyboard, and the reduced motion preference is respected. Without WebGL, the page shows a picture and a notice.

## Privacy

There is no server, account or analytics. The detector is served with the site, so the page does not contact any other. Photos and projects stay in your browser.

## Limits

- It recreates similar furniture, not an exact copy: shapes come from the catalogue and what the photo does not show is assumed.
- It works best with a photo taken from the front, with the back wall and the floor visible. The measurements are estimates that depend on the height of the ceiling; you can correct them.
- The suggested corners are most accurate in rooms seen from the front. With many windows, sloping ceilings or a wall that is almost hidden, you need to place them by hand.
- An article created from its photo is a similar piece, not a copy: it keeps the type, the colours and the measurements, not the details of its design.
- Rooms are rectangular and have one window, on the wall you choose. The colour of the walls is read from the photo, but not their windows, doors or finish, which you choose.
- A photo of a corner only works on its own when the edge is clear. Otherwise the app says so and you place the points.
- Only the first three lamps give light.

## Development

Requires [Bun](https://bun.com) 1.5 and Node.js 22.12 or later, which Vite uses to build.

```bash
bun install
bun run dev
```

| Command          | What it does                               |
| ---------------- | ------------------------------------------ |
| `bun run build`  | Checks types and builds to `dist/`         |
| `bun run verify` | Checks format, lint rules, types and tests |
| `bun test`       | Runs the tests                             |
| `bun fmt`        | Formats the code                           |

To add a piece, describe it in `customObjects` (`src/data/objects.ts`; `like` marks it as another shape of a basic piece), write its builder in `src/scene/pieces/` and add a 144 px thumbnail to `public/thumbs`. The tests check that nothing is missing.

Found a bug or have an idea? [Open an issue](https://github.com/Diego-Trigo-Iglesias/casa-3d/issues).

## Credits

- 3D drawing: [Three.js](https://threejs.org) (MIT).
- Detector: [D-FINE](https://github.com/Peterande/D-FINE) trained with Objects365, in the [ONNX version](https://huggingface.co/onnx-community/dfine_s_obj365-ONNX) (Apache 2.0), run with [ONNX Runtime Web](https://onnxruntime.ai) (MIT).
- The example room uses models and a floor from [Poly Haven](https://polyhaven.com), under [CC0](https://creativecommons.org/publicdomain/zero/1.0/), compressed for the web:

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

## Copyright

**© 2026 Diego Trigo Iglesias. All rights reserved.**

Casa 3D is my own original project, started in December 2026. It began as a 3D living room to explore and grew into a tool for designing rooms. The code, the furniture generated by code, the interface design, the texts and the images are my work, except for the [third-party material](public/third-party.txt).

| You may                               | You may not, without my written permission                            |
| ------------------------------------- | --------------------------------------------------------------------- |
| View the code on GitHub               | Copy the code, the furniture or the design into another project       |
| Use the demo                          | Publish a copy or a modified version, even for free                   |
| Link to the project and credit me     | Sell it, build it into a product or service, or use it in a company   |
| Ask me for permission for another use | Present it as your own in a portfolio, an assignment or a competition |

The history of this repository records its authorship and dates. If I find an unauthorised copy, I will ask for it to be taken down.

Versions up to commit `e550478` were published under the MIT licence and keep it; everything after that is covered by this notice. The full text is in the [licence](LICENSE). To ask for permission, contact me through [my GitHub profile](https://github.com/Diego-Trigo-Iglesias).
