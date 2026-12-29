import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { USDZExporter } from "three/addons/exporters/USDZExporter.js";
import type { Object3D } from "three";

/** Standard 3D file, for other programs. */
export const toGlb = async (objects: Object3D[]) => {
  const result = await new GLTFExporter().parseAsync(objects, { binary: true });
  return new Blob([result as ArrayBuffer], { type: "model/gltf-binary" });
};

/** Opens the camera of an iPhone or an iPad with the piece in it, at its real size. */
export const openQuickLook = async (object: Object3D) => {
  const file = await new USDZExporter().parseAsync(object, { quickLookCompatible: true });
  const link = document.createElement("a");
  link.rel = "ar";
  // Safari only opens the camera when there is an image inside the link.
  link.append(new Image());
  const url = URL.createObjectURL(new Blob([file as BlobPart], { type: "model/vnd.usdz+zip" }));
  link.href = `${url}#allowsContentScaling=0`;
  // Chrome needs a name for the file, and iOS a link that is in the page.
  link.download = "mueble.usdz";
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
