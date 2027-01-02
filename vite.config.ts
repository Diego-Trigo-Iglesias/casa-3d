import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const digest = (parts: (string | Uint8Array)[]) => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return hash.digest("hex").slice(0, 12);
};
/** Changes with any file of `public`, whose names have no version. `only` leaves the rest out. */
const digestPublic = (only = /./) =>
  digest(
    readdirSync("public", { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map(({ parentPath, name }) => join(parentPath, name))
      .filter((file) => only.test(file))
      .sort()
      .flatMap((file) => [file, readFileSync(file)]),
  );

/** Writes the service worker with the files of this build. */
const offline = (): Plugin => ({
  name: "offline",
  apply: "build",
  enforce: "post",
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((file) => file !== "index.html");
    const page = bundle["index.html"];
    const values = {
      FILES: files,
      PAGE_VERSION: digest([files.join(), page?.type === "asset" ? page.source : ""]),
      EXTRAS_VERSION: digestPublic(),
      HEAVY_VERSION: digestPublic(/^public[\\/](detector|models)[\\/]/),
    };
    const constants = Object.entries(values).map(
      ([name, value]) => `const ${name} = ${JSON.stringify(value)};\n`,
    );
    const source = constants.join("") + readFileSync("src/sw.js", "utf8");
    this.emitFile({ type: "asset", fileName: "sw.js", source });
  },
});

export default defineConfig({
  base: "/casa-3d/",
  plugins: [offline()],
  build: { target: "es2023", chunkSizeWarningLimit: 900 },
});
