"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { SITE_ORIGIN } from "@/lib/brand";
import type { SiteContent } from "@/lib/schema";
import { ShareActions } from "./share-actions";
import { SiteQr } from "./site-qr";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./publication-result.css";

type ResultProps = {
  slug: string;
  published: SiteContent;
  ownerId: string;
  updated: boolean;
  onClose: () => void;
  restoreFocus: () => void;
};

export function PublicationResult({ slug, published, ownerId, updated, onClose, restoreFocus }: ResultProps) {
  const url = `${SITE_ORIGIN}/${slug}`;
  const title = useRef<HTMLHeadingElement>(null);
  const address = useRef<HTMLSpanElement>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle");
  const copied = copyState === "copied";

  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopyState("idle"), 2500);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch {
      setCopyState("manual");
      if (address.current) window.getSelection()?.selectAllChildren(address.current);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="publication-result"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <header>
          <span className="publication-check" aria-hidden="true">
            <Check size={26} strokeWidth={2.8} />
          </span>
          <DialogTitle ref={title} tabIndex={-1}>
            {updated ? "홈페이지를 업데이트했어요" : "홈페이지가 공개됐어요"}
          </DialogTitle>
          <DialogDescription>링크나 QR 코드로 홈페이지를 공유해 보세요.</DialogDescription>
        </header>

        <div className="publication-link">
          <span className="selectable" ref={address}>
            {SITE_ORIGIN}/<wbr />
            {slug}
          </span>
          <button type="button" onClick={copyAddress} aria-label="주소 복사" data-copied={copied}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "복사됨" : "복사"}
          </button>
        </div>
        <p role="status" className={copyState === "manual" ? "publication-help" : "sr-only"}>
          {copied
            ? "주소를 복사했어요."
            : copyState === "manual"
              ? "주소를 길게 누르거나 선택해서 직접 복사해 주세요."
              : ""}
        </p>

        <SiteQr
          url={url}
          label={`${published.name || "홈페이지"} 접속 QR 코드`}
          fileName={`${slug}-qr.png`}
          inline
        />

        <ShareActions ownerId={ownerId} slug={slug} published={published} />
        <footer>
          <Button type="button" variant="outline" onClick={onClose}>
            계속 편집하기
          </Button>
          <Button asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              홈페이지 열기 <ArrowUpRight size={18} />
              <span className="sr-only">새 창</span>
            </a>
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
