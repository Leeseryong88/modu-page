import { useLayoutEffect, type RefObject } from "react";

// Never focus the linked input. The text caret and the IME belong to the
// canvas. Only scroll the inspector, and only when the selection changes.
export function useSidebarHighlight(
  panel: RefObject<HTMLElement | null>,
  part: string,
  field: string | undefined,
  compact: boolean,
) {
  useLayoutEffect(() => {
    if (!field) return;
    const body = panel.current?.querySelector<HTMLElement>(".sidebar-body");
    const input = body?.querySelector<HTMLElement>('.content-panel [data-field="' + CSS.escape(field) + '"]');
    if (!body || !input) return;
    for (let parent = input.parentElement; parent && parent !== body; parent = parent.parentElement)
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    const target = input.closest<HTMLElement>(".cp-field,.cp-photo,.cp-select,.cp-check") ?? input;
    target.dataset.linkedField = field;
    if (!compact && !target.contains(document.activeElement)) {
      const bounds = body.getBoundingClientRect();
      const heading = body.querySelector<HTMLElement>(".sidebar-heading");
      const top =
        heading && getComputedStyle(heading).position === "sticky"
          ? Math.max(heading.getBoundingClientRect().bottom, bounds.top)
          : bounds.top;
      const hit = target.getBoundingClientRect();
      if (hit.top < top + 12 || hit.bottom > bounds.bottom - 12) {
        const room = bounds.bottom - top;
        const offset = Math.max(12, (room - hit.height) / 2);
        body.scrollTop += hit.top - top - offset;
      }
    }
    return () => {
      delete target.dataset.linkedField;
    };
  }, [panel, part, field, compact]);
}
