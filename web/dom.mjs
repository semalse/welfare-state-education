// Общие мелочи для страниц: элементы и сведения о показателе.
import { indicatorFacts } from "./logic.mjs";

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
  for (const [name, value] of rows) {
    const detail = element("dd");
    detail.append(value);
    list.append(element("dt", name), detail);
  }
  return list;
}
