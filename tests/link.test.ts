import { describe, expect, it } from "bun:test";
import { salon, studio } from "../src/data/salon";
import type { Photo } from "../src/design/design";
import { readLink, writeLink } from "../src/design/link";

const hashOf = (link: string) => link.slice(link.indexOf("#"));

describe("enlace para compartir", () => {
  it("lleva la habitación entera, sin fotos, y ocupa poco", async () => {
    const withPhoto = {
      ...studio,
      photo: {
        image: "data:image/png;base64,AAAA",
        camera: [0, 1, 2],
        ahead: [0, 0, -1],
        up: [0, 1, 0],
        fov: 60,
      } as Photo,
      items: studio.items.map((item) => ({ ...item, image: "data:image/png;base64,AAAA" })),
    };
    const link = await writeLink("https://example.com/casa-3d/", "Mi salón ñ", withPhoto);
    expect(link.length).toBeLessThan(2500);
    const read = await readLink(hashOf(link));
    expect(read!.name).toBe("Mi salón ñ");
    const withoutUid = (design: typeof studio) => design.items.map(({ uid: _uid, ...item }) => item);
    expect(read!.design.photo).toBeUndefined();
    expect(read!.design.room).toEqual(studio.room);
    expect(withoutUid(read!.design)).toEqual(withoutUid(studio));
  });

  it("rechaza un enlace cortado, cambiado o enorme", async () => {
    const hash = hashOf(await writeLink("", "Salón", salon));
    expect(await readLink(hash)).not.toBeNull();
    for (const bad of [
      hash.slice(0, 200),
      `${hash.slice(0, 50)}%${hash.slice(51)}`,
      `#sala=${"A".repeat(40_000)}`,
      "#sala=",
      "#sofa-02",
    ])
      expect(await readLink(bad)).toBeNull();
  });
});
