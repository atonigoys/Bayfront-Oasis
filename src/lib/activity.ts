/** A page nobody has touched for this long stops asking for updates. */
export const IDLE_AFTER_MS = 5 * 60_000;

const SIGNS_OF_USE = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

/**
 * Reports whether someone is using this page: true while it is visible and was
 * touched recently, false once it is hidden or left alone. Neon's database
 * sleeps when nothing asks it for data, and the Free plan counts the hours it
 * is awake, so a page left open on a counter must not keep asking.
 */
export function watchActivity(report: (active: boolean) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  function update() {
    clearTimeout(timer);
    const visible = document.visibilityState !== "hidden";
    report(visible);
    if (visible) timer = setTimeout(() => report(false), IDLE_AFTER_MS);
  }

  for (const name of SIGNS_OF_USE) window.addEventListener(name, update, { passive: true, capture: true });
  document.addEventListener("visibilitychange", update);
  update();

  return () => {
    clearTimeout(timer);
    for (const name of SIGNS_OF_USE) window.removeEventListener(name, update, { capture: true });
    document.removeEventListener("visibilitychange", update);
  };
}
