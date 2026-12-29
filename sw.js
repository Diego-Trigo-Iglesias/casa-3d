const FILES = ["assets/index-mEZCZI1l.js","assets/ar-DD3yIBOi.js","assets/share-Cm_-dYoY.js","assets/detector.worker-DZ5J8KAs.js","assets/index-C3BC4EGR.css","assets/ort-wasm-simd-threaded-qh98TCA_.wasm"];
const PAGE_VERSION = "52aaf5112e46";
const EXTRAS_VERSION = "d015f4148a95";
/* global FILES, PAGE_VERSION, EXTRAS_VERSION */
/**
 * Keeps the page to work without connection. The build writes above the files and their versions.
 * What the page needs to start is kept from the first visit, and the rest (detector, models and
 * textures) the first time it is used.
 */
const PAGE = `casa-3d:${PAGE_VERSION}`;
const EXTRAS = `casa-3d:extras:${EXTRAS_VERSION}`;
const { scope } = self.registration;
const known = new Set([scope, ...FILES.map((file) => new URL(file, scope).href)]);

addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(PAGE).then((cache) => cache.addAll(["./", ...FILES.filter((file) => !/\.wasm$/.test(file))])),
  );
});

addEventListener("activate", (event) => {
  const clean = async () => {
    for (const name of await caches.keys()) if (![PAGE, EXTRAS].includes(name)) await caches.delete(name);
    // Files with a version in their name that are no longer part of the page.
    const extras = await caches.open(EXTRAS);
    for (const { url } of await extras.keys())
      if (url.includes("/assets/") && !known.has(url)) await extras.delete(url);
  };
  event.waitUntil(clean());
});

/** With these headers the browser lets the detector use several threads. */
const isolate = (response) => {
  if (!response.ok || response.type === "opaque") return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(response.body, { status: response.status, headers });
};

const answer = async (request) => {
  const isPage = request.mode === "navigate";
  const kept = await caches.match(isPage ? scope : request, { ignoreSearch: isPage });
  if (kept) return isolate(kept);
  const response = await fetch(request);
  if (response.status === 200) await (await caches.open(EXTRAS)).put(request, response.clone());
  return isolate(response);
};

addEventListener("fetch", (event) => {
  const { request } = event;
  const isPage = request.mode === "navigate";
  const isOwn = request.url.startsWith(scope);
  // Other documents of the site, such as the licences, are opened as they are.
  if (
    request.method !== "GET" ||
    !isOwn ||
    (isPage && new URL(request.url).pathname !== new URL(scope).pathname)
  )
    return;
  event.respondWith(answer(request));
});
