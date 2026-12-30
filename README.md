# Casa 3D

[![CI](https://github.com/Diego-Trigo-Iglesias/casa-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/Diego-Trigo-Iglesias/casa-3d/actions/workflows/ci.yml)

**English** · [Español](README.es.md)

Turn a photo of a room into a 3D version you can walk around, redecorate and see from above. Everything runs in the browser: the photo never leaves your device.

**[Open the live demo](https://diego-trigo-iglesias.github.io/casa-3d/)** (the interface is in Spanish)

> **© 2026 Diego Trigo Iglesias. All rights reserved.**
> This repository is public to be viewed, not to be copied. You may not copy, modify, redistribute, sell or present this project as your own, in whole or in part, without my written permission. [Details](#copyright).

![The home page: what can be done on the left and a room that decorates itself on the right](docs/home.webp)

![A living room in the editor, with the materials and colours of the sofa on the right](docs/editor.jpg)

## What you can do

**Understand it on arrival.** The home page shows the program at work: an empty room gets its furniture, changes fabrics, is painted, and is seen as a floor plan and at night. It is not a video but the application itself, and each step can be opened. From there you take a photo, start from scratch, go on with that room or return to yours.

**Start from a photo.** Take a picture of your room with your phone or choose one you have, empty or furnished. Casa 3D looks for the back wall and suggests its four corners, which you can correct. Then it finds the furniture, the doors and the windows, works out where they are and how big they are, and builds each one with those measurements and the colours of the photo. The floor and the walls take their colour too. Pictures and rugs keep their image. No piece ends up inside another: chairs go around their table, and what has no sensible place is left out. The «Dentro» (inside) view shows it from where the photo was taken. If something is missed, you point it out by drawing a box on the photo. If the photo is of a corner, a button looks for the edge between the two walls. Before creating the room you choose what to keep, or leave it empty to decorate it from scratch.

**Decorate it.**

- Add any of 66 pieces for the living room, bedroom, kitchen, bathroom and decoration, with a search box, and 20 ready-made ideas: a leather sofa, a zebra armchair, a children's road rug, pictures.
- Tap a piece to see it up close and change its colour, material and pattern from samples. There are nine materials (fabric, velvet, leather, bouclé, fur, wood, lacquer, marble and glass) and 16 patterns, from stripes to zebra.
- Choose from 7 rug designs and 9 prints for the pictures, or use your own image.
- Place doors and windows: they open their hole in the wall, carry their curtains and decide where the sun comes in.
- Drag, rotate, duplicate and remove. What stands on a table or a shelf moves with it.
- Move things without leaving one inside another: what collides goes to the closest free spot, also in rooms kept by earlier versions.
- Swap a sofa, a chair or a table for another of its shapes without losing its colour or size.
- Start with an empty room made to measure and give each wall its own colour and finish: paint, wallpaper, wood, mouldings, tiles, stone or brick.
- Add an article from its photo: Casa 3D suggests what it is, lets you pick the closest shape, takes its colours and builds the piece with the measurements you give.
- Keep those articles in "Mis artículos" to use them in other rooms.
- Change the floor and the size of the room.
- See it from outside, from inside, as a floor plan, by day and by night.
- Keep several rooms, which stay in the browser, and work offline after the first visit.
- Undo and redo, and take a copy of everything to another computer.

**Know if it fits.** "¿Cabe?" checks the room on every change: furniture that collides, doors that hit something, wardrobes with no space in front, covered windows and pieces you cannot reach from the door through a 60 cm passage.

**Make it to measure.** The fitted wardrobe is divided into modules with rails, shelves or drawers, and has hinged doors, sliding doors or none. The price changes as you design it, with the rates of each workshop, and the quote can be printed or saved as a PDF.

![A fitted wardrobe: it opens, gains a module, changes to sliding doors and is seen at night](docs/demo.gif)

**Show it.** Compare the photo with the room from the same viewpoint, share a link that carries the room inside, download a picture or the 3D model (GLB), and see a piece at home through the camera of your phone.

![The same room as a floor plan](docs/plan.jpg)

**Use it without learning anything.** There is a single mode and four buttons: add, walls and floor, my furniture and save. What you tap is what you change. On a phone the panel comes up from the bottom and the room stays in view.

<img src="docs/mobile.webp" alt="The same editor on a phone: the sofa up close with its samples below" width="300">

**Try scanned objects.** The living room under «Más formas de empezar» (more ways to start) has 20 scanned objects that move like any other piece. The sofa, the armchair, the cushions, the tables, the shelves, the desk lamp and the vase also change colour and material.

| Day                                                                 | Night                                                                       |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![The living room lit by the sun through the window](docs/day.webp) | ![The same room lit by the ceiling lamp and the desk lamp](docs/night.webp) |

## How it works

**From photo to room.**

1. The back wall is found as the outline that best follows the changes of colour in the photo, ignoring what the furniture hides. In a photo of a corner it looks for the edge, and the angle of the camera decides how the four seams leave it. See `src/photo/corners.ts`.
2. The four corners give the position of the camera and the width of the wall, from the height of the ceiling. When whole chairs are in view, their size, which hardly varies, also gives the height of the ceiling and the tilt of the camera. See `src/photo/geometry.ts` and `src/photo/suggest.ts`.
3. A detector runs apart, without holding up the page, and returns the outline of each piece of furniture, the floor and the walls in a single pass. The outline says where to read the colours and which part of the photo is a rug. See `src/photo/detector.worker.ts` and `src/photo/segments.ts`.
4. Each piece is tried in many places, turns and sizes, and stays where its outline, seen from the camera of the photo, best matches the one detected. What hides it counts, and so do usual sizes, the walls and the pieces already placed, which it cannot go into (`src/photo/locate.ts` and `src/photo/suggest.ts`).

**From an article to a piece.** When the background of the photo is plain, the article is separated from it to read its colours and proportions (`src/photo/image.ts` and `src/photo/dress.ts`). The same detector suggests the type and you confirm it.

**Furniture.** The pieces are generated by code, not downloaded: `src/scene/pieces/` builds the shapes, `src/scene/surfaces.ts` draws the materials with their relief, and `src/scene/prints.ts` and `src/scene/designs.ts` draw the patterns, the rugs and the prints. Everything is measured in metres, so a pattern has the same size on a cushion as on a sofa.

**Reupholstering a scanned model.** `src/scene/dye.ts` tells the triangles of the fabric from those of the wood or the metal by the colour of their texture, and changes only the first. The shadows and seams of the original stay.

**Light.** While something moves, the scene is drawn once per frame. When it stops, it is drawn up to 96 more times (48 on touch devices) and averaged. Each sample moves the lights within their real size and shifts the camera by less than a pixel. The average gives soft shadows, ambient occlusion and clean edges. The light that bounces is measured in a grid of points across the room, so a coloured wall tints what is near it. The sun comes in through the largest window, and without windows the lamps are on.

**Checks and price.** They are calculations apart from the drawing, with their own tests: `src/design/fit.ts` walks the free floor from the doors with the width of a person, and `src/design/quote.ts` gives both the parts of the wardrobe and their price, so that what you see and what you pay match.

**Speed.**

- The first visit downloads about 270 KB. The detector (about 30 MB) loads only with the first photo, and the models of the example room (11 MB) only when it is opened.
- The app measures the refresh rate of the screen and waits for the graphics card before giving it more work, so that the page always responds (`src/scene/Pace.ts`).
- Resolution drops on its own while moving if the device cannot keep up. The still image only gives some up when it would take more than about 4 seconds, and the downloaded one keeps all of it.
- Shadows are redrawn only when something changes, and each material of a piece is a single draw call.

**Accessibility.** Pieces can be chosen from a list and moved with the arrow keys. The corners of the photo also move with the keyboard, and the reduced motion preference is respected. Without WebGL, the page shows a picture and a notice.

## Privacy

There is no server, account or analytics. The detector is served with the site, and the page is blocked from connecting to any other (`Content-Security-Policy`). A shared link carries the room written inside, without your photos. More in the [legal notice and privacy policy](https://diego-trigo-iglesias.github.io/casa-3d/legal.html) (in Spanish). Photos and projects stay in your browser.

## Limits

- It recreates similar furniture, not an exact copy: shapes come from the catalogue and what the photo does not show is assumed.
- It works best with a photo taken from the front, with the back wall and the floor visible. The measurements are estimates that depend on the height of the ceiling; you can correct them.
- The suggested corners are most accurate in rooms seen from the front. With many windows, sloping ceilings or a wall that is almost hidden, you need to place them by hand.
- An article created from its photo is a similar piece, not a copy: it keeps the type, the colours and the measurements, not the details of its design.
- Rooms are rectangular. The colour of the walls is read from the photo, but not their finish, which you choose. A small window may come out as a picture.
- "¿Cabe?" uses common measurements and does not replace building rules. The initial rates are an example, and a quote needs someone to measure at home.
- Seeing a piece through the camera needs an iPhone, an iPad or an Android phone with ARCore.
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

To add a piece, describe it in `customObjects` (`src/data/objects.ts`; `like` marks it as another shape of a basic piece), write its builder in `src/scene/pieces/` and add a 144 px thumbnail to `public/thumbs`. The ready-made ideas are in `src/data/ideas.ts`, and the patterns in `src/data/patterns.ts`, with a 128 px sample in `public/swatches`. The tests check that nothing is missing.

Found a bug or have an idea? [Open an issue](https://github.com/Diego-Trigo-Iglesias/casa-3d/issues).

## Credits

- 3D drawing: [Three.js](https://threejs.org) (MIT).
- Detector: [EoMT-S](https://huggingface.co/tue-mps/coco_panoptic_eomt_small_640_2x) (MIT), based on DINOv2 (Apache 2.0) and trained with COCO, converted to 8 bits with `scripts/build-detector.mjs` and run with [ONNX Runtime Web](https://onnxruntime.ai) (MIT).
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
