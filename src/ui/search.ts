import type { DetectorMessage, DetectorRequest } from "../photo/detector.worker";
import { toDetector } from "../photo/image";
import { openScene } from "../photo/segments";
import type { Scene, SceneMap } from "../photo/segments";

/**
 * EoMT-S trained with COCO (MIT), which outlines the furniture, the walls and the floor. Both the model
 * and the runtime are served with the site: no other server is involved.
 */
const MODEL = `${import.meta.env.BASE_URL}detector/room.onnx`;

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

/** Looks at the photo in a thread of its own, which ends when it finishes or when it is not wanted. */
const look = (request: DetectorRequest, signal: AbortSignal) =>
  new Promise<SceneMap>((resolve, reject) => {
    const worker = new Worker(new URL("../photo/detector.worker.ts", import.meta.url), { type: "module" });
    signal.addEventListener("abort", () => worker.terminate());
    worker.addEventListener("message", ({ data }: MessageEvent<DetectorMessage>) => {
      worker.terminate();
      if (data.type === "done") resolve(data.map);
      else reject(new Error(data.reason));
    });
    worker.addEventListener("error", ({ message }) => reject(new Error(message)));
    worker.postMessage(request, [request.model.buffer, request.photo.pixels.buffer]);
  });

/** Looks for what there is in a photo, in another thread, and tells how it goes. */
export const createSearch = (status: HTMLElement, progress: HTMLProgressElement) => {
  let current: AbortController | null = null;

  const stop = () => {
    current?.abort();
    current = null;
  };

  /** `done` receives null if the search fails, and returns what to tell. */
  const start = async (photo: HTMLCanvasElement, done: (scene: Scene | null) => string) => {
    stop();
    const { signal } = (current = new AbortController());
    status.textContent = "Preparando el detector (27 MB, solo la primera vez)…";
    progress.hidden = false;
    progress.removeAttribute("value");

    let scene: Scene | null = null;
    try {
      const model = await download(signal, (share) => (progress.value = share));
      progress.removeAttribute("value");
      status.textContent = "Reconociendo los muebles, las paredes y el suelo…";
      scene = openScene(await look({ model, photo: toDetector(photo) }, signal), photo);
    } catch (error) {
      if (signal.aborted) return;
      console.error("[casa-3d] Falló la detección", error);
    }
    if (signal.aborted) return;
    stop();
    status.textContent = done(scene);
    progress.hidden = true;
  };

  return { start, stop };
};
