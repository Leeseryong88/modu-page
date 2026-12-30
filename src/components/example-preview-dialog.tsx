"use client";
import { GuideButton, type GuideProps } from "./guide-button";
import { useLayoutEffect, useRef, useState, type MouseEvent, type RefObject, type ReactNode } from "react";
import { Maximize2, Minimize2, Monitor, Smartphone, Tablet } from "lucide-react";
import type { BusinessExample } from "@/lib/examples";
import { BusinessTemplate } from "./business-template";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./site-examples.css";
import "./example-viewer.css";

export type ExampleItem = { section: "projects" | "services" | "schedule"; id: string };

// Reuse the same choice button that a visitor would press. This keeps the
// initial selection, image, copy and inquiry in sync without publishing
// landing-page state or shipping extra code in the visitor bundle.
function locateItem(body: HTMLElement, site: BusinessExample, item: ExampleItem) {
  const section = body.querySelector<HTMLElement>('[data-part="' + item.section + '"]');
  if (!section) return null;
  const index = site.content[item.section]?.findIndex((row) => row.id === item.id) ?? -1;
  if (index === -1) return section;
  if (item.section === "projects") {
    const choice = section.querySelectorAll<HTMLButtonElement>(".fo-choices button[aria-pressed]")[index];
    if (choice) {
      if (choice.getAttribute("aria-pressed") === "false") choice.click();
      return choice;
    }
    return (
      Array.from(section.querySelectorAll<HTMLElement>(".fo-frame")).find(
        (node) => node.dataset.picture === "project:" + item.id,
      ) ?? section
    );
  }
  const path = item.section === "schedule" ? "schedule." + item.id : "services." + index + ".title";
  return (
    Array.from(section.querySelectorAll<HTMLElement>("article[data-path]")).find(
      (node) => node.dataset.path === path,
    ) ?? section
  );
}

export function ExamplePreviewDialog({
  example,
  initialItem,
  previewSeats,
  onClose,
  opener,
  footer,
  startProps,
  personal = false,
  ownerId,
  busy = false,
}: {
  example: BusinessExample | null;
  initialItem?: ExampleItem;
  previewSeats?: Readonly<Record<string, number>>;
  onClose: () => void;
  opener: RefObject<HTMLElement | null>;
  footer?: ReactNode;
  startProps?: Pick<GuideProps, "onPrepared" | "createDraft">;
  personal?: boolean;
  ownerId?: string;
  busy?: boolean;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const [device, setDevice] = useState(0);
  const [full, setFull] = useState(false);
  const previousPart = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!body || !example || !initialItem) return;
    const target = locateItem(body, example, initialItem);
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      if (!target.isConnected) return;
      if (target.tagName === "ARTICLE") target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [body, example, initialItem]);
  useLayoutEffect(() => {
    if (!body || !example) return;
    const resize = () => {
      body.style.setProperty("--example-width", device ? device + "px" : "100%");
      body.style.setProperty("--example-zoom", String(device ? Math.min(1, body.clientWidth / device) : 1));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(body);
    resize();
    const part = previousPart.current;
    if (part)
      body
        .querySelector<HTMLElement>('[data-part="' + part + '"]')
        ?.scrollIntoView({ block: "start", behavior: "instant" });
    previousPart.current = undefined;
    return () => observer.disconnect();
  }, [body, example, device, full]);
  function switchScreen(width: number, expand: boolean) {
    if (!body) return;
    const top = body.getBoundingClientRect().top + body.clientHeight * 0.28;
    previousPart.current = Array.from(body.querySelectorAll<HTMLElement>("[data-part]")).find(
      (node) => node.getBoundingClientRect().bottom > top,
    )?.dataset.part;
    setDevice(width);
    setFull(expand);
  }
  function navigateWithinExample(event: MouseEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link =
      event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    const id = link?.getAttribute("href")?.slice(1);
    const target = id ? document.getElementById(id) : null;
    const container = event.currentTarget;
    if (!target || !container.contains(target)) return;
    event.preventDefault();
    container.scrollTo({
      top:
        container.scrollTop + target.getBoundingClientRect().top - container.getBoundingClientRect().top - 16,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  return (
    <Dialog
      open={example !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className="site-example-dialog"
        data-full={full}
        aria-busy={busy}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (
            !initialItem ||
            !event.target ||
            !(event.target as HTMLElement).contains(document.activeElement)
          )
            titleRef.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          setFull(false);
          setDevice(0);
          opener.current?.focus({ preventScroll: true });
        }}
      >
        <div className="site-example-dialog-heading">
          <DialogTitle ref={titleRef} tabIndex={-1}>
            <span>{ownerId ? "기존 초안" : personal ? "내 디자인" : example?.category + " 예시"}</span>
            {example?.content.name}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {personal
              ? "닫으면 같은 내용으로 다른 디자인도 볼 수 있어요."
              : "사진과 메뉴를 눌러보세요. 닫으면 보던 예시와 위치로 돌아가요."}
          </DialogDescription>
          <div className="example-devices" role="group" aria-label="미리보기 화면 크기">
            {(
              [
                [1280, "PC", Monitor],
                [768, "태블릿", Tablet],
                [390, "모바일", Smartphone],
              ] as const
            ).map(([w, label, Icon]) => (
              <button
                key={w}
                type="button"
                aria-label={label + " 화면"}
                title={label + " 화면"}
                aria-pressed={device === w}
                onClick={() => switchScreen(device === w ? 0 : w, full)}
              >
                <Icon size={18} />
              </button>
            ))}
            <button
              type="button"
              aria-label={full ? "전체 화면 종료" : "전체 화면"}
              title={full ? "전체 화면 종료" : "전체 화면"}
              aria-pressed={full}
              onClick={() => switchScreen(device, !full)}
            >
              {full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          </div>
        </div>
        <div ref={setBody} className="site-example-dialog-body" onClick={navigateWithinExample}>
          {example && (
            <BusinessTemplate
              key={example.slug + (personal ? "-mine" : "-example")}
              content={example.content}
              previewSeats={previewSeats}
              ownerId={ownerId ?? "example"}
              exampleImages={ownerId ? undefined : example.imageSources}
              preview
            />
          )}
        </div>
        <div className="site-example-dialog-footer">
          {footer ?? (
            <>
              <span>체험용 예시예요. 문의는 전송되지 않아요.</span>
              {example && <>
                <GuideButton source={example.slug} mode="example" className="example-use" disabled={busy} {...startProps} />
                <GuideButton source={example.slug} mode="industry" className="example-try" disabled={busy} {...startProps} />
              </>}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
