# Plan: tu habitación desde una foto

**Spec:** [diseño](../specs/2026-12-26-habitacion-desde-foto-design.md)

**Arquitectura.** Un `Design` (JSON: sala y piezas) es la única fuente de verdad. `Stage` lo dibuja, el editor produce versiones nuevas y el historial las guarda. El salón de ejemplo y la foto son dos formas de crear un `Design`.

- [x] **Catálogo:** `src/data/objects.ts` describe los modelos; `src/data/salon.ts` coloca los del salón.
- [x] **Proyecto:** `src/design/design.ts` (tipos, validación, historial) y `src/design/placement.ts` (límites, apoyos, paredes).
- [x] **Escena:** `room.ts` con medidas y acabados variables, `decor.ts` para alfombras y cuadros, luces que siguen a las lámparas, vista de plano y arrastre en `Stage.ts`.
- [x] **Foto:** `src/photo/geometry.ts` (de las esquinas a la cámara), `suggest.ts` (de las detecciones a las piezas) y `detector.worker.ts`.
- [x] **Interfaz:** `src/ui/editor.ts` y `src/ui/photo.ts`.
- [x] **README.**

## Casos que deben tener test

- Un proyecto importado roto o manipulado se rechaza sin perder el actual.
- Mover una mesa mueve lo que tiene encima.
- Ninguna pieza sale de la sala, aunque la sala se encoja.
- Unas esquinas cruzadas o alineadas no producen una sala imposible.
- Una detección por encima del horizonte no se coloca en el infinito.
