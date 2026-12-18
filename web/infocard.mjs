// Карточка со сведениями о показателе. Кнопка ⓘ открывает её по наведению, по нажатию и по фокусу
// (телефон и клавиатура); закрывают Esc, щелчок вне карточки и уход фокуса. Карточка одна на страницу.
import { element, factList } from "./dom.mjs";
import { sourceAnchor } from "./logic.mjs";

const HIDE_DELAY = 250; // мс: чтобы курсор успел перейти с кнопки на карточку

let card = null;
let owner = null; // кнопка, для которой карточка открыта
let pinned = false; // открыта нажатием: наведение её не закрывает
let timer = 0;
let skipFocus = false; // возврат фокуса на кнопку после Esc не должен снова открывать карточку

function place() {
  if (!card || !owner) return;
  const box = owner.getBoundingClientRect();
  const width = Math.min(360, window.innerWidth - 16);
  card.style.width = `${width}px`;
  card.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - width - 8))}px`;
  const height = card.offsetHeight;
  const below = box.bottom + 6;
  // Не помещается снизу, а сверху место есть — над кнопкой.
  card.style.top = `${below + height > window.innerHeight && box.top - 6 - height > 0 ? box.top - 6 - height : below}px`;
}

function later() {
  clearTimeout(timer);
  timer = setTimeout(() => close(false), HIDE_DELAY);
}

function ensureCard() {
  if (card) return card;
  card = element("div", "", "info-card");
  card.id = "info-card";
  card.setAttribute("role", "dialog");
  card.hidden = true;
  card.addEventListener("mouseenter", () => clearTimeout(timer));
  card.addEventListener("mouseleave", () => {
    if (!pinned) later();
  });
  card.addEventListener("focusout", leaving);
  document.body.append(card);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && owner) close(true);
  });
  document.addEventListener("click", (event) => {
    if (owner && !card.contains(event.target) && !owner.contains(event.target)) close(false);
  });
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, true);
  return card;
}

// Фокус ушёл и с кнопки, и с карточки — закрываем.
function leaving(event) {
  const next = event.relatedTarget;
  if (!owner || (next && (card.contains(next) || owner.contains(next)))) return;
  close(false);
}

function open(button, item, pin) {
  ensureCard();
  clearTimeout(timer);
  if (owner && owner !== button) owner.setAttribute("aria-expanded", "false");
  owner = button;
  pinned = pin;
  const items = Array.isArray(item) ? item : [item];
  card.replaceChildren(...items.flatMap((item) => {
    const details = element("a", "Details");
    details.href = `sources.html#${sourceAnchor(item.code)}`;
    const footer = element("p", "", "info-more");
    footer.append(details);
    return [element("p", item.name, "info-title"), factList(item), footer];
  }));
  card.setAttribute("aria-label", `About the indicator${items.length > 1 ? "s" : ""}: ${items.map((item) => item.name).join("; ")}`);
  // Сразу после кнопки: Tab с кнопки приводит к ссылке «Details».
  button.after(card);
  card.hidden = false;
  button.setAttribute("aria-expanded", "true");
  place();
}

/** Закрыть карточку. focus: вернуть фокус на кнопку (Esc). */
export function closeInfo(focus = false) {
  close(focus);
}

function close(focus) {
  if (!card || !owner) return;
  const button = owner;
  clearTimeout(timer);
  owner = null;
  pinned = false;
  card.hidden = true;
  button.setAttribute("aria-expanded", "false");
  const attached = button.isConnected;
  document.body.append(card);
  if (focus && attached) {
    skipFocus = true;
    button.focus();
    skipFocus = false;
  }
}

/** Кнопка ⓘ для показателя item (метаданные из indicators.json). */
export function infoButton(item) {
  ensureCard();
  const button = element("button", "ⓘ", "info-button");
  button.type = "button";
  button.setAttribute("aria-label", Array.isArray(item) ? `About the indicators: ${item.map((one) => one.name).join("; ")}` : `About the indicator: ${item.name}`);
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "info-card");
  button.addEventListener("mouseenter", () => {
    if (!pinned) open(button, item, false);
  });
  button.addEventListener("mouseleave", () => {
    if (!pinned) later();
  });
  button.addEventListener("focus", () => {
    if (!pinned && !skipFocus) open(button, item, false);
  });
  button.addEventListener("focusout", leaving);
  button.addEventListener("click", () => {
    // Нажатие закрепляет карточку, открытую наведением; повторное нажатие закрывает.
    if (owner === button && pinned) close(false);
    else open(button, item, true);
  });
  return button;
}
