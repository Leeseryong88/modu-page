"use client";
import { useImperativeHandle, type Ref, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import {
  ImagePlus,
  Layers3,
  PencilLine,
  LayoutList,
  Upload,
  X,
  PanelsTopLeft,
  LayoutTemplate,
  Crop,
  Sparkles,
  Images,
} from "lucide-react";
import {
  DesignPresets,
  SiteBuilder,
  type ChangeSite,
  type DesignTools,
  type SectionTools,
} from "./site-builder";
import { SharingSettings } from "./sharing";
import type { BadgeFor } from "./guide-panels";
import { ContentPanel, type MediaTools } from "./content-panel";
import { galleryTarget, photoCount, restoreSection } from "@/lib/section-edit";
import { MAX_PHOTOS, labelFor, sectionView, illustrationFor, type SitePart } from "@/lib/site-structure";
import { IMAGE_DRAG_TYPE, type ImageTarget } from "@/lib/image-layout";
import { mediaUrl } from "@/lib/media";
import { PHOTO_ACCEPT, PHOTO_LIMIT_MB } from "@/lib/photo-limits";
import { uploadLibraryImage } from "@/lib/upload-image";
import type { SiteContent, SiteImage } from "@/lib/schema";
import { Button } from "./ui/button";

export type SidebarTab = "menu" | "templates" | "images" | "structure" | "content" | "sharing";
export type DropDestination = "gallery" | ((image: SiteImage) => void);

function placedPhoto(c: SiteContent, target: ImageTarget) {
  if (target === "hero" || target === "logo") return c[target];
  if (target === "about" || target === "career" || target === "schedule")
    return illustrationFor(c, c.sectionPhotos?.[target], { about: 0, career: 1, schedule: 2 }[target]);
  if (target.startsWith("service:")) {
    const i = c.services.findIndex((s) => "service:" + s.id === target);
    return i < 0 ? null : illustrationFor(c, c.services[i].image, i);
  }
  return c.projects.find((p) => "project:" + p.id === target)?.image;
}

export function EditorSidebar({
  guide,
  menu,
  objectTools,
  objectType,
  layout,
  writing,
  content,
  ownerId,
  tab,
  setTab,
  open,
  setOpen,
  disabled,
  images,
  part,
  issues,
  media,
  picking,
  pickTarget,
  cancelPick,
  onSelect,
  onUpload,
  onJump,
  change,
  choose,
  addPhotos,
  onBusy,
  loading,
  libraryError,
  hasMore,
  loadMore,
  tools,
  design,
  fileDrop,
  draftFiles,
  solo,
  expand,
  arranging,
  setArranging,
  reviewArrangement,
  polish,
  showPage,
}: {
  menu: ReactNode;
  guide?: {
    badge: BadgeFor;
    top: ReactNode;
    step: string;
    title: string;
    industry?: string;
    body?: ReactNode;
    tip: string;
    after?: ReactNode;
    bottom: ReactNode;
  };
  writing: boolean;
  objectTools?: ReactNode;
  objectType?: "text" | "image";
  layout: () => void;
  solo?: string;
  expand: () => void;
  arranging: boolean;
  setArranging: (next: boolean) => void;
  reviewArrangement: (selection: SiteImage[]) => void;
  polish: () => void;
  showPage: () => void;
  draftFiles: ReactNode;
  tools: SectionTools & { sampleImages?: string[] };
  design: DesignTools;
  fileDrop: Ref<(files: File[], destination?: DropDestination) => void>;
  content: SiteContent;
  ownerId: string;
  tab: SidebarTab;
  setTab: (tab: SidebarTab) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  disabled: boolean;
  images: SiteImage[];
  part: SitePart;
  issues: { path: string; message: string }[];
  media: MediaTools;
  picking: string;
  pickTarget?: ImageTarget;
  cancelPick: () => void;
  onSelect: (image: SiteImage) => void;
  onUpload: (image: SiteImage) => void;
  onJump: (id: SitePart, path?: string) => void;
  choose: (id: SitePart) => void;
  change: ChangeSite;
  addPhotos: (images: SiteImage[]) => void;
  onBusy: (delta: number) => void;
  loading: boolean;
  libraryError: string;
  hasMore: boolean;
  loadMore: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
    const body = panel.current?.querySelector(".sidebar-body");
    if (body) body.scrollTop = 0;
  }, [tab, part, guide?.step, picking, solo]);
  // Reuse the exact same controlled field in compact and full editing modes.
  // Keeping it mounted preserves IME composition and the caret.
  useLayoutEffect(() => {
    const box = panel.current?.querySelector<HTMLElement>(".content-panel");
    if (!box || !solo) return;
    const input = box.querySelector<HTMLElement>('[data-field="' + CSS.escape(solo) + '"]');
    const target =
      solo === "layout"
        ? box.querySelector<HTMLElement>(".section-layout")
        : input?.closest<HTMLElement>(
            /^(actions|links)\./.test(solo) ? ".cp-row" : ".cp-field,.cp-photo,.cp-check,.cp-select",
          );
    if (!target) return;
    const branches: HTMLElement[] = [];
    for (let parent = target.parentElement; parent && box.contains(parent); parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
      parent.dataset.soloBranch = "";
      branches.push(parent);
    }
    if (target instanceof HTMLDetailsElement) target.open = true;
    target.dataset.soloTarget = "";
    return () => {
      delete target.dataset.soloTarget;
      for (const ancestor of branches) delete ancestor.dataset.soloBranch;
    };
  }, [solo, part, tab, content]);
  const gallery = galleryTarget(content, part);
  const galleryContent = sectionView(content, gallery);
  const privatePane =
    tab === "images" && !picking && gallery !== "hero" && content.navigation?.hidden.includes(gallery)
      ? gallery
      : null;
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [inFlight, setInFlight] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadLock = useRef(false);
  const [choosingPhotos, setBulk] = useState(false);
  // Suspend multiple selection while replacing a single photo. Keep the
  // owner's selection available when returning to the gallery.
  const bulk = choosingPhotos && !objectTools && !picking && !privatePane && !guide && !arranging;
  const [chosen, setChosen] = useState<SiteImage[]>([]);
  const [retry, setRetry] = useState<File[]>([]);
  const scope = part + ":" + (pickTarget ?? (arranging ? "arrange" : "gallery"));
  const [lastScope, setLastScope] = useState("");
  const [direct, setDirect] = useState(false);
  const [retryPlace, setRetryPlace] = useState<DropDestination>();
  const used = new Set(galleryContent.projects.map((row) => row.image?.id));
  const space = MAX_PHOTOS - photoCount(content);
  const sampleIds = new Set(tools.sampleImages);
  const selectable = arranging ? images.filter((image) => !sampleIds.has(image.id)) : images;
  const pending = arranging
    ? chosen.filter((image) => !sampleIds.has(image.id))
    : chosen.filter((image) => !used.has(image.id));
  const limit = arranging ? MAX_PHOTOS : space;
  const atLimit = !picking && (bulk || arranging) && pending.length >= limit;
  const selectedIds = new Set(pending.map((image) => image.id));
  const cancelled = useRef(false);
  async function upload(files: File[], destination?: DropDestination) {
    const place = typeof destination === "function" ? destination : undefined;
    const intoGallery =
      !picking &&
      !arranging &&
      !privatePane &&
      !place &&
      !objectTools &&
      (destination === "gallery" || direct || !!guide);
    if (disabled || uploadLock.current || !files.length) return;
    setLastScope(scope);
    if (picking && files.length > 1) {
      setErrors(["사진 한 장을 선택하세요."]);
      return;
    }
    if (files.length > MAX_PHOTOS) {
      setErrors(["한 번에 최대 60장까지 선택하세요."]);
      return;
    }
    if (arranging && !picking && files.length + pending.length > MAX_PHOTOS) {
      setErrors([
        pending.length === MAX_PHOTOS
          ? "사진을 더 올리려면 먼저 선택한 사진을 해제해 주세요."
          : "이번에는 " + (MAX_PHOTOS - pending.length) + "장 더 선택할 수 있어요.",
      ]);
      return;
    }
    uploadLock.current = true;
    cancelled.current = false;
    setInFlight({});
    setUploading(true);
    onBusy(1);
    setErrors([]);
    setRetry([]);
    setRetryPlace(() => destination);
    const added: (SiteImage | undefined)[] = Array(files.length);
    const failed: File[] = [];
    const failures: string[] = [];
    let cursor = 0,
      done = 0;
    const update = () => setUploadMessage(`${files.length}장 중 ${done}장 처리 · 실패 ${failed.length}장`);
    async function worker() {
      while (cursor < files.length && !cancelled.current) {
        const index = cursor++,
          file = files[index];
        try {
          const progress = (stage: string) =>
            setInFlight((old) => ({ ...old, [index]: file.name + " · " + stage }));
          progress("대기 중");
          const image = await uploadLibraryImage(file, progress);
          added[index] = image;
          onUpload(image);
        } catch (error) {
          failed.push(file);
          failures.push(file.name + " · " + (error as Error).message);
        }
        setInFlight((old) => {
          const next = { ...old };
          delete next[index];
          return next;
        });
        done++;
        update();
      }
    }
    try {
      update();
      await Promise.all([worker(), worker()]);
      const saved = added.filter((image): image is SiteImage => !!image);
      if (place && saved[0]) place(saved[0]);
      else if (picking && saved[0]) onSelect(saved[0]);
      if (arranging && !picking && saved.length) setChosen((old) => [...old, ...saved]);
      const inserted = !picking && intoGallery ? saved.slice(0, space) : [];
      if (inserted.length) addPhotos(inserted);
      const remaining = [...failed, ...files.slice(cursor)];
      setRetry(remaining);
      setErrors(failures);
      setUploadMessage(
        `보관함에 ${saved.length}장 등록` +
          (intoGallery ? ` · 갤러리에 ${inserted.length}장 추가` : "") +
          (remaining.length ? ` · 미등록 ${remaining.length}장` : ""),
      );
    } finally {
      uploadLock.current = false;
      setUploading(false);
      onBusy(-1);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  useImperativeHandle(fileDrop, () => (files, destination) => void upload(files, destination));
  useLayoutEffect(() => {
    if (!pickTarget) return;
    const current =
      pickTarget === "logo" ? ".work-canvas " : '.work-canvas [data-part="' + CSS.escape(part) + '"] ';
    const picture = panel.current?.parentElement?.querySelector<HTMLElement>(
      current + '[data-picture="' + CSS.escape(pickTarget) + '"]',
    );
    picture?.setAttribute("data-photo-selected", "");
    return () => picture?.removeAttribute("data-photo-selected");
  }, [pickTarget, part]);
  const galleryTools = (
    <>
      <button
        type="button"
        className="guided-command"
        disabled={disabled}
        aria-pressed={arranging}
        onClick={() => {
          setArranging(!arranging);
          setChosen([]);
          setBulk(false);
        }}
      >
        <Images />
        {arranging ? "자동 배치 취소" : "사진 자동 배치"}
      </button>
      {arranging ? (
        <p className="sidebar-help">
          새 사진을 올리거나 아래에서 내 사진을 골라주세요. 적용하기 전에 위치를 확인할 수 있어요.
        </p>
      ) : (
        <>
          {guide && <p className="sidebar-help">사진을 고르거나 여러 장을 한 번에 올리세요.</p>}
          {!privatePane && !guide && (
            <label className="direct-upload">
              <input
                type="checkbox"
                checked={direct}
                disabled={disabled}
                onChange={(event) => setDirect(event.target.checked)}
              />
              ‘{labelFor(content, gallery)}’에 바로 추가
            </label>
          )}
          {(direct || guide || bulk) && (
            <p className="upload-space">
              전체 갤러리 {photoCount(content)}/{MAX_PHOTOS}장 · 남은 칸을 넘는 사진은 보관함에만 저장됩니다.
            </p>
          )}
        </>
      )}
    </>
  );
  const picked = pickTarget && placedPhoto(sectionView(content, part), pickTarget);
  return (
    <aside
      ref={panel}
      className={`editor-sidebar ${open ? "sidebar-open" : ""}`}
      aria-label="홈페이지 편집 도구"
    >
      {guide?.top ?? (
        <nav className="sidebar-tabs" aria-label="편집 도구 선택">
          {(
            [
              ["images", "사진", ImagePlus],
              ["content", "내용", PencilLine],
              ["structure", "구성", LayoutList],
              ["templates", "디자인", Layers3],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              type="button"
              key={value}
              aria-pressed={open && tab === value}
              aria-expanded={open && tab === value}
              disabled={disabled || uploading}
              onClick={() => {
                setTab(value);
                setOpen(tab !== value || !open || !!picking);
              }}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
          {!design.candidate && !picking && tab !== "sharing" && (
            <button className="canvas-layout" type="button" disabled={disabled} onClick={layout}>
              <LayoutTemplate />
              배치
            </button>
          )}
          <button className="canvas-map" type="button" disabled={disabled} onClick={showPage}>
            <PanelsTopLeft />
            전체 보기
          </button>
        </nav>
      )}
      {open && (!writing || guide) && (
        <div
          className="sidebar-body"
          key={tab + (tab === "content" ? (guide?.step ?? part) : "") + picking + (objectType ?? "")}
          {...(guide &&
            tab === "content" && {
              role: "group",
              tabIndex: -1,
              "aria-label": guide.title + " 편집",
              "aria-describedby": guide.tip ? "guide-step-tip" : undefined,
            })}
        >
          {guide && tab === "content" && guide.tip && (
            <p className="gs-tip" id="guide-step-tip">
              {guide.tip}
            </p>
          )}
          {!guide && (
            <div className="sidebar-heading">
              <div>
                <span>사이트 편집</span>
                <h2>
                  {objectType === "text"
                    ? "선택한 글상자"
                    : objectType === "image"
                      ? "선택한 사진"
                      : tab === "templates"
                        ? "디자인 고르기"
                        : tab === "images"
                          ? picking
                            ? picking + " 선택"
                            : "사진 보관함"
                          : tab === "structure"
                            ? "페이지 구성"
                            : tab === "sharing"
                              ? "공유 및 검색 설정"
                              : tab === "menu"
                                ? "이름과 메뉴"
                                : labelFor(content, part) + " 편집"}
                </h2>
              </div>
              {objectType === "image" && (
                <button
                  type="button"
                  className="object-replace"
                  disabled={disabled}
                  onClick={() => {
                    const upload = panel.current?.querySelector<HTMLElement>(".library-upload");
                    upload?.querySelector("button")?.focus({ preventScroll: true });
                    upload?.scrollIntoView({ block: "start" });
                  }}
                >
                  <ImagePlus size={16} /> 사진 교체
                </button>
              )}
              {solo && tab === "content" && (
                <button className="single-expand" onClick={expand}>
                  영역 전체
                </button>
              )}
              <button
                className="sidebar-close"
                disabled={uploading}
                data-solo={solo && tab === "content" ? "" : undefined}
                onClick={() => setOpen(false)}
                aria-label={solo && tab === "content" ? "편집 완료" : "편집 도구 접기"}
              >
                {solo && tab === "content" ? "완료" : <X size={20} />}
              </button>
            </div>
          )}
          {objectTools}
          {privatePane && !arranging && !objectTools && (
            <div className="sidebar-private">
              갤러리가 홈페이지에 표시되지 않아요.
              <button
                disabled={disabled}
                onClick={() => {
                  change((c) => restoreSection(c, privatePane));
                  onJump(privatePane);
                }}
              >
                갤러리 복구
              </button>
            </div>
          )}
          {tab === "sharing" && (
            <button className="share-cancel-pick" onClick={() => setTab("content")}>
              편집으로 돌아가기
            </button>
          )}
          {tab === "sharing" && (
            <SharingSettings
              content={content}
              ownerId={ownerId}
              disabled={disabled}
              media={media}
              change={change}
            />
          )}
          {tab === "menu" && menu}
          {tab === "content" &&
            !objectTools &&
            (guide?.body ?? (
              <ContentPanel
                guided={!!guide}
                badge={guide?.badge}
                industry={guide?.industry}
                content={content}
                ownerId={ownerId}
                part={part}
                disabled={disabled}
                issues={issues}
                media={media}
                change={change}
                jump={onJump}
              />
            ))}
          {tab === "templates" && (
            <fieldset disabled={disabled} className="sidebar-fieldset">
              <button className="guided-command" disabled={!!design.candidate} onClick={polish}>
                <Sparkles />
                디자인 다듬기
              </button>
              <DesignPresets
                design={design}
                content={content}
                ownerId={ownerId}
                change={change}
                choose={choose}
              />
            </fieldset>
          )}
          {tab === "images" && (
            <>
              {picking ? (
                <>
                  <p className="sidebar-help">새 사진 한 장을 올리거나 보관함에서 골라주세요.</p>
                  {picked && pickTarget && !guide && (
                    <button
                      className="edit-crop"
                      disabled={disabled}
                      onClick={() => media.crop(pickTarget, picked)}
                    >
                      <img src={mediaUrl(ownerId, picked, undefined, "thumb")} alt="선택한 사진" />
                      <Crop size={17} /> 구도 조절
                    </button>
                  )}
                  <button className="share-cancel-pick" disabled={disabled} onClick={cancelPick}>
                    {solo && pickTarget !== "share" ? "사진 설정으로 돌아가기" : "사진 선택 취소"}
                  </button>
                </>
              ) : objectType === "image" ? (
                <p className="sidebar-help">아래 사진을 누르면 선택한 사진만 바뀌어요.</p>
              ) : guide || arranging ? (
                galleryTools
              ) : (
                <div className="shelf-options">
                  <p className="sidebar-help">
                    {direct && !privatePane
                      ? "선택한 사진을 갤러리에 추가해요."
                      : bulk
                        ? "갤러리에 넣을 사진을 선택하세요."
                        : "사진을 누르거나 원하는 곳에 끌어 놓으세요."}
                  </p>
                  {!bulk && (
                    <details>
                      <summary>갤러리 · 자동 배치</summary>
                      {galleryTools}
                    </details>
                  )}
                </div>
              )}
              <div
                className="library-upload"
                onDragOver={(event) => {
                  if (!disabled && !uploading && event.dataTransfer.types.includes("Files"))
                    event.preventDefault();
                }}
                onDrop={(event) => {
                  if (event.dataTransfer.files.length) {
                    event.preventDefault();
                    void upload(Array.from(event.dataTransfer.files));
                  }
                }}
              >
                <Upload size={23} />
                <strong>{picking ? picking + " 교체" : "사진을 여기에 놓으세요"}</strong>
                <span>
                  JPG · PNG · WebP · HEIC · HEIF
                  <br />
                  장당 {PHOTO_LIMIT_MB}MB{!picking && " · 한 번에 60장"}
                  <br />큰 사진은 화질을 유지하도록 자동으로 줄여요.
                </span>
                <Button
                  variant="outline"
                  disabled={disabled || uploading}
                  onClick={() => fileInput.current?.click()}
                >
                  {guide || picking
                    ? "사진 업로드"
                    : direct && !objectTools && !privatePane
                      ? "갤러리에 올리기"
                      : "보관함에 올리기"}
                </Button>
                <input
                  ref={fileInput}
                  className="sr-only"
                  type="file"
                  accept={PHOTO_ACCEPT}
                  multiple={!picking}
                  aria-label="보관함에 사진 업로드"
                  disabled={disabled || uploading}
                  onChange={(event) => void upload(Array.from(event.target.files ?? []))}
                />
              </div>
              {lastScope === scope && uploadMessage && (
                <p className="sidebar-help" role="status">
                  {uploadMessage}
                </p>
              )}
              {uploading && (
                <ul className="upload-progress">
                  {Object.entries(inFlight).map(([index, status]) => (
                    <li key={index}>{status}</li>
                  ))}
                </ul>
              )}
              {uploading && (
                <button
                  className="batch-button"
                  onClick={() => {
                    cancelled.current = true;
                    setUploadMessage("현재 파일을 마치고 중단합니다.");
                  }}
                >
                  남은 업로드 중단
                </button>
              )}
              {lastScope === scope && !!retry.length && (
                <button
                  className="batch-button"
                  disabled={disabled}
                  onClick={() => void upload(retry, retryPlace)}
                >
                  미등록 {retry.length}장 다시 시도
                </button>
              )}
              {lastScope === scope && !!errors.length && (
                <ul className="library-errors" role="alert">
                  {errors.map((message, i) => (
                    <li key={i}>{message}</li>
                  ))}
                </ul>
              )}
              <div className="library-count">
                <strong>
                  내 이미지 <span>{selectable.length}</span>
                </strong>
                {arranging && !picking ? (
                  <button
                    className="batch-button"
                    disabled={disabled || !selectable.length}
                    onClick={() => setChosen(pending.length ? [] : selectable.slice(0, MAX_PHOTOS))}
                  >
                    {pending.length
                      ? "선택 해제"
                      : selectable.length > MAX_PHOTOS
                        ? "앞 " + MAX_PHOTOS + "장 선택"
                        : "모두 선택"}
                  </button>
                ) : (
                  !picking &&
                  !privatePane &&
                  !objectTools && (
                    <button
                      className="batch-button"
                      disabled={disabled}
                      onClick={() => {
                        setBulk(!bulk);
                        setChosen([]);
                      }}
                    >
                      {bulk ? "선택 취소" : "여러 장 선택"}
                    </button>
                  )
                )}
              </div>
              {bulk && !picking && !arranging && !privatePane && !objectTools && (
                <div className="photo-actions">
                  <button
                    disabled={disabled}
                    onClick={() => setChosen(images.filter((image) => !used.has(image.id)).slice(0, space))}
                  >
                    보이는 사진 모두 선택
                  </button>
                  <button
                    disabled={disabled || !pending.length || !space}
                    onClick={() => {
                      addPhotos(pending.slice(0, space));
                      setChosen([]);
                      setBulk(false);
                      setOpen(false);
                    }}
                  >
                    {Math.min(space, pending.length)}장 추가
                  </button>
                </div>
              )}
              {atLimit && limit > 0 && (
                <p role="status" className="upload-space">
                  {limit}장을 선택했어요. 다른 사진을 고르려면 선택한 사진을 한 번 더 누르세요.
                </p>
              )}
              <div className="library-grid">
                {selectable.map((image, index) => (
                  <button
                    type="button"
                    key={image.id}
                    disabled={
                      disabled ||
                      (!objectTools && atLimit && !selectedIds.has(image.id)) ||
                      (!objectTools &&
                        !picking &&
                        !arranging &&
                        !privatePane &&
                        (bulk || direct || !!guide) &&
                        (used.has(image.id) || !space))
                    }
                    draggable={!disabled && !bulk && !arranging}
                    aria-pressed={!picking && (bulk || arranging) && selectedIds.has(image.id)}
                    aria-label={`보관함 사진 ${index + 1} 선택 · ${sampleIds.has(image.id) ? "예시 · " : ""}${image.width} × ${image.height}`}
                    onClick={() => {
                      if (
                        picking ||
                        objectTools ||
                        (!guide && !arranging && (privatePane || (!bulk && !direct)))
                      ) {
                        onSelect(image);
                        return;
                      }
                      if (!bulk && !arranging) {
                        addPhotos([image]);
                        return;
                      }
                      if (selectedIds.has(image.id)) setChosen(pending.filter((row) => row.id !== image.id));
                      else if (pending.length < limit) setChosen([...pending, image]);
                    }}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(IMAGE_DRAG_TYPE, image.id);
                      event.dataTransfer.effectAllowed = "copy";
                    }}
                  >
                    <img
                      src={mediaUrl(ownerId, image) + "?size=thumb"}
                      width={image.width}
                      height={image.height}
                      alt={`내 사진 ${index + 1}`}
                      draggable={false}
                      loading="lazy"
                    />
                    <span>
                      {sampleIds.has(image.id) && "예시 · "}
                      {image.width} × {image.height}
                    </span>
                  </button>
                ))}
              </div>
              {arranging && !picking && (
                <button
                  className="guided-command"
                  data-review
                  disabled={disabled || !pending.length}
                  onClick={() => reviewArrangement(pending)}
                >
                  {pending.length ? pending.length + "장 배치 미리보기" : "사진을 선택하세요"}
                </button>
              )}
              {!selectable.length && !loading && (
                <p className="sidebar-help">아직 사진이 없어요. 사진을 올리면 여기에 모아둘 수 있어요.</p>
              )}
              {libraryError && (
                <p className="field-error" role="alert">
                  {libraryError}
                </p>
              )}
              {(hasMore || libraryError) && (
                <Button variant="outline" className="full-width" disabled={loading} onClick={loadMore}>
                  {loading ? "불러오는 중…" : libraryError ? "다시 불러오기" : "사진 더 보기"}
                </Button>
              )}
              {loading && (
                <p role="status" className="sidebar-help">
                  사진을 불러오고 있어요…
                </p>
              )}
              {!picking && !arranging && !objectTools && draftFiles}
            </>
          )}
          {tab === "structure" && (
            <button className="guided-command" disabled={disabled} onClick={showPage}>
              <PanelsTopLeft />
              전체 구성 보기
            </button>
          )}
          {tab === "structure" && (
            <SiteBuilder
              tools={tools}
              content={content}
              disabled={disabled}
              change={change}
              choose={choose}
              jump={onJump}
            />
          )}
          {tab === "content" && guide?.after}
        </div>
      )}
      {guide?.bottom}
    </aside>
  );
}
