"use client";
import { useLayoutEffect, type RefObject } from "react";

// Match the visual viewport when a software keyboard covers the bottom of
// a modal. Maintain the input inside its own scroll area above the actions.
export function useStartKeyboard(formRef: RefObject<HTMLElement | null> | HTMLElement | null, inline = false) {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const dialog = formRef instanceof HTMLElement ? formRef : formRef?.current?.closest<HTMLElement>(".quick-dialog");
    if (!viewport || !dialog) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const keyboard = viewport.scale === 1 && window.innerHeight - viewport.height > 100;
        if (keyboard) {
          dialog.style.setProperty("--start-height", Math.floor(viewport.height * 0.96) + "px");
          dialog.style.setProperty("--start-center", (viewport.offsetTop + viewport.height / 2) + "px");
        } else {
          dialog.style.removeProperty("--start-height");
          dialog.style.removeProperty("--start-center");
        }
        const field = document.activeElement;
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ||
            field instanceof HTMLSelectElement) || !dialog.contains(field)) return;
        const box = field.getBoundingClientRect();
        const actions = dialog.querySelector(".start-next, .cg-next")?.getBoundingClientRect();
        const panel = field.closest(".start-fields, .cg-fields")?.getBoundingClientRect();
        const top = Math.max(viewport.offsetTop, panel?.top ?? 0);
        let bottom = Math.min(viewport.offsetTop + viewport.height, panel?.bottom ?? Infinity);
        if (actions && actions.left < box.right && actions.right > box.left) bottom = Math.min(bottom, actions.top);
        if (box.top < top || box.bottom > bottom) {
          // A sticky footer is invisible to the browser's native focus scroll.
          // Keep the field clear of both the keyboard and the action buttons.
          field.scrollIntoView({ block: "center", behavior: "instant" });
          const after = field.getBoundingClientRect();
          if (inline && (after.bottom > viewport.offsetTop + viewport.height || after.top < viewport.offsetTop))
            window.scrollBy({ top: after.top - viewport.offsetTop - 28, behavior: "instant" });
        }
      });
    };
    fit();
    dialog.addEventListener("focusin", fit);
    window.addEventListener("resize", fit);
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      cancelAnimationFrame(frame);
      dialog.removeEventListener("focusin", fit);
      window.removeEventListener("resize", fit);
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [inline, formRef]);
}
