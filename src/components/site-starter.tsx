"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { starters, startContent } from "@/lib/starter";
import { EXAMPLES, type BusinessExample } from "@/lib/examples";
import { identitySchema } from "@/lib/personalize";
import { api } from "@/lib/api-client";
import { downloadDraft } from "@/hooks/use-draft-save";
import { studioDesigns } from "@/lib/site-structure";
import type { Design } from "./site-builder";
import type { SiteRecord } from "@/lib/schema";
import { BrandLogo } from "./site-header";
import { ProfileCover } from "./profile-cover";
import { ExamplePreviewDialog } from "./example-preview-dialog";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./site-starter.css";

export function SiteStarter({
  site,
  exampleSlug,
  onStarted,
  onContinue,
}: {
  site: SiteRecord;
  exampleSlug?: string;
  onStarted: (site: SiteRecord, exampleName?: string) => void;
  onContinue: (design?: Design) => void;
}) {
  const [setup] = useState(() => {
    if (typeof window === "undefined" || !starters.some((item) => item.example.slug === exampleSlug)) return null;
    const id = new URLSearchParams(window.location.search).get("setup");
    if (!id) return null;
    try {
      const parsed = identitySchema.safeParse(JSON.parse(sessionStorage.getItem("modu-" + id) || "null"));
      return parsed.success ? { id, identity: parsed.data } : null;
    } catch {
      return null;
    }
  });
  const [selected, setSelected] = useState<BusinessExample | null>(() => {
    if (
      setup ||
      (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("guided") === "1")
    ) {
      const starter = starters.find((s) => s.example.slug === exampleSlug);
      if (starter) return starter.example;
    }
    return EXAMPLES.find((item) => item.slug === exampleSlug) ?? null;
  });
  const identity = setup && selected?.slug === exampleSlug ? setup.identity : undefined;
  const guided = !!identity || starters.some((s) => s.example === selected);
  const previewSite = selected ? { ...selected, content: startContent(selected, identity, guided) } : null;
  const selectedDesign = studioDesigns.find((d) => d.id === selected?.content.layout?.top);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    exampleSlug && !EXAMPLES.some((item) => item.slug === exampleSlug)
      ? "이 예시는 더 이상 제공하지 않아요. 아래에서 다른 예시를 선택해주세요."
      : "",
  );
  const pending = useRef(false);
  const replaceOpener = useRef<HTMLElement | null>(null);
  function confirmReplacement() {
    replaceOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConfirmReplace(true);
  }
  const opener = useRef<HTMLElement | null>(null);
  const replacing = site.revision > 0;
  function preview(example: BusinessExample) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError("");
    setSelected(example);
  }
  async function start(example: BusinessExample | null) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await api<SiteRecord>("/api/site/start", {
        method: "POST",
        body: JSON.stringify({
          exampleSlug: example?.slug ?? null,
          revision: site.revision,
          replaceDraft: replacing,
          guided,
          identity: example ? identity : undefined,
        }),
      });
      if (setup) {
        try {
          sessionStorage.removeItem("modu-" + setup.id);
        } catch {}
      }
      window.history.replaceState(null, "", "/dashboard/editor");
      onStarted(next, identity ? undefined : example?.content.name);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const replacementNotice = replacing
    ? `‘${site.draft.name || "내 홈페이지"}’의 글과 사진을 그대로 두고 디자인을 확인할 수 있어요.`
    : identity
      ? "이름과 소개에 예시 사진을 담았어요. 사진은 내 작업으로 교체해 주세요."
      : "예시의 글과 사진, 디자인을 비공개로 복사해요. 공개 전 이름·경력·수치·후기·일정을 내 정보로 바꿔주세요.";
  return (
    <div className="site-starter">
      <header className="starter-header">
        <BrandLogo />
        <Link href="/dashboard">관리 화면</Link>
      </header>
      <main id="main" className="starter-main">
        <div className="starter-intro">
          <h1>어떤 모습으로 시작할까요?</h1>
          <p>디자인을 눌러 전체를 둘러보세요. 글과 사진을 바꾼 뒤에도 다른 디자인을 입혀 볼 수 있어요.</p>
        </div>
        {replacing && (
          <div className="starter-existing">
            <div>
              <strong>이미 작성한 홈페이지가 있어요.</strong>
              <p>기존 내용을 이어서 편집하거나, 확인 후 새 구성으로 바꿀 수 있어요.</p>
            </div>
            <Button variant="outline" onClick={() => onContinue()} disabled={busy}>
              기존 초안 이어서 편집
            </Button>
          </div>
        )}
        {error && !selected && !confirmReplace && (
          <p className="feedback error" role="alert">
            {error}
          </p>
        )}
        <section className="start-looks" aria-label="디자인 선택">
          {starters.map(({ example, design }) => (
            <button key={example.slug} onClick={() => preview(example)} disabled={busy}>
              <ProfileCover content={example.content} src={example.hero} />
              <strong>
                {design.name}
                <small>전체 보기 ↗</small>
              </strong>
              <span>{design.hint}</span>
            </button>
          ))}
        </section>
        <button
          className="start-empty"
          disabled={busy}
          onClick={() => (replacing ? confirmReplacement() : void start(null))}
        >
          예시 없이 직접 작성하기
        </button>
      </main>
      <ExamplePreviewDialog
        example={previewSite}
        onClose={() => setSelected(null)}
        opener={opener}
        busy={busy}
        footer={
          <div className="starter-preview-action">
            <div>
              <strong>{replacing ? "이미 작성한 초안이 있어요" : "이 모습에서, 나의 이야기로."}</strong>
              <p>
                {replacing && !selectedDesign
                  ? "기존 내용을 이어서 편집하거나 예시로 새로 시작할 수 있어요."
                  : replacementNotice}
              </p>
              {error && !confirmReplace && (
                <p className="field-error" role="alert">
                  {error}
                </p>
              )}
            </div>
            {replacing ? (
              <div className="starter-choices">
                <Button disabled={busy} onClick={() => onContinue(selectedDesign)}>
                  {selectedDesign ? "내 내용으로 디자인 보기" : "기존 초안 이어서 편집"}
                </Button>
                <Button variant="outline" disabled={busy} onClick={confirmReplacement}>
                  예시로 다시 시작
                </Button>
              </div>
            ) : (
              <Button onClick={() => selected && void start(selected)} disabled={busy}>
                {busy ? "사진과 내용을 가져오고 있어요…" : identity ? "내 초안 만들기" : "이 예시로 시작하기"}
              </Button>
            )}
            <span className="sr-only" role="status">
              {busy ? "예시 사진과 내용을 내 초안으로 복사하고 있어요." : ""}
            </span>
          </div>
        }
      />
      <Dialog
        open={confirmReplace}
        onOpenChange={(open) => {
          if (!busy) setConfirmReplace(open);
        }}
      >
        <DialogContent
          aria-busy={busy}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            replaceOpener.current?.focus({ preventScroll: true });
          }}
        >
          <DialogTitle>{selected ? "이 예시로 초안을 교체할까요?" : "빈 페이지로 다시 시작할까요?"}</DialogTitle>
          <DialogDescription>
            현재 초안 ‘{site.draft.name || "작성 중인 홈페이지"}’의 글과 사진 배치를 바꿉니다. 공개 중인 홈페이지와
            주소, 보관함의 사진은 유지돼요. 내려받은 파일은 보관함에서 다시 열 수 있어요.
          </DialogDescription>
          <button
            className="starter-backup"
            disabled={busy}
            onClick={() => downloadDraft(site.draft, site.slug ?? site.draftSlug)}
          >
            지금 저장된 초안 파일 내려받기
          </button>
          <div className="dialog-actions">
            <Button variant="outline" onClick={() => setConfirmReplace(false)} disabled={busy}>
              취소
            </Button>
            <Button onClick={() => void start(selected)} disabled={busy}>
              {busy ? "준비 중…" : selected ? "초안을 이 예시로 바꾸기" : "초안을 빈 페이지로 바꾸기"}
            </Button>
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
