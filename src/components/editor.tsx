"use client";
import { positionKey } from "@/lib/editor-recovery";
import { newSlugError } from "@/lib/domains";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { StudioGuide } from "./studio-guide";
import { StudioMap, MapDrawer } from "./studio-map";
import { ObjectPicker } from "./object-picker";
import { RemovalSummary } from "./section-removal";
import { GuideMenu } from "./guide-menu";
import { GuideOverview } from "./guide-overview";
import {
  GuideFooter,
  GuideIntro,
  GuideReview,
  GuideSectionActions,
  StepHeading,
  stepTip,
  useFieldBadges,
} from "./guide-panels";
import {
  editorSteps,
  guideFor,
  guideSchema,
  missingDestinations,
  newGuide,
  retainEmptySections,
  stepPart,
  stepTitle,
  visitStep,
  type EditorStep,
  type GuideState,
} from "@/lib/editor-guide";
import { useFreeObjects } from "@/hooks/use-free-objects";
import { usePublishPlan } from "@/hooks/use-publish-plan";
import { rememberReview, hasCheckoutReview } from "@/lib/checkout-review";
import { CONTENT_POLICY } from "@/lib/content-policy";
import {
  confirmExamples,
  reviewKind,
  pendingExamples,
  remainingExamples,
  usesGuideReview,
} from "@/lib/sample-review";
import type { ReviewRequest } from "./studio-review";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Type,
  ImagePlus,
  Plus,
  SlidersHorizontal,
  Copy,
  Trash2,
  Undo2,
  Redo2,
  Eye,
  Camera,
  Monitor,
  Pencil,
  Tablet,
  Smartphone,
  Check,
  Clock3,
  CloudOff,
  LoaderCircle,
  Share2,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { useDraftSave, downloadDraft } from "@/hooks/use-draft-save";
import {
  defaultCoverAction,
  appendPhotos,
  applyStudioDesign,
  kindFor,
  isBlock,
  partFor,
  sectionView,
  type SitePart,
  type SectionId,
  type Repeatable,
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
  insertSection,
  moveSection,
  markForRemoval,
  finishSections,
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
import { SharingPreview } from "./sharing";
import { CARD_RATIO } from "@/lib/sharing";
import { CanvasTools, AddSectionDialog, type Design, type ChangeSite } from "./site-builder";
import { PublishDialog } from "./publish-dialog";
import { DraftFiles } from "./draft-files";
import { PublicationResult } from "./publication-result";

import "./studio.css";
import { useCanvasWriting } from "./canvas-writing";
import { LayoutTray } from "./layout-tray";
import "./canvas-editor.css";
import "./guided-editor.css";
import "./studio-map.css";
import "./free-studio.css";
const StudioReview = dynamic(() => import("./studio-review").then((mod) => mod.StudioReview));
const PageMap = dynamic(() => import("./page-map").then((mod) => mod.PageMap));
const VersionDialog = dynamic(() => import("./version-dialog").then((mod) => mod.VersionDialog));
const previewWidths = { mobile: 390, tablet: 768, desktop: 1280 };
function deviceFor(width: number): keyof typeof previewWidths {
  if (width <= 700) return "mobile";
  return width < 1024 ? "tablet" : "desktop";
}

function withLayout(content: SiteContent): SiteContent {
  return { ...content, layout: { ...DEFAULT_LAYOUT, ...content.layout } };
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
  const [history, setHistory] = useState(() => ({
    before: previous && !initial.exampleOrigin?.baseline ? [withLayout(previous.draft)] : [],
    current: withLayout(initial.draft),
    after: [] as SiteContent[],
  }));
  const content = history.current;
  const [slug, setSlug] = useState(
    () =>
      initial.slug ||
      initial.draftSlug ||
      (new URLSearchParams(window.location.search).get("step") === "5" || initial.guide?.current === "review"
        ? suggestedAddress(initial.draft.name, crypto.randomUUID())
        : ""),
  );
  const [viewport, setViewport] = useState(() => (typeof window === "undefined" ? 1280 : window.innerWidth));
  const [device, setDevice] = useState(() => deviceFor(viewport));
  // Use the visitor's natural layout for the current screen. Simulate a
  // different device only when requested, without stretching phone content.
  const renderWidth = device === deviceFor(viewport) ? viewport : previewWidths[device];
  // Comparing a design temporarily shows the free editor. Keep the saved
  // mode and step until the owner applies it or navigates to another step.
  const [comparisonGuide] = useState<GuideState | undefined>(() =>
    initialDesign && initial.guide ? { ...initial.guide, mode: "free" } : undefined,
  );
  const [progress, setProgress] = useState<GuideState | undefined>(() => {
    if (comparisonGuide) return comparisonGuide;
    if (usesGuideReview(initial) && new URLSearchParams(window.location.search).get("step") === "5")
      return { ...(initial.guide ?? newGuide()), mode: "guided", current: "review" };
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
  const guide = useMemo(() => progress && guideFor(content, progress), [content, progress]);
  const guided = guide?.mode === "guided";
  const step = guide?.current ?? "overview";
  const [menuFocus, setMenuFocus] = useState<{ id: SectionId | "name" }>();
  const [folded, fold] = useState(false);
  const [preview, setPreview] = useState(false);
  // On a phone the device picker is only available inside full preview.
  // Opening a narrow window or rotating must not leave tiny PC links in the editor.
  useEffect(() => {
    let current = deviceFor(window.innerWidth);
    const onChange = () => {
      const next = deviceFor(window.innerWidth);
      if (!preview && current !== next) setDevice(next);
      // A landscape split view has no bottom-sheet toggle.
      if (window.innerHeight <= 500 || window.innerWidth > 900) fold(false);
      current = next;
      setViewport(window.innerWidth);
    };
    window.addEventListener("resize", onChange);
    return () => window.removeEventListener("resize", onChange);
  }, [preview]);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [publishOpen, setPublishOpen] = useState(
    () => !usesGuideReview(initial) && new URLSearchParams(window.location.search).get("step") === "5",
  );
  const [checkoutContent] = useState(() => (hasCheckoutReview(initial) ? content : null));
  const reviewedOnReturn = checkoutContent === content;
  const [accepted, setAccepted] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    previous
      ? initial.exampleOrigin?.baseline
        ? "최종 확인의 이전 버전에서 기존 초안을 복원할 수 있어요."
        : "실행 취소로 이전 초안을 되돌릴 수 있어요."
      : "",
  );
  const [success, setSuccess] = useState<"published" | "updated" | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>(
    initialDesign ? "templates" : guided ? "content" : "images",
  );
  const [reviewIndex, setReviewIndex] = useState(0);
  const [selectedPart, selectPart] = useState<SitePart>(() => (initialDesign ? "hero" : stepPart(step)));
  function setCurrent(id: SitePart) {
    selectPart(id);
    if (!preview) setProgress((old) => old && visitStep(old, id));
  }
  const current = guided
    ? stepPart(step)
    : (isBlock(selectedPart) && !content.blocks?.some((b) => b.id === selectedPart)) ||
        (selectedPart !== "hero" && content.navigation?.hidden.includes(selectedPart))
      ? "hero"
      : selectedPart;
  const [sidebarOpen, setSidebarOpen] = useState(!!initialDesign || (!guided && viewport > 900));
  const [picking, setPicking] = useState<{ target: ImageTarget; label: string } | null>(null);
  const [layoutPart, showLayout] = useState<SitePart>();
  const [candidate, compare] = useState<Design | undefined>(initialDesign);
  const [after, setAfter] = useState<SitePart>();
  const [review, setReview] = useState<ReviewRequest>();
  const [showMap, setShowMap] = useState(false);
  const [versionsOpen, showVersions] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [solo, setSolo] = useState<string>();
  const [focusRequest, requestFocus] = useState<{ field: string }>();
  const [pickerKey, setPickerKey] = useState(0);
  const lastChange = useRef({ key: "", time: 0 });
  const inputTime = useRef(0);
  const fileDrop = useRef<((files: File[], destination?: DropDestination) => void) | null>(null);
  const router = useRouter();
  const confirmedLeave = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const draftGuide = comparisonGuide && progress === comparisonGuide ? initial.guide : guide;
  const draft = useDraftSave(initial, content, slug, !!uploads || publishOpen, started, draftGuide);
  const { site, dirty, saving, failure, offline } = draft;
  const busy = draft.mode === "publishing" || draft.mode === "finishing";
  const hasRemovals = !!content.navigation?.pendingRemoval?.length;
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
  const checkingSamples = usesGuideReview(site, content) || !!guide;
  const samples = useMemo(
    () => remainingExamples(content, { ...site, guide: guide ?? site.guide }, knownExamples),
    [content, site, guide, knownExamples],
  );
  const badge = useFieldBadges(site.exampleOrigin, samples, guide);
  const unconfirmed = checkingSamples ? pendingExamples(samples, guide?.kept) : [];
  const hasLive = !!(site.status === "published" && site.published);
  const plan = usePublishPlan(site.ownerId, hasLive, publishOpen || (guided && step === "review"));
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
    if (!guided || step !== "review") setAccepted(false);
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
      const next = update(old.current);
      if (next === old.current) return old;
      return {
        current: progress ? retainEmptySections(old.current, next) : next,
        before: group ? old.before : [...old.before.slice(-59), old.current],
        after: [],
      };
    });
    changed();
  }
  const writing = useCanvasWriting(canvas, content, setContent, (part) => {
    showLayout(undefined);
    objects.dismiss();
    setCurrent(part);
    setPicking(null);
    setSidebarOpen(false);
    setSidebarTab("content");
    setArranging(false);
    requestFocus(undefined);
    setSolo(undefined);
    setNotice("");
  });
  function finishEditing() {
    objects.dismiss();
    writing.close();
    showLayout(undefined);
  }
  function openPhoto(part: SitePart, target: ImageTarget) {
    if (preview || candidate || sharing || locked) return;
    finishEditing();
    setCurrent(part);
    setSolo(undefined);
    setArranging(false);
    setSidebarTab("images");
    setSidebarOpen(true);
    setPicking({ target, label: target === "hero" ? "대표 사진" : "사진" });
    fold(false);
    setNotice("");
  }
  function openLayout(part: SitePart) {
    if (locked || candidate) return;
    finishEditing();
    setPicking(null);
    setSolo(undefined);
    setSidebarOpen(false);
    setSidebarTab("content");
    showLayout(part);
    choose(part);
  }
  function layoutInView() {
    const frame = canvas.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const active = frame.querySelector<HTMLElement>(".fo-selected")?.getBoundingClientRect();
    const visible = active && Math.min(rect.bottom, active.bottom) - Math.max(rect.top + 70, active.top);
    const center = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height * 0.45);
    const part = center?.closest<HTMLElement>("[data-part]")?.dataset.part as SitePart | undefined;
    openLayout(visible && visible > rect.height * 0.33 ? current : (part ?? "hero"));
  }
  function restore(back: boolean) {
    const previous = back ? history.before.at(-1) : history.after[0];
    if (!previous) return;
    finishEditing();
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
    [setLibrary, setLibraryCursor, setLibraryLoading, setLibraryError, setKnownExamples],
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
  function selectPhoto(image: SiteImage) {
    if (!picking) {
      if (objects.active?.type === "image") objects.replace(objects.active, image);
      else objects.insert(image);
      return;
    }
    const { target } = picking;
    putImage(current, target, image);
    if (!guided && target !== "share") {
      setSidebarTab("images");
      setSidebarOpen(viewport > 900);
      setNotice("사진을 교체했어요.");
      return;
    }
    setSidebarTab(target === "share" ? "sharing" : "content");
    if (target !== "share")
      requestAnimationFrame(() => {
        const field = root.current?.querySelector<HTMLElement>(
          '[data-placement="' + CSS.escape(target) + '"]',
        );
        if (field) focusInput(field);
      });
    setNotice("사진을 교체했어요.");
  }
  const locked = busy || uploads > 0 || cropTarget !== null;
  const objects = useFreeObjects({
    content,
    part: current,
    canvas,
    locked,
    enabled: !guided && !preview && !candidate && sidebarTab !== "sharing",
    change: setContent,
    notify: setNotice,
    enableFree: (item) => setProgress({ ...visitStep(guide ?? newGuide(), item.part), mode: "free" }),
    pasteImage: (file, place) => {
      openTool("images");
      requestAnimationFrame(() => fileDrop.current?.([file], place));
    },
    onSelect: (item, inspect) => {
      writing.close();
      showLayout(undefined);
      compare(undefined);
      setPicking(null);
      setArranging(false);
      setSolo(undefined);
      requestFocus(undefined);
      selectPart(item.part);
      setProgress((old) => visitStep(old ?? { ...newGuide(), mode: "free" }, item.part));
      setSidebarTab(item.type === "image" ? "images" : "content");
      setSidebarOpen(viewport > 900 || inspect);
      setNotice("");
    },
    onClear: () => {
      setSidebarTab("images");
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
    moveCanvas(part);
  }
  function moveCanvas(part: SitePart) {
    requestAnimationFrame(() => {
      const frame = canvas.current;
      if (!frame) return;
      const target = frame.querySelector<HTMLElement>('[data-part="' + part + '"]');
      if (part === "hero") frame.scrollTop = 0;
      else target?.scrollIntoView({ block: "start", behavior: "instant" });
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        target?.animate([{ opacity: 0.56 }, { opacity: 1 }], { duration: 260 });
    });
  }
  useLayoutEffect(() => {
    if (guided && !preview && step !== "overview" && step !== "review") moveCanvas(stepPart(step));
  }, [step, guided, preview]);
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
    setArranging(false);
    fold(false);
    const mobile = !guided && single && window.matchMedia("(max-width:900px)").matches;

    if (path === "addAction") {
      const index = content.actions?.length ?? 0;
      const suggested = defaultCoverAction(content);
      if (index < 2 && suggested) setContent((c) => ({ ...c, actions: [...(c.actions ?? []), suggested] }));
      path = "actions." + Math.min(index, 1) + ".label";
    }
    if (path === "addHero") path = "hero";
    requestFocus(path ? { field: path } : undefined);
    setSolo(mobile ? path : undefined);
  }
  // Mobile sheets start hidden. Wait for React to commit the correct field
  // before focusing it, even when the action came from a closing dialog.
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const { field } = focusRequest;
    const frame = requestAnimationFrame(() => {
      if (field === "layout") {
        const layout = root.current?.querySelector<HTMLDetailsElement>(".section-layout");
        if (layout) {
          layout.open = true;
          focusInput(layout.querySelector("summary")!);
        }
        return;
      }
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
      setPublishOpen(false);
      setPreview(false);
      objects.inspect(object);
      return;
    }
    if (part === "schedule") path = path?.replace(/\.url$/, "");
    setPreview(false);
    setPublishOpen(false);
    if (path?.startsWith("sharing.")) {
      openSharing();
      return;
    }
    choose(part);
    edit(part, path);
  }
  function openTool(tab: SidebarTab, automatic = false) {
    finishEditing();
    setPicking(null);
    setSolo(undefined);
    setArranging(automatic);
    if (automatic) setPickerKey((key) => key + 1);
    fold(false);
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
      if (!(guided && step === "review")) setPublishOpen(true);
      requestAnimationFrame(() => document.getElementById("field-slug")?.focus());
      return;
    }
    setPreview(false);
    setPublishOpen(false);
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
  function openSharing() {
    compare(undefined);
    setPublishOpen(false);
    setPreview(false);
    setPicking(null);
    openTool("sharing");
  }
  function openPublish() {
    if (checkingSamples || hasRemovals) {
      goStep("review");
      return;
    }
    finishEditing();
    rememberFocus();
    setIssues([]);
    setError("");
    if (!slug && !site.slug) setSlug(suggestedAddress(content.name, crypto.randomUUID()));
    setPublishOpen(true);
  }
  async function publish(trial?: string, checkout?: "live" | "test") {
    const ready = finishSections(content);
    const found = [...inputIssues(ready), ...publishIssues(ready)];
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
      // A suggested address may have been filled in without marking the draft dirty.
      const saved = await draft.save({ beforeCheckout: true });
      if (!saved) return;
      if (checkout === "live") rememberReview(saved);
      draft.discardBackup();
      router.push(
        checkout === "live"
          ? "/dashboard/subscription?publish=" + saved.revision
          : "/dashboard/subscription/checkout?revision=" + saved.revision,
      );
      return;
    }
    const saved = await draft.save({ publish: true, trial });
    if (saved) {
      acceptRemovals(saved);
      setPublishOpen(false);
      plan.retry();
      setSuccess(site.status === "published" ? "updated" : "published");
    }
  }
  function acceptRemovals(saved: SiteRecord) {
    if (!hasRemovals) return;
    finishEditing();
    setPicking(null);
    lastChange.current.key = "";
    setHistory({ current: withLayout(saved.draft), before: [], after: [] });
    setProgress(saved.guide);
    selectPart(stepPart(saved.guide?.current ?? "hero"));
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
  function insert(kind: Repeatable, where: SitePart, copy?: SectionId) {
    try {
      const next = insertSection(content, kind, where, copy);
      setContent(() => next.content);
      setAfter(undefined);
      jump(next.id);
      setNotice(copy ? "따로 편집할 수 있는 복사본을 만들었어요." : "새 영역에 내용을 넣어 주세요.");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const sharing = !preview && (sidebarTab === "sharing" || picking?.target === "share");
  const allIssues = failure?.issues ?? issues;
  const problem = failure?.message || error || (offline ? "오프라인 · 연결되면 다시 저장해요." : "");
  const feedback = problem && (
    <div className="editor-errors" role="alert">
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
      {failure?.expired && <button onClick={() => downloadDraft(content, slug)}>내 초안 내려받기</button>}
      {failure?.conflict && (
        <>
          <button onClick={() => downloadDraft(content, slug)}>내 초안 내려받기</button>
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
        </>
      )}
      {failure?.retry && !offline && (
        <button
          onClick={() => {
            draft.clearFailure();
            if (failure.publish) setError("공개 조건을 확인한 뒤 공개 버튼을 다시 눌러 주세요.");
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
  function goStep(id: EditorStep, mark?: "done" | "later") {
    if (locked) return;
    finishEditing();
    setPreview(false);
    setPublishOpen(false);
    setPicking(null);
    setSidebarTab("content");
    setSidebarOpen(false);
    setArranging(false);
    setSolo(undefined);
    requestFocus(undefined);
    compare(undefined);
    setReviewIndex(0);
    setMenuFocus(undefined);
    setNotice("");
    fold(false);
    if (id === "review" && !slug && !site.slug) setSlug(suggestedAddress(content.name, crypto.randomUUID()));
    selectPart(stepPart(id));
    setProgress({ ...visitStep(guide ?? newGuide(), id, mark), mode: "guided" });
    if (id !== "overview" && id !== "review") moveCanvas(stepPart(id));
  }
  function openMenu(id: SectionId | "name") {
    if (guided) goStep("menu");
    else {
      openTool("menu");
      setCurrent("hero");
      moveCanvas("hero");
    }
    setMenuFocus({ id });
  }
  function navigateMap(id: EditorStep) {
    if (locked || candidate) return;
    if (guided || id === "review") return goStep(id);
    if (id === "menu") return openMenu("name");
    if (id === "overview") return setShowMap(true);
    finishEditing();
    setPicking(null);
    setSolo(undefined);
    setArranging(false);
    setSidebarTab(sidebarTab === "images" ? "images" : "content");
    setSidebarOpen(viewport > 900);
    setNotice("");
    choose(id);
  }
  function switchMode() {
    if (!guided) return goStep(sidebarTab === "menu" ? "menu" : (guide?.current ?? "overview"));
    finishEditing();
    setProgress({ ...guide, mode: "free" });
    setPicking(null);
    setSidebarOpen(viewport > 900);
    setSidebarTab("images");
    setSolo(undefined);
    setNotice("");
    selectPart(current);
    moveCanvas(current);
  }
  function removePart(part: SitePart) {
    if (locked || part === "hero") return;
    const before = editorSteps(content);
    const index = before.indexOf(part);
    if (index < 0) return;
    setContent((c) => markForRemoval(c, part));
    if (guided && step === part) goStep(before[index + 1] ?? "review");
    else if (!guided && current === part) {
      const next = before[index + 1];
      const selected = next === "review" ? before[index - 1] : next;
      choose(stepPart(selected));
      setPicking(null);
    }
    setNotice("삭제 예정이에요. 최종 저장 전까지 전체 구성에서 복구할 수 있어요.");
  }
  function restorePart(part: SectionId) {
    if (locked) return;
    setAccepted(false);
    setContent((c) => restoreSection(c, part));
    if (guided && step !== "menu" && step !== "review") goStep(part);
    if (!guided && sidebarTab !== "structure" && sidebarTab !== "menu") navigateMap(part);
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
  const shown = candidate ? applyStudioDesign(content, candidate) : content;
  function togglePreview() {
    finishEditing();
    if (preview && viewport < 1024) setDevice(deviceFor(viewport));
    setPreview(!preview);
    setArranging(false);
    setSolo(undefined);
    setSidebarOpen(preview && !guided && viewport > 900);
    setPicking(null);
    setNotice("");
    if (sharing) setSidebarTab("content");
    if (!preview) requestAnimationFrame(() => canvas.current?.scrollTo({ top: 0 }));
  }
  const overview = guided && !preview && !sharing && (step === "overview" || step === "review");
  // The canvas may be narrower than the device the owner selected. Scale
  // a true desktop/tablet layout instead of showing the same mobile layout.
  useLayoutEffect(() => {
    const frame = canvas.current;
    if (!frame || overview || sharing || device === "mobile") return;
    const width = preview || !guided || device === "tablet" ? renderWidth : 1024;
    const resize = () => {
      const fit = Math.min(1, frame.clientWidth / width);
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
  }, [device, overview, sharing, preview, guided, renderWidth]);
  const required = useMemo(() => {
    if (!guided || step !== "review") return [];
    const ready = finishSections(content);
    const parsed = contentSchema.safeParse(ready);
    const draft = parsed.success ? parsed.data : ready;
    return [
      ...(!parsed.success ? inputIssues(ready) : []),
      ...publishIssues(draft),
      ...(checkingSamples ? missingDestinations(draft) : []),
    ];
  }, [content, guided, step, checkingSamples]);
  const unsafeSample = unconfirmed.some((item) => reviewKind(item) === "replace");
  const reviewReady = !required.length && !unconfirmed.length && !failure?.conflict;
  const reviewAction = unsafeSample
    ? { text: "예시 연락처·후기 확인하기", selector: '.gs-check[data-mandatory="true"] summary' }
    : required.length
      ? { text: "필수 정보 " + required.length + "곳 확인하기", selector: ".gs-required summary" }
      : unconfirmed.length ||
          (!accepted && !reviewedOnReturn && site.publicationCheck?.policy !== CONTENT_POLICY)
        ? { text: "공개 내용과 게시 권한 확인하기", selector: "#publish-site .content-check input" }
        : undefined;
  function showReviewAction() {
    fold(false);
    requestAnimationFrame(() => {
      const target = root.current?.querySelector<HTMLElement>(
        reviewAction?.selector ?? ".inline-publish #field-slug",
      );
      if (!target) return;
      target.closest("details")?.setAttribute("open", "");
      target.focus({ preventScroll: true });
      (target.closest("label") ?? target).scrollIntoView({ block: "center" });
    });
  }
  const display =
    guided && step === "review" && reviewReady && !guide.done.includes("review")
      ? { ...guide, done: [...guide.done, step] }
      : guide;
  const common = { content, state: display ?? newGuide(), go: goStep, disabled: locked };
  const mapProps = {
    ...common,
    current: guided ? step : sidebarTab === "menu" ? ("menu" as const) : current,
    state: display ?? { ...newGuide(), mode: "free" as const },
    disabled: locked || !!candidate,
    go: navigateMap,
    restore: restorePart,
    switchMode,
    width: renderWidth,
    ownerId: site.ownerId,
    canvas,
  };
  const menuPanel = (
    <GuideMenu
      content={content}
      badge={badge}
      owner={site.ownerId}
      change={setContent}
      jump={navigateMap}
      disabled={locked}
      focus={menuFocus}
      remove={removePart}
      restore={restorePart}
      logo={() => {
        setPicking({ target: "logo", label: "로고" });
        setSidebarTab("images");
        setSidebarOpen(true);
      }}
    />
  );
  const back = sidebarTab !== "content" ? () => goStep(step) : undefined;
  const inline = guided && step === "review" && !publishOpen && !preview && !sharing;
  const publication = (inline || publishOpen) && (
    <PublishDialog
      site={site}
      plan={plan}
      reviewedOnReturn={reviewedOnReturn}
      rights={accepted}
      setRights={setAccepted}
      inline={
        inline
          ? {
              needsReview: unconfirmed.some((item) => reviewKind(item) !== "replace"),
              unresolved: required.length > 0 || unsafeSample,
              onReview: (checked) =>
                setProgress({ ...guide, kept: confirmExamples(guide.kept, samples, checked) }),
            }
          : undefined
      }
      content={content}
      slug={slug}
      onAddressChange={(change) => {
        draft.acceptAddress(change);
        setSlug(change.slug);
      }}
      setSlug={(v) => {
        setSlug(v);
        changed();
      }}
      busy={busy}
      saving={saving}
      close={() => setPublishOpen(false)}
      restoreFocus={() => returnFocus.current?.focus({ preventScroll: true })}
      share={openSharing}
      submit={(trial) => void publish(trial)}
      checkout={(live) => void publish(undefined, live ? "live" : "test")}
      feedback={inline ? null : feedback}
      focusField={focusField}
      samples={checkingSamples ? unconfirmed : samples}
      editSample={openItem}
      compareLive={
        hasLive
          ? () => {
              setPublishOpen(false);
              setReview({ mode: "compare", returnToPublish: !inline });
            }
          : undefined
      }
    />
  );
  const guidedPane = guided
    ? {
        step,
        title: stepTitle(content, step),
        badge,
        industry: site.exampleOrigin?.industry,
        top: (
          <StepHeading
            state={guide}
            content={content}
            industry={site.exampleOrigin?.industry}
            open={!folded}
            toggle={() => fold(!folded)}
            back={back}
          />
        ),
        tip: stepTip(content, step, site.exampleOrigin?.industry),
        body:
          step === "overview" ? (
            <GuideIntro content={content} />
          ) : step === "menu" ? (
            menuPanel
          ) : step === "review" ? (
            <>
              <GuideReview
                {...common}
                owner={site.ownerId}
                samples={checkingSamples ? samples : []}
                preview={togglePreview}
                edit={openItem}
                required={required}
                focusField={focusField}
                clearContact={clearContact}
                remove={removePart}
                restore={restorePart}
                versions={() => showVersions(true)}
              />
              {inline && publication}
            </>
          ) : undefined,
        after:
          !overview && step !== "menu" ? (
            <GuideSectionActions
              remove={current !== "hero" ? () => removePart(current) : undefined}
              add={() => setAfter(current)}
            />
          ) : undefined,
        bottom: (
          <GuideFooter
            {...common}
            back={back}
            publishLabel={plan.label}
            openSettings={folded ? showReviewAction : undefined}
            extra={
              inline &&
              !back &&
              !folded &&
              reviewAction &&
              !failure?.conflict &&
              plan.route !== "restricted" ? (
                <button
                  type="button"
                  className="review-shortcut"
                  onClick={showReviewAction}
                  disabled={locked}
                >
                  {reviewAction.text} <ArrowRight size={16} />
                </button>
              ) : null
            }
            blocked={plan.blocked || !reviewReady || offline}
            saving={saving}
            save={() => (hasRemovals ? setConfirmRemoval(true) : void finishPrivate())}
          />
        ),
      }
    : undefined;
  return (
    <div
      className="assembly-editor new-workspace studio"
      data-guided={guided && !preview ? step : undefined}
      data-free={!guided && !preview ? "" : undefined}
      data-folded={folded || undefined}
      data-full-preview={preview || undefined}
      data-writing={writing.inline ? "" : undefined}
      data-selecting={objects.active?.type}
      data-tray={layoutPart ? "" : undefined}
      ref={root}
      onCopy={objects.onCopy}
      onPaste={objects.onPaste}
      onClickCapture={(e) => {
        // A keyboard or assistive-technology activation has no pointer
        // clicks. Start Tab at the new tools without opening a phone keyboard.
        if (
          e.detail === 0 &&
          (e.target as Element).closest(
            ".gs-bottom, .studio-map [data-step], .studio-map [data-region], .go-board [data-region], .gm-target",
          )
        ) {
          requestAnimationFrame(() => {
            const next = root.current?.dataset.guided;
            if (next && next !== step)
              root.current?.querySelector<HTMLElement>(".editor-sidebar .sidebar-body[role=group]")?.focus({
                preventScroll: true,
              });
          });
        }
        if (!writing.inline && !layoutPart) return;
        const el = e.target as Element;
        if (el.closest('.canvas-writing,.writing-tools,.layout-tray,[role="dialog"],.work-history')) return;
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
          else if (writing.inline || layoutPart) finishEditing();
          else if (sidebarOpen && !locked) {
            setSidebarOpen(false);
            setSolo(undefined);
            setPicking(null);
            setArranging(false);
            compare(undefined);
            setSidebarTab("content");
          }
        }
        if (
          !(e.ctrlKey || e.metaKey) ||
          locked ||
          publishOpen ||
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
        {!preview && viewport < 1024 && <MapDrawer {...mapProps} />}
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
          {!preview && viewport < 1024 && (
            <button type="button" className="gs-toggle" disabled={locked || !!candidate} onClick={switchMode}>
              {guided ? "자유편집" : "순차편집"}
            </button>
          )}
          <button
            className="studio-share"
            onClick={openSharing}
            disabled={locked || !!candidate}
            aria-label="공유 설정"
            title="공유 설정 및 검색 정보"
          >
            <Share2 />
            <span>공유 설정</span>
          </button>
          <Button
            className="studio-publish"
            size="sm"
            onClick={guided ? () => goStep("review") : openPublish}
            disabled={locked || !!candidate || !!failure?.conflict}
          >
            {guided ? "완료" : plan.label}
          </Button>
        </div>
      </header>
      <main
        id="main"
        className={`assembly-main sidebar-workspace ${preview ? "workspace-preview" : sidebarOpen ? "tools-open" : "canvas-first"}`}
      >
        {!preview && viewport >= 1024 && (
          <aside className="gs-rail" aria-label="홈페이지 축소 미리보기">
            <StudioMap {...mapProps} />
          </aside>
        )}
        {!preview && (
          <EditorSidebar
            guide={guidedPane}
            menu={menuPanel}
            key={pickerKey}
            writing={!!writing.inline}
            objectTools={objects.tools}
            objectType={objects.active?.type}
            layout={layoutInView}
            solo={solo}
            expand={() => setSolo(undefined)}
            arranging={arranging}
            setArranging={setArranging}
            reviewArrangement={(selection) => setReview({ mode: "arrange", selection })}
            polish={() => setReview({ mode: "polish" })}
            showPage={() => setShowMap(true)}
            content={content}
            ownerId={site.ownerId}
            tab={sidebarTab}
            fileDrop={fileDrop}
            draftFiles={
              <DraftFiles
                content={content}
                slug={slug}
                ownerId={site.ownerId}
                disabled={locked}
                canRestore={!dirty && !saving && !offline && !failure?.conflict}
                restore={(file) => {
                  setContent(() => withLayout(file));
                  // The file cannot confer approval. Keep the free editor open
                  // and require the same final review when importing to an older site.
                  setProgress({ ...newGuide(), mode: "free", current: "hero" });
                  setPicking(null);
                  setSidebarTab("content");
                  setSidebarOpen(false);
                  choose("hero");
                  setNotice("파일을 불러왔어요. 실행 취소로 되돌릴 수 있어요.");
                }}
              />
            }
            tools={{
              part: current,
              sampleImages: knownExamples,
              add: setAfter,
              remove: removePart,
              restore: restorePart,
              duplicate: (id) => insert(kindFor(content, id) as Repeatable, id, id),
            }}
            design={{
              candidate,
              compare: (d) => {
                // Trying or cancelling a design is a preview. Don't change the
                // saved step or revision while the owner compares options.
                compare(d);
                selectPart("hero");
                moveCanvas("hero");
              },
              apply: () => {
                if (candidate) {
                  setContent((c) => applyStudioDesign(c, candidate));
                  setCurrent("hero");
                }
                compare(undefined);
                setNotice("디자인을 적용했어요.");
              },
            }}
            setTab={(tab) => {
              if (tab !== "templates") compare(undefined);
              openTool(tab);
            }}
            cancelPick={() => {
              setSidebarTab(picking?.target === "share" ? "sharing" : guided ? "content" : "images");
              setPicking(null);
            }}
            open={guided ? !folded : sidebarOpen}
            setOpen={(open) => {
              setSidebarOpen(open);
              if (!open) {
                compare(undefined);
                setPicking(null);
                if (sidebarTab === "sharing" || picking?.target === "share") setSidebarTab("content");
                setSolo(undefined);
                setArranging(false);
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
                fold(false);
                setArranging(false);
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
                  ratio: target === "share" ? CARD_RATIO : rect?.height ? rect.width / rect.height : 1,
                });
              },
            }}
            onSelect={selectPhoto}
            onUpload={(image) => setLibrary((old) => [image, ...old])}
            onJump={jump}
            choose={choose}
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
                  disabled={locked || !!candidate || !history.before.length}
                  onClick={() => restore(true)}
                >
                  <Undo2 />
                </button>
                <button
                  aria-label="다시 실행"
                  title="다시 실행"
                  disabled={locked || !!candidate || !history.after.length}
                  onClick={() => restore(false)}
                >
                  <Redo2 />
                </button>
              </div>
            )}
            {!guided && !preview && !candidate && !sharing && (
              <StudioGuide
                site={site}
                content={content}
                changed={liveChanges}
                disabled={locked || !!failure?.conflict}
                samples={samples}
                edit={openItem}
                preview={togglePreview}
                publish={openPublish}
                design={() => openTool("templates")}
                photos={() => openTool("images", true)}
                map={() => setShowMap(true)}
                polish={() => setReview({ mode: "polish" })}
                compare={() => setReview({ mode: "compare" })}
                versions={() => showVersions(true)}
              />
            )}
            <span role="status">
              {candidate
                ? candidate.name + " 디자인 미리보기"
                : preview
                  ? "방문자 화면"
                  : notice ||
                    (sharing
                      ? "공유 및 검색 미리보기"
                      : guided
                        ? step === "review"
                          ? "공개 전 확인"
                          : step === "overview"
                            ? "전체 모습"
                            : "사진과 글을 눌러 바꿔보세요"
                        : site.sample
                          ? "예시 · 바꿀 글이나 사진을 눌러 보세요"
                          : "글과 사진을 눌러 바로 수정하세요")}
            </span>
            {!sharing && (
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
            )}
            <Button
              size="sm"
              variant={preview ? "default" : "outline"}
              aria-pressed={preview}
              disabled={locked}
              onClick={togglePreview}
            >
              {preview ? <Pencil size={16} /> : <Eye size={16} />}
              {preview ? "편집으로 돌아가기" : sharing ? "홈페이지 보기" : "미리보기"}
            </Button>
          </div>
          {!guided && !preview && !candidate && !sharing && !writing.inline && !layoutPart && (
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
                  <button type="button" disabled={locked} onClick={() => setAfter(current)}>
                    <Plus />
                    영역 추가
                  </button>
                  <ObjectPicker
                    owner={site.ownerId}
                    content={content}
                    parts={objects.parts}
                    disabled={locked}
                    select={objects.inspect}
                  />
                  {!locked && writing.start}
                </>
              )}
            </div>
          )}
          {!publishOpen && feedback}
          <div
            ref={canvas}
            role="region"
            aria-label={preview ? "홈페이지 전체 미리보기" : "홈페이지 작업 화면"}
            tabIndex={!guided && !preview && !sharing && !candidate ? 0 : undefined}
            className={`work-canvas ${overview ? "gs-overview" : sharing ? "work-sharing" : device}`}
            onClickCapture={(e) => {
              if (overview || preview || candidate || sharing || locked) return;
              if ((e.target as Element).closest(".free-frame, .open-placement")) return;
              if (objects.active) objects.clear();
              const image = (e.target as Element).closest<HTMLElement>("[data-picture]");
              const target = image?.dataset.picture as ImageTarget | undefined;
              if (!image || !target || (target === "logo" && !content.logo)) return writing.click(e);
              e.preventDefault();
              e.stopPropagation();
              const part = image.closest<HTMLElement>("[data-part]")?.dataset.part as SitePart;
              openPhoto(part || "hero", target);
            }}
            aria-busy={busy}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes("Files")) event.preventDefault();
            }}
            onDropCapture={(event) => {
              if (locked || preview || candidate || sharing || guided || overview) return;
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
              if (locked || preview || candidate || sharing) return;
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
              setCurrent(part);
              setSolo(undefined);
              setArranging(false);
              setSidebarTab("images");
              setSidebarOpen(true);
              setPicking(
                target && files.length === 1
                  ? { target, label: target === "hero" ? "대표 사진" : "사진" }
                  : null,
              );
              const destination = target && files.length === 1 ? undefined : "gallery";
              requestAnimationFrame(() => fileDrop.current?.(files, destination));
            }}
          >
            {overview ? (
              <GuideOverview
                content={content}
                ownerId={site.ownerId}
                width={renderWidth}
                go={goStep}
                showMap={viewport < 1024}
              />
            ) : sharing ? (
              <SharingPreview content={content} ownerId={site.ownerId} slug={slug} />
            ) : (
              <BusinessTemplate
                key={preview ? "visitor" : "editing"}
                content={shown}
                ownerId={site.ownerId}
                preview
                current={preview ? undefined : current}
                onSection={(part) => {
                  if (locked || preview) return;
                  finishEditing();
                  setCurrent(part);
                  if (!preview && !candidate) {
                    setSolo(undefined);
                    setArranging(false);
                    setSidebarTab("content");
                    setPicking(null);
                    setSidebarOpen(false);
                  }
                }}
                editing={
                  preview || candidate
                    ? undefined
                    : {
                        menu: openMenu,
                        layer: guided ? objects.guidedLayer : objects.layer,
                        separateTitle: !!guide,
                        open: (part, path) =>
                          path === "layout" && !guided ? openLayout(part) : edit(part, path),
                        inline: writing.inline,
                        reviewIndex,
                        setReviewIndex,
                        controls: (part) =>
                          guided ? (
                            part === "hero" &&
                            step === "hero" && (
                              <button
                                type="button"
                                className="gs-picture"
                                disabled={locked}
                                aria-label={content.hero ? "대표 사진 교체" : "대표 사진 추가"}
                                onClick={() => openPhoto("hero", "hero")}
                              >
                                <Camera size={17} />
                                {content.hero ? "사진 교체" : "사진 추가"}
                              </button>
                            )
                          ) : (
                            <CanvasTools
                              id={part}
                              c={content}
                              disabled={locked}
                              edit={() => edit(part)}
                              editCover={() => openPhoto("hero", "hero")}
                              layout={() => openLayout(part)}
                              add={() => setAfter(part)}
                              remove={removePart}
                              move={(to) => {
                                if (part !== "hero") {
                                  setContent((c) => moveSection(c, part, to));
                                  choose(part);
                                }
                              }}
                            />
                          ),
                        drop: (part, target, id) => {
                          const image = images.find((i) => i.id === id);
                          if (!locked && image) {
                            finishEditing();
                            putImage(part, target, image);
                            setCurrent(part);
                          }
                        },
                      }
                }
              />
            )}
          </div>
          {layoutPart && !preview && !sharing && !candidate && (
            <LayoutTray
              part={layoutPart}
              content={content}
              ownerId={site.ownerId}
              change={setContent}
              close={() => showLayout(undefined)}
            />
          )}
        </div>
      </main>
      {showMap && (
        <PageMap
          content={content}
          ownerId={site.ownerId}
          current={current}
          close={() => setShowMap(false)}
          jump={jump}
          move={(id, to) => {
            setContent((c) => moveSection(c, id, to));
            choose(id);
          }}
        />
      )}
      {versionsOpen && (
        <VersionDialog
          site={site}
          canWrite={!dirty && !saving && !offline && !locked && !failure?.conflict}
          close={() => showVersions(false)}
          version={async (id) => {
            const next = await draft.version(id);
            if (id) {
              setKnownExamples((ids) => [...new Set([...ids, ...(next.exampleOrigin?.images ?? [])])]);
              setContent(() => withLayout(next.draft));
              setPicking(null);
              setSidebarOpen(false);
              setSidebarTab("content");
              setProgress(next.guide);
              selectPart(stepPart(next.guide?.current ?? "hero"));
              setNotice("초안을 복원했어요. 공개 화면은 그대로예요.");
              showVersions(false);
            }
          }}
        />
      )}
      {review && (
        <StudioReview
          request={review}
          samplePhotos={knownExamples}
          site={site}
          content={content}
          close={() => {
            if (review.mode === "compare" && review.returnToPublish) setPublishOpen(true);
            setReview(undefined);
          }}
          apply={(value, message) => {
            setReview(undefined);
            setArranging(false);
            setSidebarOpen(false);
            setContent(() => value);
            setNotice(message + " 실행 취소로 되돌릴 수 있어요.");
            choose("hero");
          }}
        />
      )}
      {after && (
        <AddSectionDialog
          pages={content.navigation?.mode === "tabs"}
          onClose={() => setAfter(undefined)}
          onAdd={(kind) => insert(kind, after)}
        />
      )}
      {confirmRemoval && hasRemovals && (
        <Dialog open onOpenChange={(open) => !busy && setConfirmRemoval(open)}>
          <DialogContent className="recovery-dialog confirm-removal">
            <DialogTitle>삭제를 확정하고 저장할까요?</DialogTitle>
            <DialogDescription>저장 후에는 편집 중 실행 취소로 복구할 수 없어요.</DialogDescription>
            {saving && <p role="status">초안을 저장한 후 삭제를 확정할 수 있어요.</p>}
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
                : "서버에 더 최근 변경이 있어요. 내 초안을 내려받고 최신 버전을 여세요. 파일은 보관함에서 다시 열 수 있어요."}
            </DialogDescription>
            <Button
              variant="outline"
              onClick={() => downloadDraft(draft.recovery!.content, draft.recovery!.slug)}
            >
              미저장 초안 내려받기
            </Button>
            <Button variant="outline" onClick={draft.discardBackup}>
              서버에 저장된 내용 사용
            </Button>
            {draft.recovery.revision === site.revision && (
              <Button
                onClick={() => {
                  const local = draft.recovery!;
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

      {publishOpen && publication}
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
