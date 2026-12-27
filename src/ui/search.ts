import type { DetectorMessage, DetectorRequest, View } from "../photo/detector.worker";
import { toDetector } from "../photo/image";
import type { Region } from "../photo/image";
import type { Detection } from "../photo/suggest";

/**
 * D-FINE trained with Objects365, which knows the usual furniture (Apache 2.0). Both the model and
 * the runtime are served with the site: no other server is involved.
 */
const MODEL = `${import.meta.env.BASE_URL}detector/furniture.onnx`;

/** Furniture further away looks small: the lower part of a room is also looked at in two halves. */
export const ROOM_PARTS: Region[] = [
  { x: 0, y: 0.4, width: 0.6, height: 0.6 },
  { x: 0.4, y: 0.4, width: 0.6, height: 0.6 },
];

const download = async (signal: AbortSignal, tell: (share: number) => void) => {
  const response = await fetch(MODEL, { signal });
  if (!response.ok || !response.body) throw new Error(`${response.status} ${MODEL}`);
  const total = Number(response.headers.get("content-length"));
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let loaded = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array<ArrayBuffer>>) {
    chunks.push(chunk);
    loaded += chunk.length;
    if (total) tell(Math.min(1, loaded / total));
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
};

/** Looks at some views in a thread of its own, which ends when it finishes or when it is not wanted. */
const look = (request: DetectorRequest, signal: AbortSignal) =>
  new Promise<Detection[]>((resolve, reject) => {
    const worker = new Worker(new URL("../photo/detector.worker.ts", import.meta.url), { type: "module" });
    signal.addEventListener("abort", () => worker.terminate());
    worker.addEventListener("message", ({ data }: MessageEvent<DetectorMessage>) => {
      worker.terminate();
      if (data.type === "done") resolve(data.detections);
      else reject(new Error(data.reason));
    });
    worker.addEventListener("error", ({ message }) => reject(new Error(message)));
    worker.postMessage(request);
  });

/** Looks for furniture in a photo, in other threads, and tells how it goes. */
export const createSearch = (status: HTMLElement, progress: HTMLProgressElement) => {
  let current: AbortController | null = null;

  const stop = () => {
    current?.abort();
    current = null;
  };

  /**
   * `parts`: regions to look at more closely, as shares of the photo.
   * `done` receives null if the search fails, and returns what to tell.
   */
  const start = async (
    photo: HTMLCanvasElement,
    threshold: number,
    parts: Region[],
    done: (detections: Detection[] | null) => string,
  ) => {
    stop();
    const { signal } = (current = new AbortController());
    status.textContent = "Preparando el detector (21 MB, solo la primera vez)…";
    progress.hidden = false;
    progress.removeAttribute("value");
    const { width, height } = photo;
    const views = [{ x: 0, y: 0, width: 1, height: 1 }, ...parts].map((part): View => {
      const region = {
        x: part.x * width,
        y: part.y * height,
        width: part.width * width,
        height: part.height * height,
      };
      return { region, pixels: toDetector(photo, region) };
    });

    let detections: Detection[] | null = null;
    try {
      const model = await download(signal, (share) => (progress.value = share));
      progress.removeAttribute("value");
      status.textContent = "Buscando muebles…";
      // Each thread keeps its own copy of the model, too much for the memory of some phones.
      const most = matchMedia("(pointer: coarse)").matches ? 2 : 3;
      const threads = Math.min(views.length, most, Math.max(1, navigator.hardwareConcurrency - 1));
      const shares = Array.from({ length: threads }, (_, i) => views.filter((_, j) => j % threads === i));
      const seen = await Promise.all(
        shares.map((share) => look({ model, views: share, photo: { width, height }, threshold }, signal)),
      );
      detections = seen.flat();
    } catch (error) {
      if (signal.aborted) return;
      console.error("[casa-3d] Falló la detección", error);
    }
    if (signal.aborted) return;
    stop();
    status.textContent = done(detections);
    progress.hidden = true;
  };

  return { start, stop };
};
