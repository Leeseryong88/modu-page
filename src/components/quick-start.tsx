"use client";
import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Camera, Check, ImagePlus, X } from "lucide-react";
import { starters, startContent } from "@/lib/starter";
import { matchRecipe, recipes } from "@/lib/site-recipes";
import { START_PHOTO_LIMIT, startWithPhotos } from "@/lib/photo-plan";
import { PHOTO_ACCEPT } from "@/lib/photo-limits";
import { ExamplePreviewDialog } from "./example-preview-dialog";
import { rememberSession, type PhotoPreview } from "@/lib/start-photo";
import { useStartPhotos } from "@/hooks/use-start-photos";
import { exampleEditorHref } from "@/lib/start-path";
import { identitySchema, type Identity } from "@/lib/personalize";
import { ProfileCover } from "./profile-cover";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import "./start-preview.css";

type StepProps = {
  initial: number;
  close: () => void;
  initialIdentity?: Identity;
  initialPhotos?: PhotoPreview[];
  onPrepared?: (id: string, slug: string) => void;
};
export function QuickStart({ initial, close, initialIdentity, initialPhotos, onPrepared }: StepProps) {
  const router = useRouter();
  const [index, setIndex] = useState(initial);
  const [choices, setChoices] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!choices) return;
    const center = () => {
      if (choices.scrollWidth <= choices.clientWidth) return;
      const selected = choices.children[index];
      if (!selected) return;
      const box = selected.getBoundingClientRect();
      const row = choices.getBoundingClientRect();
      choices.scrollBy({ left: box.left - row.left + (box.width - row.width) / 2, behavior: "instant" });
    };
    const observer = new ResizeObserver(center);
    observer.observe(choices);
    center();
    return () => observer.disconnect();
  }, [choices, index]);
  const [identity, setIdentity] = useState(initialIdentity ?? { name: "", specialty: "", tagline: "" });
  const [error, setError] = useState("");
  const [saveBlocked, setSaveBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const [full, setFull] = useState(false);
  const { photos, photoError, add, cover, select, remove, reading, ordered } = useStartPhotos(initialPhotos);
  const template = starters[index].example;
  const c = template.content;
  const recipe = matchRecipe(identity.specialty);
  const recommended = starters.findIndex((s) => s.design.id === recipe?.design);
  const personal = !!(identity.name || identity.tagline || identity.specialty || cover);
  const value = {
    name: identity.name || (personal ? "나의 이름" : c.name),
    specialty: identity.specialty || (personal ? "" : c.specialty || c.industry),
    tagline: identity.tagline || (personal ? "" : c.tagline),
  };
  const images = ordered.map(({ id, width, height }) => ({ id, width, height }));
  const examples = starters.map(({ example }) =>
    startWithPhotos(startContent(example, personal ? value : undefined, true), images),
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
    setIndex(recommended);
    if (!choices || !window.matchMedia("(max-width: 800px)").matches) return;
    // Let the owner see the result while the form is below the fold.
    const next = choices.children[recommended];
    if (next instanceof HTMLButtonElement) next.focus({ preventScroll: true });
    choices.closest(".quick-flow")?.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  async function proceed(textOnly = false) {
    if (locked) return;
    setError("");
    setSaveBlocked(false);
    const parsed = identitySchema.safeParse(identity);
    if (!parsed.success) {
      setError("이름 또는 상호를 입력해 주세요.");
      return;
    }
    setBusy(true);
    try {
      const id = await rememberSession(parsed.data, textOnly ? [] : ordered);
      if (onPrepared) onPrepared(id, template.slug);
      else router.push(exampleEditorHref(template.slug, true) + "&setup=" + id);
    } catch {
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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        className="quick-dialog guided-start"
        onOpenAutoFocus={(e) => {
          if (window.innerWidth <= 760) e.preventDefault();
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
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
                    onClick={() => setIndex(i)}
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
            <div className="start-fields">
              <div className="start-title">
                <DialogTitle>내 이름으로 미리 보기</DialogTitle>
                <button type="button" ref={previewButton} onClick={() => setFull(true)} disabled={locked}>
                  전체 보기 ↗
                </button>
              </div>
              <DialogDescription>내 사진과 이름을 넣고 여덟 가지 표지를 비교해 보세요.</DialogDescription>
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
                    : "여러 장을 고르면 표지·소개·갤러리에 나눠 놓아요.")}
              </div>
              {photoError && (
                <div className="field-error" role="alert">
                  {photoError}
                </div>
              )}
              {(["name", "specialty", "tagline"] as const).map((key, i) => (
                <label key={key}>
                  <span>
                    {["이름 또는 상호", "직업 또는 업종", "한 줄 소개"][i]}
                    {i > 0 && <small>선택</small>}
                  </span>
                  <input
                    required={i === 0}
                    maxLength={[30, 60, 80][i]}
                    value={identity[key]}
                    disabled={busy}
                    list={i === 1 ? "suggested-industries" : undefined}
                    placeholder={
                      i === 1
                        ? "예) 카페, 강사, 미용실"
                        : i === 0
                          ? c.name
                          : "예) 매일 아침 직접 빵을 굽습니다"
                    }
                    onChange={(e) => {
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
              {recipe && recommended >= 0 && (
                <div className="start-recipe">
                  <button type="button" disabled={busy} onClick={chooseRecommended}>
                    {recipe.title} 추천 · {starters[recommended].design.name}{" "}
                    {index === recommended ? <Check size={16} /> : <ArrowRight size={15} />}
                  </button>
                  <span>{recipe.examples}</span>
                  <small>내용을 채운 영역이 이 순서로 표시돼요.</small>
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
              {busy ? "미리보기 준비 중…" : "편집기로 이어가기"}
              <ArrowRight size={19} />
            </button>
            {onPrepared ? (
              <button className="start-back" type="button" disabled={busy} onClick={close}>
                디자인 목록으로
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
      </DialogContent>
    </Dialog>
  );
}
