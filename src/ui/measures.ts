import type { CustomObject, Vec3 } from "../data/objects";
import { field } from "./dom";

export const AXES = ["width", "height", "depth"] as const;
export const clamp = (value: number, [min, max]: readonly [number, number]) =>
  Math.min(max, Math.max(min, value));

/** Fills the fields of a form with the size of a piece, in centimetres. */
export const showSize = (form: HTMLFormElement, piece: CustomObject, size: Vec3) =>
  AXES.forEach((name, axis) => {
    const input = field(form, name);
    const isFixed = piece.min[axis] === piece.max[axis];
    input.min = String(Math.ceil(piece.min[axis]! * 100));
    input.max = String(Math.floor(piece.max[axis]! * 100));
    input.value = String(Math.round(size[axis]! * 100));
    // A field that is not seen must not stop the form from being sent.
    input.disabled = input.parentElement!.hidden = isFixed;
  });

/** Size in metres written in a form. What is empty or cannot change stays as it was. */
export const readSize = (form: HTMLFormElement, piece: CustomObject, size: Vec3) =>
  size.map((side, axis) => {
    const input = field(form, AXES[axis]!);
    const value = input.disabled || Number.isNaN(input.valueAsNumber) ? side : input.valueAsNumber / 100;
    return clamp(value, [piece.min[axis]!, piece.max[axis]!]);
  }) as Vec3;
