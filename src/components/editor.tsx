"use client";
import { newSlugError } from "@/lib/domains";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { StudioGuide } from "./studio-guide";
import { remainingExamples } from "@/lib/sample-review";
import type { ReviewRequest } from "./studio-review";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Undo2,
  Redo2,
  Eye,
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
  updateSection,
  unpublishedChanges,
} from "@/lib/section-edit";
import { useSite } from "@/hooks/use-site";
import { BrandLogo } from "./site-header";
import { BusinessTemplate } from "./business-template";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { SiteStarter } from "./site-starter";
import "./structure.css";
import "./editor.css";
import "./editor-sidebar.css";
import "./photo-editing.css";
import "./workspace.css";
import { EditorSidebar, type SidebarTab } from "./editor-sidebar";
import { ImageCropDialog } from "./image-crop-dialog";
import { defaultCrop, placeImage, type ImageTarget } from "@/lib/image-layout";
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
const StudioReview = dynamic(() => import("./studio-review").then((mod) => mod.StudioReview));
const PageMap = dynamic(() => import("./page-map").then((mod) => mod.PageMap));
const VersionDialog = dynamic(() => import("./version-dialog").then((mod) => mod.VersionDialog));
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
      <SiteStarter
        site={site}
        exampleSlug={exampleSlug}
        onStarted={setStarted}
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
    before: previous ? [withLayout(previous.draft)] : [],
    current: withLayout(initial.draft),
    after: [] as SiteContent[],
  }));
  const content = history.current;
  const [slug, setSlug] = useState(
    () =>
      initial.slug ||
      initial.draftSlug ||
      (new URLSearchParams(window.location.search).get("step") === "5"
        ? suggestedAddress(initial.draft.name, crypto.randomUUID())
        : ""),
  );
  const [device, setDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [preview, setPreview] = useState(false);
  const [publishOpen, setPublishOpen] = useState(
    () => new URLSearchParams(window.location.search).get("step") === "5",
  );
  const [uploads, setUploads] = useState(0);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(previous ? "실행 취소로 이전 초안을 되돌릴 수 있어요." : "");
  const [success, setSuccess] = useState<"published" | "updated" | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>(initialDesign ? "templates" : "content");
  const [reviewIndex, setReviewIndex] = useState(0);
  const [selectedPart, setCurrent] = useState<SitePart>("hero");
  const current =
    isBlock(selectedPart) && !content.blocks?.some((b) => b.id === selectedPart) ? "hero" : selectedPart;
  const [sidebarOpen, setSidebarOpen] = useState(!!initialDesign);
  const [picking, setPicking] = useState<{ target: ImageTarget; label: string; quick?: boolean } | null>(null);
  const [layoutPart, showLayout] = useState<SitePart>();
  const [hint, showHint] = useState(true);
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
  const fileDrop = useRef<((files: File[]) => void) | null>(null);
  const router = useRouter();
  const confirmedLeave = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const draft = useDraftSave(initial, content, slug, !!uploads || publishOpen, started);
  const { site, dirty, saving, failure, offline } = draft;
  const busy = draft.mode === "publishing";
  const [knownExamples, setKnownExamples] = useState<string[]>(() => [
    ...new Set([...(initial.exampleOrigin?.images ?? []), ...(previous?.exampleOrigin?.images ?? [])]),
  ]);
  const samples = useMemo(
    () => remainingExamples(content, site, knownExamples),
    [content, site, knownExamples],
  );
  const hasLive = !!(site.status === "published" && site.published);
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
        current: next,
        before: group ? old.before : [...old.before.slice(-59), old.current],
        after: [],
      };
    });
    changed();
  }
  const writing = useCanvasWriting(canvas, content, setContent, (part) => {
    showLayout(undefined);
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
    writing.close();
    showLayout(undefined);
  }
  function openLayout(part: SitePart) {
    if (locked || candidate) return;
    writing.close();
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
    const center = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height * .45);
    const part = center?.closest<HTMLElement>("[data-part]")?.dataset.part as SitePart | undefined;
    openLayout(visible && visible > rect.height * .33 ? current : part ?? "hero");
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
    target: ImageTarget;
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
      [
        ...library,
        content.hero,
        content.logo,
        content.sharing?.image,
        ...Object.values(content.sectionPhotos ?? {}),
        ...content.services.map((s) => s.image),
        ...content.projects.map((p) => p.image),
        ...(content.blocks?.flatMap(({ data }) => [
          ...Object.values(data.sectionPhotos ?? {}),
          ...(data.services?.map((s) => s.image) ?? []),
          ...(data.projects?.map((p) => p.image) ?? []),
        ]) ?? []),
      ]
        .filter((image): image is SiteImage => !!image)
        .map(({ id, width, height }) => [id, { id, width, height }]),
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
    if (!picking) return;
    const { target } = picking;
    putImage(current, target, image);
    if (picking.quick) {
      setPicking(picking);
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
  const onBusy = useCallback((delta: number) => setUploads((n) => n + delta), []);
  useEffect(() => {
    if (!dirty && !saving && !uploads && !cropTarget) return;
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
  }, [dirty, saving, uploads, cropTarget]);
  function rememberFocus() {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  function choose(part: SitePart) {
    setCurrent(part);
    setReviewIndex(0);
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
    const mobile = single && window.matchMedia("(max-width:900px)").matches;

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
      setPublishOpen(true);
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
    finishEditing();
    rememberFocus();
    setIssues([]);
    setError("");
    if (!slug && !site.slug) setSlug(suggestedAddress(content.name, crypto.randomUUID()));
    setPublishOpen(true);
  }
  async function publish(trial?:string, checkout=false) {
    const found = [...inputIssues(content), ...publishIssues(content)];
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
      if (!(await draft.save(false,undefined,true))) return;
      draft.discardBackup();
      router.push("/dashboard/subscription/checkout?revision=" + (site.revision + 1));
      return;
    }
    if (await draft.save(true,trial)) {
      setPublishOpen(false);
      setSuccess(site.status === "published" ? "updated" : "published");
    }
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
  const problem = failure?.message || error || (offline ? "연결이 끊겼어요. 연결되면 다시 저장해요." : "");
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
            if (publishOpen && failure.publish) setError("공개 조건을 확인한 뒤 아래 공개 버튼을 다시 눌러주세요.");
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
      : busy
        ? "공개 중"
        : saving
          ? "저장 중"
          : uploads
            ? "사진 등록 중"
            : dirty
              ? "저장 대기"
              : "저장 완료";
  const shown = candidate ? applyStudioDesign(content, candidate) : content;
  function togglePreview() {
    finishEditing();
    setPreview(!preview);
    setArranging(false);
    setSolo(undefined);
    setSidebarOpen(false);
    setPicking(null);
    setNotice("");
    if (sharing) setSidebarTab("content");
    if (!preview) requestAnimationFrame(() => canvas.current?.scrollTo({ top: 0 }));
  }
  return (
    <div
      className="assembly-editor new-workspace studio"
      data-writing={writing.inline ? "" : undefined}
      data-tray={layoutPart ? "" : undefined}
      ref={root}
      onClickCapture={(e) => {
        if (hint) showHint(false);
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
        if (e.key === "Escape" && !e.nativeEvent.isComposing && !(e.target as Element).closest('[role="dialog"],.canvas-writing')) {
          if (writing.inline || layoutPart) finishEditing();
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
        <div className="assembly-header-actions">
          <button
            className="studio-save"
            disabled={saving || locked || !!failure?.conflict || !dirty || offline}
            aria-label={visibility + " · " + stateText + " · 지금 저장"}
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
              <small className={liveChanges ? "draft-pending" : ""}>{visibility}</small>
              {stateText}
            </span>
          </button>
          <button
            className="studio-share"
            onClick={openSharing}
            disabled={locked || !!candidate}
            aria-label="공유 및 검색 설정"
          >
            <Share2 />
            <span>공유 설정</span>
          </button>
          <Button
            className="studio-publish"
            size="sm"
            onClick={openPublish}
            disabled={locked || !!candidate || !!failure?.conflict}
          >
            {site.status === "published" ? "업데이트" : "공개하기"}
          </Button>
        </div>
      </header>
      <main id="main" className={`assembly-main sidebar-workspace ${preview ? "workspace-preview" : picking?.quick ? "quick-photo" : sidebarOpen ? "tools-open" : "canvas-first"}`}>
        {!preview && (
          <EditorSidebar
            key={pickerKey}
            writing={!!writing.inline}
            quick={!!picking?.quick}
            library={() => picking && setPicking({ ...picking, quick: false })}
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
              duplicate: (id) => insert(kindFor(content, id) as Repeatable, id, id),
            }}
            design={{
              candidate,
              compare: (d) => {
                compare(d);
                choose("hero");
              },
              apply: () => {
                if (candidate) setContent((c) => applyStudioDesign(c, candidate));
                compare(undefined);
                setNotice("디자인을 적용했어요.");
              },
            }}
            setTab={(tab) => {
              if (tab !== "templates") compare(undefined);
              openTool(tab);
            }}
            cancelPick={() => {
              setSidebarTab(picking?.target === "share" ? "sharing" : "content");
              setPicking(null);
            }}
            open={sidebarOpen}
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
            {!preview && !candidate && !sharing && (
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
            {!preview && !candidate && !sharing && !writing.inline && !layoutPart && !sidebarOpen && (
              <div className="canvas-start" data-hint={hint ? "" : undefined}>
                {hint && <span>글과 사진을 눌러 바로 수정하세요</span>}
                {!locked && writing.start}
              </div>
            )}
            <span role="status">
              {candidate
                ? candidate.name + " 디자인 미리보기"
                : preview
                  ? "방문자 화면"
                  : notice ||
                    (sharing
                      ? "공유 및 검색 미리보기"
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
          {!publishOpen && feedback}
          <div
            ref={canvas}
            className={`work-canvas ${sharing ? "work-sharing" : device}`}
            onClickCapture={(e) => {
              if (preview || candidate || sharing || locked) return;
              const image = (e.target as Element).closest<HTMLElement>("[data-picture]");
              const target = image?.dataset.picture as ImageTarget | undefined;
              if (!image || !target || target === "logo") return writing.click(e);
              e.preventDefault();
              e.stopPropagation();
              finishEditing();
              const part = image.closest<HTMLElement>("[data-part]")?.dataset.part as SitePart;
              setCurrent(part || "hero");
              setSolo(undefined);
              setArranging(false);
              setSidebarTab("images");
              setSidebarOpen(true);
              setPicking({ target, label: target === "hero" ? "대표 사진" : "사진", quick: true });
              setNotice("");
            }}
            aria-busy={busy}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes("Files")) event.preventDefault();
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
              requestAnimationFrame(() => fileDrop.current?.(files));
            }}
          >
            {sharing ? (
              <SharingPreview content={content} ownerId={site.ownerId} slug={slug} />
            ) : (
              <BusinessTemplate
                content={shown}
                ownerId={site.ownerId}
                preview
                current={current}
                onSection={(part) => {
                  if (locked) return;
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
                        open: (part, path) => path === "layout" ? openLayout(part) : edit(part, path),
                        inline: writing.inline,
                        reviewIndex,
                        setReviewIndex,
                        controls: (part) => (
                          <CanvasTools
                            id={part}
                            c={content}
                            disabled={locked}
                            edit={() => edit(part)}
                            layout={() => openLayout(part)}
                            add={() => setAfter(part)}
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
            <LayoutTray part={layoutPart} content={content} ownerId={site.ownerId} change={setContent}
              close={() => showLayout(undefined)} />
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
              choose("hero");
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
            if (review.mode !== "arrange" && review.returnToPublish) setPublishOpen(true);
            setReview(undefined);
          }}
          apply={(value, message) => {
            setReview(undefined);
            if (review.mode === "polish" && review.returnToPublish) setPublishOpen(true);
            setArranging(false);
            setSidebarOpen(false);
            setContent(() => value);
            setNotice(message + " 실행 취소로 되돌릴 수 있어요.");
            choose("hero");
          }}
        />
      )}
      {after && (
        <AddSectionDialog onClose={() => setAfter(undefined)} onAdd={(kind) => insert(kind, after)} />
      )}
      {draft.recovery && (
        <Dialog open>
          <DialogContent className="recovery-dialog" onEscapeKeyDown={(e) => e.preventDefault()}>
            <DialogTitle>저장하지 못한 초안이 있어요</DialogTitle>
            <DialogDescription>
              {draft.recovery.revision === site.revision
                ? "이 탭에서 마지막으로 작성한 내용을 불러올까요?"
                : "서버에 더 최근 변경이 있어요. 내 초안을 내려받고 최신 버전을 여세요. 파일은 보관함에서 다시 열 수 있어요."}
            </DialogDescription>
            <Button
              variant="outline"
              onClick={() => downloadDraft(draft.recovery!.content, draft.recovery!.slug)}
            >
              이 탭의 초안 내려받기
            </Button>
            <Button variant="outline" onClick={draft.discardBackup}>
              서버에 저장된 내용 사용
            </Button>
            {draft.recovery.revision === site.revision && (
              <Button
                onClick={() => {
                  const local = draft.recovery!;
                  setContent(() => local.content);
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
            setContent((c) =>
              updateSection(c, cropTarget.target === "share" ? "hero" : current, (view) =>
                placeImage(view, cropTarget.target, { ...cropTarget.image, crop }),
              ),
            );
            setCropTarget(null);
            setNotice("사진 구도를 적용했어요.");
          }}
        />
      )}

      {publishOpen && (
        <PublishDialog
          site={site}
          content={content}
          slug={slug}
          setSlug={(v) => {
            setSlug(v);
            changed();
          }}
          busy={busy}
          saving={saving}
          close={() => setPublishOpen(false)}
          restoreFocus={() => returnFocus.current?.focus({ preventScroll: true })}
          share={openSharing}
          preview={() => {
            setPublishOpen(false);
            setPreview(true);
            setSidebarOpen(false);
            requestAnimationFrame(() => canvas.current?.scrollTo({ top: 0 }));
          }}
          submit={(trial) => void publish(trial)}
          checkout={() => void publish(undefined,true)}
          feedback={feedback}
          focusField={focusField}
          samples={samples}
          editSample={openItem}
          polish={() => {
            setPublishOpen(false);
            setReview({ mode: "polish", returnToPublish: true });
          }}
          previewPhone={() => {
            setPublishOpen(false);
            setDevice("mobile");
            setPreview(true);
            setSidebarOpen(false);
            requestAnimationFrame(() => canvas.current?.scrollTo({ top: 0 }));
          }}
          compareLive={
            hasLive
              ? () => {
                  setPublishOpen(false);
                  setReview({ mode: "compare", returnToPublish: true });
                }
              : undefined
          }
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
