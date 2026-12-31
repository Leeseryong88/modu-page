"use client";
import { positionKey } from "@/lib/editor-recovery";
import { newSlugError } from "@/lib/domains";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  freePosition,
  insertSlide,
  nextItem,
  slideTools,
  moveSlide,
  onePage,
  renameSlide,
  toggleMenuLabel,
  type Slide,
  type SlideLabel,
} from "@/lib/editor-slides";
import { SlideActions } from "./slide-actions";
import { StudioMap, MapDrawer } from "./studio-map";
import { blankEvent } from "@/lib/schedule";
import { ScheduleItemDialog } from "./schedule-editor";
import { ObjectPicker } from "./object-picker";
import { RemovalSummary, RemovedSlideDialog } from "./section-removal";
import { SiteIdentity } from "./slide-identity";
import { FinalReview, useFieldBadges } from "./guide-panels";
import {
  editorSteps,
  guideSchema,
  missingDestinations,
  newGuide,
  retainEmptySections,
  stepPart,
  stepTitle,
  type GuideState,
} from "@/lib/editor-guide";
import { useFreeObjects, type ObjectSelection } from "@/hooks/use-free-objects";
import { usePublishPlan } from "@/hooks/use-publish-plan";
import { rememberReview, hasCheckoutReview, editorCheckoutReturn } from "@/lib/checkout-review";
import type { PendingCheckout } from "@/lib/checkout-flow";
import { CheckoutDialog } from "./checkout-dialog";
import { visitorView } from "@/lib/visitor-view";
import { confirmExamples, sampleNotices, remainingExamples } from "@/lib/sample-review";
import Link from "next/link";
import {
  Type,
  Plus,
  ImagePlus,
  SlidersHorizontal,
  Copy,
  Trash2,
  Undo2,
  Redo2,
  Eye,
  Save,
  Monitor,
  Pencil,
  Tablet,
  Smartphone,
  Check,
  Clock3,
  CloudOff,
  LoaderCircle,
  ArrowLeft,
  X,
} from "lucide-react";
import { useDraftSave } from "@/hooks/use-draft-save";
import {
  defaultCoverAction,
  onlyVisible,
  appendPhotos,
  kindFor,
  labelFor,
  partFor,
  sectionView,
  type SitePart,
  type SectionId,
  type PageSection,
  type SiteEvent,
} from "@/lib/site-structure";

import { suggestedAddress } from "@/lib/personalize";
import { api } from "@/lib/api-client";
import {
  contentSchema,
  placedImages,
  fieldStep,
  publishIssues,
  slugError,
  type SiteContent,
  type SiteRecord,
  type ValidationIssue,
  type SiteImage,
} from "@/lib/schema";
import { DEFAULT_LAYOUT } from "@/lib/section-layouts";
import {
  galleryTarget,
  moveSection,
  markForRemoval,
  finishSections,
  historyWithoutSection,
  restoreSection,
  updateSection,
  unpublishedChanges,
} from "@/lib/section-edit";
import { useSite } from "@/hooks/use-site";
import { BrandLogo } from "./site-header";
import { BusinessTemplate } from "./business-template";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { TemplateStarter } from "./template-starter";
import "./structure.css";
import "./editor.css";
import "./editor-sidebar.css";
import "./photo-editing.css";
import "./workspace.css";
import { EditorSidebar, type DropDestination, type SidebarTab } from "./editor-sidebar";
import { ImageCropDialog } from "./image-crop-dialog";
import { IMAGE_DRAG_TYPE, defaultCrop, placeImage, type ImageTarget } from "@/lib/image-layout";
import { mediaUrl } from "@/lib/media";
import { AddSectionDialog, type Design, type ChangeSite } from "./site-builder";
import { PublishDialog } from "./publish-dialog";
import { PublicationResult } from "./publication-result";

import "./studio.css";
import { useCanvasWriting } from "./canvas-writing";
import { SlideComparison, type CompareRequest } from "./slide-comparison";
import "./canvas-editor.css";
import "./guided-editor.css";
import "./studio-map.css";
import "./free-studio.css";
import "./slide-studio.css";
import "./slide-comparison.css";
const StudioReview = dynamic(() => import("./studio-review").then((mod) => mod.StudioReview));
const previewWidths = { mobile: 390, tablet: 768, desktop: 1280 };
const mobileTipKey = "modu:editor:desktop-tip-dismissed";

function MobileEditorTip({ visible }: { visible: boolean }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(mobileTipKey) === "1";
    } catch {
      return false;
    }
  });
  if (!visible || dismissed) return null;

  function dismiss() {
    setDismissed(true);
    try {
      sessionStorage.setItem(mobileTipKey, "1");
    } catch {
      // Keep the tip dismissed in this workspace if browser storage is unavailable.
    }
  }

  return (
    <div className="studio-device-tip" role="note">
      <Monitor size={20} aria-hidden />
      <p>
        <strong>데스크톱 화면 편집은 PC가 더 편해요</strong>
        <span>글과 사진의 위치를 맞추기 쉬워요.</span>
      </p>
      <button type="button" onClick={dismiss} aria-label="데스크톱 편집 안내 닫기">
        <X size={18} aria-hidden />
      </button>
    </div>
  );
}

function deviceFor(width: number): keyof typeof previewWidths {
  if (width <= 700) return "mobile";
  return width < 1024 ? "tablet" : "desktop";
}

function withLayout(content: SiteContent): SiteContent {
  return onePage({ ...content, layout: { ...DEFAULT_LAYOUT, ...content.layout } });
}
function inputIssues(content: SiteContent) {
  const result = contentSchema.safeParse(content);
  return result.success
    ? []
    : result.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
        step: fieldStep(i.path.join(".")),
      }));
}
export function Editor({ exampleSlug }: { exampleSlug?: string }) {
  const { site, loading, error, reload } = useSite();
  const [started, setStarted] = useState<SiteRecord | null>(null);
  const [continueDraft, setContinueDraft] = useState<{ design?: Design }>();
  if (loading)
    return (
      <div className="state-panel" role="status" aria-busy="true">
        저장한 내용을 불러오고 있어요…
      </div>
    );
  if (error || !site)
    return (
      <div className="state-panel" role="alert">
        <p>{error}</p>
        <Button onClick={() => void reload()}>다시 시도</Button>
      </div>
    );
  if (!started && !continueDraft && (site.revision === 0 || exampleSlug !== undefined))
    return (
      <TemplateStarter
        site={site}
        exampleSlug={exampleSlug}
        onStarted={setStarted}
        onLatest={() => {
          window.history.replaceState(null, "", "/dashboard/editor");
          setContinueDraft({});
          void reload();
        }}
        onContinue={(design) => {
          window.history.replaceState(null, "", "/dashboard/editor");
          setContinueDraft({ design });
        }}
      />
    );
  return (
    <EditorWorkspace
      initial={started ?? site}
      started={!!started}
      previous={started && site.revision > 0 ? site : undefined}
      initialDesign={continueDraft?.design}
    />
  );
}
function EditorWorkspace({
  initial,
  started,
  previous,
  initialDesign,
}: {
  initial: SiteRecord;
  started: boolean;
  previous?: SiteRecord;
  initialDesign?: Design;
}) {
  const router = useRouter();
  const [history, setHistory] = useState(() => ({
    before: previous && !initial.exampleOrigin?.baseline ? [withLayout(previous.draft)] : [],
    current: withLayout(initial.draft),
    after: [] as SiteContent[],
  }));
  const content = history.current;
  const [customSlug, setSlug] = useState<string | null>(initial.slug || initial.draftSlug || null);
  const [viewport, setViewport] = useState(() => (typeof window === "undefined" ? 1280 : window.innerWidth));
  const [device, setDevice] = useState(() => deviceFor(viewport));
  // Use the visitor's natural layout for the current screen. Simulate a
  // different device only when requested, without stretching phone content.
  const currentDevice = device === deviceFor(viewport);
  const renderWidth = currentDevice ? viewport : previewWidths[device];
  // A legacy position is read without rewriting the original site on open.
  const [progress, setProgress] = useState<GuideState | undefined>(() => {
    if (new URLSearchParams(window.location.search).get("step") === "5")
      return { ...(initial.guide ?? newGuide()), mode: "free", current: "review" };
    if (started || !initial.guide) return initial.guide;
    try {
      const cached = JSON.parse(localStorage.getItem(positionKey(initial.ownerId)) ?? "null");
      const parsed = guideSchema.safeParse(cached?.guide);
      if (parsed.success && cached.revision === initial.revision)
        return { ...parsed.data, kept: initial.guide.kept };
    } catch {
      /* Server position works without browser storage. */
    }
    return initial.guide;
  });
  const guide = useMemo(() => freePosition(content, progress), [content, progress]);
  const step = guide.current;
  // A suggested address is not user input. Re-entering review after an
  // offline navigation must not prompt to restore an "unsaved" draft.
  const [automaticSlug, setAutomaticSlug] = useState(() =>
    step === "review" ? suggestedAddress(initial.draft.name, crypto.randomUUID()) : "",
  );
  const slug = customSlug ?? automaticSlug;
  const [galleryInsert, setGalleryInsert] = useState(false);
  const [rename, setRename] = useState<SlideLabel>();
  const [comparison, compare] = useState<CompareRequest | undefined>(
    initialDesign ? { kind: "design", suggestion: initialDesign } : undefined,
  );
  const [reviewIndex, setReviewIndex] = useState(0);
  const returnSlide = useRef<SlideLabel>("hero");
  const [preview, setPreview] = useState(false);
  const nativePreview = preview && currentDevice;
  // On a phone the device picker is only available inside full preview.
  // Opening a narrow window or rotating must not leave tiny PC links in the editor.
  useEffect(() => {
    let current = deviceFor(window.innerWidth);
    const onChange = () => {
      const next = deviceFor(window.innerWidth);
      if (!preview && current !== next) setDevice(next);
      // A landscape split view has no bottom-sheet toggle.
      current = next;
      setViewport(window.innerWidth);
    };
    window.addEventListener("resize", onChange);
    return () => window.removeEventListener("resize", onChange);
  }, [preview]);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [removedSlide, setRemovedSlide] = useState<SectionId>();
  const [checkoutContent, setCheckoutContent] = useState(() => (hasCheckoutReview(initial) ? content : null));
  const [preparingPayment, preparePayment] = useState(false);
  const [payment, setPayment] = useState<PendingCheckout | undefined>(() => {
    const resumed = editorCheckoutReturn(initial);
    const savedSlug = initial.slug || initial.draftSlug;
    return resumed && savedSlug ? { ...resumed, owner: initial.ownerId, slug: savedSlug } : undefined;
  });
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("payment")) return;
    for (const param of ["payment", "result", "returned"]) url.searchParams.delete(param);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  const reviewedOnReturn = checkoutContent === content;
  const [accepted, setAccepted] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    if (!payment && query.has("payment")) {
      return query.get("result") === "cancel"
        ? "카드 등록을 취소했어요."
        : "인증 전 초안과 현재 상태를 대조할 수 없어요. 다시 결제하기 전에 구독 관리에서 등록 여부를 확인해 주세요.";
    }
    if (!previous) return "";
    return initial.exampleOrigin?.baseline
      ? "‘내 사이트’의 이전 버전에서 기존 초안을 복원할 수 있어요."
      : "실행 취소로 이전 초안을 되돌릴 수 있어요.";
  });
  const [success, setSuccess] = useState<"published" | "updated" | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("content");
  const [sidebarOpen, setSidebarOpen] = useState(viewport > 900);
  function setCurrent(id: Slide) {
    setProgress((old) => ({ ...(old ?? newGuide()), mode: "free", current: id }));
  }
  const current = stepPart(step);
  const available = slideTools(content, current);
  const item = nextItem(content, current);
  const [picking, setPicking] = useState<{ target: ImageTarget; label: string } | null>(null);

  const [after, setAfter] = useState<SitePart>();
  const [calendarItem, setCalendarItem] = useState<SiteEvent>();
  const [comparingLive, setComparingLive] = useState(false);
  const [checkpointQueued, queueCheckpoint] = useState(false);
  const [checkpointNotice, setCheckpointNotice] = useState("");
  const checkpointLock = useRef(false);
  const [solo, setSolo] = useState<string>();
  const [focusRequest, requestFocus] = useState<{ field: string; highlightOnly?: boolean }>();
  const projectMatch = focusRequest?.field.match(/^projects\.(\d+)\./);
  const lastChange = useRef({ key: "", time: 0 });
  const inputTime = useRef(0);
  const fileDrop = useRef<((files: File[], destination?: DropDestination) => void) | null>(null);
  const confirmedLeave = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const draftGuide =
    progress === initial.guide && progress?.mode !== "free" ? progress : progress ? guide : undefined;
  const hasRemovals = !!content.navigation?.pendingRemoval?.length;
  const reviewingRemoval = confirmRemoval && hasRemovals;
  const selectedRemoval =
    removedSlide && content.navigation?.hidden.includes(removedSlide) ? removedSlide : undefined;
  // An in-flight save still has to finish. Do not start another one between
  // pressing and releasing the confirmation button. Cancelling resumes
  // autosave, while confirming sends the full current draft in one write.
  const draft = useDraftSave(
    initial,
    content,
    slug,
    !!uploads || reviewingRemoval || !!selectedRemoval || !!payment || preparingPayment,
    started,
    draftGuide,
    customSlug === null,
  );
  const { site, dirty, saving, failure, offline } = draft;
  const busy = draft.mode === "publishing" || draft.mode === "finishing" || checkpointQueued;
  // The click can arrive during autosave or an inline blur. Use the next
  // render's values and let the current write settle before making a version.
  useEffect(() => {
    if (!checkpointQueued || saving || checkpointLock.current) return;
    checkpointLock.current = true;
    draft
      .checkpoint()
      .then((next) => {
        if (next) setCheckpointNotice("이전 버전에 현재 상태를 저장했어요.");
        else if (!draft.failure) setError("저장 상태와 연결을 확인한 후 다시 시도해 주세요.");
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "이전 버전에 저장하지 못했어요. 다시 시도해 주세요.");
      })
      .finally(() => {
        checkpointLock.current = false;
        queueCheckpoint(false);
      });
  }, [draft, saving, checkpointQueued]);
  useEffect(() => {
    if (!checkpointNotice) return;
    const timer = setTimeout(() => setCheckpointNotice(""), 3400);
    return () => clearTimeout(timer);
  }, [checkpointNotice]);
  useEffect(() => {
    if (!draftGuide) return;
    try {
      localStorage.setItem(
        positionKey(initial.ownerId),
        JSON.stringify({ revision: site.revision, guide: { ...draftGuide, kept: [] } }),
      );
    } catch {
      /* The saved copy is sufficient on other browsers. */
    }
  }, [draftGuide, initial.ownerId, site.revision]);
  const [knownExamples, setKnownExamples] = useState<string[]>(() => [
    ...new Set([...(initial.exampleOrigin?.images ?? []), ...(previous?.exampleOrigin?.images ?? [])]),
  ]);
  const samples = useMemo(
    () => remainingExamples(content, { ...site, guide }, knownExamples),
    [content, site, guide, knownExamples],
  );
  const badge = useFieldBadges(site.exampleOrigin, samples, guide);
  const acknowledged = accepted || reviewedOnReturn;
  const hasLive = !!(site.status === "published" && site.published);
  const plan = usePublishPlan(site.ownerId, hasLive, step === "review");
  const liveChanges = useMemo(
    () => !!(site.status === "published" && site.published && unpublishedChanges(content, site.published)),
    [content, site],
  );
  const visibility = hasLive
    ? liveChanges
      ? "수정본 미공개"
      : "현재 공개 중"
    : site.status === "private"
      ? "비공개"
      : "나만 보는 초안";
  function changed() {
    draft.clearFailure();
    setNotice("");
    setError("");
    setIssues([]);
  }
  function setContent(update: Parameters<ChangeSite>[0]) {
    setAccepted(false);
    const focused = document.activeElement;
    const key =
      focused instanceof HTMLTextAreaElement ||
      (focused instanceof HTMLInputElement && focused.type === "text")
        ? current + ":" + (focused.getAttribute("data-field") ?? focused.getAttribute("aria-label") ?? "")
        : "";
    const time = inputTime.current;
    const group = key && key === lastChange.current.key && time - lastChange.current.time < 900;
    lastChange.current = { key, time };
    setHistory((old) => {
      const next = onePage(update(old.current));
      if (next === old.current) return old;
      return {
        current: retainEmptySections(old.current, next),
        before: group ? old.before : [...old.before.slice(-59), old.current],
        after: [],
      };
    });
    changed();
  }
  const [selection, selectObject] = useState<ObjectSelection>();
  const writing = useCanvasWriting(canvas, content, setContent, (part, field) => {
    selectObject(undefined);
    setCurrent(part);
    setPicking(null);
    setSidebarOpen(viewport > 900);
    setSidebarTab("content");
    requestFocus({ field, highlightOnly: true });
    setSolo(undefined);
    setNotice("");
  });
  function finishEditing() {
    objects.dismiss();
    setGalleryInsert(false);
    writing.close();
  }
  function photoTarget(target: ImageTarget) {
    return { target, label: target === "hero" ? "대표 사진" : target === "logo" ? "로고" : "사진" };
  }
  function openPhoto(part: SitePart, target: ImageTarget, field?: string) {
    if (preview || comparison || locked) return;
    finishEditing();
    if (target !== "logo" || step !== "menu") setCurrent(part);
    requestFocus(field ? { field, highlightOnly: true } : undefined);
    setSolo(undefined);
    setSidebarTab("images");
    setSidebarOpen(true);
    setPicking(photoTarget(target));
    setNotice("");
  }
  function addSlideItem() {
    if (!item || locked) return;
    if (item.field === "addPhotos") {
      openTool("images");
      setGalleryInsert(true);
    } else if (item.append) {
      const append = item.append;
      setContent((c) => updateSection(c, current, append));
      if (available.kind === "reviews") setReviewIndex(sectionView(content, current).reviews?.length ?? 0);
      writing.startField(current, item.field);
    } else edit(current, item.field, false);
  }
  function showComparison(request: CompareRequest) {
    if (locked) return;
    finishEditing();
    setRename(undefined);
    compare(request);
  }
  function restore(back: boolean) {
    const previous = back ? history.before.at(-1) : history.after[0];
    if (!previous) return;
    setAccepted(false);
    finishEditing();
    requestFocus(undefined);
    setHistory(
      back
        ? { current: previous, before: history.before.slice(0, -1), after: [content, ...history.after] }
        : { current: previous, before: [...history.before, content], after: history.after.slice(1) },
    );
    lastChange.current.key = "";
    changed();
    setPicking(null);
    compare(undefined);
    setSolo(undefined);
    setNotice(back ? "실행을 취소했어요." : "다시 적용했어요.");
  }
  useEffect(() => {
    const viewport = window.visualViewport;
    const el = root.current;
    if (!viewport || !el) return;
    function adjust() {
      if (!viewport || !el || viewport.scale !== 1) return;
      el.style.setProperty("--studio-height", viewport.height + "px");
      el.toggleAttribute("data-keyboard", window.innerHeight - viewport.height > 130);
      if (window.innerHeight - viewport.height > 130)
        requestAnimationFrame(() => document.activeElement?.scrollIntoView({ block: "nearest" }));
    }
    adjust();
    viewport.addEventListener("resize", adjust);
    return () => viewport.removeEventListener("resize", adjust);
  }, []);
  const [library, setLibrary] = useState<SiteImage[]>(() =>
    [initial.draft.hero, initial.draft.logo, ...initial.draft.projects.map((p) => p.image)].filter(
      (image): image is SiteImage => !!image,
    ),
  );
  const [libraryCursor, setLibraryCursor] = useState<string | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [cropTarget, setCropTarget] = useState<{
    target: ImageTarget | "object";
    objectId?: string;
    image: SiteImage;
    ratio: number;
  } | null>(null);
  const libraryLock = useRef(false);
  const loadLibrary = useCallback(
    async (cursor?: string | null) => {
      if (libraryLock.current) return;
      libraryLock.current = true;
      setLibraryLoading(true);
      setLibraryError("");
      try {
        const page = await api<{ images: SiteImage[]; examples?: string[]; cursor: string | null }>(
          "/api/media" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
          undefined,
          site.ownerId,
        );
        setLibrary((old) => [
          ...new Map([...old, ...page.images].map((image) => [image.id, image])).values(),
        ]);
        if (page.examples?.length) setKnownExamples((old) => [...new Set([...old, ...page.examples!])]);
        setLibraryCursor(page.cursor);
      } catch (error) {
        setLibraryError((error as Error).message);
      } finally {
        libraryLock.current = false;
        setLibraryLoading(false);
      }
    },
    [setLibrary, setLibraryCursor, setLibraryLoading, setLibraryError, setKnownExamples, site.ownerId],
  );
  useEffect(() => {
    const timer = window.setTimeout(() => void loadLibrary(), 0);
    return () => window.clearTimeout(timer);
  }, [loadLibrary]);
  const images = [
    ...new Map(
      [...library, ...placedImages(content)].map(({ id, width, height }) => [id, { id, width, height }]),
    ).values(),
  ];
  function putImage(part: SitePart, target: ImageTarget, image: SiteImage) {
    setContent((c) =>
      updateSection(c, target === "share" || target === "logo" || target === "hero" ? "hero" : part, (view) =>
        placeImage(view, target, {
          ...image,
          ...(target === "logo" ? { crop: defaultCrop("center", "contain") } : {}),
        }),
      ),
    );
    setPicking(null);
  }
  function dropImage(part: SitePart, target: ImageTarget, id: string) {
    const image = images.find((item) => item.id === id);
    if (locked || !image) return;
    finishEditing();
    putImage(part, target, image);
    if (!menuSlide) setCurrent(part);
  }
  function selectPhoto(image: SiteImage) {
    if (!picking) {
      if (objects.active?.type === "image") objects.replace(objects.active, image);
      else objects.insert(image);
      return;
    }
    const { target } = picking;
    putImage(current, target, image);
    setSidebarTab("content");
    setSidebarOpen(viewport > 900);
    setNotice("사진을 교체했어요.");
  }
  const locked = busy || uploads > 0 || cropTarget !== null || preparingPayment || !!payment;
  const objects = useFreeObjects({
    selection,
    select: selectObject,
    content,
    part: current,
    canvas,
    locked,
    enabled:
      !preview &&
      !comparison &&
      (sidebarTab === "content" || sidebarTab === "images") &&
      step !== "menu" &&
      step !== "review",
    change: setContent,
    notify: setNotice,
    pasteImage: (file, place) => {
      openTool("images");
      requestAnimationFrame(() => fileDrop.current?.([file], place));
    },
    onSelect: (item, inspect) => {
      writing.close();
      compare(undefined);
      setPicking(null);
      setSolo(undefined);
      requestFocus(undefined);
      setCurrent(item.part);
      setGalleryInsert(false);
      setSidebarTab(item.type === "image" ? "images" : "content");
      setSidebarOpen(viewport > 900 || inspect);
      setNotice("");
    },
    onClear: () => {
      setSidebarTab("content");
      setSidebarOpen(viewport > 900);
    },
    onCrop: (item, ratio) => {
      rememberFocus();
      setCropTarget({ target: "object", objectId: item.id, image: item.image, ratio });
    },
  });
  const onBusy = useCallback((delta: number) => setUploads((n) => n + delta), []);
  useEffect(() => {
    if (!draft.changed && !busy && !uploads && !cropTarget) return;
    const unload = (event: BeforeUnloadEvent) => {
      if (!confirmedLeave.current) event.preventDefault();
    };
    const leave = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a");
      if (
        !link ||
        link.target === "_blank" ||
        !link.getAttribute("href") ||
        link.getAttribute("href")!.startsWith("#")
      )
        return;
      if (!window.confirm("저장하지 않은 변경사항이 있어요. 저장하지 않고 나갈까요?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", leave, true);
    };
  }, [draft.changed, busy, uploads, cropTarget]);
  function rememberFocus() {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  function choose(part: SitePart) {
    setCurrent(part);
    setReviewIndex(0);
  }
  useLayoutEffect(() => {
    if (!preview) canvas.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [step, preview]);
  function focusInput(input: HTMLElement) {
    let parent = input.closest("details");
    while (parent) {
      parent.open = true;
      parent = parent.parentElement?.closest("details") ?? null;
    }
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  function edit(part: SitePart, path?: string, single = true) {
    if (locked) return;
    finishEditing();
    compare(undefined);
    setPicking(null);
    setSidebarTab("content");
    setSidebarOpen(true);
    setCurrent(path === "name" || path === "region" ? "hero" : part);
    const mobile = single && window.matchMedia("(max-width:900px)").matches;

    if (path === "addAction") {
      const index = content.actions?.length ?? 0;
      const suggested = defaultCoverAction(content);
      if (index < 2 && suggested) setContent((c) => ({ ...c, actions: [...(c.actions ?? []), suggested] }));
      path = "actions." + Math.min(index, 1) + ".label";
    }
    if (path === "addHero") return openPhoto("hero", "hero");
    requestFocus(path ? { field: path } : undefined);
    setSolo(mobile ? path : undefined);
  }
  // Mobile sheets start hidden. Wait for React to commit the correct field
  // before focusing it, even when the action came from a closing dialog.
  useLayoutEffect(() => {
    if (!focusRequest || focusRequest.highlightOnly) return;
    const { field } = focusRequest;
    const frame = requestAnimationFrame(() => {
      const input = root.current?.querySelector<HTMLElement>(
        '.content-panel [data-field="' + CSS.escape(field) + '"]',
      );
      if (!input) return;
      if (input.dataset.placement || input.dataset.openOnEdit) {
        input.click();
        return;
      }
      focusInput(input);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusRequest]);
  function jump(part: SitePart, path?: string) {
    choose(part);
    edit(part, path, false);
  }
  function openItem(part: SitePart, path?: string) {
    if (path?.startsWith("objects.")) {
      const id = path.split(".")[1];
      const object = content.objects?.find((item) => item.id === id);
      if (!object) return;
      setPreview(false);
      objects.inspect(object);
      return;
    }
    if (part === "schedule") path = path?.replace(/\.url$/, "");
    setPreview(false);
    if (path?.startsWith("sharing.")) {
      openSharing();
      return;
    }
    choose(part);
    edit(part, path);
  }
  function openTool(tab: SidebarTab) {
    finishEditing();
    setPicking(null);
    setSolo(undefined);
    setSidebarTab(tab);
    setSidebarOpen(true);
  }
  function highlight(path?: string) {
    const frame = canvas.current;
    if (!frame) return;
    frame.querySelector(".fo-focus")?.classList.remove("fo-focus");
    if (!path) return;
    const review = path.match(/^reviews\.(\d+)\./);
    if (
      review &&
      sectionView(content, current).reviewLayout === "spotlight" &&
      reviewIndex !== Number(review[1])
    ) {
      setReviewIndex(Number(review[1]));
      requestAnimationFrame(() => highlightVisible(frame, path));
      return;
    }
    highlightVisible(frame, path);
  }
  function highlightVisible(frame: HTMLElement, path: string) {
    const section = frame.querySelector<HTMLElement>('[data-part="' + current + '"]');
    const selector = '[data-path="' + CSS.escape(path) + '"]';
    const bounds = frame.getBoundingClientRect();
    // Shared fields can be selected in the cover, introduction or contact.
    // Keep the copy that the user clicked in view while they type.
    let target = section?.querySelector<HTMLElement>(selector);
    if (path === "name" || path === "region") {
      const copies = Array.from(frame.querySelectorAll<HTMLElement>(selector)).filter((el) => el.offsetWidth);
      target =
        copies.find((el) => {
          const r = el.getBoundingClientRect();
          return r.bottom > bounds.top + 62 && r.top < bounds.bottom - 20;
        }) ??
        target ??
        copies[0];
    }
    target ??= section;
    if (!target) return;
    const question = target.closest("details");
    if (question && path.endsWith(".answer")) question.open = true;
    target.classList.add("fo-focus");
    const rect = target.getBoundingClientRect();
    if (rect.top < bounds.top + 62 || rect.top > bounds.bottom - 40 || rect.bottom < bounds.top)
      target.scrollIntoView({
        block: rect.height > bounds.height * 0.75 ? "start" : "center",
        behavior: "instant",
      });
  }

  function focusField(path: string) {
    if (path === "slug") {
      if (step !== "review") navigateMap("review");
      requestAnimationFrame(() => document.getElementById("field-slug")?.focus());
      return;
    }
    setPreview(false);
    if (path.startsWith("sharing.")) {
      openSharing();
      return;
    }
    const block = path.match(/^blocks\.(\d+)\.data\.(.*)$/);
    if (block) {
      const item = content.blocks?.[Number(block[1])];
      if (item) jump(item.id, block[2]);
      return;
    }
    jump(partFor(path), path);
  }
  // Only a flagged SNS field can lead here from the publication review.
  async function openSharing() {
    if (locked || saving || offline || failure?.conflict) {
      setError("저장 상태를 확인한 뒤 내 사이트의 SNS 공유설정을 열어 주세요.");
      return;
    }
    if (dirty && !(await draft.save())) return;
    router.push("/dashboard?view=sharing");
  }
  function openPublish() {
    navigateMap("review");
  }
  function closePublish() {
    const last = returnSlide.current;
    navigateMap(editorSteps(content).includes(last) ? last : "hero");
    requestAnimationFrame(() => {
      const target = returnFocus.current;
      (target?.isConnected ? target : root.current?.querySelector<HTMLElement>(".studio-publish"))?.focus({
        preventScroll: true,
      });
    });
  }
  async function publish(trial?: string, checkout?: "live" | "test") {
    if (!acknowledged || locked || offline || failure?.conflict || draft.recovery || saving) return;
    const ready = finishSections(content);
    const found = inputIssues(ready);
    const message = site.slug ? slugError(slug) : newSlugError(slug);
    if (message) found.push({ path: "slug", message, step: 4 });
    setIssues(found);
    setError("");
    if (found.length) {
      setError("공개 전에 입력 내용을 확인해 주세요.");
      return;
    }
    if (checkout) {
      if (uploads || draft.recovery || failure?.conflict || saving || offline) {
        setError("사진 업로드와 초안 저장 상태를 확인해 주세요.");
        return;
      }
      // Freeze the review until the server has acknowledged this exact draft,
      // including any suggested slug. Cancelling payment preserves staged removals.
      preparePayment(true);
      try {
        const saved = await draft.save({ beforeCheckout: true });
        if (!saved) return;
        rememberReview(saved, checkout);
        draft.discardBackup();
        setPayment({ mode: checkout, revision: saved.revision, owner: saved.ownerId, slug });
      } finally {
        preparePayment(false);
      }
      return;
    }
    await publishConfirmed(trial);
  }
  async function publishConfirmed(trial?: string, testCheckoutVersion?: number) {
    const saved = await draft.save({ publish: true, publishAsIs: true, trial, testCheckoutVersion });
    if (saved) {
      acceptRemovals(saved);
      setAccepted(false);
      plan.retry();
      setSuccess(site.status === "published" ? "updated" : "published");
    }
  }
  function acceptRemovals(saved: SiteRecord, only?: SectionId) {
    if (!hasRemovals && !only) return;
    finishEditing();
    setPicking(null);
    lastChange.current.key = "";
    setHistory({
      current: withLayout(saved.draft),
      before: only ? historyWithoutSection(history.before, content, only) : [],
      after: [],
    });
    setProgress(saved.guide);
    setSidebarTab("content");
  }
  async function deleteSlide(id: SectionId) {
    if (locked || offline || saving || selectedRemoval !== id) return;
    const saved = await draft.save({ removeSlide: id });
    if (!saved) return;
    acceptRemovals(saved, id);
    setAccepted(false);
    setRemovedSlide(undefined);
    setNotice("선택한 슬라이드를 초안에서 완전히 삭제했어요.");
  }
  async function finishPrivate() {
    if (saving || locked) return;
    setConfirmRemoval(false);
    if (hasRemovals || dirty) {
      const saved = await draft.save({ finish: true });
      if (!saved) return;
      acceptRemovals(saved);
    }
    setNotice(hasLive ? "공개본은 그대로 두고 수정한 초안을 저장했어요." : "비공개 초안을 저장했어요.");
  }
  function insert(kind: PageSection, where: SitePart, copy?: SectionId, purpose?: SiteContent["schedulePurpose"]) {
    try {
      const next = insertSlide(content, kind, where, copy);
      if (kind === "schedule" && purpose) next.content.schedulePurpose = purpose;
      setContent(() => next.content);
      setAfter(undefined);
      navigateMap(next.id);
      setNotice(copy ? "슬라이드를 복제했어요." : "슬라이드를 추가했어요.");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const reviewing = step === "review" && !preview;
  const compactMap = viewport < 1024;
  const menuSlide = step === "menu" && !preview;
  const focusSlide = !preview && !reviewing && !menuSlide;
  const allIssues = failure?.issues ?? issues;
  const problem = failure?.message || error || (offline ? "오프라인 · 연결되면 다시 저장해요." : "");
  const feedback = problem && (
    <div className="editor-errors" role="alert" data-offline={(offline && !error && !failure) || undefined}>
      <h2>{problem}</h2>
      {allIssues.length > 0 && (
        <ul>
          {allIssues.map((issue, i) => (
            <li key={i}>
              <button onClick={() => focusField(issue.path)}>{issue.message}</button>
            </li>
          ))}
        </ul>
      )}
      {failure?.conflict && (
        <button
          onClick={() => {
            if (window.confirm("이 창의 미저장 내용을 버리고 서버에 저장된 최신 초안을 열까요?")) {
              confirmedLeave.current = true;
              draft.discardBackup();
              window.location.reload();
            }
          }}
        >
          최신 초안 열기
        </button>
      )}
      {failure?.retry && !offline && (
        <button
          onClick={() => {
            draft.clearFailure();
            if (failure.publish) setError("공개 조건을 확인한 뒤 공개 버튼을 다시 눌러 주세요.");
            else if (failure.removeSlide && content.navigation?.hidden.includes(failure.removeSlide))
              setRemovedSlide(failure.removeSlide);
            else if (failure.finish && hasRemovals) setConfirmRemoval(true);
            else void draft.save();
          }}
        >
          다시 시도
        </button>
      )}
      {error && !failure && <button onClick={() => setError("")}>닫기</button>}
    </div>
  );
  const stateText = offline
    ? "오프라인"
    : failure
      ? "저장 실패"
      : draft.mode === "publishing"
        ? "공개 중"
        : saving
          ? "저장 중"
          : uploads
            ? "사진 등록 중"
            : dirty
              ? "저장 대기"
              : "저장 완료";
  function navigateMap(id: Slide) {
    if (locked) return;
    if (id === "review" && step !== "review") {
      returnSlide.current = step;
      rememberFocus();
    }
    finishEditing();
    setPreview(false);
    setPicking(null);
    setSidebarTab("content");
    setSidebarOpen(viewport > 900);
    setSolo(undefined);
    requestFocus(undefined);
    compare(undefined);
    setReviewIndex(0);
    setRename(undefined);
    setNotice("");
    if (id === "review" && !automaticSlug && customSlug === null)
      setAutomaticSlug(suggestedAddress(content.name, crypto.randomUUID()));
    setCurrent(id);
  }
  function openMenu(id: SectionId) {
    if (locked) return;
    finishEditing();
    if (rename === id) {
      root.current?.querySelector<HTMLInputElement>('.strip-editor [data-menu-input="' + CSS.escape(id) + '"]')?.focus();
    }
    setRename(id);
  }
  function removePart(part: SitePart) {
    if (locked || part === "hero") return;
    const before = editorSteps(content);
    const index = before.indexOf(part);
    if (index < 0) return;
    setContent((c) => markForRemoval(c, part));
    if (step === part) {
      const next = before[index + 1];
      navigateMap(stepPart(next === "review" ? before[index - 1] : next));
    }
    setNotice("삭제 예정인 슬라이드 옆 설정에서 복구하거나 완전히 삭제할 수 있어요.");
  }
  function restorePart(part: SectionId) {
    if (locked) return;
    setAccepted(false);
    setContent((c) => restoreSection(c, part));
    if (step !== "menu" && step !== "review") navigateMap(part);
    setNotice("원래 위치에 복구했어요.");
  }
  function clearContact() {
    const paths = new Set(samples.filter((row) => row.part === "contact").map((row) => row.path));
    setContent((old) => {
      const clean = { ...old };
      for (const key of ["address", "email", "businessInfo", "kakao", "phone"] as const) {
        if (paths.has(key)) clean[key] = "";
      }
      clean.links = old.links.filter((_, i) => !paths.has("links." + i + ".url"));
      return clean;
    });
  }

  function togglePreview() {
    finishEditing();
    if (preview && viewport < 1024) setDevice(deviceFor(viewport));
    setPreview(!preview);
    setSolo(undefined);
    if (preview) setSidebarOpen(viewport > 900);
    setPicking(null);
    setNotice("");
    if (!preview) requestAnimationFrame(() => canvas.current?.scrollTo({ top: 0 }));
  }
  // The canvas may be narrower than the device the owner selected. Scale
  // a true desktop/tablet layout instead of showing the same mobile layout.
  useLayoutEffect(() => {
    const frame = canvas.current;
    // At native size the visitor page already fits. Scaling it again by the
    // scrollbar width changes type sizes and can alter menu breakpoints.
    if (!frame || device === "mobile" || nativePreview) return;
    const width = renderWidth;
    let lastWidth = 0;
    const resize = () => {
      const available = frame.clientWidth;
      if (!available || available === lastWidth) return;
      lastWidth = available;
      const fit = Math.min(1, available / width);
      frame.style.setProperty("--visitor-fit", String(fit));
      frame.style.setProperty("--visitor-width", fit < 1 ? width + "px" : "100%");
    };
    const observer = new ResizeObserver(resize);
    observer.observe(frame);
    resize();
    return () => {
      observer.disconnect();
      frame.style.removeProperty("--visitor-fit");
      frame.style.removeProperty("--visitor-width");
    };
  }, [device, nativePreview, preview, renderWidth, step]);
  const { required, suggestions } = useMemo(() => {
    if (step !== "review") return { required: [], suggestions: [] };
    const candidate = finishSections(content);
    const parsed = contentSchema.safeParse(candidate);
    const draft = parsed.success ? parsed.data : candidate;
    return {
      required: parsed.success ? [] : inputIssues(candidate),
      suggestions: [...publishIssues(draft), ...missingDestinations(draft)],
    };
  }, [content, step]);
  const visibleContent = useMemo(() => {
    if (!preview || !acknowledged) return content;
    // Published actions are reindexed after hidden destinations disappear.
    const visible = onlyVisible(content);
    return visitorView(visible, sampleNotices(remainingExamples(visible, { ...site, guide }, knownExamples)));
  }, [preview, acknowledged, content, site, guide, knownExamples]);
  const mapProps = {
    content,
    current: step,
    disabled: locked || !!comparison,
    go: navigateMap,
    manageRemoved: (id: SectionId) => {
      if (locked) return;
      finishEditing();
      setRename(undefined);
      setRemovedSlide(id);
    },
    insert: setAfter,
    preview: togglePreview,
    width: renderWidth,
    ownerId: site.ownerId,
    design: () => showComparison({ kind: "design" }),
    layout: (part: SitePart) => showComparison({ kind: "layout", part }),
    rename,
    editLabel: (id?: SlideLabel) => {
      finishEditing();
      setRename(id);
    },
    name: (id: SlideLabel, title: string) => setContent((old) => renameSlide(old, id, title)),
    hide: (id: SectionId) => setContent((old) => toggleMenuLabel(old, id)),
    move: (id: SectionId, target: SectionId) => {
      if (locked) return;
      setContent((old) => moveSlide(old, id, target));
      setNotice("슬라이드 순서를 바꿨어요.");
    },
    remove: removePart,
    duplicate: (id: SectionId) => insert(kindFor(content, id) as PageSection, id, id),
  };
  // Resolve a locally saved draft first. Two dialogs mounting on reload
  // would compete for focus and could leave the recovery choices covered.
  const reviewPane = reviewing && !draft.recovery && !payment && (
    <PublishDialog
      site={site}
      plan={plan}
      reviewedOnReturn={reviewedOnReturn}
      rights={accepted}
      setRights={(checked) => {
        setAccepted(checked);
        setProgress({ ...guide, kept: confirmExamples(guide.kept, samples, checked) });
      }}
      review={
        <FinalReview
          content={content}
          state={guide}
          accepted={acknowledged}
          compact={viewport <= 700}
          disabled={locked}
          go={navigateMap}
          owner={site.ownerId}
          samples={samples}
          edit={openItem}
          suggestions={suggestions}
          required={required}
          focusField={focusField}
          clearContact={clearContact}
          remove={removePart}
          restore={restorePart}
        />
      }
      slug={slug}
      onAddressChange={(change) => {
        draft.acceptAddress(change);
        setSlug(change.slug);
      }}
      setSlug={(v) => {
        setSlug(v);
        changed();
      }}
      busy={locked}
      saving={saving}
      pending={hasRemovals}
      needsInput={required.length > 0}
      blocked={!!failure?.conflict || offline || !!draft.recovery}
      save={() => (hasRemovals ? setConfirmRemoval(true) : void finishPrivate())}
      close={closePublish}
      submit={(trial) => void publish(trial)}
      checkout={(live) => void publish(undefined, live ? "live" : "test")}
      feedback={feedback}
      notice={notice}
      compareLive={hasLive ? () => setComparingLive(true) : undefined}
    />
  );
  return (
    <div
      className="assembly-editor new-workspace studio"
      data-slide={!preview ? step : undefined}
      data-free={!preview ? "" : undefined}
      data-reviewing={reviewing ? "" : undefined}
      data-menu-page={menuSlide ? "" : undefined}
      data-tool={sidebarTab}
      data-full-preview={preview || undefined}
      data-writing={writing.inline ? "" : undefined}
      data-selecting={objects.active?.type}
      ref={root}
      onCopy={objects.onCopy}
      onPaste={objects.onPaste}
      onClickCapture={(e) => {
        // A keyboard or assistive-technology activation has no pointer
        // clicks. Start Tab at the new tools without opening a phone keyboard.
        if (e.detail === 0 && (e.target as Element).closest(".studio-map [data-step]")) {
          requestAnimationFrame(() => {
            const next = root.current?.dataset.slide;
            if (!next || next === step || next === "review" || !root.current) return;
            const tool = root.current.querySelector<HTMLElement>(
              next === "menu"
                ? ".slide-menu-form .gm-pick"
                : ".editor-sidebar .sidebar-body[role=group], .slide-tabs button:not([aria-expanded=true]):first-child",
            );
            (tool ?? canvas.current)?.focus({ preventScroll: true });
          });
        }
        if (!writing.inline) return;
        const el = e.target as Element;
        if (el.closest('.canvas-writing,.writing-tools,[role="dialog"],.work-history')) return;
        if (el.closest(".work-canvas [data-path]")) return;
        finishEditing();
      }}
      onInputCapture={(e) => {
        inputTime.current = e.timeStamp;
      }}
      onBlur={() => {
        lastChange.current.key = "";
      }}
      onFocus={(e) => {
        const target = e.target;
        if (!target.closest(".canvas-writing")) highlight(target.dataset.field);
        if (
          target.closest(".content-panel") &&
          target.dataset.field &&
          target.dataset.field !== focusRequest?.field
        )
          requestFocus({ field: target.dataset.field, highlightOnly: true });
        if (
          target.matches(".sidebar-body :is(textarea,select,input:not([type]))") &&
          window.matchMedia("(max-width: 900px)").matches
        ) {
          requestAnimationFrame(() => {
            if (document.activeElement === target)
              target.scrollIntoView({ block: "nearest", behavior: "instant" });
          });
        }
      }}
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          !e.nativeEvent.isComposing &&
          !(e.target as Element).closest('[role="dialog"],.canvas-writing')
        ) {
          if (objects.active) objects.clear();
          else if (writing.inline) finishEditing();
          else if (sidebarOpen && !locked) {
            setSidebarOpen(false);
            setSolo(undefined);
            setPicking(null);
            compare(undefined);
            setSidebarTab("content");
          }
        }
        if (
          !(e.ctrlKey || e.metaKey) ||
          locked ||
          e.nativeEvent.isComposing ||
          (e.target as HTMLElement).closest('[role="dialog"]')
        )
          return;
        const k = e.key.toLowerCase();
        if (k === "s") {
          e.preventDefault();
          void draft.save();
        }
        if (!preview && (k === "z" || k === "y")) {
          e.preventDefault();
          restore(k === "z" && !e.shiftKey);
        }
      }}
    >
      <header className="assembly-header">
        <Link href="/dashboard" className="studio-exit" aria-label="관리 화면으로">
          <ArrowLeft size={19} />
        </Link>
        <BrandLogo />
        <div className="studio-filename">
          <strong>{content.name || "새 홈페이지"}</strong>
          <span className={liveChanges ? "draft-pending" : ""}>{visibility}</span>
        </div>
        {!preview && compactMap && (
          <strong className="slide-name">{stepTitle(content, step)}</strong>
        )}
        <div className="assembly-header-actions">
          <button
            className="studio-save"
            disabled={saving || locked || !!failure?.conflict || !dirty || offline}
            aria-label={visibility + " " + stateText + " · 지금 저장"}
            onClick={() => void draft.save()}
            title="지금 저장 (Ctrl+S)"
          >
            {offline || failure ? (
              <CloudOff />
            ) : saving || uploads ? (
              <LoaderCircle className="studio-spin" />
            ) : dirty ? (
              <Clock3 />
            ) : (
              <Check />
            )}
            <span role="status">
              <small className={liveChanges ? "draft-pending" : ""}>{visibility}</small> {stateText}
            </span>
          </button>
          {!preview && (
            <button
              type="button"
              className="studio-checkpoint"
              onClick={() => {
                finishEditing();
                setCheckpointNotice("");
                setError("");
                queueCheckpoint(true);
              }}
              disabled={locked || offline || !!draft.recovery || !!failure?.conflict || !!comparison}
              aria-label="현재 상태 저장하기"
              aria-busy={checkpointQueued}
              title="현재 상태를 이전 버전에 저장하기"
            >
              {checkpointQueued ? <LoaderCircle className="studio-spin" /> : <Save />}
              <span>현재 상태 저장하기</span>
              <small aria-hidden>저장하기</small>
            </button>
          )}
          <Button
            className="studio-publish"
            size="sm"
            onClick={openPublish}
            aria-haspopup="dialog"
            disabled={locked || !!comparison || !!failure?.conflict}
          >
            {plan.label}
          </Button>
        </div>
      </header>
      <MobileEditorTip visible={viewport <= 900 && !preview && !reviewing} />
      {checkpointNotice && (
        <div role="status" className="checkpoint-notice">
          <Check size={18} aria-hidden />
          {checkpointNotice}
        </div>
      )}
      <main
        id="main"
        className={`assembly-main sidebar-workspace ${preview ? "workspace-preview" : menuSlide && !picking ? "menu-wide" : reviewing || sidebarOpen ? "tools-open" : "canvas-first"}`}
      >
        {!preview && !compactMap && (
          <aside className="gs-rail" aria-label="홈페이지 축소 미리보기">
            <StudioMap {...mapProps} />
          </aside>
        )}
        {reviewPane}
        {reviewing && !draft.recovery && payment && (
          <CheckoutDialog
            request={payment}
            close={() => {
              setPayment(undefined);
              plan.retry();
            }}
            complete={(info) => {
              plan.confirmed(info);
              setCheckoutContent(content);
              setNotice("구독을 확인했어요. 이제 홈페이지를 공개할 수 있어요.");
              setPayment(undefined);
            }}
            publishTest={async (version) => {
              if (payment.mode !== "test" || payment.revision !== site.revision || !acknowledged) return;
              await publishConfirmed(undefined, version);
              setPayment(undefined);
            }}
          />
        )}
        {!preview && !reviewing && (!menuSlide || picking) && (
          <EditorSidebar
            badge={badge}
            industry={site.exampleOrigin?.industry}
            galleryInsert={galleryInsert}
            writing={!!writing.inline && viewport <= 900}
            selectedField={focusRequest?.field}
            objectTools={objects.tools}
            objectType={objects.active?.type}
            solo={solo}
            expand={() => setSolo(undefined)}
            content={content}
            ownerId={site.ownerId}
            tab={sidebarTab}
            fileDrop={fileDrop}
            sampleImages={knownExamples}
            setTab={(tab) => openTool(tab)}
            cancelPick={() => {
              setSidebarTab("content");
              setPicking(null);
            }}
            open={sidebarOpen}
            setOpen={(open) => {
              setSidebarOpen(open);
              if (!open) {
                compare(undefined);
                setPicking(null);
                setGalleryInsert(false);
                if (picking || galleryInsert) setSidebarTab("content");
                setSolo(undefined);
              }
            }}
            disabled={locked}
            images={images}
            issues={allIssues}
            part={current}
            pickTarget={picking?.target}
            picking={picking?.label ?? ""}
            media={{
              pick: (target, label) => {
                setGalleryInsert(target === null && available.gallery);
                setPicking(target ? { target, label } : null);
                setSidebarTab("images");
                setSidebarOpen(true);
              },
              crop: (target, image) => {
                rememberFocus();
                const selector = '[data-picture="' + CSS.escape(target) + '"]';
                const section =
                  target === "logo"
                    ? canvas.current
                    : canvas.current?.querySelector('[data-part="' + current + '"]');
                const rect = section?.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
                setCropTarget({
                  target,
                  image,
                  ratio: rect?.height ? rect.width / rect.height : 1,
                });
              },
            }}
            onSelect={selectPhoto}
            onUpload={(image) => setLibrary((old) => [image, ...old])}
            onJump={jump}
            change={setContent}
            addPhotos={(photos) => {
              const target = galleryTarget(content, current);
              setContent((c) => updateSection(c, target, (view) => appendPhotos(view, photos)));
              choose(target);
              setNotice(photos.length + "장을 갤러리에 추가했어요.");
            }}
            onBusy={onBusy}
            loading={libraryLoading}
            libraryError={libraryError}
            hasMore={!!libraryCursor}
            loadMore={() => void loadLibrary(libraryCursor)}
          />
        )}
        <div className="editor-workspace-page">
          <div className="work-bar">
            {writing.toolbar}
            {!preview && (
              <div className="work-history">
                <button
                  aria-label="실행 취소"
                  title="실행 취소"
                  disabled={locked || !!comparison || !history.before.length}
                  onClick={() => restore(true)}
                >
                  <Undo2 />
                </button>
                <button
                  aria-label="다시 실행"
                  title="다시 실행"
                  disabled={locked || !!comparison || !history.after.length}
                  onClick={() => restore(false)}
                >
                  <Redo2 />
                </button>
              </div>
            )}
            {!writing.inline && !preview && !compactMap && (
              <strong className="slide-name">{stepTitle(content, step)}</strong>
            )}
            <span role="status">{preview ? "방문자 화면" : notice}</span>
            <div className="work-size">
              {(
                [
                  ["desktop", "데스크톱", Monitor],
                  ["tablet", "태블릿", Tablet],
                  ["mobile", "모바일", Smartphone],
                ] as const
              ).map(([value, title, Icon]) => (
                <button
                  key={value}
                  aria-label={title + " 화면"}
                  title={title}
                  aria-pressed={device === value}
                  onClick={() => setDevice(value)}
                >
                  <Icon />
                </button>
              ))}
            </div>
            {!preview && compactMap && <MapDrawer {...mapProps} />}
            <Button
              size="sm"
              variant={preview ? "default" : "outline"}
              aria-pressed={preview}
              disabled={locked}
              onClick={togglePreview}
            >
              {preview ? <Pencil size={16} /> : <Eye size={16} />}
              {preview ? "편집으로 돌아가기" : "미리보기"}
            </Button>
          </div>
          {focusSlide && !writing.inline && (
            <div className="insert-ribbon" role="group" aria-label="자유편집 도구">
              {objects.active ? (
                <>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => objects.choose(objects.active!, false, true)}
                  >
                    <SlidersHorizontal />
                    {objects.active.type === "text" ? "글자 서식" : "사진 편집"}
                  </button>
                  <button type="button" disabled={locked} onClick={() => objects.duplicate(objects.active!)}>
                    <Copy />
                    복제
                  </button>
                  <button type="button" disabled={locked} onClick={() => objects.remove(objects.active!)}>
                    <Trash2 />
                    삭제
                  </button>
                  <button type="button" disabled={locked} onClick={objects.clear}>
                    <Check />
                    완료
                  </button>
                  <span>끌어서 이동 · 모서리로 크기 조절</span>
                </>
              ) : (
                <>
                  <button type="button" disabled={locked} onClick={() => objects.insert()}>
                    <Type />
                    글상자
                  </button>
                  <button type="button" disabled={locked} onClick={() => openTool("images")}>
                    <ImagePlus />
                    사진 넣기
                  </button>
                  {current !== "hero" && (
                    <SlideActions
                      content={content}
                      part={current}
                      disabled={locked}
                      remove={() => removePart(current)}
                      move={(to) => setContent((c) => moveSection(c, current, to))}
                      duplicate={() => insert(available.kind as PageSection, current, current)}
                    />
                  )}
                  <ObjectPicker
                    owner={site.ownerId}
                    content={content}
                    parts={[current]}
                    disabled={locked}
                    select={objects.inspect}
                  />
                  {!locked && writing.start}
                </>
              )}
            </div>
          )}
          {!reviewing && feedback}
          <div
            ref={canvas}
            data-native-preview={nativePreview || undefined}
            role="region"
            aria-label={preview ? "홈페이지 전체 미리보기" : "홈페이지 작업 화면"}
            tabIndex={!preview && !comparison ? 0 : undefined}
            className={`work-canvas ${device}`}
            onClickCapture={(e) => {
              if (preview || reviewing || locked) return;
              if ((e.target as Element).closest(".free-frame")) return;
              if (objects.active) objects.clear();
              const image = (e.target as Element).closest<HTMLElement>("[data-picture]");
              const target = image?.dataset.picture as ImageTarget | undefined;
              if (!image || !target) return writing.click(e);
              e.preventDefault();
              e.stopPropagation();
              const part = image.closest<HTMLElement>("[data-part]")?.dataset.part as SitePart;
              openPhoto(part || "hero", target, image.dataset.path);
            }}
            aria-busy={busy}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes("Files")) event.preventDefault();
            }}
            onDropCapture={(event) => {
              if (locked || !focusSlide) return;
              const el = event.target as HTMLElement;
              const layer = el.closest<HTMLElement>("[data-object]")?.dataset.object;
              const section = el.closest<HTMLElement>("[data-part]");
              const part = section?.dataset.part as SitePart | undefined;
              if (!part || !section || el.closest("[data-picture]")) return;
              const id = event.dataTransfer.getData(IMAGE_DRAG_TYPE);
              const image = images.find((i) => i.id === id);
              const files = [...event.dataTransfer.files];
              if (!image && files.length !== 1) return;
              event.preventDefault();
              event.stopPropagation();
              const rect = section.getBoundingClientRect();
              const point = {
                x: ((event.clientX - rect.left) * 100) / rect.width,
                y: ((event.clientY - rect.top) * 100) / rect.height,
              };
              const target = content.objects?.find((o) => o.id === layer);
              const place = (image: SiteImage) => {
                if (target?.type === "image") objects.replace(target, image);
                else objects.insert(image, { part, point });
              };
              if (image) place(image);
              else {
                openTool("images");
                requestAnimationFrame(() => fileDrop.current?.(files, place));
              }
            }}
            onDrop={(e) => {
              if (!e.dataTransfer.files.length) return;
              e.preventDefault();
              if (locked || preview || reviewing) return;
              finishEditing();
              const element = e.target as HTMLElement;
              const part = (element.closest<HTMLElement>("[data-part]")?.dataset.part as SitePart) ?? "hero";
              const target = element.closest<HTMLElement>("[data-picture]")?.dataset.picture as
                | ImageTarget
                | undefined;
              const files = Array.from(e.dataTransfer.files);
              if (!target && kindFor(content, part) !== "projects") {
                setNotice("교체할 사진이나 갤러리 위에 놓아 주세요.");
                return;
              }
              if (files.length > 1 && kindFor(content, part) !== "projects") {
                setNotice("여러 장은 갤러리 위에 놓아 주세요.");
                return;
              }
              if (!menuSlide) setCurrent(part);
              setSolo(undefined);
              setSidebarTab("images");
              setSidebarOpen(true);
              setPicking(target && files.length === 1 ? photoTarget(target) : null);
              const destination = target && files.length === 1 ? undefined : "gallery";
              requestAnimationFrame(() => fileDrop.current?.(files, destination));
            }}
          >
            <BusinessTemplate
              key={preview ? "visitor" : reviewing ? "review" : "slide-" + step}
              content={visibleContent}
              ownerId={site.ownerId}
              preview
              current={focusSlide ? current : undefined}
              onSection={focusSlide ? navigateMap : undefined}
              editing={
                !focusSlide && !menuSlide
                  ? undefined
                  : {
                      slide: menuSlide ? "menu" : current,
                      menu: openMenu,
                      highlightAction: current === "hero" && item && !!content.highlights?.length && (
                        <button
                          type="button"
                          disabled={locked}
                          className="slide-add-highlight"
                          aria-label={item.label}
                          onClick={addSlideItem}
                        >
                          <Plus size={18} aria-hidden />
                          <span>{item.label}</span>
                        </button>
                      ),
                      menuGuide: (guide) => (
                        <SiteIdentity
                          canvas={canvas}
                          guide={guide}
                          image={content.logo}
                          owner={site.ownerId}
                          drawer={compactMap}
                          disabled={locked}
                          dropLogo={(id) => dropImage("hero", "logo", id)}
                          remove={() => setContent((old) => ({ ...old, logo: null }))}
                          rename={openMenu}
                          names={content.navigation?.names}
                          changeName={mapProps.name}
                          editing={rename}
                        />
                      ),
                      addDate:
                        !locked && item?.field === "addEvent"
                          ? (date, purpose) => {
                              finishEditing();
                              setCalendarItem(blankEvent(date, purpose));
                            }
                          : undefined,
                      layer: objects.layer,
                      separateTitle: true,
                      open: (part, path) => edit(part, path === "layout" ? undefined : path),
                      inline: writing.inline,
                      reviewIndex,
                      setReviewIndex,
                      gallery: {
                        index: projectMatch ? Number(projectMatch[1]) : undefined,
                        select: (index) => {
                          finishEditing();
                          setPicking(null);
                          setSidebarTab("content");
                          setSidebarOpen(viewport > 900);
                          setSolo(undefined);
                          requestFocus({ field: "projects." + index + ".title", highlightOnly: true });
                        },
                      },
                      controls: (part) => (
                        <div className="slide-corner-tools">
                          {part === "hero" && !!content.hero && (
                            <button
                              type="button"
                              className="slide-change-photo"
                              disabled={locked}
                              onClick={() => openPhoto("hero", "hero")}
                            >
                              <ImagePlus size={16} />
                              사진 교체
                            </button>
                          )}
                        </div>
                      ),
                      drop: dropImage,
                    }
              }
            />
            {focusSlide && item && (current !== "hero" || !content.highlights?.length) && (
              <button type="button" disabled={locked} className="slide-add-item" onClick={addSlideItem}>
                {available.gallery ? <ImagePlus size={18} /> : <Plus size={17} />}
                {item.label}
              </button>
            )}
          </div>
        </div>
      </main>
      {calendarItem && (
        <ScheduleItemDialog
          initial={calendarItem}
          entries={content.schedule ?? []}
          disabled={locked}
          onChange={(schedule) => setContent((old) => ({ ...old, schedule }))}
          close={() => setCalendarItem(undefined)}
        />
      )}
      {comparison && (
        <SlideComparison
          request={comparison}
          content={content}
          owner={site.ownerId}
          width={renderWidth}
          close={() => compare(undefined)}
          restoreFocus={() => {
            // The phone drawer is already closed and the viewport can change during comparison.
            const trigger =
              comparison.kind === "design"
                ? ".strip-design"
                : '[data-layout-for="' + CSS.escape(comparison.part) + '"]';
            const target = root.current?.querySelector<HTMLElement>(".gs-jump, " + trigger);
            (target ?? canvas.current)?.focus({ preventScroll: true });
          }}
          apply={(next) => {
            if (locked) return;
            setContent(() => next);
            if (comparison.kind === "layout" && comparison.part !== step) navigateMap(comparison.part);
            if (comparison.kind === "design" && comparison.suggestion) navigateMap("hero");
            compare(undefined);
            setNotice(comparison.kind === "design" ? "디자인을 적용했어요." : "배치를 적용했어요.");
          }}
        />
      )}
      {comparingLive && <StudioReview site={site} content={content} close={() => setComparingLive(false)} />}
      {after && (
        <AddSectionDialog
          content={content}
          after={after}
          onClose={() => setAfter(undefined)}
          onAdd={(kind, purpose) => insert(kind, after, undefined, purpose)}
        />
      )}
      {selectedRemoval && (
        <RemovedSlideDialog
          title={labelFor(content, selectedRemoval)}
          locked={locked}
          saving={saving}
          offline={offline}
          conflict={!!failure?.conflict}
          error={failure?.message}
          close={() => setRemovedSlide(undefined)}
          restore={() => {
            setRemovedSlide(undefined);
            restorePart(selectedRemoval);
          }}
          remove={() => void deleteSlide(selectedRemoval)}
        />
      )}
      {reviewingRemoval && (
        <Dialog open onOpenChange={(open) => !busy && setConfirmRemoval(open)}>
          <DialogContent className="recovery-dialog confirm-removal">
            <DialogTitle>삭제를 확정하고 저장할까요?</DialogTitle>
            <DialogDescription>저장 후에는 편집 중 실행 취소로 복구할 수 없어요.</DialogDescription>
            {offline ? (
              <p role="status">인터넷에 다시 연결되면 저장할 수 있어요.</p>
            ) : failure?.conflict ? (
              <p role="alert">다른 창에서 초안이 바뀌었어요. 계속 편집을 눌러 저장 상태를 확인하세요.</p>
            ) : saving ? (
              <p role="status">진행 중인 저장이 끝나면 삭제를 확정할 수 있어요.</p>
            ) : null}
            <RemovalSummary
              content={content}
              disabled={locked}
              restore={(id) => {
                setConfirmRemoval(false);
                restorePart(id);
              }}
            />
            <div className="dialog-actions">
              <Button variant="outline" onClick={() => setConfirmRemoval(false)}>
                계속 편집
              </Button>
              <Button disabled={locked || saving || offline || !!failure?.conflict} onClick={finishPrivate}>
                삭제하고 저장
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {draft.recovery && (
        <Dialog open>
          <DialogContent className="recovery-dialog" onEscapeKeyDown={(e) => e.preventDefault()}>
            <DialogTitle>저장하지 못한 초안이 있어요</DialogTitle>
            <DialogDescription>
              {draft.recovery.revision === site.revision
                ? "이 기기에서 마지막으로 작성한 내용을 불러올까요?"
                : "다른 창에서 더 최근에 저장한 초안이 있어요. 서버에 저장된 내용을 사용하면 이 기기에서 저장하지 못한 수정 내용이 사라져요."}
            </DialogDescription>
            <Button variant="outline" onClick={draft.discardBackup}>
              서버에 저장된 내용 사용
            </Button>
            {draft.recovery.revision === site.revision && (
              <Button
                onClick={() => {
                  const local = draft.recovery!;
                  if (payment?.result === "finish")
                    setNotice(
                      "미저장 초안을 불러왔어요. 다시 결제하기 전에 구독 관리에서 등록 여부를 확인해 주세요.",
                    );
                  setPayment(undefined);
                  setCheckoutContent(null);
                  setAccepted(false);
                  setContent(() => local.content);
                  setProgress(local.guide ?? site.guide);
                  setSlug(site.slug ?? local.slug);
                  draft.discardBackup();
                }}
              >
                이어서 편집하기
              </Button>
            )}
          </DialogContent>
        </Dialog>
      )}
      {cropTarget && (
        <ImageCropDialog
          restoreFocus={() => returnFocus.current?.focus()}
          image={cropTarget.image}
          src={mediaUrl(site.ownerId, cropTarget.image)}
          ratio={cropTarget.ratio}
          position={cropTarget.target === "hero" ? content.heroPosition : "center"}
          logo={cropTarget.target === "logo"}
          onClose={() => setCropTarget(null)}
          onApply={(crop) => {
            const target = cropTarget.target;
            if (target === "object") {
              const object = content.objects?.find((o) => o.id === cropTarget.objectId);
              if (object?.type === "image") objects.update({ ...object, image: { ...object.image, crop } });
            } else {
              setContent((c) =>
                updateSection(c, target === "share" ? "hero" : current, (view) =>
                  placeImage(view, target, { ...cropTarget.image, crop }),
                ),
              );
            }
            setCropTarget(null);
            setNotice("사진 구도를 적용했어요.");
          }}
        />
      )}

      {success && site.slug && site.published && (
        <PublicationResult
          slug={site.slug}
          ownerId={site.ownerId}
          published={site.published}
          updated={success === "updated"}
          onClose={() => setSuccess(null)}
          restoreFocus={() => returnFocus.current?.focus({ preventScroll: true })}
        />
      )}
    </div>
  );
}
