import { parseArticles } from "../design/design";
import type { Article } from "../design/design";
import { get, pieceButton } from "./dom";

const STORAGE_KEY = "casa-3d:articulos";

/** Articles created by the person. They stay in this browser, apart from the rooms. */
export const createLibrary = (add: (article: Article) => void, notify: (text: string) => void) => {
  // Read every time: another tab may have changed it.
  const read = () => {
    try {
      return parseArticles(localStorage.getItem(STORAGE_KEY));
    } catch {
      // Some browsers block the storage in private windows.
      return [];
    }
  };
  const write = (articles: Article[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(articles));
      return true;
    } catch {
      return false;
    }
  };

  const remove = ({ name, item }: Article) => {
    if (!confirm(`¿Quitar «${name}» de Mis artículos? Seguirá en las habitaciones donde lo hayas puesto.`))
      return;
    if (!write(read().filter((other) => other.item.uid !== item.uid)))
      notify("No se pudo quitar el artículo de este navegador.");
    refresh();
  };

  const refresh = () => {
    const articles = read();
    get("articles").hidden = articles.length === 0;
    get("articles-list").replaceChildren(
      ...articles.map((article) => {
        const cell = document.createElement("div");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "quiet";
        button.textContent = "Quitar";
        button.setAttribute("aria-label", `Quitar ${article.name} de Mis artículos`);
        button.addEventListener("click", () => remove(article));
        cell.append(
          pieceButton(article.photo, article.name, () => add(article)),
          button,
        );
        return cell;
      }),
    );
  };

  const keep = (article: Article) => {
    if (!write([article, ...read()]))
      notify(
        "El artículo está en la habitación, pero no cabe en Mis artículos. Quita alguno para guardar más.",
      );
    refresh();
  };

  addEventListener("storage", refresh);
  refresh();
  return { keep };
};
