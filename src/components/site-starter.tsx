"use client";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { designExample, starters, startContent } from "@/lib/starter";
import { EXAMPLES, type BusinessExample } from "@/lib/examples";
import { Camera } from "lucide-react";
import { readSession, requestedDraft, consumeDraftRequest, forgetSession, type StartSession, type PhotoPreview } from "@/lib/start-photo";
import { useRestoredPhotos } from "@/hooks/use-start-photos";
import { startWithPhotos } from "@/lib/photo-plan";
import { exampleEditorHref, startModeFromPath } from "@/lib/start-path";
import CreationGuide from "./creation-guide";
import { GuideButton } from "./guide-button";
import { recipeFor, recommendedDesign } from "@/lib/start-brief";
import { QuickStart } from "./quick-start";
import type { SiteImage } from "@/lib/schema";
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
  const [setup, setSetup] = useState(() => {
    if (typeof window === "undefined" || !designExample(exampleSlug))
      return null;
    return readSession(new URLSearchParams(window.location.search).get("setup"), site.ownerId);
  });
  const [requested] = useState(() => !!setup && requestedDraft(setup.id, site.ownerId, exampleSlug));
  // AuthGuard has verified this account and its consent. A public start
  // link opens the first question only. It cannot create or replace a draft.
  const [entry, setEntry] = useState(() => {
    if (typeof window === "undefined" || setup || !designExample(exampleSlug)) return;
    return startModeFromPath(window.location.pathname + window.location.search);
  });
  const [quick, setQuick] = useState(false);
  const [progress, setProgress] = useState("");
  const uploaded = useRef(new Map<string, SiteImage>());
  const [creating, setCreating] = useState(false);
  // The quick path already has the prepared blobs. Only restore the copy
  // from IndexedDB when resuming a session or returning from an error.
  const restored = useRestoredPhotos(creating ? null : setup);
  const [selected, setSelected] = useState<BusinessExample | null>(() => designExample(exampleSlug) ?? null);
  const [lastDesign, rememberDesign] = useState(selected?.slug);
  const identity = setup?.identity;
  const recipe = identity && recipeFor(identity);
  function ownPreview(example: BusinessExample, useGuide: boolean) {
    const photos = restored.photos.map(({ id, width, height }) => ({ id, width, height }));
    const content = startWithPhotos(startContent(example, identity, useGuide), photos, identity?.preferences);
    const imageSources = {
      ...example.imageSources,
      ...Object.fromEntries(restored.photos.map((photo) => [photo.id, photo.src])),
    };
    return {
      ...example,
      category: identity?.specialty || (identity ? "내 홈페이지" : example.category),
      hero: restored.photos[0]?.src ?? example.hero,
      content,
      imageSources,
    };
  }
  const guided = !!identity || starters.some((s) => s.example === selected);
  const previewSite = !entry && !creating && selected && !restored.loading && !restored.error ? ownPreview(selected, guided) : null;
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
  const inline = !replacing && !setup && !exampleSlug;
  const gallery = useRef<HTMLHeadingElement>(null);
  const [showGallery, setShowGallery] = useState(false);
  useEffect(() => {
    const heading = gallery.current;
    if (!inline || showGallery || !heading || creating) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setShowGallery(true);
    });
    observer.observe(heading);
    return () => observer.disconnect();
  }, [inline, showGallery, creating]);
  function closeEntry(showExample = false) {
    setQuick(false);
    if (!entry || !exampleSlug) return;
    setEntry(undefined);
    if (!showExample) setSelected(null);
    window.history.replaceState(null, "", showExample ? exampleEditorHref(exampleSlug, true) : "/dashboard/editor");
  }
  function prepared(id: string, slug: string, photos: PhotoPreview[]) {
    const session = readSession(id, site.ownerId);
    const example = designExample(slug);
    if (!session || !example) throw Error("missing setup");
    rememberDesign(slug);
    setSetup(session);
    setEntry(undefined);
    setQuick(false);
    setError("");
    setSelected(example);
    window.history.replaceState(null, "", "/dashboard/editor?guided=1&example=" + slug + "&setup=" + id);
    if (!replacing) void start(example, { session, photos });
  }
  function preview(example: BusinessExample) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError("");
    rememberDesign(example.slug);
    setSelected(example);
  }
  async function start(example: BusinessExample | null, quickDraft?: { session: StartSession; photos: PhotoPreview[] }) {
    if (pending.current || (!quickDraft && (restored.loading || (example && restored.error)))) return;
    // Direct creation is only for a new, empty account. Existing drafts must
    // always go through the compare or replace confirmation below.
    if (quickDraft && replacing) return;
    const session = quickDraft?.session ?? setup;
    if (example && !session) return;
    const selection = quickDraft?.photos ?? restored.photos;
    pending.current = true;
    setCreating(!!quickDraft);
    setBusy(true);
    setError("");
    try {
      const photos: string[] = [];
      if (example && selection.length) {
        const { uploadPreparedImage } = await import("@/lib/upload-image");
        // Small groups of prepared photos can be sent together. Keep a low
        // ceiling for large files so low-memory devices can still make progress.
        const parallel = selection.length === 3 &&
          selection.every((item) => item.width * item.height <= 2_500_000 && item.blob.size < 1_000_000)
          ? 3 : 2;
        for (let i = 0; i < selection.length; i += parallel) {
          // Settle the batch before offering retry so each completed upload
          // is always cached. Keep the owner's cover first, even on a slow link.
          const batch = selection.slice(i, i + parallel);
          setProgress("내 사진을 올리고 있어요 · " + (i + batch.length) + "/" + selection.length);
          const results = await Promise.allSettled(batch.map(async (item) => {
            const image = uploaded.current.get(item.id) ?? await uploadPreparedImage(item.blob, () => {});
            uploaded.current.set(item.id, image);
            return image.id;
          }));
          for (const result of results) {
            if (result.status === "rejected") throw result.reason;
            photos.push(result.value);
          }
        }
        setProgress("내 사진을 배치하고 있어요…");
      }
      const next = await api<SiteRecord>("/api/site/start", {
        method: "POST",
        body: JSON.stringify({
          exampleSlug: example?.slug ?? null,
          revision: site.revision,
          replaceDraft: replacing,
          guided: !!quickDraft || guided,
          photos: photos.length ? photos : undefined,
          identity: example ? session?.identity : undefined,
        }),
      });
      if (session) void forgetSession(session.id);
      window.history.replaceState(null, "", "/dashboard/editor");
      onStarted(next);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setCreating(false);
      setProgress("");
      setBusy(false);
    }
  }
  const startConfirmed = useEffectEvent(() => {
    if (!setup || !selected || !consumeDraftRequest(setup.id, site.ownerId, selected.slug)) return;
    if (replacing || restored.error || site.slug || site.published) return;
    void start(selected, { session: setup, photos: restored.photos });
  });
  useEffect(() => {
    if (requested && !restored.loading) startConfirmed();
  }, [requested, restored.loading]);
  const replacementNotice = replacing
    ? `‘${site.draft.name || "내 홈페이지"}’의 글과 사진을 그대로 두고 디자인을 확인할 수 있어요.`
    : restored.photos.length
      ? "내 사진 " + restored.photos.length + "장을 보관함에 올리고 비공개 초안을 만들어요."
      : "비공개로 시작해요. 글과 사진, 디자인은 편집기에서 바꿀 수 있어요.";
  if (creating || (requested && !replacing && !site.slug && !site.published && !error && !restored.error &&
    setup && requestedDraft(setup.id, site.ownerId, selected?.slug))) {
    return (
      <main className="starter-wait" id="main">
        <div role="status" aria-live="polite" aria-atomic="true">
          <span>비공개 초안</span>
          <h1>{progress || "홈페이지를 준비하고 있어요"}</h1>
          <p>저장이 끝나면 바로 편집할 수 있어요.</p>
        </div>
      </main>
    );
  }
  return (
    <div className="site-starter">
      <header className="starter-header">
        <BrandLogo />
        <Link href="/dashboard">관리 화면</Link>
      </header>
      <main id="main" className={inline ? "starter-main starter-direct" : "starter-main"}>
        {inline ? (
          <QuickStart
            inline
            initial={0}
            createDraft
            onPrepared={prepared}
            close={() => {
              setShowGallery(true);
              gallery.current?.focus({ preventScroll: true });
              gallery.current?.scrollIntoView({ block: "start" });
            }}
          />
        ) : (
        <div className="starter-intro">
          <h1>어떤 모습으로 시작할까요?</h1>
          <p>
            {recipe
              ? recipe.examples
              : "이름만 적어도 시작할 수 있어요. 업종을 더하면 어울리는 디자인을 추천해요."}
          </p>
          {identity?.preferences?.template && lastDesign ? (
            <GuideButton className="start-custom" source={lastDesign} mode="example" initialIdentity={identity}
              initialPhotos={restored.photos} onPrepared={prepared} createDraft={!replacing} disabled={busy || restored.loading}>
              작성한 내용 다시 보기
            </GuideButton>
          ) : <button
            type="button"
            className="start-custom"
            disabled={busy || restored.loading}
            onClick={(event) => {
              opener.current = event.currentTarget;
              setQuick(true);
            }}
          >
            <Camera size={19} />
            {setup ? "사진과 소개 다시 고르기" : "이름과 업종으로 시작하기"}
          </button>}
          {restored.loading && <p role="status">선택한 사진을 준비하고 있어요…</p>}
          {restored.error && (
            <p role="alert" className="field-error">
              {restored.error}
            </p>
          )}
        </div>
        )}
        {replacing && (
          <div className="starter-existing">
            <div>
              <strong>이미 작성한 홈페이지가 있어요.</strong>
              <p>기존 내용을 이어서 편집하거나, 확인 후 새 구성으로 바꿀 수 있어요.</p>
            </div>
            <Button
              variant="outline"
              onClick={() => {
                if (setup) void forgetSession(setup.id);
                onContinue();
              }}
              disabled={busy}
            >
              기존 초안 이어서 편집
            </Button>
          </div>
        )}
        {error && !selected && !confirmReplace && (
          <p className="feedback error" role="alert">
            {error}
          </p>
        )}
        <div className="starter-browse">
          <h2 ref={gallery} tabIndex={-1} className="starter-explore">디자인부터 고르기</h2>
          {inline && (
            <button type="button" className="starter-return" onClick={() => {
              const input = document.querySelector<HTMLInputElement>(".quick-inline input[name=name]");
              input?.focus({ preventScroll: true });
              input?.closest(".quick-inline")?.scrollIntoView({ block: "start" });
            }}>입력으로 돌아가기 ↑</button>
          )}
        </div>
        <section className="start-looks" aria-label="디자인 선택">
          {(!inline || showGallery) && starters.map(({ example, design }) => {
            const card = identity ? ownPreview(example, true) : example;
            return (
              <button
                key={example.slug}
                onClick={() => preview(example)}
                disabled={busy || restored.loading || !!restored.error}
              >
                <ProfileCover content={card.content} src={card.hero} lazy={inline} />
                <strong>
                  <span>
                    {design.name}
                    {identity && recommendedDesign(identity) === design.id && <em>추천</em>}
                  </span>
                  <small>전체 보기 ↗</small>
                </strong>
                <span>{design.hint}</span>
              </button>
            );
          })}
        </section>
        <button
          className="start-empty"
          disabled={busy}
          onClick={() => (replacing ? confirmReplacement() : void start(null))}
        >
          예시 없이 직접 작성하기
        </button>
      </main>
      {entry && entry !== "quick" && exampleSlug && (
        <CreationGuide source={exampleSlug} mode={entry} opener={gallery}
          close={() => closeEntry()} backToExample={() => closeEntry(true)}
          onPrepared={prepared} createDraft={!replacing} />
      )}
      {(quick || entry === "quick") && (
        <QuickStart
          initial={Math.max(
            0,
            starters.findIndex((item) => item.example.slug === lastDesign),
          )}
          initialIdentity={identity}
          initialPhotos={restored.photos}
          createDraft={!replacing}
          close={() => closeEntry()}
          onPrepared={prepared}
        />
      )}
      <ExamplePreviewDialog
        example={previewSite}
        personal={!!identity}
        onClose={() => setSelected(null)}
        opener={opener}
        busy={busy}
        startProps={{ onPrepared: prepared, createDraft: !replacing }}
        footer={!identity && !replacing ? undefined : (
          <div className="starter-preview-action">
            <div>
              <strong className={replacing ? undefined : "starter-intro-title"}>
                {replacing ? "이미 작성한 초안이 있어요" : "이 모습에서, 나의 이야기로."}
              </strong>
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
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (setup) void forgetSession(setup.id);
                    onContinue(selectedDesign);
                  }}
                >
                  {selectedDesign ? "내 내용으로 디자인 보기" : "기존 초안 이어서 편집"}
                </Button>
                {identity ? (
                  <Button variant="outline" disabled={busy} onClick={confirmReplacement}>새 정보로 다시 시작</Button>
                ) : selected && <>
                  <GuideButton className="button button-outline" mode="example" source={selected.slug} onPrepared={prepared} disabled={busy} />
                  <GuideButton className="button button-outline" mode="industry" source={selected.slug} onPrepared={prepared} disabled={busy} />
                </>}
              </div>
            ) : (
              <div className="starter-choices">
                {identity?.preferences?.template && selected && (
                  <GuideButton className="button button-outline" mode="example" source={selected.slug}
                    initialIdentity={identity} initialGuide={setup?.guide} initialPhotos={restored.photos} onPrepared={prepared} createDraft disabled={busy}>
                    답변 수정
                  </GuideButton>
                )}
                <Button onClick={() => selected && void start(selected)} disabled={busy}>
                  {busy ? progress || "사진과 내용을 가져오고 있어요…" : "내 초안 만들기"}
                </Button>
              </div>
            )}
            <span className="sr-only" role="status">
              {busy ? progress || "새 초안을 만들고 있어요." : ""}
            </span>
          </div>
        )}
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
          <DialogTitle>
            {selected
              ? identity
                ? "새 정보로 초안을 교체할까요?"
                : "이 예시로 초안을 교체할까요?"
              : "빈 페이지로 다시 시작할까요?"}
          </DialogTitle>
          <DialogDescription>
            현재 초안 ‘{site.draft.name || "작성 중인 홈페이지"}’의 글과 사진 배치를 바꿉니다. 공개 중인
            홈페이지와 주소, 보관함의 사진은 유지돼요. 내려받은 파일은 보관함에서 다시 열 수 있어요.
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
              {busy
                ? progress || "준비 중…"
                : selected
                  ? identity
                    ? "새 정보로 초안 교체"
                    : "초안을 이 예시로 바꾸기"
                  : "초안을 빈 페이지로 바꾸기"}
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
