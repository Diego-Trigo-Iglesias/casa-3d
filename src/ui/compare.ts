import type { Photo } from "../design/design";
import type { Stage } from "../scene/Stage";
import { get } from "./dom";

/** Shows the photo and the room, seen from the same place, with a slider between them. */
export const showComparison = async (stage: Stage, photo: Photo) => {
  const before = get<HTMLImageElement>("compare-before");
  before.src = photo.image;
  await before.decode();
  const image = await stage.snapshotFrom(photo, before.naturalWidth, before.naturalHeight);
  if (!image) throw new Error("no image");
  const after = get<HTMLImageElement>("compare-after");
  after.src = URL.createObjectURL(image);
  await after.decode();
  URL.revokeObjectURL(after.src);
  get<HTMLDialogElement>("compare").showModal();
};

const slider = get<HTMLInputElement>("compare-slider");
slider.addEventListener("input", () => get("compare-view").style.setProperty("--cut", `${slider.value}%`));
