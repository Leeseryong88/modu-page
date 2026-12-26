"use client";
import { useImperativeHandle, type Ref, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { ImagePlus, Layers3, PencilLine, LayoutList, Upload, X } from "lucide-react";
import { DesignPresets, SiteBuilder, type ChangeSite, type DesignTools, type SectionTools } from "./site-builder";
import { SharingSettings } from "./sharing";
import { ContentPanel, type MediaTools } from "./content-panel";
import { galleryTarget, photoCount } from "@/lib/section-edit";
import { MAX_PHOTOS, labelFor, sectionView, type SitePart } from "@/lib/site-structure";
import { IMAGE_DRAG_TYPE, type ImageTarget } from "@/lib/image-layout";
import { mediaUrl } from "@/lib/media";
import { PHOTO_ACCEPT, PHOTO_LIMIT_MB } from "@/lib/photo-limits";
import { uploadLibraryImage } from "@/lib/upload-image";
import type { SiteContent, SiteImage } from "@/lib/schema";
import { Button } from "./ui/button";

export type SidebarTab = "templates" | "images" | "structure" | "content" | "sharing";

export function EditorSidebar({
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
}: {
  draftFiles: ReactNode;
  tools: SectionTools;
  design: DesignTools;
  fileDrop: Ref<(files: File[]) => void>;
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
  }, [tab, part, picking]);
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
  const [bulk, setBulk] = useState(false);
  const [chosen, setChosen] = useState<SiteImage[]>([]);
  const [retry, setRetry] = useState<File[]>([]);
  const scope = part + ":" + (pickTarget ?? "gallery");
  const [lastScope, setLastScope] = useState("");
  const [direct, setDirect] = useState(true);
  const used = new Set(galleryContent.projects.map((row) => row.image?.id));
  const space = MAX_PHOTOS - photoCount(content);
  const pending = chosen.filter((image) => !used.has(image.id));
  const cancelled = useRef(false);
  async function upload(files: File[], intoGallery = !picking && direct) {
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
    uploadLock.current = true;
    cancelled.current = false;
    setInFlight({});
    setUploading(true);
    onBusy(1);
    setErrors([]);
    setRetry([]);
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
      if (picking && saved[0]) onSelect(saved[0]);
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
  useImperativeHandle(fileDrop, () => (files) => void upload(files));
  return (
    <aside ref={panel} className={`editor-sidebar ${open ? "sidebar-open" : ""}`} aria-label="홈페이지 편집 도구">
      <nav className="sidebar-tabs" aria-label="편집 도구 선택">
        {(
          [
            ["content", "글과 사진", PencilLine],
            ["structure", "페이지 구성", LayoutList],
            ["templates", "디자인", Layers3],
            ["images", "보관함", ImagePlus],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            type="button"
            key={value}
            aria-pressed={tab === value}
            disabled={uploading}
            onClick={() => {
              setTab(value);
              setOpen(tab !== value || !open || !!picking);
            }}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>
      <div className="sidebar-body" key={tab + (tab === "content" ? part : "") + picking}>
        <div className="sidebar-heading">
          <div>
            <span>사이트 편집</span>
            <h2>
              {tab === "templates"
                ? "디자인 고르기"
                : tab === "images"
                  ? picking
                    ? picking + " 선택"
                    : "사진 보관함"
                  : tab === "structure"
                    ? "페이지 구성"
                    : tab === "sharing"
                      ? "공유 및 검색 설정"
                      : labelFor(content, part) + " 편집"}
            </h2>
          </div>
          <button className="sidebar-close" onClick={() => setOpen(false)} aria-label="편집 도구 접기">
            <X size={20} />
          </button>
        </div>
        {privatePane && (
          <div className="sidebar-private">
            추가한 사진은 숨긴 영역에 보관돼요.
            <button
              disabled={disabled}
              onClick={() => {
                change((c) => ({
                  ...c,
                  navigation: { ...c.navigation!, hidden: c.navigation!.hidden.filter((id) => id !== privatePane) },
                }));
                onJump(privatePane);
              }}
            >
              영역 표시하기
            </button>
          </div>
        )}
        {tab === "sharing" && (
          <button className="share-cancel-pick" onClick={() => setTab("content")}>
            편집으로 돌아가기
          </button>
        )}
        {tab === "sharing" && (
          <SharingSettings content={content} ownerId={ownerId} disabled={disabled} media={media} change={change} />
        )}
        {tab === "content" && (
          <ContentPanel
            content={content}
            ownerId={ownerId}
            part={part}
            disabled={disabled}
            issues={issues}
            media={media}
            change={change}
            jump={onJump}
          />
        )}
        {tab === "templates" && (
          <fieldset disabled={disabled} className="sidebar-fieldset">
            <DesignPresets design={design} content={content} ownerId={ownerId} change={change} choose={choose} />
          </fieldset>
        )}
        {tab === "images" && (
          <>
            {picking ? (
              <>
                <p className="sidebar-help">새 사진 한 장을 올리거나 보관함에서 골라주세요.</p>
                <button className="share-cancel-pick" disabled={disabled} onClick={cancelPick}>
                  사진 선택 취소
                </button>
              </>
            ) : (
              <>
                <p className="sidebar-help">
                  여러 장을 함께 올리거나 보관함에서 선택하세요. 사진을 원하는 위치로 끌어 놓을 수도 있어요.
                </p>
                <label className="direct-upload">
                  <input
                    type="checkbox"
                    checked={direct}
                    disabled={disabled}
                    onChange={(event) => setDirect(event.target.checked)}
                  />
                  ‘{labelFor(content, gallery)}’에 바로 추가
                </label>
                <p className="upload-space">
                  전체 갤러리 {photoCount(content)}/{MAX_PHOTOS}장 · 남은 칸을 넘는 사진은 보관함에만 저장됩니다.
                </p>
              </>
            )}
            <div
              className="library-upload"
              onDragOver={(event) => {
                if (!disabled && !uploading && event.dataTransfer.types.includes("Files")) event.preventDefault();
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
              <Button variant="outline" disabled={disabled || uploading} onClick={() => fileInput.current?.click()}>
                사진 업로드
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
              <button className="batch-button" disabled={disabled} onClick={() => void upload(retry)}>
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
            {!picking && draftFiles}
            <div className="library-count">
              <strong>
                내 이미지 <span>{images.length}</span>
              </strong>
              {!picking && (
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
              )}
            </div>
            {bulk && !picking && (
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
            <div className="library-grid">
              {images.map((image, index) => (
                <button
                  type="button"
                  key={image.id}
                  disabled={disabled || (!picking && (used.has(image.id) || !space))}
                  draggable={!disabled && !bulk}
                  aria-pressed={!picking && bulk && pending.some((row) => row.id === image.id)}
                  aria-label={`보관함 사진 ${index + 1} 선택`}
                  onClick={() => {
                    if (picking) {
                      onSelect(image);
                      return;
                    }
                    if (!bulk) {
                      addPhotos([image]);
                      return;
                    }
                    if (pending.some((row) => row.id === image.id))
                      setChosen(pending.filter((row) => row.id !== image.id));
                    else if (pending.length < space) setChosen([...pending, image]);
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
                    {image.width} × {image.height}
                  </span>
                </button>
              ))}
            </div>
            {!images.length && !loading && (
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
          </>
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
      </div>
    </aside>
  );
}
