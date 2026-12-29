"use client";

import { useLayoutEffect, useRef, useState, type FocusEvent, type UIEvent } from "react";
import type { GuideStep } from "@/lib/industry-guides";

// Following the buttons and scrolling through the questions share one form.
// A focus change updates the preview, but must not pull the user back up the page.
export function useGuideSteps(initial: GuideStep, dialog: HTMLElement | null, picking: boolean) {
  const [step, setStep] = useState(initial);
  const [field, setField] = useState("");
  const target = useRef<string | null>("");
  const scroller = useRef<HTMLDivElement>(null);
  function jump(to: GuideStep, name = "") {
    target.current = name;
    setField(name);
    setStep(to);
    if (to === step && !picking && scroller.current) {
      reveal(scroller.current, to, name);
      target.current = null;
    }
  }
  useLayoutEffect(() => {
    if (!dialog) return;
    if (picking) {
      target.current = "";
      dialog.querySelector<HTMLElement>(".cg-picker h2")?.focus({ preventScroll: true });
      return;
    }
    if (!scroller.current || target.current === null) return;
    const focus = target.current;
    target.current = null;
    reveal(scroller.current, step, focus);
  }, [step, picking, dialog]);

  function onFocus(event: FocusEvent<HTMLDivElement>) {
    const element = event.target;
    const to = questionFor(element);
    if (!to) return;
    setStep(to);
    if (element.matches("input, textarea, select")) setField(element.getAttribute("name") ?? "");
    else if (to !== step) setField("");
  }

  function onScroll(event: UIEvent<HTMLDivElement>) {
    const panel = event.currentTarget;
    if (target.current !== null || panel.scrollHeight <= panel.clientHeight) return;
    const rect = panel.getBoundingClientRect();
    const focused = document.activeElement;
    if (focused && panel.contains(focused) && focused.matches("input,textarea,select")) {
      const box = focused.getBoundingClientRect();
      if (box.top < rect.bottom && box.bottom > rect.top) {
        // WebKit can scroll twice on resize, once before and once after
        // exposing the focused field above the keyboard. Restore its step.
        const editing = questionFor(focused);
        if (editing && editing !== step) {
          setStep(editing);
          setField(focused.getAttribute("name") ?? "");
        }
        return;
      }
    }
    const chapters = panel.querySelectorAll<HTMLElement>("[data-question]");
    const edge = rect.top + panel.clientHeight * 0.38;
    const last = panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2;
    const visible = last ? chapters[chapters.length - 1] :
      Array.from(chapters).reverse().find(section => section.getBoundingClientRect().top <= edge);
    const to = visible && questionFor(visible);
    if (to && to !== step) {
      setField("");
      setStep(to);
    }
  }
  return { step, field, jump, scroller, onFocus, onScroll };
}

function questionFor(node: Element) {
  return node.closest<HTMLElement>("[data-question]")?.dataset.question as GuideStep | undefined;
}

function reveal(panel: HTMLElement, step: GuideStep, name: string) {
  const section = panel.querySelector<HTMLElement>('[data-question="' + step + '"]');
  if (!section) return;
  panel.scrollTop += section.getBoundingClientRect().top - panel.getBoundingClientRect().top;
  const input = name && section.querySelector<HTMLElement>('[name="' + CSS.escape(name) + '"]');
  if (input) {
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: "center", behavior: "instant" });
  } else section.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
}
