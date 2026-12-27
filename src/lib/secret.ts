/**
 * Скрытая возможность: действие, начатое с зажатым ПРАВЫМ Alt, получает
 * гарантированный лучший исход. Событие клика сообщает только «какой-то Alt
 * зажат», поэтому сама клавиша отслеживается отдельно по её физическому коду.
 */
let held = false;

function editable(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

function onKey(event: KeyboardEvent) {
  if (event.code !== "AltRight") return;
  held = event.type === "keydown";
  // Одиночный Alt переводит фокус в меню браузера; в полях ввода AltGr не трогаем.
  if (!editable(event.target)) event.preventDefault();
}

function release() {
  held = false;
}

if (typeof window !== "undefined") {
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKey, true);
  // Отпускание клавиши вне страницы до нас не доходит.
  window.addEventListener("blur", release);
  document.addEventListener("visibilitychange", release);
}

type Modifiers = { altKey: boolean; getModifierState(key: string): boolean };

/** Зажат ли правый Alt в момент этого клика. */
export function rightAltHeld(event: Modifiers) {
  // Если клик говорит, что ни один Alt не зажат, клавишу отпустили незаметно для страницы.
  if (held && !event.altKey && !event.getModifierState("AltGraph")) held = false;
  return held;
}
