const FILES = ["assets/index-Bj04FrYg.js","assets/ar-DspLbN-D.js","assets/share-CuWO1ICN.js","assets/detector.worker-DZ5J8KAs.js","assets/index-C5Rk5qBg.css","assets/ort-wasm-simd-threaded-qh98TCA_.wasm"];
const PAGE_VERSION = "706da9e7dee2";
const EXTRAS_VERSION = "fda5a40f119e";
const HEAVY_VERSION = "cb661a122335";
/* global FILES, PAGE_VERSION, EXTRAS_VERSION, HEAVY_VERSION */
/**
 * Keeps the page to work without connection. The build writes above the files and their versions.
 * What the page needs to start is kept from the first visit, and the rest (detector, models and
 * textures) the first time it is used. With connection the page is always the published one.
 */
const PAGE = `casa-3d:page:${PAGE_VERSION}`;
const EXTRAS = `casa-3d:extras:${EXTRAS_VERSION}`;
const HEAVY = `casa-3d:heavy:${HEAVY_VERSION}`;
const { scope } = self.registration;
/**
 * The detector, the models and the files with a version in their name are 50 MB. They are kept apart, so
 * that a new thumbnail does not make anyone download them again.
 */
const cacheFor = (url) => (/^(assets|detector|models)\//.test(url.slice(scope.length)) ? HEAVY : EXTRAS);
const known = new Set([scope, ...FILES.map((file) => new URL(file, scope).href)]);

/**
 * The first versions answered with the page they had kept, and stayed while any tab was open: whoever had
 * one never saw what was published later. They are the only ones replaced at once.
 */
const hasStuckVersion = async () => (await caches.keys()).some((name) => /^casa-3d:[0-9a-f]{12}$/.test(name));

addEventListener("install", (event) => {
  const keep = async () => {
    const files = FILES.filter((file) => !/\.wasm$/.test(file));
    // The copy of the browser may be from before publishing.
    await (await caches.open(PAGE)).addAll([new Request(scope, { cache: "reload" }), ...files]);
    if (await hasStuckVersion()) await skipWaiting();
  };
  event.waitUntil(keep());
});

addEventListener("activate", (event) => {
  const clean = async () => {
    const isStuck = await hasStuckVersion();
    for (const name of await caches.keys())
      if (![PAGE, EXTRAS, HEAVY].includes(name)) await caches.delete(name);
    const [extras, heavy] = [await caches.open(EXTRAS), await caches.open(HEAVY)];
    // Earlier versions kept everything together: what is heavy moves, so that it is not downloaded again.
    for (const request of await extras.keys()) {
      if (cacheFor(request.url) !== HEAVY) continue;
      // Without space for a second copy it stays where it was, and is still found there.
      const moved = await heavy.put(request, await extras.match(request)).then(
        () => true,
        () => false,
      );
      if (moved) await extras.delete(request);
    }
    // Files with a version in their name that are no longer part of the page.
    for (const { url } of await heavy.keys())
      if (url.includes("/assets/") && !known.has(url)) await heavy.delete(url);
    // Not awaited: the new page waits for this to end.
    if (isStuck)
      for (const tab of await clients.matchAll({ type: "window" })) tab.navigate(tab.url).catch(() => {});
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

/** The published page, or nothing without connection or when it takes too long. */
const fetchPage = async () => {
  const response = await fetch(scope, { cache: "no-cache", signal: AbortSignal.timeout(4000) }).catch(
    () => null,
  );
  return response?.ok ? response : null;
};

const answer = async (request) => {
  const isPage = request.mode === "navigate";
  const page = isPage && (await fetchPage());
  if (page) return isolate(page);
  const kept = await caches.match(isPage ? scope : request);
  if (kept) return isolate(kept);
  const response = await fetch(request);
  if (response.status === 200)
    await (await caches.open(cacheFor(request.url))).put(request, response.clone());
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
