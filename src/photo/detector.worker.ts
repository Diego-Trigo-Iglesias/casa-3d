import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import runtime from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { DETECTOR_SIZE } from "./image";
import type { Region } from "./image";
import type { Detection } from "./suggest";

/** Position in the output of the only classes that are used. */
const LABELS: Record<number, string> = {
  3: "Chair",
  7: "Lamp",
  10: "Desk",
  13: "Cabinet",
  17: "Picture",
  24: "Vase",
  25: "Bench",
  26: "Plant",
  29: "Pillow",
  31: "Vase",
  38: "Television",
  48: "Stool",
  51: "Couch",
  53: "Basket",
  61: "Carpet",
  76: "Bed",
  80: "Mirror",
  82: "Sink",
  95: "Clock",
  99: "Table",
  122: "Nightstand",
  134: "Refrigerator",
  135: "Oven",
  150: "Oven",
  154: "Toilet",
  168: "Coffee table",
  169: "Side table",
  192: "Bathtub",
  221: "Washing machine",
};

/** A part of a photo to look at. */
export interface View {
  pixels: Uint8ClampedArray;
  region: Region;
}
export interface DetectorRequest {
  model: Uint8Array;
  views: View[];
  /** Size of the whole photo. */
  photo: { width: number; height: number };
  /** Lowest score, from 0 to 1, to take something as seen. */
  threshold: number;
}
export type DetectorMessage = { type: "done"; detections: Detection[] } | { type: "failed"; reason: string };

const reply = (message: DetectorMessage) => postMessage(message);

env.wasm.wasmPaths = { wasm: runtime };

const detect = async (
  session: InferenceSession,
  { pixels, region: { x: left, y: top, width, height } }: View,
  threshold: number,
) => {
  const area = DETECTOR_SIZE ** 2;
  const input = new Float32Array(area * 3);
  for (let i = 0; i < area; i++)
    for (let channel = 0; channel < 3; channel++) input[channel * area + i] = pixels[i * 4 + channel]! / 255;
  const output = await session.run({
    pixel_values: new Tensor("float32", input, [1, 3, DETECTOR_SIZE, DETECTOR_SIZE]),
  });
  const scores = output.logits!.data as Float32Array;
  const boxes = output.pred_boxes!.data as Float32Array;
  const [, queries, classes] = output.logits!.dims as [number, number, number];

  const detections: Detection[] = [];
  for (let query = 0; query < queries; query++) {
    let best = 0;
    for (let i = 1; i < classes; i++)
      if (scores[query * classes + i]! > scores[query * classes + best]!) best = i;
    const score = 1 / (1 + Math.exp(-scores[query * classes + best]!));
    const label = LABELS[best];
    if (!label || score < threshold) continue;
    const [x, y, wide, tall] = boxes.subarray(query * 4, query * 4 + 4) as unknown as [
      number,
      number,
      number,
      number,
    ];
    const box = {
      xmin: left + (x - wide / 2) * width,
      ymin: top + (y - tall / 2) * height,
      xmax: left + (x + wide / 2) * width,
      ymax: top + (y + tall / 2) * height,
    };
    detections.push({ label, score, box });
  }
  return detections;
};

/** What the edge of a part cuts is seen whole in the photo or in the part next to it. */
const isCut = (
  { xmin, ymin, xmax, ymax }: Detection["box"],
  part: Region,
  photo: DetectorRequest["photo"],
) => {
  const slack = part.width * 0.01;
  return (
    (part.x > 0 && xmin < part.x + slack) ||
    (part.y > 0 && ymin < part.y + slack) ||
    (part.x + part.width < photo.width && xmax > part.x + part.width - slack) ||
    (part.y + part.height < photo.height && ymax > part.y + part.height - slack)
  );
};

const search = async ({ model, views, photo, threshold }: DetectorRequest) => {
  const session = await InferenceSession.create(model, { executionProviders: ["wasm"] });
  const detections: Detection[] = [];
  for (const view of views) {
    const seen = await detect(session, view, threshold);
    detections.push(...seen.filter(({ box }) => !isCut(box, view.region, photo)));
  }
  return detections;
};

addEventListener("message", async ({ data }: MessageEvent<DetectorRequest>) => {
  try {
    reply({ type: "done", detections: await search(data) });
  } catch (error) {
    reply({ type: "failed", reason: String(error) });
  }
});
