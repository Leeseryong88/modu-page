import type { ExtraSection, SiteContent } from "./schema";
import { galleryFocus } from "./gallery-focus";
import { copyObject, MAX_OBJECTS } from "./canvas-objects";
import type { GuideState } from "./editor-guide";
import {
  illustrationFor,
  editorSections,
  isBlock,
  kindFor,
  labelFor,
  MAX_BLOCKS,
  MAX_PHOTOS,
  navigationFor,
  onlyVisible,
  sectionOrder,
  sectionView,
  type SectionId,
  type SitePart,
  type Repeatable,
  type BlockId,
  labels,
} from "./page-model";

type Update = (c: SiteContent) => SiteContent;

export function photoCount(c: SiteContent) {
  return (c.blocks ?? []).reduce((n, b) => n + (b.data.projects?.length ?? 0), c.projects.length);
}

function dataFor(c: SiteContent, kind: Repeatable, fresh = false): ExtraSection["data"] {
  const keys = Object.entries(c.headings ?? {}).filter(([k]) => k.startsWith(kind));
  const data: ExtraSection["data"] = { [kind]: fresh ? (kind === "about" ? "" : []) : (c[kind] ?? []) };
  if (fresh) return data;
  if (keys.length) data.headings = Object.fromEntries(keys);
  if ((kind === "about" || kind === "career") && c.sectionPhotos?.[kind] !== undefined)
    data.sectionPhotos = { [kind]: c.sectionPhotos[kind] };
  if (kind === "about" && c.aboutLayout) data.aboutLayout = c.aboutLayout;
  if (kind === "projects") {
    if (c.gallery) data.gallery = c.gallery;
    if (c.featureGallery !== undefined) data.featureGallery = c.featureGallery;
    if (c.featureGalleryCount !== undefined) data.featureGalleryCount = c.featureGalleryCount;
    if (c.featureGalleryStyle) data.featureGalleryStyle = c.featureGalleryStyle;
  }
  if (kind === "services" && c.serviceLayout) data.serviceLayout = c.serviceLayout;
  if (kind === "reviews" && c.reviewLayout) data.reviewLayout = c.reviewLayout;
  return data;
}

export function updateSection(c: SiteContent, id: SitePart, update: Update): SiteContent {
  if (!isBlock(id)) return update(c);
  const next = update(sectionView(c, id));
  return { ...c, blocks: c.blocks?.map((b) => (b.id === id ? { ...b, data: dataFor(next, b.kind) } : b)) };
}

export function insertSection(
  c: SiteContent,
  kind: Repeatable,
  after: SitePart,
  copy?: SectionId,
): { content: SiteContent; id: BlockId } {
  const source = sectionView(c, copy ?? kind);
  if ((c.blocks?.length ?? 0) >= MAX_BLOCKS) throw new Error("영역은 20개까지 더 만들 수 있어요.");
  if (copy && kind === "projects" && photoCount(c) + source.projects.length > MAX_PHOTOS)
    throw new Error("갤러리 사진은 모든 영역을 합쳐 60장까지예요.");
  const id = `block-${crypto.randomUUID()}` as const;
  const data = structuredClone(dataFor(source, kind, !copy));
  if (copy === "projects" && kind === "projects") {
    // Copies no longer qualify for template defaults. Keep what the owner saw.
    const focus = galleryFocus(source, copy);
    if (focus.count) {
      data.featureGallery = true;
      data.featureGalleryStyle = focus.style;
    }
  }
  // A borrowed gallery photo is a real part of the visible section. Snapshot
  // its placement before detaching the copy from the automatic illustrations.
  if (copy && source.illustrate) {
    if (kind === "about" || kind === "career") {
      const image = illustrationFor(source, source.sectionPhotos?.[kind], kind === "about" ? 0 : 1);
      if (image) data.sectionPhotos = { [kind]: structuredClone(image) };
    }
    data.services?.forEach((row, i) => {
      const image = illustrationFor(source, row.image, i);
      if (image) row.image = structuredClone(image);
    });
  }
  // Row identities must be independent, even though immutable media may be shared.
  const newIds = new Map<string, string>();
  for (const item of data.projects ?? data.services ?? []) {
    const old = item.id;
    item.id = crypto.randomUUID();
    newIds.set(old, item.id);
  }
  for (const item of data.projects ?? []) {
    if (!item.beforeId) continue;
    const id = newIds.get(item.beforeId);
    if (id) item.beforeId = id;
    else delete item.beforeId;
  }
  const nav = navigationFor(c);
  const order = sectionOrder(c);
  order.splice(after === "hero" ? 0 : order.indexOf(after) + 1, 0, id);
  const label = copy ? labelFor(c, copy) : labels[kind];
  const used = new Set(editorSections(c).map((part) => labelFor(c, part)));
  let suffix = copy ? " 복사" : "";
  let name = label.slice(0, 12 - suffix.length) + suffix;
  for (let n = 2; used.has(name); n++) {
    suffix = (copy ? " 복사 " : " ") + n;
    name = label.slice(0, 12 - suffix.length) + suffix;
  }
  const names = { ...nav.names, [id]: name };
  const content: SiteContent = {
    ...c,
    blocks: [...(c.blocks ?? []), { id, kind, data }],
    navigation: { ...nav, order, names },
  };
  const copies = copy ? c.objects?.filter((item) => item.part === copy) : undefined;
  if (copies?.length) {
    if (copies.length + (c.objects?.length ?? 0) > MAX_OBJECTS)
      throw new Error("복사할 사진과 글상자를 합치면 " + MAX_OBJECTS + "개를 넘어요.");
    content.objects = [...(c.objects ?? []), ...copies.map((item) => copyObject(item, id))];
  }
  if (copy && c.surfaces?.[copy]) content.surfaces = { ...c.surfaces, [id]: c.surfaces[copy] };
  return { id, content };
}

export function moveSection(c: SiteContent, id: SectionId, to: number): SiteContent {
  const order = sectionOrder(c);
  const from = order.indexOf(id);
  if (from < 0 || to < 0 || to >= order.length || from === to) return c;
  order.splice(from, 1);
  order.splice(to, 0, id);
  return { ...c, navigation: { ...navigationFor(c), order } };
}

// A page owns one or more sections. Detaching a section or removing its
// parent never discards a child's content, ID, CTA, or media.
export function assignPage(c: SiteContent, id: SectionId, parent?: SectionId): SiteContent {
  const nav = navigationFor(c);
  const groups = { ...nav.groups };
  if (!parent || id === parent) delete groups[id];
  else {
    if (groups[parent] || !sectionOrder(c).includes(parent)) return c;
    for (const key of Object.keys(groups) as SectionId[]) {
      if (groups[key] === id) groups[key] = parent;
    }
    groups[id] = parent;
  }
  const next = { ...c, navigation: { ...nav, groups } };
  next.navigation.order = sectionOrder(next);
  return next;
}

export function toggleSection(c: SiteContent, id: SectionId): SiteContent {
  const nav = navigationFor(c);
  if (nav.hidden.includes(id)) return restoreSection(c, id);
  return { ...c, navigation: { ...nav, hidden: [...nav.hidden, id] } };
}

export function markForRemoval(c: SiteContent, id: SectionId): SiteContent {
  const nav = navigationFor(c);
  if (nav.hidden.includes(id) || !sectionOrder(c).includes(id)) return c;
  return {
    ...c,
    navigation: {
      ...nav,
      hidden: [...nav.hidden, id],
      pendingRemoval: [...(nav.pendingRemoval ?? []), id],
    },
  };
}

export function restoreSection(c: SiteContent, id: SectionId): SiteContent {
  const nav = navigationFor(c);
  if (!nav.hidden.includes(id)) return c;
  const navigation = { ...nav, hidden: nav.hidden.filter((k) => k !== id) };
  const remaining = nav.pendingRemoval?.filter((k) => k !== id);
  if (remaining?.length) navigation.pendingRemoval = remaining;
  else delete navigation.pendingRemoval;
  return { ...c, navigation };
}

// Only this section is projected out. Other hidden draft content must survive.
export function removeSection(c: SiteContent, id: SectionId): SiteContent {
  const nav = navigationFor(c);
  const next = onlyVisible({ ...c, navigation: { ...nav, hidden: [id] } });
  const hidden = nav.hidden.filter((k) => k !== id);
  if (!isBlock(id)) hidden.push(id);
  const cleaned = { ...next.navigation!, hidden };
  const remaining = nav.pendingRemoval?.filter((k) => k !== id);
  if (remaining?.length) cleaned.pendingRemoval = remaining;
  for (const key of ["pageHidden", "menuHidden", "included"] as const) {
    if (cleaned[key]) cleaned[key] = cleaned[key].filter((k) => k !== id);
  }
  if (cleaned.groups) {
    for (const child of Object.keys(cleaned.groups) as SectionId[]) {
      if (child === id || cleaned.groups[child] === id) delete cleaned.groups[child];
    }
  }
  return { ...next, navigation: cleaned };
}

// Do not mutate the undo stack or the saved draft while staging a deletion.
// The per-slide dialog commits only the selected row. A final save/publish
// commits all pending rows, never other hidden content from older editors.
export function finishSections(content: SiteContent, only?: SectionId) {
  if (only) return content.navigation?.hidden.includes(only) ? removeSection(content, only) : content;
  return content.navigation?.pendingRemoval?.reduce(removeSection, content) ?? content;
}

// Permanent deletion must not come back on Undo. Keep unrelated edits and
// collapse the history entries that differ only by the deleted slide.
export function historyWithoutSection(before: SiteContent[], current: SiteContent, id: SectionId) {
  const history: SiteContent[] = [];
  let last = JSON.stringify(removeSection(current, id));
  for (let i = before.length - 1; i >= 0; i--) {
    const old = before[i];
    const next = isBlock(id) && !old.blocks?.some((block) => block.id === id) ? old : removeSection(old, id);
    const key = JSON.stringify(next);
    if (key !== last) history.unshift(next);
    last = key;
  }
  return history;
}

// Confirmations follow the same surviving button, not the index left by a
// removed button. Keep unrelated hidden content and its decisions intact.
export function finishGuide(content: SiteContent, guide: GuideState, only?: SectionId): GuideState {
  const removed = new Set(only ? [only] : content.navigation?.pendingRemoval);
  if (!removed.size) return guide;
  const indices = new Map<number, number>();
  content.actions?.forEach(({ target }, i) => {
    if (target === "external" || !removed.has(target)) indices.set(i, indices.size);
  });
  const kept = guide.kept.flatMap((key) => {
    const [part, path, value] = key.split("|");
    if (removed.has(part as SectionId)) return [];
    const match = part === "hero" && /^actions\.(\d+)\.(label|url)$/.exec(path);
    if (!match) return [key];
    const index = indices.get(Number(match[1]));
    return index === undefined ? [] : ["hero|actions." + index + "." + match[2] + "|" + value];
  });
  return { ...guide, kept };
}

export function galleryTarget(c: SiteContent, part: SitePart) {
  return kindFor(c, part) === "projects" ? part : "projects";
}

// Firestore map key order is immaterial, while gallery and section order matters.
export function sameSiteContent(a: SiteContent, b: SiteContent) {
  function comparable(content: SiteContent) {
    return JSON.stringify(content, (_key, value) => {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
      }
      return value;
    });
  }
  return comparable(a) === comparable(b);
}

export function unpublishedChanges(draft: SiteContent, published: SiteContent) {
  return !sameSiteContent(onlyVisible(draft), published);
}
