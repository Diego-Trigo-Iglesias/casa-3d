import type { Vector3 } from "three";

const integer = new Intl.NumberFormat("es-ES", { useGrouping: "always" });

/** Width × depth × height in centimetres. */
export const formatSize = ({ x, y, z }: Pick<Vector3, "x" | "y" | "z">) =>
  `${[x, z, y].map((metres) => Math.max(1, Math.round(metres * 100))).join(" × ")} cm`;

export const formatCount = (value: number) => integer.format(value);

const euros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" });
export const formatMoney = (amount: number) => euros.format(amount);
