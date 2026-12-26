import type { DetectorMessage, DetectorRequest } from "../photo/detector.worker";
import { toDetector } from "../photo/image";
import type { Detection } from "../photo/suggest";

/** Looks for furniture in a photo, in another thread, and tells how it goes. */
export const createSearch = (status: HTMLElement, progress: HTMLProgressElement) => {
  let worker: Worker | null = null;

  const stop = () => {
    worker?.terminate();
    worker = null;
  };

  /** `done` receives null if the search fails, and returns what to tell. */
  const start = (
    photo: HTMLCanvasElement,
    threshold: number,
    done: (detections: Detection[] | null) => string,
  ) => {
    stop();
    status.textContent = "Preparando el detector (21 MB, solo la primera vez)…";
    progress.hidden = false;
    progress.removeAttribute("value");
    const finish = (detections: Detection[] | null, reason?: string) => {
      stop();
      if (!detections) console.error("[casa-3d] Falló la detección", reason);
      status.textContent = done(detections);
      progress.hidden = true;
    };

    worker = new Worker(new URL("../photo/detector.worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }: MessageEvent<DetectorMessage>) => {
      if (data.type === "failed") return finish(null, data.reason);
      if (data.type === "done") return finish(data.detections);
      progress.value = data.share;
      if (data.share < 1) return;
      progress.removeAttribute("value");
      status.textContent = "Buscando muebles…";
    });
    worker.addEventListener("error", ({ message }) => finish(null, message));
    const { width, height } = photo;
    const request: DetectorRequest = { pixels: toDetector(photo), width, height, threshold };
    worker.postMessage(request, [request.pixels.buffer]);
  };

  return { start, stop };
};
