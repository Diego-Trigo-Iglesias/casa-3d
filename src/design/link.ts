import { NAME_LIMIT, openDesign } from "./backup";
import type { Backup } from "./backup";
import { isRecord } from "./design";
import type { Design } from "./design";

const MARK = "#sala=";
/** Characters. Far more than a full room needs, and little enough to unpack at once. */
const LIMIT = 30_000;

const through = async (data: Blob, step: CompressionStream | DecompressionStream) =>
  new Response(data.stream().pipeThrough(step)).blob();

/**
 * The whole room fits in the address, after the "#", which browsers do not send to any server.
 * The photos of pictures and rugs would not fit.
 */
export const writeLink = async (page: string, name: string, { items, photo: _photo, ...design }: Design) => {
  const light = items.map(({ uid: _uid, image: _image, ...item }) => item);
  const packed = await through(
    new Blob([JSON.stringify({ name, design: { ...design, items: light } })]),
    new CompressionStream("deflate-raw"),
  );
  const bytes = new Uint8Array(await packed.arrayBuffer());
  const text = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  return page + MARK + text.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
};

export const isLink = (hash: string) => hash.startsWith(MARK);

/** Null when the link is cut or someone has changed it. */
export const readLink = async (hash: string): Promise<Backup["rooms"][number] | null> => {
  if (!isLink(hash) || hash.length > LIMIT) return null;
  try {
    const text = atob(hash.slice(MARK.length).replaceAll("-", "+").replaceAll("_", "/"));
    const packed = new Blob([Uint8Array.from(text, (char) => char.charCodeAt(0))]);
    const value: unknown = JSON.parse(
      await (await through(packed, new DecompressionStream("deflate-raw"))).text(),
    );
    if (!isRecord(value) || !isRecord(value.design) || !Array.isArray(value.design.items)) return null;
    const items = value.design.items.map((item: object) => ({ ...item, uid: crypto.randomUUID() }));
    const design = openDesign({ ...value.design, items });
    return design && { name: String(value.name).slice(0, NAME_LIMIT), design };
  } catch {
    return null;
  }
};
