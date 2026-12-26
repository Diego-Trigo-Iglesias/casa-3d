# Tu habitación desde una foto

**Para qué.** Subir una foto de una habitación, obtener una versión 3D realista y probar en ella muebles, alfombras y decoración antes de comprar.

## Enfoques

| Enfoque                           | A favor                       | En contra                                        |
| --------------------------------- | ----------------------------- | ------------------------------------------------ |
| **Muebles parecidos (elegido)**   | Gratis, privado, sin servidor | No son tus muebles exactos                       |
| IA externa que genera cada mueble | Se parecen más                | De pago, exige servidor, la foto sale del equipo |
| Primero gratis, luego IA          | El editor sirve para los dos  | La segunda fase queda fuera de este trabajo      |

## Qué hace

1. **Inicio:** subir foto, empezar vacía, abrir un proyecto o ver el salón de ejemplo.
2. **Foto:** se detectan los muebles en el navegador. La persona marca las cuatro esquinas de la pared del fondo, da la altura del techo y corrige la lista.
3. **Editor:** vista 3D y plano desde arriba; mover, girar, cambiar, escalar, duplicar, borrar, deshacer y rehacer. También con teclado.
4. **Decoración:** alfombras y cuadros con medidas, colores o una foto propia; color de paredes y tipo de suelo.
5. **Guardar:** en el navegador, exportar e importar el proyecto y descargar una imagen.

## Límites y exclusiones

- La foto nunca sale del navegador. Solo se descarga el modelo de detección.
- Lo que la foto no enseña no se deduce. Las medidas son aproximadas y se pueden editar.
- Fuera: cuentas, tiendas, precios, varias habitaciones y posición de la ventana.
- El salón actual, sus enlaces (`#chess-set`) y la vista de detalle se conservan.

## Cambio posterior: sin depender de terceros

Los muebles que se colocan se generan con código (`src/scene/furniture.ts`), con las medidas y los colores de la foto, en lugar de descargarse. El detector y su motor se sirven con la web. Los modelos de Poly Haven quedan solo en el salón de ejemplo, que ya no es la primera vista.
