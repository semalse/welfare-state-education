// Страницы Home и Sources: всё о показателях берётся из data/indicators.json.
import { element, externalLink, foldedName } from "./dom.mjs";
import { groupIndicators, groupSources, sourceAnchor } from "./logic.mjs";

function showBlocks(indicators) {
  const blocks = [...groupIndicators(indicators, "")];
  document.getElementById("blocks").replaceChildren(
    ...blocks.map(([block, items]) => element("li", `${block}: ${items.length}`)),
  );
}

function showSources(indicators) {
  document.getElementById("sources").replaceChildren(...groupSources(indicators).map((group) => {
    const row = element("tr");
    const cell = (content) => {
      const node = element("td");
      node.append(content);
      row.append(node);
    };
    cell(group.source);
    // Длинные описания (у Всемирного банка — на много экранов) свёрнуты, но целиком остаются на странице.
    const organizations = group.organizations.join("; ");
    if (organizations.length <= 160) cell(organizations);
    else {
      const more = element("details");
      more.append(element("summary", `${organizations.slice(0, 80)}…`), organizations);
      cell(more);
    }
    cell(group.version);
    cell(group.license);
    // Одна ссылка на источник — в своей колонке; несколько — на названиях показателей.
    const single = group.urls.length === 1;
    cell(single ? externalLink("Open", group.urls[0]) : group.urls.length ? "see each indicator" : "not stated");
    const list = element("ul");
    list.append(...group.indicators.map((item) => {
      const line = element("li");
      line.id = sourceAnchor(item.code);
      line.append(foldedName(item.name, !single && item.url ? item.url : null));
      if (item.subblock) line.append(element("span", ` [${item.block}: ${item.subblock}]`, "note"));
      if (item.frequency) line.append(element("span", ` (${item.frequency})`, "note"));
      return line;
    }));
    cell(list);
    return row;
  }));
}

async function start() {
  const response = await fetch("data/indicators.json");
  if (!response.ok) throw new Error(`data/indicators.json: ${response.status}`);
  const indicators = await response.json();
  if (document.getElementById("blocks")) showBlocks(indicators);
  if (document.getElementById("sources")) {
    showSources(indicators);
    showTarget();
  }
}

// Таблица строится после загрузки страницы, поэтому к якорю из адреса (sources.html#ind-КОД) переходим сами.
function showTarget() {
  const id = decodeURIComponent(location.hash.slice(1));
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  target.classList.add("target");
  target.scrollIntoView({ block: "center" });
}

start().catch((error) => {
  document.getElementById("load-error").textContent = `Could not load data (${error.message}).`;
});
