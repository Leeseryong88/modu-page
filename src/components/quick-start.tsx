"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Camera, Check, ImagePlus, X } from "lucide-react";
import { starters, startContent } from "@/lib/starter";
import { matchRecipe, recipes, suggestedSpecialty } from "@/lib/site-recipes";
import { START_PHOTO_LIMIT, startWithPhotos } from "@/lib/photo-plan";
import { PHOTO_ACCEPT } from "@/lib/photo-limits";
import { incompleteOffer, moods, parseStartBrief, recommendedDesign } from "@/lib/start-brief";
import { BriefEntry, QuestionGuide, StartOptions } from "./start-options";
import { ExamplePreviewDialog } from "./example-preview-dialog";
import { clearProgress, readProgress, rememberSession, saveProgress, type PhotoPreview, type StartProgress } from "@/lib/start-photo";
import { useRestoredPhotos, useStartPhotos } from "@/hooks/use-start-photos";
import { exampleEditorHref } from "@/lib/start-path";
import { identitySchema, type Identity } from "@/lib/personalize";
import { ProfileCover } from "./profile-cover";
import { useAuth } from "./auth-provider";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import "./start-preview.css";

type StepProps = {
  initial: number;
  close: () => void;
  initialIdentity?: Identity;
  initialPhotos?: PhotoPreview[];
  onPrepared?: (id: string, slug: string, photos: PhotoPreview[]) => void;
  createDraft?: boolean;
  inline?: boolean;
};
export function QuickStart(props: StepProps) {
  const { user } = useAuth();
  // A change of account must also unmount the previous form and photo URLs.
  return <ResumeStart key={user?.uid ?? "guest"} {...props} owner={user?.uid ?? null} />;
}

function ResumeStart(props: StepProps & { owner: string | null }) {
  const [progress, setProgress] = useState(() => props.initialIdentity ? null : readProgress(props.owner));
  const restored = useRestoredPhotos(progress);
  if (restored.loading)
    return (
      <Dialog open onOpenChange={(open) => { if (!open) props.close(); }}>
        <DialogContent>
          <DialogTitle>작성 중인 내용 불러오기</DialogTitle>
          <DialogDescription role="status">이 탭에서 고른 사진을 준비하고 있어요.</DialogDescription>
        </DialogContent>
      </Dialog>
    );
  return (
    <StartForm
      {...props}
      key={progress?.id ?? "new"}
      initialPhotos={progress ? restored.photos : props.initialPhotos}
      progress={progress}
      restoreError={restored.error}
      reset={() => {
        clearProgress(props.owner);
        setProgress(null);
      }}
    />
  );
}

function StartForm({ initial, close, initialIdentity, initialPhotos, onPrepared, createDraft, inline, owner, progress, reset, restoreError }:
  StepProps & { owner: string | null; progress: StartProgress | null; reset: () => void; restoreError?: string }) {
  const router = useRouter();
  const [identity, setIdentity] = useState<Identity>(progress?.identity ?? initialIdentity ?? { name: "", specialty: "", tagline: "" });
  const recipe = matchRecipe(identity.specialty);
  const correction = suggestedSpecialty(identity.specialty);
  const mood = identity.preferences?.mood;
  const suggestion = mood && mood !== "auto" ? moods[mood].title + " 분위기" : recipe?.title;
  const design = recommendedDesign(identity);
  const recommended = starters.findIndex((s) => s.design.id === design);
  const [guide, setGuide] = useState<number | null>(null);
  const [beforeFill, rememberFill] = useState<Identity | null>(null);
  function fillBrief(value: Identity) {
    rememberFill(identity);
    setIdentity({ ...identity, ...value });
    setError("");
  }
  const [manual, setManual] = useState<number | null>(progress?.manual ?? (initialIdentity ? initial : null));
  const index = manual ?? (recommended >= 0 ? recommended : initial);
  const [choices, setChoices] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!choices) return;
    const center = () => {
      if (choices.scrollWidth <= choices.clientWidth) return;
      const selected = choices.children[4 * Math.floor(index / 4)];
      if (!selected) return;
      const box = selected.getBoundingClientRect();
      const row = choices.getBoundingClientRect();
      choices.scrollBy({ left: box.left - row.left - 4, behavior: "instant" });
    };
    const observer = new ResizeObserver(center);
    observer.observe(choices);
    center();
    return () => observer.disconnect();
  }, [choices, index]);
  const [error, setError] = useState("");
  const [saveBlocked, setSaveBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (guide !== null) {
      const key = ["name", "specialty", "tagline"][guide];
      formRef.current?.querySelector<HTMLInputElement>("input[name=" + key + "]")?.focus();
    }
  }, [guide]);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const dialog = formRef.current?.closest<HTMLElement>(".quick-dialog");
    if (!viewport || !dialog) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const keyboard = viewport.scale === 1 && window.innerHeight - viewport.height > 100;
        if (keyboard) {
          dialog.style.setProperty("--start-height", Math.floor(viewport.height * 0.96) + "px");
          dialog.style.setProperty("--start-center", (viewport.offsetTop + viewport.height / 2) + "px");
        } else {
          dialog.style.removeProperty("--start-height");
          dialog.style.removeProperty("--start-center");
        }
        const field = document.activeElement;
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ||
            field instanceof HTMLSelectElement) || !dialog.contains(field)) return;
        const box = field.getBoundingClientRect();
        const actions = dialog.querySelector(".start-next")?.getBoundingClientRect();
        const panel = field.closest(".start-fields")?.getBoundingClientRect();
        const top = Math.max(viewport.offsetTop, panel?.top ?? 0);
        let bottom = Math.min(viewport.offsetTop + viewport.height, panel?.bottom ?? Infinity);
        if (actions && actions.left < box.right && actions.right > box.left) bottom = Math.min(bottom, actions.top);
        if (box.top < top || box.bottom > bottom) {
          // A sticky footer is invisible to the browser's native focus scroll.
          // Keep the field clear of both the keyboard and the action buttons.
          field.scrollIntoView({ block: "center", behavior: "instant" });
          const after = field.getBoundingClientRect();
          if (inline && (after.bottom > viewport.offsetTop + viewport.height || after.top < viewport.offsetTop))
            window.scrollBy({ top: after.top - viewport.offsetTop - 28, behavior: "instant" });
        }
      });
    };
    dialog.addEventListener("focusin", fit);
    window.addEventListener("resize", fit);
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      cancelAnimationFrame(frame);
      dialog.removeEventListener("focusin", fit);
      window.removeEventListener("resize", fit);
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [inline]);
  const files = useRef<HTMLInputElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const [full, setFull] = useState(false);
  const { photos, photoError, add, cover, select, remove, reading, ordered } = useStartPhotos(initialPhotos, progress?.coverId);
  const [storageIssue, setStorageIssue] = useState(false);
  useEffect(() => {
    if (busy || reading || initialIdentity || submitting.current) return;
    if (!photos.length && !identity.name && !identity.tagline && !identity.specialty && !identity.preferences && manual === null) {
      clearProgress(owner);
      return;
    }
    let active = true;
    void saveProgress(owner, identity, manual, photos, cover?.id).catch(() => {
      if (active) setStorageIssue(true);
    });
    return () => { active = false; };
  }, [identity, manual, photos, reading, owner, cover?.id, initialIdentity, busy]);
  const template = starters[index].example;
  const c = template.content;
  const personal = !!(identity.name || identity.tagline || identity.specialty || identity.preferences || cover);
  const value = {
    preferences: identity.preferences,
    name: identity.name || (personal ? "나의 이름" : c.name),
    specialty: identity.specialty || (personal ? "" : c.specialty || c.industry),
    tagline: identity.tagline || (personal ? "" : c.tagline),
  };
  const images = ordered.map(({ id, width, height }) => ({ id, width, height }));
  const examples = starters.map(({ example }) =>
    startWithPhotos(startContent(example, personal ? value : undefined, true), images, identity.preferences),
  );
  const preview = full
    ? {
        ...template,
        content: examples[index],
        category: identity.specialty || (personal ? "내 홈페이지" : template.category),
        imageSources: {
          ...template.imageSources,
          ...Object.fromEntries(photos.map((photo) => [photo.id, photo.src])),
        },
      }
    : null;
  const locked = !!reading || busy;
  function chooseRecommended() {
    setManual(null);
    if (!choices || !window.matchMedia("(max-width: 800px)").matches) return;
    // Let the owner see the result while the form is below the fold.
    const next = choices.children[recommended];
    if (next instanceof HTMLButtonElement) next.focus({ preventScroll: true });
    if (inline) {
      choices.closest(".quick-art")?.scrollIntoView({ block: "start" });
      return;
    }
    choices.closest(".quick-flow")?.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  async function proceed(textOnly = false) {
    if (locked || submitting.current) return;
    setError("");
    setSaveBlocked(false);
    const parsed = identitySchema.safeParse(identity);
    if (!parsed.success) {
      setError("이름 또는 상호를 입력해 주세요.");
      return;
    }
    if (incompleteOffer(parsed.data)) {
      setGuide(null);
      setError("가격이나 설명을 적은 항목의 이름도 입력해 주세요.");
      const panel = formRef.current?.querySelector<HTMLDetailsElement>(".start-options");
      if (panel) panel.open = true;
      const row = identity.preferences?.offers?.find((item) => !item.title.trim() && (item.meta.trim() || item.description.trim()));
      if (row) {
        const title = document.getElementById("offer-" + row.id);
        title?.focus({ preventScroll: true });
        // Show both ways to resolve an incomplete item before the next tap.
        title?.scrollIntoView({ block: "center", behavior: "instant" });
      }
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const id = await rememberSession(parsed.data, textOnly ? [] : ordered, owner);
      if (onPrepared) onPrepared(id, template.slug, textOnly ? [] : ordered);
      else router.push(exampleEditorHref(template.slug, true) + "&setup=" + id);
      clearProgress(owner);
    } catch {
      submitting.current = false;
      setBusy(false);
      const hasPhotos = !textOnly && ordered.length > 0;
      setSaveBlocked(hasPhotos);
      setError(
        hasPhotos
          ? "사진을 임시 저장할 수 없어요. 다시 시도하거나 사진은 편집기에서 추가해 주세요."
          : "기기에 임시 저장할 수 없어요. 브라우저의 사이트 데이터 설정을 확인해 주세요.",
      );
    }
  }
  const title = "내 홈페이지 만들기";
  const help = "이름만 있어도 시작할 수 있어요. 업종을 적으면 표지와 구성을 추천해요.";
  const fields = (
    <>
        <form
          ref={formRef}
          onSubmit={(event) => {
            event.preventDefault();
            if (guide !== null && guide < 2) {
              if (!identity.name.trim()) {
                setError("이름 또는 상호를 입력해 주세요.");
                formRef.current?.querySelector<HTMLInputElement>("input[name=name]")?.focus();
                return;
              }
              setError("");
              setGuide(guide + 1);
              return;
            }
            void proceed();
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (!locked) void add(Array.from(e.dataTransfer.files));
          }}
        >
          <div className="quick-flow">
            <div className="quick-art">
              <button type="button" className="start-live" aria-label="선택한 표지 전체 보기" onClick={()=>setFull(true)} disabled={locked}>
                <ProfileCover content={examples[index]} src={cover?.src ?? template.hero} />
              </button>
              <div ref={setChoices} className="quick-choices" role="group" aria-label="디자인 8종 비교">
                {starters.map(({ example, design }, i) => (
                  <button
                    key={example.slug}
                    type="button"
                    aria-label={design.name}
                    aria-pressed={i === index}
                    onClick={() => setManual(i)}
                    disabled={busy}
                  >
                    <span className="mini-cover" aria-hidden="true">
                      <ProfileCover content={examples[i]} src={cover?.src ?? example.hero} />
                    </span>
                    <span>
                      {design.name}
                      {i === index && <Check aria-hidden size={13} />}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="start-fields" data-question={guide ?? undefined}>
              <div className="start-title">
                {inline ? <h1 id="start-heading">{title}</h1> : <DialogTitle>{title}</DialogTitle>}
                <button type="button" ref={previewButton} onClick={() => setFull(true)} disabled={locked}>
                  전체 보기 ↗
                </button>
              </div>
              {inline ? <p id="start-help">{help}</p> : <DialogDescription>{help}</DialogDescription>}
              {progress && guide === null && (
                <div className="start-resumed">
                  <span role="status">이 탭에서 작성하던 내용을 불러왔어요.</span>
                  <button type="button" disabled={locked} onClick={() => {
                    if (window.confirm("이 탭에 임시 보관한 글과 사진을 지우고 새로 시작할까요?")) reset();
                  }}>새로 시작</button>
                </div>
              )}
              {restoreError && <p className="field-error" role="alert">임시 사진을 불러오지 못했어요. 다시 선택해 주세요.</p>}
              {storageIssue && <p className="field-error" role="alert">이 탭에 임시 저장할 수 없어요. 창을 닫기 전에 초안을 만들어 주세요.</p>}
              <div className="start-methods" hidden={guide !== null}>
                <BriefEntry disabled={busy} update={fillBrief} />
                <button type="button" disabled={locked} onClick={() => { setError(""); setGuide(0); }}>
                  한 칸씩 안내받기
                </button>
              </div>
              {guide !== null && <QuestionGuide step={guide} disabled={locked}
                change={(step) => { setGuide(step); setError(""); }} />}
              {beforeFill && (
                <div className="start-resumed">
                  <span role="status">문장을 나눴어요. 상호와 업종을 확인해 주세요.</span>
                  <button type="button" disabled={busy} onClick={() => {
                    setIdentity({ ...identity, name: beforeFill.name, specialty: beforeFill.specialty, tagline: beforeFill.tagline });
                    rememberFill(null);
                  }}>되돌리기</button>
                </div>
              )}
              {(["name", "specialty", "tagline"] as const).map((key, i) => (
                <label key={key} hidden={guide !== null && guide !== i}>
                  <span>
                    {["이름 또는 상호", "직업 또는 업종", "한 줄 소개"][i]}
                    {i > 0 && <small>선택</small>}
                  </span>
                  <input
                    name={key}
                    enterKeyHint={i === 2 ? "done" : guide !== null ? "next" : "enter"}
                    required={i === 0}
                    maxLength={[30, 60, 80][i]}
                    value={identity[key]}
                    disabled={busy}
                    list={i === 1 ? "suggested-industries" : undefined}
                    placeholder={
                      i === 1
                        ? "예) 카페, 강사, 미용실"
                        : i === 0
                          ? "예) 한낮의 정원"
                          : "예) 매일 아침 직접 빵을 굽습니다"
                    }
                    onPaste={key === "name" ? (e) => {
                      if (identity.name || identity.specialty || identity.tagline) return;
                      const parsed = parseStartBrief(e.clipboardData.getData("text"));
                      if (!parsed) return;
                      e.preventDefault();
                      fillBrief(parsed);
                    } : undefined}
                    onChange={(e) => {
                      rememberFill(null);
                      setIdentity({ ...identity, [key]: e.target.value });
                      setError("");
                    }}
                  />
                  {i === 1 && (
                    <datalist id="suggested-industries">
                      {recipes.map((r) => (
                        <option key={r.title} value={r.title} />
                      ))}
                    </datalist>
                  )}
                </label>
              ))}
              {correction && (guide === null || guide === 1) && (
                <div className="start-resumed start-spelling" role="status">
                  <span>업종 표기를 확인해 주세요.</span>
                  <button type="button" disabled={busy} onClick={() => {
                    setIdentity({ ...identity, specialty: correction });
                    formRef.current?.querySelector<HTMLInputElement>("input[name=specialty]")?.focus();
                  }}>‘{correction}’ 적용</button>
                </div>
              )}
              {(guide === null || guide === 0) && identity.name.length > 15 && !/\s/.test(identity.name) && (
                <p className="start-local">긴 이름은 단어 사이를 띄우면 휴대폰에서 읽기 편해요.</p>
              )}
              <button
                className="start-add-photo"
                type="button"
                disabled={locked || photos.length === START_PHOTO_LIMIT}
                onClick={() => files.current?.click()}
              >
                {photos.length ? <ImagePlus size={18} /> : <Camera size={19} />}
                {reading || (photos.length ? "사진 더 넣기 · " + photos.length + "장" : "내 사진 넣기")}
                <small>최대 {START_PHOTO_LIMIT}장</small>
              </button>
              {!!cover && (
                <div className="start-thumbs">
                  {photos.map((item, i) => (
                    <div key={item.id}>
                      <button
                        aria-label={i + 1 + "번째 사진을 대표로 선택"}
                        aria-pressed={cover === item}
                        type="button"
                        disabled={locked}
                        onClick={() => select(item.id)}
                      >
                        <img src={item.src} alt="" />
                        {cover === item && <span>대표</span>}
                      </button>
                      <button
                        aria-label={i + 1 + "번째 사진 빼기"}
                        type="button"
                        disabled={locked}
                        onClick={() => remove(item)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="start-hint" role="status">
                {reading ||
                  (cover
                    ? "사진을 누르면 대표로 선택돼요. 초안을 만들 때만 업로드해요."
                    : recipe ? "사진이 없으면 업종에 맞는 그림으로 시작해요." : "선택 사항이에요. 나중에 추가해도 돼요.")}
              </div>
              {!initialIdentity && !storageIssue && <p className="start-local">입력한 내용은 이 탭에서 1시간 동안 이어 쓸 수 있어요.</p>}
              {photoError && (
                <div className="field-error" role="alert">
                  {photoError}
                </div>
              )}
              <StartOptions
                disabled={busy}
                value={identity.preferences}
                change={(preferences) => { setError(""); setIdentity({ ...identity, preferences }); }}
                serviceLabel={examples[index].navigation?.names.services || "서비스"}
                gallery={examples[index].projects.length > 0}
                about={!!examples[index].about}
              />
              {suggestion && recommended >= 0 && (
                <div className="start-recipe">
                  <button type="button" disabled={busy} aria-pressed={index === recommended} onClick={chooseRecommended}>
                    {suggestion} 추천 · {starters[recommended].design.name}{" "}
                    {index === recommended ? <Check size={16} /> : <ArrowRight size={15} />}
                  </button>
                  {recipe && <span>{recipe.examples}</span>}
                  <small>내용이 있는 영역부터 보여요.</small>
                </div>
              )}
            </div>
          </div>
          <div className="start-next">
            {error && (
              <div className="field-error" role="alert">
                {error}
                {saveBlocked && ordered.length > 0 && (
                  <button
                    className="start-back"
                    type="button"
                    disabled={locked}
                    onClick={() => void proceed(true)}
                  >
                    사진은 나중에 넣고 글만 이어가기
                  </button>
                )}
              </div>
            )}
            <button className="mp-cta" type="submit" disabled={locked}>
              {busy ? "준비 중…" : guide === 0 ? "다음 · 업종" : guide === 1 ? "다음 · 한 줄 소개" : createDraft ? "비공개 초안 만들기" : "편집기로 이어가기"}
              <ArrowRight size={19} />
            </button>
            {onPrepared ? (
              <button className="start-back" type="button" disabled={busy} onClick={close}>
                {inline ? "디자인 예시 둘러보기 ↓" : "디자인 목록으로"}
              </button>
            ) : (
              <Link href="/dashboard/editor">입력 없이 디자인 고르기</Link>
            )}
          </div>
        </form>
        <input
          hidden
          aria-label="시작 사진 고르기"
          ref={files}
          type="file"
          multiple
          accept={PHOTO_ACCEPT}
          onChange={(e) => {
            void add(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        {full && (
          <ExamplePreviewDialog
            example={preview}
            personal={personal}
            opener={previewButton}
            onClose={() => setFull(false)}
            footer={
              <button type="button" className="start-compare-back" onClick={() => setFull(false)}>
                표지 비교로 돌아가기
              </button>
            }
          />
        )}
    </>
  );
  if (inline) {
    return (
      <section className="quick-inline quick-dialog guided-start" aria-labelledby="start-heading" aria-describedby="start-help">
        {fields}
      </section>
    );
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
      <DialogContent
        className="quick-dialog guided-start"
        onOpenAutoFocus={(e) => {
          if (window.innerWidth <= 760) e.preventDefault();
        }}
      >
        {fields}
      </DialogContent>
    </Dialog>
  );
}
