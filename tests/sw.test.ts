import { expect, it } from "bun:test";
import { readFileSync } from "node:fs";

const SCOPE = "https://casa.test/casa-3d/";
type Listener = (event: Record<string, unknown>) => void;

/** Runs the service worker over a kept page and the given connection. */
const start = (cacheNames: string[], fetch: () => Promise<Response>) => {
  const listeners: Record<string, Listener> = {};
  const done: string[] = [];
  const cache = { addAll: async () => {}, keys: async () => [], put: async () => {} };
  const globals = {
    FILES: ["assets/index.js"],
    PAGE_VERSION: "2",
    EXTRAS_VERSION: "2",
    self: { registration: { scope: SCOPE } },
    addEventListener: (name: string, listener: Listener) => (listeners[name] = listener),
    skipWaiting: async () => done.push("skip"),
    clients: { matchAll: async () => [{ url: SCOPE, navigate: async () => done.push("reload") }] },
    caches: {
      open: async () => cache,
      keys: async () => cacheNames,
      delete: async (name: string) => (cacheNames = cacheNames.filter((other) => other !== name)),
      match: async () => new Response("kept"),
    },
    fetch,
  };
  new Function(...Object.keys(globals), readFileSync("src/sw.js", "utf8"))(...Object.values(globals));
  const run = async (name: string) => {
    let work: unknown;
    listeners[name]!({ waitUntil: (promise: unknown) => (work = promise) });
    await work;
  };
  const visit = async () => {
    let response: unknown;
    const request = { method: "GET", url: SCOPE, mode: "navigate" };
    listeners.fetch!({ request, respondWith: (promise: unknown) => (response = promise) });
    return ((await response) as Response).text();
  };
  return { done, run, visit };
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
