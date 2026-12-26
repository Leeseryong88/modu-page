import { koreaDate, visitParts, type VisitPart, type VisitEvent } from "@/lib/visit-stats";

// Loaded on opted-in public sites only. Once per visible section type and
// once per telephone action per page. Nothing identifies an individual.
export function trackViews(root: HTMLElement, slug: string, proof: string) {
  if (
    navigator.doNotTrack === "1" ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
  )
    return;
  const key = "modu:visit:" + slug;
  const seen = new Set<VisitPart>();
  const batch = new Set<VisitPart>();
  let sent = false;
  let tap = false;
  let phone = false;
  let timer = 0;
  let active = false;
  function flush() {
    clearTimeout(timer);
    timer = 0;
    if (!active || (sent && !phone && !batch.size)) return;
    const today = koreaDate();
    let first = false;
    if (!sent) {
      try {
        first = localStorage.getItem(key) !== today;
        if (first) localStorage.setItem(key, today);
      } catch {
        first = false;
      }
    }
    const event: VisitEvent = { view: !sent, first, phone, parts: [...batch] };
    sent = true;
    phone = false;
    batch.clear();
    void fetch("/api/public/views/" + slug, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "origin",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...event, proof }),
    }).catch(() => {
      /* Optional metrics must never interrupt navigation. */
    });
  }
  function later() {
    if (!timer) timer = window.setTimeout(flush, sent ? 5000 : 1200);
  }
  function collect(el: Element) {
    const part = visitParts.find((p) => el.classList.contains("fo-section-" + p));
    if (!part || seen.has(part)) return;
    seen.add(part);
    batch.add(part);
    later();
  }
  const observer =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(
          (entries) => {
            if (document.visibilityState !== "visible") return;
            for (const entry of entries) if (entry.isIntersecting) collect(entry.target);
          },
          { rootMargin: "-10% 0px -10% 0px" },
        )
      : undefined;
  function visibility() {
    if (document.visibilityState !== "visible") {
      flush();
      return;
    }
    active = true;
    for (const section of root.querySelectorAll("[data-part]")) {
      if (observer) observer.observe(section);
      const r = section.getBoundingClientRect();
      if (r.height && r.top < innerHeight * 0.9 && r.bottom > innerHeight * 0.1) collect(section);
    }
    if (!sent) later();
  }
  function click(e: MouseEvent) {
    if (!tap && e.target instanceof Element && e.target.closest('a[href^="tel:"]')) {
      tap = phone = true;
      flush();
    }
  }
  // Legacy tabbed sites mount sections when a visitor changes tabs.
  const tabs = root.querySelector('.fo-page[data-tabs="true"]');
  const changes =
    tabs && typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          observer?.disconnect();
          visibility();
        })
      : undefined;
  if (tabs) changes?.observe(tabs, { childList: true, subtree: true });
  visibility();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", flush);
  root.addEventListener("click", click, true);
  return () => {
    clearTimeout(timer);
    changes?.disconnect();
    observer?.disconnect();
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", flush);
    root.removeEventListener("click", click, true);
  };
}
