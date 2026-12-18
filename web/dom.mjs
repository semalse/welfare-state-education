// Общие мелочи для страниц: элементы и сведения о показателе.
import { foldName, indicatorFacts, NAME_LIMIT } from "./logic.mjs";

export function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

// Внешние ссылки открываются в новой вкладке.
export function externalLink(text, url) {
  const link = element("a", text);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

/** Определение, единица, источник, версия и лицензия. */
export function factList(item) {
  const facts = indicatorFacts(item);
  const list = element("dl", "", "facts");
  const rows = [
    ["Definition", facts.definition],
    ["Unit", facts.unit],
    ["Source", facts.url ? externalLink(facts.source, facts.url) : facts.source],
    ["Version", facts.version],
    ["License", facts.license],
    ["Downloaded", item.downloaded || "not stated"],
  ];
  // Редкие наблюдения (PISA, опросы): частота наблюдений сказана прямо в карточке.
  if (item.observation_frequency) rows.push(["Observations", item.observation_frequency]);
  for (const [name, value] of rows) {
    const detail = element("dd");
    detail.append(value);
    list.append(element("dt", name), detail);
  }
  return list;
}

/**
 * Название, которое можно свернуть: длинное показывается до NAME_LIMIT знаков с «…» и стрелкой «▾»; по нажатию в этом же месте
 * раскрывается полное название, повторное нажатие сворачивает. Полное название есть во всплывающей подсказке и для экранного диктора.
 * url — название-ссылка (Sources). Короткое название значка не имеет.
 */
export function foldedName(text, url = null, limit = NAME_LIMIT) {
  const { full, short, folded } = foldName(text, limit);
  const root = element("span", "", "name-fold");
  const make = (content) => {
    if (!url) return element("span", content);
    const link = externalLink(content, url);
    return link;
  };
  if (!folded) {
    root.append(make(full));
    return root;
  }
  root.title = full;
  let open = false;
  const visible = make(`${short}…`);
  const readable = element("span", full, "sr-only");
  const button = element("button", "▾", "fold-button");
  button.type = "button";
  const paint = () => {
    visible.textContent = open ? full : `${short}…`;
    visible.toggleAttribute("aria-hidden", false);
    readable.hidden = open;
    if (!open) visible.setAttribute("aria-hidden", "true");
    button.textContent = open ? "▴" : "▾";
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", `${open ? "Collapse" : "Show the full name"}: ${full}`);
    button.title = full;
  };
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    open = !open;
    paint();
  });
  paint();
  root.append(visible, readable, " ", button);
  return root;
}
