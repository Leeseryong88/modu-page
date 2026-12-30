import type { SitePart, studioDesigns } from "@/lib/site-structure";
import { slideNames, slideTypes } from "@/lib/editor-slides";
import { labelFor, type PageSection } from "@/lib/page-model";
import "./showcase-editor.css";
import type { SiteContent } from "@/lib/schema";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

export type ChangeSite = (update: (c: SiteContent) => SiteContent) => void;
export type Design = (typeof studioDesigns)[number];
export function AddSectionDialog({
  content,
  after,
  onAdd,
  onClose,
}: {
  content: SiteContent;
  after: SitePart;
  onAdd: (kind: PageSection) => void;
  onClose: () => void;
}) {
  const pictures = {
    about: "left",
    services: "cards",
    projects: "tiles",
    career: "rows",
    faq: "rows",
    reviews: "spotlight",
    schedule: "tiles",
    contact: "left",
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="add-section-dialog slide-dialog">
        <DialogTitle>어떤 슬라이드를 넣을까요?</DialogTitle>
        <DialogDescription>
          ‘{after === "hero" ? "대표 화면" : labelFor(content, after)}’ 다음에 추가해요.
        </DialogDescription>
        <div>
          {slideTypes(content).map((kind) => (
            <button type="button" data-slide-type={kind} key={kind} onClick={() => onAdd(kind)}>
              <LayoutSketch name={pictures[kind]} />
              {slideNames[kind]}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export const layouts = {
  about: [
    ["auto", "디자인 기본"],
    ["left", "사진 왼쪽"],
    ["right", "사진 오른쪽"],
    ["center", "가운데"],
    ["backdrop", "사진 배경"],
    ["vertical", "세로형"],
    ["text", "글 중심"],
  ],
  projects: [
    ["classic", "대표작 강조"],
    ["tiles", "격자"],
    ["masonry", "원본 비율"],
    ["feature", "큰 사진"],
    ["strip", "옆으로 넘기기"],
    ["journal", "매거진"],
  ],
  services: [
    ["auto", "자동"],
    ["cards", "카드"],
    ["rows", "목록"],
  ],
  reviews: [
    ["cards", "한눈에"],
    ["spotlight", "하나씩"],
  ],
} as const;

export function LayoutSketch({ name }: { name: string }) {
  return (
    <span className={"layout-sketch sketch-" + name} aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function SlideSurface({
  id,
  content,
  change,
}: {
  id: SitePart;
  content: SiteContent;
  change: ChangeSite;
}) {
  return (
    <div className="surface-options" role="group" aria-label="영역 배경색">
      {(
        [
          ["", "기본"],
          ["paper", "흰색"],
          ["soft", "연한 색"],
          ["ink", "어두운 색"],
        ] as const
      ).map(([value, name]) => (
        <button
          type="button"
          key={name}
          aria-pressed={(content.surfaces?.[id] ?? "") === value}
          onClick={() =>
            change((old) => {
              const surfaces = { ...old.surfaces };
              if (value) surfaces[id] = value;
              else delete surfaces[id];
              return { ...old, surfaces };
            })
          }
        >
          {name}
        </button>
      ))}
    </div>
  );
}
