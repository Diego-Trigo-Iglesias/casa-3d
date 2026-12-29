import type { Object3D } from "three";
import { get } from "./dom";

/** Chrome, Edge, Firefox and DuckDuckGo on an iPhone or an iPad open it too, but say that they do not. */
const QUICK_LOOK_BROWSERS = /CriOS\/|EdgiOS\/|FxiOS\/|DuckDuckGo\/|Ddg\//;

/** How this device can show a piece through its camera, or null when it cannot. */
const findWay = async () => {
  if (document.createElement("a").relList.supports("ar") || QUICK_LOOK_BROWSERS.test(navigator.userAgent))
    return "quick-look";
  const canUseXr = await navigator.xr?.isSessionSupported("immersive-ar").catch(() => false);
  return canUseXr ? "web-xr" : null;
};
export const cameraWay = findWay();

/** Shows the piece at its real size where the person is. */
export const showInCamera = async (root: Object3D) => {
  const piece = root.clone();
  piece.position.set(0, 0, 0);
  piece.rotation.set(0, 0, 0);
  if ((await cameraWay) === "quick-look") {
    const { openQuickLook } = await import("../scene/share");
    return openQuickLook(piece);
  }
  const { openCamera } = await import("../scene/ar");
  const overlay = get("camera-view");
  const view = await openCamera(piece, overlay);
  overlay.hidden = false;
  get("camera-close").onclick = () => void view.stop();
  await view.end;
  overlay.hidden = true;
};
