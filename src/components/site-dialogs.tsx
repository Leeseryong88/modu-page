"use client";
import { SITE_ORIGIN } from "@/lib/brand";
import type { RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { SiteContent, SiteImage } from "@/lib/schema";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

export default function SiteDialogs({
  lightbox,
  setLightbox,
  lastFocus,
  moveImage,
  projects,
  imageSource,
  destination,
  setDestination,
  destinationFocus,
  isExample,
}: {
  lightbox: number | null;
  setLightbox: (index: number | null) => void;
  lastFocus: RefObject<HTMLButtonElement | null>;
  moveImage: (step: number) => void;
  projects: SiteContent["projects"];
  imageSource: (image: SiteImage) => string;
  destination: string | null;
  setDestination: (url: string | null) => void;
  destinationFocus: HTMLElement | null;
  isExample: boolean;
}) {
  const selected = lightbox === null ? null : projects[lightbox];
  return (
    <>
      <Dialog
        open={lightbox !== null}
        onOpenChange={(open) => {
          if (!open) setLightbox(null);
        }}
      >
        <DialogContent
          className="lightbox"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            lastFocus.current?.focus({ preventScroll: true });
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") moveImage(1);
            if (event.key === "ArrowLeft") moveImage(-1);
          }}
        >
          {selected?.image && (
            <>
              <img src={imageSource(selected.image)} alt={selected.title} />
              <div className="lightbox-caption">
                <div>
                  <DialogTitle>{selected.title}</DialogTitle>
                  <DialogDescription>{selected.description || "작업 사진 확대 보기"}</DialogDescription>
                </div>
                {projects.length > 1 && (
                  <div className="lightbox-controls">
                    <button aria-label="이전 사진" className="button-icon" onClick={() => moveImage(-1)}>
                      <ChevronLeft />
                    </button>
                    <span aria-live="polite">
                      {lightbox! + 1} / {projects.length}
                    </span>
                    <button aria-label="다음 사진" className="button-icon" onClick={() => moveImage(1)}>
                      <ChevronRight />
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={destination !== null}
        onOpenChange={(open) => {
          if (!open) setDestination(null);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            destinationFocus?.focus();
          }}
        >
          <DialogTitle>
            {isExample ? "방문자는 이렇게 연결될 수 있어요." : "미리보기에서는 연결되지 않아요."}
          </DialogTitle>
          <DialogDescription>
            {isExample
              ? "실제 홈페이지에서는 등록한 연락처나 외부 링크로 연결돼요. 지금은 체험용 예시라 실제 연락이 시작되지 않아요."
              : "공개 홈페이지에서는 아래 주소로 연결돼요."}
          </DialogDescription>
          {isExample ? (
            <a className="business-button example-dialog-cta" href={SITE_ORIGIN + "/signup"}>
              내 홈페이지 만들기
            </a>
          ) : (
            <p className="destination-url">{destination}</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
