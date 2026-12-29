import type { Article } from "../design/design";
import { get, pieceButton } from "./dom";
import { readArticles, writeArticles } from "./storage";

/** Articles created by the person. They stay in this browser, apart from the rooms. */
export const createLibrary = (add: (article: Article) => void, notify: (text: string) => void) => {
  /** Tells the other tabs that the list has changed. */
  const channel = new BroadcastChannel("casa-3d:articulos");
  // Read every time: another tab may have changed it. Some browsers block the storage in private windows.
  const read = () => readArticles().catch((): Article[] => []);
  const write = async (articles: Article[]) => {
    try {
      await writeArticles(articles);
      channel.postMessage(null);
      return true;
    } catch {
      return false;
    }
  };

  const remove = async ({ name, item }: Article) => {
    if (!confirm(`¿Quitar «${name}» de Mis artículos? Seguirá en las habitaciones donde lo hayas puesto.`))
      return;
    if (!(await write((await read()).filter((other) => other.item.uid !== item.uid))))
      notify("No se pudo quitar el artículo de este navegador.");
    await refresh();
  };

  const refresh = async () => {
    const articles = await read();
    get("articles").hidden = articles.length === 0;
    get("articles-list").replaceChildren(
      ...articles.map((article) => {
        const cell = document.createElement("div");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "quiet";
        button.textContent = "Quitar";
        button.setAttribute("aria-label", `Quitar ${article.name} de Mis artículos`);
        button.addEventListener("click", () => void remove(article));
        cell.append(
          pieceButton(article.photo, article.name, () => add(article)),
          button,
        );
        return cell;
      }),
    );
  };

  const keep = async (...articles: Article[]) => {
    const known = await read();
    const added = articles.filter(({ item }) => !known.some((other) => other.item.uid === item.uid));
    if (added.length && !(await write([...added, ...known])))
      notify(
        "El artículo está en la habitación, pero no cabe en Mis artículos. Quita alguno para guardar más.",
      );
    await refresh();
  };

  channel.addEventListener("message", () => void refresh());
  void refresh();
  return { keep };
};
