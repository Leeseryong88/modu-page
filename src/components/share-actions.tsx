"use client";
import { useEffect, useRef, useState } from "react";
import { Share2, Download, ImageIcon, Link2 } from "lucide-react";
import { SITE_ORIGIN } from "@/lib/brand";
import { shareInfo } from "@/lib/sharing";
import type { SiteContent } from "@/lib/schema";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import { Button } from "./ui/button";
import "./share-actions.css";
import { ShareCacheHint } from "./share-cache-hint";

export function ShareActions({
  slug,
  published,
  ownerId,
}: {
  slug: string;
  published: SiteContent;
  ownerId: string;
}) {
  const [notice, tell] = useState("");
  const [open, show] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [card, setCard] = useState<{ file: File; src: string }>();
  const native = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const trigger = useRef<HTMLButtonElement>(null);
  const active = useRef(0);
  const url = SITE_ORIGIN + "/" + slug;
  const { title, description } = shareInfo(published);
  useEffect(() => {
    return () => {
      active.current = 0;
    };
  }, []);
  useEffect(
    () => () => {
      if (card) URL.revokeObjectURL(card.src);
    },
    [card],
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      tell("복사했어요. 인스타그램 프로필 편집에서 링크에 붙여 넣으세요.");
    } catch {
      tell("아래 주소를 길게 눌러 복사한 뒤 프로필 링크에 붙여 넣으세요. " + url);
    }
  }
  async function share(image?: File) {
    try {
      if (image) await navigator.share({ files: [image], title });
      else await navigator.share({ title, text: description, url });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (image) setError("공유 앱을 열 수 없어요. 이미지로 저장한 뒤 공유해 주세요.");
      else tell("공유 앱을 열 수 없어요. 주소를 복사해 주세요.");
    }
  }
  async function create(textOnly = false) {
    show(true);
    setPending(true);
    setError("");
    setCard(undefined);
    const id = ++active.current;
    try {
      const { makeShareCard } = await import("@/lib/share-card");
      const blob = await makeShareCard(published, ownerId, slug, textOnly);
      if (id !== active.current) return;
      setCard({
        file: new File([blob], slug + "-card.png", { type: blob.type }),
        src: URL.createObjectURL(blob),
      });
    } catch (e) {
      if (id === active.current) setError((e as Error).message || "다시 시도해 주세요.");
    } finally {
      if (id === active.current) setPending(false);
    }
  }
  return (
    <div className="share-actions">
      <div>
        {native && (
          <button type="button" onClick={() => void share()}>
            <Share2 />
            앱으로 공유
          </button>
        )}
        <button type="button" onClick={() => void copy()}>
          <Link2 />
          인스타 프로필 링크 복사
        </button>
        <button type="button" ref={trigger} onClick={() => void create()}>
          <ImageIcon />
          홍보 이미지
        </button>
      </div>
      {notice && (
        <p role="status" className="selectable">
          {notice}
        </p>
      )}
      <ShareCacheHint />
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) {
            active.current++;
            setCard(undefined);
            show(false);
          }
        }}
      >
        <DialogContent
          className="share-card"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            trigger.current?.focus();
          }}
        >
          <DialogTitle>홍보 이미지</DialogTitle>
          <DialogDescription>
            공개된 글과 사진을 담은 4:5 이미지예요. 저장 전에 내용을 확인해 주세요.
          </DialogDescription>
          {pending && <p role="status">이미지를 만들고 있어요…</p>}
          {card && <img src={card.src} alt={title + " 홈페이지와 접속 QR 코드"} width={1080} height={1350} />}
          {error && <p role="alert">{error}</p>}
          <div>
            {card ? (
              <>
                <Button asChild>
                  <a href={card.src} download={card.file.name}>
                    <Download size={16} />
                    이미지 저장
                  </a>
                </Button>
                {native && navigator.canShare?.({ files: [card.file] }) && (
                  <Button variant="outline" onClick={() => void share(card.file)}>
                    <Share2 size={16} />
                    앱으로 공유
                  </Button>
                )}
              </>
            ) : (
              !pending && (
                <>
                  <Button onClick={() => void create()}>다시 시도</Button>
                  <Button variant="outline" onClick={() => void create(true)}>
                    글로만 만들기
                  </Button>
                </>
              )
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
