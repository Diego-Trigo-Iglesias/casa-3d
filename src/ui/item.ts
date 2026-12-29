import { customObjects, kindOf } from "../data/objects";
import { createItem } from "../design/design";
import type { Article } from "../design/design";
import { dress } from "../photo/dress";
import { balance, crop, findSubject, openImage } from "../photo/image";
import type { Subject } from "../photo/image";
import { guessPieces, suggestSize } from "../photo/suggest";
import type { Scene } from "../photo/segments";
import type { Detection, Suggestion } from "../photo/suggest";
import { field, fillPieces, get, pieceButton, thumb } from "./dom";
import { readSize, showSize } from "./measures";
import { createSearch } from "./search";

const PHOTO_LIMIT = 1024;
const THUMB_LIMIT = 144;

/** Assistant that goes from the photo of an article to a piece. `done` receives it. */
export const createItemAssistant = (done: (article: Article) => void) => {
  const dialog = get<HTMLDialogElement>("item");
  const form = get<HTMLFormElement>("item-form");
  const kind = field<HTMLSelectElement>(form, "id");
  const search = createSearch(get("item-status"), get("item-progress"));

  let photo: HTMLCanvasElement | null = null;
  let subject: Subject | null = null;
  let guesses: Suggestion[] = [];

  const chosen = () => customObjects.find(({ id }) => id === kind.value);
  /** Part of the photo with the article: among several things, the one that was chosen. */
  const boxOf = (id: string): Detection["box"] =>
    subject?.box ??
    guesses.find((guess) => kindOf(guess.id) === kindOf(id))?.box ?? {
      xmin: 0,
      ymin: 0,
      xmax: photo!.width,
      ymax: photo!.height,
    };
  const refresh = () => {
    const piece = chosen();
    get("item-measures").hidden = !piece;
    if (piece) showSize(form, piece, suggestSize(piece.id, boxOf(piece.id)));
    listShapes();
  };
  /** Other shapes of the same furniture, to choose the one that looks most like the photo. */
  const listShapes = () => {
    const shapes = customObjects.filter(({ id }) => kindOf(id) === kindOf(kind.value));
    get("item-shapes").hidden = shapes.length < 2;
    get("item-shapes-list").replaceChildren(
      ...shapes.map(({ id, name }) => {
        const button = pieceButton(thumb(id), name, () => {
          kind.value = id;
          refresh();
          get("item-shapes-list").querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
        });
        button.setAttribute("aria-pressed", String(id === kind.value));
        return button;
      }),
    );
  };

  const receive = (scene: Scene | null) => {
    guesses = guessPieces(scene?.detections ?? []);
    const [guess] = guesses;
    // What the person has already chosen is not touched.
    if (kind.value) return "";
    if (!guess) return "No he reconocido el artículo. Elige tú qué es.";
    kind.value = guess.id;
    refresh();
    return `Parece: ${chosen()!.name.toLowerCase()}. Cámbialo si no lo es.`;
  };

  /** Throws when the file is not an image that the browser can open. */
  const open = async (file: File) => {
    const image = await openImage(file, PHOTO_LIMIT);
    const { width, height } = image;
    photo = image;
    subject = findSubject(image.getContext("2d")!.getImageData(0, 0, width, height));
    guesses = [];
    get<HTMLImageElement>("item-photo").src = image.toDataURL("image/jpeg", 0.85);
    form.reset();
    refresh();
    dialog.showModal();
    search.start(image, receive);
  };

  const create = () => {
    const piece = chosen();
    if (!photo || !piece) return;
    const box = boxOf(piece.id);
    const has = subject?.has ?? guesses.find(({ id }) => kindOf(id) === kindOf(piece.id))?.has;
    const pixels = balance(photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height));
    const { colors, image } = dress({ id: piece.id, box, has }, photo, pixels);
    const size = readSize(form, piece, piece.size);
    const picture = piece.id === "rug" ? crop(photo, box) : image;
    const article: Article = {
      name: field(form, "name").value.trim() || piece.name,
      photo: crop(photo, box, THUMB_LIMIT),
      item: createItem(piece.id, [0, 0, 0], {
        size,
        ...(colors && { colors }),
        ...(picture && { image: picture }),
      }),
    };
    dialog.close();
    done(article);
  };

  kind.append(new Option("Elige…", ""));
  fillPieces(kind);
  kind.addEventListener("change", refresh);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    create();
  });
  get("item-cancel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    // The notice can arrive late, with the next photo already open.
    if (dialog.open) return;
    search.stop();
    photo = null;
  });

  return open;
};
