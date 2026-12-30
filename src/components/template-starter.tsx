"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowRight, BriefcaseBusiness, Check, LoaderCircle } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import type { SiteRecord } from "@/lib/schema";
import { sameSiteContent } from "@/lib/section-edit";
import { designExample } from "@/lib/starter";
import { studioDesigns } from "@/lib/site-structure";
import { galleryExamples, resolveTemplate, type TemplateSelection } from "@/lib/template-catalog";
import { readProgress, readSession } from "@/lib/start-photo";
import { clearExampleStart, matchesExampleStart } from "@/lib/example-start";
import { startModeFromPath } from "@/lib/start-path";
import { IndustryPicker, type PickIndustry } from "./industry-picker";
import { ExamplePreviewDialog } from "./example-preview-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { BrandLogo } from "./site-header";
import { Button } from "./ui/button";
import type { Design } from "./site-builder";
import "./creation-guide.css";
import "./template-starter.css";

// Only unfinished, owner-matched sessions made by an older app use these chunks.
const PreviousStart = dynamic(() => import("./site-starter").then((m) => m.SiteStarter));
const PreviousGuide = dynamic(() => import("./creation-guide"));
const PreviousQuick = dynamic(() => import("./quick-start").then((m) => m.QuickStart));

type Props = {
  site: SiteRecord;
  exampleSlug?: string;
  onStarted: (site: SiteRecord) => void;
  onContinue: (design?: Design) => void;
  onLatest: () => void;
};

export function TemplateStarter(props: Props) {
  const [resume] = useState(
    () =>
      typeof window !== "undefined" &&
      !!readSession(new URLSearchParams(window.location.search).get("setup"), props.site.ownerId),
  );
  const [direct] = useState(() => {
    const { site, exampleSlug } = props;
    return (
      !resume &&
      site.revision === 0 &&
      typeof window !== "undefined" &&
      exampleSlug &&
      designExample(exampleSlug) &&
      startModeFromPath(window.location.pathname + window.location.search) === "example" &&
      matchesExampleStart(exampleSlug, site.ownerId)
    );
  });
  // Read first, consume after mount. Strict Mode may run the initializer twice.
  useEffect(clearExampleStart, []);
  if (resume) return <PreviousStart {...props} />;
  if (direct && props.exampleSlug && props.site.revision === 0)
    return <OpenExample {...props} slug={props.exampleSlug} key={props.exampleSlug} />;
  return <SelectTemplate {...props} />;
}

function requestTemplate(site: SiteRecord, template: TemplateSelection, replaceDraft = false) {
  return api<SiteRecord>(
    "/api/site/start",
    {
      method: "POST",
      body: JSON.stringify({ template, revision: site.revision, replaceDraft }),
      signal: AbortSignal.timeout(65000),
    },
    site.ownerId,
  );
}

async function openExample(site: SiteRecord, slug: string) {
  try {
    return await requestTemplate(site, { kind: "example", slug });
  } catch (err) {
    if (err instanceof ApiError && err.status !== 409 && err.status < 500) throw err;
    // The server may have finished before the connection dropped. Never
    // start again automatically, especially if another tab won the race.
    const saved = await api<SiteRecord>(
      "/api/site",
      { signal: AbortSignal.timeout(15000) },
      site.ownerId,
    ).catch(() => null);
    if (saved?.revision) {
      // Revisions continue increasing after deletion. Check the actual
      // unedited copy, including hidden sections, not a fixed revision.
      const origin = saved.exampleOrigin;
      if (
        saved.status === "draft" &&
        !saved.published &&
        !saved.lastDraftWrite &&
        origin?.slug === slug &&
        origin.baseline &&
        sameSiteContent(saved.draft, origin.baseline)
      )
        return saved;
      throw new ApiError("다른 창에서 저장한 홈페이지가 있어요. 저장된 내용을 먼저 확인해 주세요.", 409);
    }
    throw err;
  }
}

function OpenExample({ site, slug, onStarted, onLatest }: Props & { slug: string }) {
  const [attempt, retry] = useState(0);
  const [error, setError] = useState<{ message: string; conflict: boolean }>();
  const request = useRef<Promise<SiteRecord> | null>(null);
  useEffect(() => {
    let active = true;
    // A remounted effect should observe the same in-flight media copy.
    request.current ??= openExample(site, slug);
    request.current.then(
      (next) => {
        if (!active) return;
        window.history.replaceState(null, "", "/dashboard/editor");
        onStarted(next);
      },
      (err) => {
        if (!active) return;
        setError({
          message: err instanceof ApiError ? err.message : "연결이 끊겼어요. 잠시 후 다시 시도해 주세요.",
          conflict: err instanceof ApiError && err.status === 409,
        });
      },
    );
    return () => {
      active = false;
    };
  }, [site, slug, onStarted, attempt]);

  return (
    <main className="state-panel ts-opening">
      {error ? (
        <>
          <p role="alert">{error.message}</p>
          {error.conflict ? (
            <Button onClick={onLatest}>저장된 초안 확인</Button>
          ) : (
            <Button
              onClick={() => {
                request.current = null;
                setError(undefined);
                retry((n) => n + 1);
              }}
            >
              다시 시도
            </Button>
          )}
          <Link href="/examples">다른 예시 보기</Link>
        </>
      ) : (
        <span className="ts-working" role="status">
          <LoaderCircle className="animate-spin" size={19} aria-hidden />
          선택한 예시를 편집기에 열고 있어요…
        </span>
      )}
    </main>
  );
}

function SelectTemplate({ site, exampleSlug, onStarted, onContinue, onLatest }: Props) {
  const [mode] = useState(() =>
    typeof window === "undefined"
      ? undefined
      : startModeFromPath(window.location.pathname + window.location.search),
  );
  const [prior] = useState(() => ({
    guide: readProgress(site.ownerId, "guide"),
    quick: readProgress(site.ownerId),
  }));
  const [resume, setResume] = useState<"guide" | "quick">();
  const [picking, setPicking] = useState(mode === "industry" || mode === "quick");
  const [custom, setCustom] = useState(false);
  const [selection, select] = useState<TemplateSelection | undefined>(() =>
    !picking && exampleSlug && designExample(exampleSlug)
      ? { kind: "example", slug: exampleSlug }
      : undefined,
  );
  const [existing, showExisting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const lock = useRef(false);
  const opener = useRef<HTMLElement>(null);
  const selected = selection && resolveTemplate(selection);
  const replacing = site.revision > 0;
  const candidate = existing && studioDesigns.find((d) => d.id === selected?.content.layout?.top);
  const example = !selected
    ? null
    : existing
      ? {
          ...selected,
          slug: "current",
          content: site.draft,
          imageSources: {},
        }
      : selected;

  function close() {
    if (lock.current) return;
    select(undefined);
    setPicking(false);
    showExisting(false);
    setConfirm(false);
    setCustom(false);
    if (!stale) setError("");
  }
  async function create(template: TemplateSelection, replaceDraft = false) {
    if (lock.current || stale || (replacing && !replaceDraft)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await requestTemplate(site, template, replaceDraft);
      window.history.replaceState(null, "", "/dashboard/editor");
      onStarted(next);
    } catch (e) {
      // A lost response can also mean creation already finished in this
      // account. Re-read the saved document instead of retrying a stale write.
      if (e instanceof ApiError && e.status === 409) {
        setStale(true);
        setConfirm(false);
        setError("저장된 초안이 달라졌어요. 최신 내용을 먼저 확인해 주세요.");
      } else setError(e instanceof ApiError ? e.message : "연결이 끊겼어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const choose: PickIndustry = (title, specialty) => {
    if (lock.current) return;
    if (title === "직접 입력" && !specialty) {
      setCustom(true);
      return;
    }
    const next: TemplateSelection =
      title === "직접 입력" ? { kind: "custom", specialty } : { kind: "industry", title, specialty };
    setPicking(false);
    setCustom(false);
    select(next);
    if (!replacing) void create(next);
  };
  const working = (
    <span className="ts-working" role="status">
      <LoaderCircle className="animate-spin" size={19} />
      사진과 글을 준비하고 있어요…
    </span>
  );
  return (
    <main className="ts-start">
      <header>
        <BrandLogo />
        <Link href="/dashboard">내 홈페이지</Link>
      </header>
      <section>
        <div>
          <h1>어떤 모습으로 시작할까요?</h1>
          <p>사진과 글이 준비된 홈페이지에서 바꾸고 싶은 부분만 눌러보세요.</p>
        </div>
        <Button
          onClick={(e) => {
            opener.current = e.currentTarget;
            setPicking(true);
          }}
        >
          <BriefcaseBusiness size={18} />내 업종으로 시작하기
        </Button>
      </section>
      {replacing && (
        <div className="ts-existing">
          <span>작성 중인 홈페이지가 있어요. 새로 시작하기 전에 비교할 수 있어요.</span>
          <Button variant="outline" onClick={() => onContinue()}>
            기존 초안 이어서 편집
          </Button>
        </div>
      )}
      {prior.guide && (
        <Button variant="outline" onClick={() => setResume("guide")}>
          이전에 입력한 답변으로 이어서 만들기
        </Button>
      )}
      {prior.quick && (
        <Button variant="outline" onClick={() => setResume("quick")}>
          이전에 고른 사진으로 이어서 만들기
        </Button>
      )}
      {resume === "guide" && prior.guide?.guide && (
        <PreviousGuide
          source={prior.guide.guide.source}
          mode={prior.guide.guide.mode}
          close={() => setResume(undefined)}
          opener={opener}
        />
      )}
      {resume === "quick" && (
        <PreviousQuick initial={prior.quick?.manual ?? 0} close={() => setResume(undefined)} />
      )}
      {exampleSlug && !designExample(exampleSlug) && (
        <p role="status">찾을 수 없는 예시예요. 아래에서 골라주세요.</p>
      )}
      <div className="ts-grid">
        {galleryExamples.map((item) => (
          <button
            key={item.slug}
            type="button"
            onClick={(event) => {
              opener.current = event.currentTarget;
              select({ kind: "example", slug: item.slug });
            }}
          >
            <img src={item.hero} alt="" width="380" height="222" loading="lazy" />
            <span>
              <b>{item.category}</b>
              {item.content.name}
              <ArrowRight size={18} />
            </span>
          </button>
        ))}
      </div>
      <Dialog
        open={picking}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent className={custom ? "ts-confirm" : "creation-guide"} data-picker={!custom}>
          <DialogDescription className="sr-only">
            업종별 홈페이지를 고르면 비공개 초안으로 편집할 수 있어요.
          </DialogDescription>
          {custom ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                choose("직접 입력", String(new FormData(event.currentTarget).get("specialty")).trim());
              }}
            >
              <DialogTitle>직업이나 업종을 적어주세요</DialogTitle>
              <input
                name="specialty"
                required
                maxLength={60}
                aria-label="직업 또는 업종"
                placeholder="예를 들어 조명 설계사"
              />
              <Button type="submit">기본 구성으로 시작하기</Button>
            </form>
          ) : (
            <IndustryPicker choose={choose} keepDesign={false}>
              {replacing && <p className="cg-keep">기존 홈페이지와 비교한 뒤 결정할 수 있어요.</p>}
            </IndustryPicker>
          )}
        </DialogContent>
      </Dialog>
      <ExamplePreviewDialog
        key={existing ? "mine" : "candidate"}
        example={example}
        ownerId={existing ? site.ownerId : undefined}
        onClose={close}
        opener={opener}
        busy={busy}
        footer={
          <div className="ts-decision">
            {busy ? (
              working
            ) : (
              <>
                {error && <p role="alert">{error}</p>}
                {stale ? (
                  <Button onClick={onLatest}>저장된 초안 확인</Button>
                ) : replacing ? (
                  <>
                    <Button variant="ghost" onClick={() => showExisting(!existing)}>
                      {existing ? "새 예시 보기" : "기존 초안과 비교"}
                    </Button>
                    {candidate && (
                      <Button variant="outline" onClick={() => onContinue(candidate)}>
                        내 내용으로 디자인 보기
                      </Button>
                    )}
                    <Button variant="outline" onClick={() => onContinue()}>
                      기존 초안 유지
                    </Button>
                    {!existing && <Button onClick={() => setConfirm(true)}>새로 시작</Button>}
                  </>
                ) : (
                  <>
                    {!error && <p>비공개로 저장돼요. 예시 사진과 글은 하나씩 바꿀 수 있어요.</p>}
                    <Button
                      onClick={() => {
                        if (selection) void create(selection);
                      }}
                    >
                      {error ? "다시 시도" : "이 예시로 편집하기"} <ArrowRight size={17} />
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        }
      />
      <Dialog
        open={confirm}
        onOpenChange={(v) => {
          if (!busy) setConfirm(v);
        }}
      >
        <DialogContent className="ts-confirm" aria-busy={busy}>
          <DialogTitle>이 예시로 새 초안을 만들까요?</DialogTitle>
          <DialogDescription>
            지금 저장된 초안은 이전 버전에 보관해요. 공개 중인 홈페이지와 주소는 그대로 유지돼요. 다른 창에서
            편집 중이라면 먼저 저장해 주세요.
          </DialogDescription>
          {error && <p role="alert">{error}</p>}
          {busy ? (
            working
          ) : (
            <div>
              <Button variant="outline" onClick={() => setConfirm(false)}>
                돌아가기
              </Button>
              <Button
                onClick={() => {
                  if (selection) void create(selection, true);
                }}
              >
                <Check size={16} />
                기존 초안 보관 후 시작
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
