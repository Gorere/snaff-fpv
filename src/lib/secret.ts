/**
 * Скрытая возможность: действие, начатое с зажатым ПРАВЫМ Alt, получает
 * гарантированный лучший исход. Событие клика сообщает только «какой-то Alt
 * зажат», поэтому сама клавиша отслеживается отдельно по её физическому коду.
 */
let held = false;
/** Тестовый триггер: зажатый ПРАВЫЙ Ctrl форсирует «спасение молотком» в апгрейдере. */
let ctrlHeld = false;

function editable(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

function onKey(event: KeyboardEvent) {
  if (event.code === "AltRight") {
    held = event.type === "keydown";
    // Одиночный Alt переводит фокус в меню браузера; в полях ввода AltGr не трогаем.
    if (!editable(event.target)) event.preventDefault();
  } else if (event.code === "ControlRight") {
    ctrlHeld = event.type === "keydown";
  }
}

function release() {
  held = false;
  ctrlHeld = false;
}

if (typeof window !== "undefined") {
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKey, true);
  // Отпускание клавиши вне страницы до нас не доходит.
  window.addEventListener("blur", release);
  document.addEventListener("visibilitychange", release);
}

type Modifiers = { altKey: boolean; ctrlKey: boolean; getModifierState(key: string): boolean };

/** Зажат ли правый Alt в момент этого клика. */
export function rightAltHeld(event: Modifiers) {
  // Если клик говорит, что ни один Alt не зажат, клавишу отпустили незаметно для страницы.
  if (held && !event.altKey && !event.getModifierState("AltGraph")) held = false;
  return held;
}

/** Зажат ли правый Ctrl в момент этого клика (тестовый триггер спасения молотком). */
export function rightCtrlHeld(event: Modifiers) {
  if (ctrlHeld && !event.ctrlKey) ctrlHeld = false;
  return ctrlHeld;
}
