import { expect, it } from "bun:test";
import { readFileSync } from "node:fs";

const SCOPE = "https://casa.test/casa-3d/";
type Listener = (event: Record<string, unknown>) => void;

/** Runs the service worker over a kept page and the given connection. */
const start = (cacheNames: string[], fetch: () => Promise<Response>, kept = true) => {
  const listeners: Record<string, Listener> = {};
  const done: string[] = [];
  /** The files of each cache, without the scope. */
  const files: Record<string, string[]> = {};
  const open = (name: string) => {
    const urls = (files[name] ??= []);
    return {
      addAll: async () => {},
      keys: async () => urls.map((file) => ({ url: SCOPE + file })),
      match: async () => new Response(),
      put: async ({ url }: { url: string }) => void urls.push(url.slice(SCOPE.length)),
      delete: async (key: string | { url: string }) => {
        const url = typeof key === "string" ? key : key.url;
        urls.splice(urls.indexOf(url.slice(SCOPE.length)), 1);
      },
    };
  };
  const globals = {
    FILES: ["assets/index.js"],
    PAGE_VERSION: "2",
    EXTRAS_VERSION: "2",
    HEAVY_VERSION: "1",
    self: { registration: { scope: SCOPE } },
    addEventListener: (name: string, listener: Listener) => (listeners[name] = listener),
    skipWaiting: async () => done.push("skip"),
    clients: { matchAll: async () => [{ url: SCOPE, navigate: async () => done.push("reload") }] },
    caches: {
      open: async (name: string) => open(name),
      keys: async () => cacheNames,
      delete: async (name: string) => (cacheNames = cacheNames.filter((other) => other !== name)),
      match: async () => (kept ? new Response("kept") : undefined),
    },
    fetch,
  };
  new Function(...Object.keys(globals), readFileSync("src/sw.js", "utf8"))(...Object.values(globals));
  const run = async (name: string) => {
    let work: unknown;
    listeners[name]!({ waitUntil: (promise: unknown) => (work = promise) });
    await work;
  };
  const visit = async (file = "") => {
    let response: unknown;
    const request = { method: "GET", url: SCOPE + file, mode: file ? "cors" : "navigate" };
    listeners.fetch!({ request, respondWith: (promise: unknown) => (response = promise) });
    return ((await response) as Response).text();
  };
  return { done, run, visit, open, files, names: () => cacheNames };
};

it("shows the published page, and the kept one without connection", async () => {
  expect(await start([], async () => new Response("published")).visit()).toBe("published");
  expect(await start([], async () => new Response("", { status: 503 })).visit()).toBe("kept");
  expect(await start([], () => Promise.reject(new TypeError("offline"))).visit()).toBe("kept");
});

it("takes at once the place of the versions that never let the next one in, and only of those", async () => {
  for (const [kept, expected] of [
    ["casa-3d:52aaf5112e46", ["skip", "reload"]],
    ["casa-3d:page:52aaf5112e46", []],
  ] as const) {
    const worker = start([kept, "casa-3d:extras:d015f4148a95"], async () => new Response());
    await worker.run("install");
    await worker.run("activate");
    expect(worker.done).toEqual([...expected]);
  }
});

it("keeps the detector and the models apart from what changes with every version", async () => {
  const worker = start(["casa-3d:extras:1", "casa-3d:heavy:1"], async () => new Response("new"), false);
  for (const file of ["detector/room.onnx", "assets/index.js", "thumbs/sofa.webp"]) await worker.visit(file);
  expect(worker.files).toEqual({
    "casa-3d:heavy:1": ["detector/room.onnx", "assets/index.js"],
    "casa-3d:extras:2": ["thumbs/sofa.webp"],
  });
  // What an earlier version kept with everything else, and a file that is no longer part of the page.
  await worker.open("casa-3d:extras:2").put({ url: SCOPE + "models/sofa-02.glb" });
  await worker.open("casa-3d:extras:2").put({ url: SCOPE + "assets/old.js" });
  await worker.run("activate");
  expect(worker.names()).toEqual(["casa-3d:heavy:1"]);
  expect(worker.files).toEqual({
    "casa-3d:heavy:1": ["detector/room.onnx", "assets/index.js", "models/sofa-02.glb"],
    "casa-3d:extras:2": ["thumbs/sofa.webp"],
  });
});
