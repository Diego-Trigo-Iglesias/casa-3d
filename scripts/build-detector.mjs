/**
 * Writes public/detector/room.onnx from the published weights of EoMT-S (MIT), with the weights in 8 bits.
 * Only needed to change the detector: the result is kept in the repository.
 *
 * Weights: https://huggingface.co/tue-mps/coco_panoptic_eomt_small_640_2x (model.safetensors)
 * Usage: node scripts/build-detector.mjs path/to/model.safetensors public/detector/room.onnx
 */
import { readFileSync, writeFileSync } from "node:fs";

const [, , source, target] = process.argv;
if (!source || !target) throw new Error("Usage: node scripts/build-detector.mjs model.safetensors room.onnx");

const WIDTH = 384;
const HEADS = 6;
const LAYERS = 12;
/** Layer from which the questions about what is in the photo join the photo itself. */
const QUERY_LAYER = 9;
const QUERIES = 200;
const CLASSES = 134;
const PATCH = 16;
/** Patches per side of the photos it was trained with. */
const GRID = 40;
/** The class token and the four registers. */
const PREFIX = 5;

const file = readFileSync(source);
const headerSize = Number(file.readBigUInt64LE(0));
const header = JSON.parse(file.subarray(8, 8 + headerSize));
const weights = (name) => {
  const { shape, data_offsets } = header[name];
  const [from, to] = data_offsets.map((offset) => 8 + headerSize + offset);
  // A copy, because floats have to start at a multiple of four.
  const bytes = Uint8Array.from(file.subarray(from, to));
  return { shape, data: new Float32Array(bytes.buffer) };
};

// Protocol buffers, by field number: https://github.com/onnx/onnx/blob/main/onnx/onnx.proto
const varint = (value) => {
  let rest = BigInt.asUintN(64, BigInt(value));
  const bytes = [];
  do {
    const byte = Number(rest & 127n);
    rest >>= 7n;
    bytes.push(rest ? byte | 128 : byte);
  } while (rest);
  return Buffer.from(bytes);
};
const integer = (field, value) => Buffer.concat([varint(field << 3), varint(value)]);
const float = (field, value) => {
  const bytes = Buffer.alloc(4);
  bytes.writeFloatLE(value);
  return Buffer.concat([varint((field << 3) | 5), bytes]);
};
const block = (field, ...parts) => {
  const body = Buffer.concat(parts.map((part) => (typeof part === "string" ? Buffer.from(part) : part)));
  return Buffer.concat([varint((field << 3) | 2), varint(body.length), body]);
};

const TYPES = new Map([
  [Float32Array, 1],
  [Int8Array, 3],
  [BigInt64Array, 7],
]);
const nodes = [];
const constants = [];
let count = 0;

const constant = (name, shape, data) => {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const type = integer(2, TYPES.get(data.constructor));
  constants.push(block(5, ...shape.map((side) => integer(1, side)), type, block(8, name), block(9, bytes)));
  return name;
};
const integers = (...values) =>
  constant(
    `c${count++}`,
    [values.length],
    BigInt64Array.from(values, (value) => BigInt(value)),
  );
const plain = (name, shape) => constant(name, shape ?? weights(name).shape, weights(name).data);

const attribute = (name, value) => {
  if (Array.isArray(value))
    return block(5, block(1, name), ...value.map((item) => integer(8, item)), integer(20, 7));
  return Number.isInteger(value)
    ? block(5, block(1, name), integer(3, value), integer(20, 2))
    : block(5, block(1, name), float(2, value), integer(20, 1));
};
const node = (type, inputs, attributes = {}, { output = `t${count++}`, domain = "" } = {}) => {
  nodes.push(
    block(
      1,
      ...inputs.map((input) => block(1, input)),
      block(2, output),
      block(3, `n${nodes.length}`),
      block(4, type),
      ...Object.entries(attributes).map(([name, value]) => attribute(name, value)),
      ...(domain ? [block(7, domain)] : []),
    ),
  );
  return output;
};
const extension = { domain: "com.microsoft" };

/** Weights in 8 bits, with a scale for each channel of `axis`. */
const quantize = (shape, data, axis) => {
  const inner = shape.slice(axis + 1).reduce((product, side) => product * side, 1);
  const channelOf = (i) => Math.floor(i / inner) % shape[axis];
  const scales = new Float32Array(shape[axis]);
  data.forEach((value, i) => (scales[channelOf(i)] = Math.max(scales[channelOf(i)], Math.abs(value))));
  scales.forEach((most, i) => (scales[i] = most / 127 || 1));
  return { scales, values: Int8Array.from(data, (value, i) => Math.round(value / scales[channelOf(i)])) };
};
const kernel = (name, axis = 0) => {
  const { shape, data } = weights(name);
  const { scales, values } = quantize(shape, data, axis);
  const inputs = [constant(`${name}_q`, shape, values), constant(`${name}_s`, [shape[axis]], scales)];
  return node("DequantizeLinear", inputs, { axis });
};
const linear = (x, name) => {
  const { shape, data } = weights(`${name}.weight`);
  const [outputs, inputs] = shape;
  const turned = data.map((_, i) => data[(i % outputs) * inputs + Math.floor(i / outputs)]);
  const { scales, values } = quantize([inputs, outputs], turned, 1);
  return node(
    "DynamicQuantizeMatMul",
    [
      x,
      constant(`${name}_q`, [inputs, outputs], values),
      constant(`${name}_s`, [outputs], scales),
      constant(`${name}_z`, [outputs], new Int8Array(outputs)),
      plain(`${name}.bias`),
    ],
    {},
    extension,
  );
};
const norm = (x, name) =>
  node("LayerNormalization", [x, plain(`${name}.weight`), plain(`${name}.bias`)], {
    axis: -1,
    epsilon: 1e-6,
  });
const gelu = (x) => node("Gelu", [x]);
const add = (...inputs) => node("Add", inputs);
const reshape = (x, ...shape) => node("Reshape", [x, integers(...shape)]);
const transpose = (x, ...perm) => node("Transpose", [x], { perm });
const slice = (x, from, to, axis) => node("Slice", [x, integers(from), integers(to), integers(axis)]);

const patches = node(
  "Conv",
  [
    "pixels",
    kernel("embeddings.patch_embeddings.projection.weight"),
    plain("embeddings.patch_embeddings.projection.bias"),
  ],
  { strides: [PATCH, PATCH], kernel_shape: [PATCH, PATCH] },
);
const shape = node("Shape", [patches]);
const [rows, columns] = [slice(shape, 2, 3, 0), slice(shape, 3, 4, 0)];
// A photo that is not square takes the positions of the first rows or columns.
const positions = node("Slice", [
  plain("embeddings.position_embeddings.weight", [GRID, GRID, WIDTH]),
  integers(0, 0),
  node("Concat", [rows, columns], { axis: 0 }),
  integers(0, 1),
]);
let x = add(transpose(reshape(patches, 1, WIDTH, -1), 0, 2, 1), reshape(positions, 1, -1, WIDTH));
x = node("Concat", [plain("embeddings.cls_token"), plain("embeddings.register_tokens"), x], { axis: 1 });

for (let i = 0; i < LAYERS; i++) {
  const layer = `layers.${i}`;
  if (i === QUERY_LAYER) x = node("Concat", [plain("query.weight", [1, QUERIES, WIDTH]), x], { axis: 1 });
  const seen = norm(x, `${layer}.norm1`);
  const inputs = ["q_proj", "k_proj", "v_proj"].map((name) => linear(seen, `${layer}.attention.${name}`));
  const attention = node("MultiHeadAttention", inputs, { num_heads: HEADS }, extension);
  x = add(
    x,
    node("Mul", [linear(attention, `${layer}.attention.out_proj`), plain(`${layer}.layer_scale1.lambda1`)]),
  );
  const wide = gelu(linear(norm(x, `${layer}.norm2`), `${layer}.mlp.fc1`));
  x = add(x, node("Mul", [linear(wide, `${layer}.mlp.fc2`), plain(`${layer}.layer_scale2.lambda1`)]));
}
x = norm(x, "layernorm");

const queries = slice(x, 0, QUERIES, 1);
node("Identity", [linear(queries, "class_predictor")], {}, { output: "classes" });
const questions = ["fc1", "fc2", "fc3"].reduce(
  (value, name, i) => linear(i ? gelu(value) : value, `mask_head.${name}`),
  queries,
);
let map = node("Reshape", [
  transpose(slice(x, QUERIES + PREFIX, 1e6, 1), 0, 2, 1),
  node("Concat", [integers(1, WIDTH), rows, columns], { axis: 0 }),
]);
for (const name of ["upscale_block.block.0", "upscale_block.block.1"]) {
  map = node("ConvTranspose", [map, kernel(`${name}.conv1.weight`, 1), plain(`${name}.conv1.bias`)], {
    strides: [2, 2],
    kernel_shape: [2, 2],
  });
  map = node("Conv", [gelu(map), kernel(`${name}.conv2.weight`)], {
    kernel_shape: [3, 3],
    pads: [1, 1, 1, 1],
    group: WIDTH,
  });
  map = transpose(norm(transpose(map, 0, 2, 3, 1), `${name}.layernorm2d`), 0, 3, 1, 2);
}
node("MatMul", [questions, reshape(map, 1, WIDTH, -1)], {}, { output: "masks" });

/** Inputs and outputs. A side with a name can have any length. */
const value = (field, name, ...sides) => {
  const dimensions = sides.map((side) =>
    block(1, typeof side === "string" ? block(2, side) : integer(1, side)),
  );
  return block(field, block(1, name), block(2, block(1, integer(1, 1), block(2, ...dimensions))));
};
const graph = block(
  7,
  ...nodes,
  block(2, "eomt-small"),
  ...constants,
  value(11, "pixels", 1, 3, "height", "width"),
  value(12, "classes", 1, QUERIES, CLASSES),
  value(12, "masks", 1, QUERIES, "cells"),
);
const operators = [
  block(8, block(1, ""), integer(2, 20)),
  block(8, block(1, extension.domain), integer(2, 1)),
];
const model = Buffer.concat([integer(1, 9), block(2, "casa-3d"), graph, ...operators]);
writeFileSync(target, model);
console.log(`${target}: ${(model.length / 1e6).toFixed(1)} MB, ${nodes.length} nodes`);
