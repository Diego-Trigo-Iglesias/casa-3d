import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import runtime from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { findPictures, readSegments, SQUARE } from "./segments";
import type { SceneMap } from "./segments";

export interface DetectorRequest {
  model: Uint8Array;
  /** Red, green, blue and alpha. Both sides are multiples of 16. */
  photo: { pixels: Uint8ClampedArray; width: number; height: number };
}
export type DetectorMessage = { type: "done"; map: SceneMap } | { type: "failed"; reason: string };

/** Mean and spread of each channel in the photos it was trained with. */
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

env.wasm.wasmPaths = { wasm: runtime };

/** Mean colour of each square of the map. */
const reduce = ({ pixels, width, height }: DetectorRequest["photo"]) => {
  const columns = width / SQUARE;
  const colors = new Float32Array((columns * height * 3) / SQUARE);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const square = Math.floor(y / SQUARE) * columns + Math.floor(x / SQUARE);
      for (let i = 0; i < 3; i++) colors[square * 3 + i]! += pixels[(y * width + x) * 4 + i]! / SQUARE ** 2;
    }
  return colors;
};

const read = async ({ model, photo }: DetectorRequest) => {
  const { pixels, width, height } = photo;
  const session = await InferenceSession.create(model, { executionProviders: ["wasm"] });
  const area = width * height;
  const input = new Float32Array(area * 3);
  for (let i = 0; i < area; i++)
    for (let channel = 0; channel < 3; channel++)
      input[channel * area + i] = (pixels[i * 4 + channel]! / 255 - MEAN[channel]!) / SPREAD[channel]!;
  const { classes, masks } = await session.run({
    pixels: new Tensor("float32", input, [1, 3, height, width]),
  });
  const [columns, rows] = [width / SQUARE, height / SQUARE];
  const output = {
    classes: classes!.data as Float32Array,
    masks: masks!.data as Float32Array,
    count: classes!.dims[1]!,
  };
  const map = readSegments(output, columns, rows);
  return findPictures(map, reduce(photo));
};

const reply = (message: DetectorMessage) => postMessage(message);

// The runtime opens this same file in its own threads, with this name, and speaks to them.
if (self.name !== "em-pthread")
  addEventListener("message", async ({ data }: MessageEvent<DetectorRequest>) => {
    try {
      reply({ type: "done", map: await read(data) });
    } catch (error) {
      reply({ type: "failed", reason: String(error) });
    }
  });
