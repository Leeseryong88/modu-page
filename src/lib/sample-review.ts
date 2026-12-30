import { EXAMPLES, getExample } from "./examples";
import { galleryExamples, resolveTemplate } from "./template-catalog";
import { recipes } from "./site-recipes";
import { starters } from "./starter";
import { illustrationFor, kindFor, onlyVisible, sectionsFor, sectionView, type SitePart } from "./page-model";
import type { SiteContent, SiteImage, SiteRecord } from "./schema";

export type SampleItem = {
  part: SitePart;
  path: string;
  label: string;
  text: string;
  image?: SiteImage;
  exampleName?: string;
  originalRow?: number;
  catalogRef?: string;
};

type Origin = Pick<SiteRecord, "sample" | "exampleOrigin" | "guide"> & {
  draft?: Pick<SiteContent, "objects">;
};

// Keep the old flow on untouched legacy sites. New placements need the same
// checks even when a saved version or an older client supplies no guide.
export function usesGuideReview(site: Origin, draft = site.draft) {
  return !!(site.exampleOrigin?.baseline || site.guide || draft?.objects?.length);
}

// Some sample biographies use the Korean name behind an English title.
// Inspect only untouched examples already matched below, never the owner's prose.
const shortNames: Record<string, string> = {
  chef: "서준",
  diver: "박진",
  director: "이유나",
  trainer: "김하나",
  cafe: "모로",
};

// The source is private metadata. We compare visible values, never assume that
// every photo in an older, untagged draft belongs to an example.
export function remainingExamples(
  draft: SiteContent,
  site: Origin,
  libraryExamples: string[] = [],
): SampleItem[] {
  const origin = site.exampleOrigin;
  const slug = origin?.slug ?? site.sample;
  const catalog = usesGuideReview(site, draft) ? catalogReferences() : undefined;
  if (!catalog && !slug && !origin?.images.length && !libraryExamples.length) return [];
  const images = new Set([...(origin?.images ?? []), ...libraryExamples]);
  if (!slug || origin?.personalized) return matchSample(draft, images, undefined, catalog);
  // Changing the industry setting must never unmark sample text, including
  // old drafts saved before the new gallery was introduced.
  const prior = origin?.baseline ? undefined : getExample(slug)?.content;
  const recent = origin?.baseline ?? starters.find((s) => s.example.slug === slug)?.example.content;
  const hits = matchSample(draft, images, recent ?? prior, catalog);
  if (prior && recent) {
    const seen = new Set(hits.map((i) => i.part + ":" + i.path));
    hits.push(...matchSample(draft, new Set(), prior).filter((i) => !seen.has(i.part + ":" + i.path)));
  }
  const names = [recent?.name ?? prior?.name, shortNames[slug]].filter((n): n is string => !!n);
  const title = draft.name.trim();
  if (title && !names.some((name) => title.includes(name))) {
    for (const row of hits) {
      if (row.image) continue;
      const match = names.find((name) => row.text.includes(name));
      if (match) row.exampleName = match;
    }
  }
  return hits;
}

// A formatting change must not turn a demo phone number or a fictional
// review into new information. Compare links by their actual destination.
function comparable(path: string, raw?: string) {
  const text = raw?.trim();
  if (!text) return "";
  if (path === "phone") return text.replace(/\D/g, "").replace(/^8210/, "010");
  if (path === "address" || path === "businessInfo" || path.startsWith("reviews."))
    return text.normalize("NFKC").replace(/[\s\p{P}]+/gu, "");
  if (path === "email") return text.toLowerCase();
  if (path === "kakao" || path.endsWith(".url")) {
    try {
      const url = new URL(text);
      return url.host + url.pathname.replace(/\/+$/, "");
    } catch {
      return text;
    }
  }
  return text;
}

// Draft files intentionally contain no private site record. They can come
// from a different template, and contact links can move between sections.
// Build a field index once so typing is independent of the catalog size.
// Do not classify short, common words like a reviewer's first name or role
// as a fictional testimonial outside the source template.
let catalogIndex: Map<string, string> | undefined;
const requiredPhrases = new Map<string, string>();

function referenceKey(field: string, value: string) {
  const key = field === "kakao" || field.endsWith(".url") ? "url" : field;
  return key + ":" + comparable(field, value);
}

function catalogReferences() {
  if (catalogIndex) return catalogIndex;
  const index = new Map<string, string>();
  const industries = recipes.map(({ title }) => resolveTemplate({ kind: "industry", title, specialty: "" })!);
  // Files exported by the previous editor used a different edition of
  // some examples, with contact details absent from the current gallery.
  const older = EXAMPLES.map(({ slug, content }) => ({ slug: "previous-" + slug, content }));
  for (const { slug, content: c } of [...galleryExamples, ...industries, ...older]) {
    function add(field: string, value?: string, position = 0) {
      if (!value?.trim()) return;
      const key = referenceKey(field, value);
      if (index.has(key)) return;
      const source = "catalog/" + slug + "/" + position;
      index.set(key, source);
      if (["reviews.quote", "address", "businessInfo"].includes(field)) {
        const phrase = comparable(field, value);
        if (phrase.length >= 8) requiredPhrases.set(phrase, source);
      }
    }
    for (const field of [
      "phone",
      "email",
      "kakao",
      "address",
      "businessInfo",
      "hours",
      "name",
      "tagline",
      "about",
    ] as const)
      add(field, c[field]);
    for (const link of [...c.links, ...(c.actions ?? []), ...(c.schedule ?? [])]) add("links.url", link.url);
    c.reviews?.forEach((row, i) => add("reviews.quote", row.quote, i));
    c.services.forEach((row, i) => {
      add("services.title", row.title, i);
      add("services.meta", row.meta, i);
      add("services.description", row.description, i);
    });
    c.projects.forEach((row, i) => add("projects.meta", row.meta, i));
    c.career?.forEach((row, i) => {
      add("career.title", row.title, i);
      add("career.detail", row.detail, i);
    });
    c.schedule?.forEach((row, i) => add("schedule.title", row.title, i));
  }
  catalogIndex = index;
  return index;
}

// A clipboard paste can include a caption and several lines. Only flag
// complete sample numbers, destinations and distinctive full phrases.
function placementSample(value: string, catalog: Map<string, string>) {
  const normalized = value.normalize("NFKC");
  const find = (key: string, text: string) => catalog.get(referenceKey(key, text));
  for (const key of ["reviews.quote", "address", "businessInfo", "email", "kakao"]) {
    const ref = find(key, normalized);
    if (ref) return { ref, kind: "replace" };
  }
  for (const [key, pattern] of [
    ["phone", /(?<!\d)(?:(?:\+?82[ .()-]*)?10|0\d{1,2})[ .()-]*\d{3,4}[ .()-]*\d{4}(?!\d)/g],
    ["email", /[\w.+-]+@[\w.-]+\.\w+/g],
    ["links.url", /https?:\/\/[^\s<>"']+/gi],
  ] as const) {
    for (const match of normalized.matchAll(pattern)) {
      const ref = find(key, match[0].replace(/[.,!?)]+$/, ""));
      if (ref) return { ref, kind: "replace" };
    }
  }
  const phrase = comparable("reviews.quote", normalized);
  for (const [text, ref] of requiredPhrases) {
    if (phrase.includes(text)) return { ref, kind: "replace" };
  }
  for (const key of [
    "career.title",
    "career.detail",
    "services.meta",
    "services.title",
    "services.description",
    "projects.meta",
    "schedule.title",
    "tagline",
    "about",
    "hours",
    "name",
  ]) {
    const ref = find(key, value);
    if (ref) return { ref: ref + "/" + key, kind: "verify" };
  }
}

function matchSample(
  draft: SiteContent,
  images: Set<string>,
  source?: SiteContent,
  catalog?: Map<string, string>,
): SampleItem[] {
  const reference = (path: string, value: string) => catalog?.get(referenceKey(path, value));
  const c = onlyVisible(draft);
  const items: SampleItem[] = [];
  function photo(part: SitePart, path: string, label: string, image?: SiteImage | null) {
    if (image && images.has(image.id)) items.push({ part, path, label, image, text: "예시 사진" });
  }
  function same(part: SitePart, path: string, label: string, value?: string, original?: string) {
    if (!value?.trim()) return;
    if (original?.trim() && comparable(path, value) === comparable(path, original))
      items.push({ part, path, label, text: value });
    else {
      const catalogRef = reference(path, value);
      if (catalogRef) items.push({ part, path, label, text: value, catalogRef });
    }
  }
  for (const item of c.objects ?? []) {
    const path = "objects." + item.id;
    if (item.type === "image") photo(item.part, path + ".image", "자유편집 사진", item.image);
    const value = item.type === "text" ? item.text : item.alt;
    if (!value.trim() || !catalog) continue;
    const match = placementSample(value, catalog);
    if (match) {
      items.push({
        part: item.part,
        path: path + "." + match.kind,
        label: item.type === "text" ? "자유편집 글상자" : "사진 설명",
        text: value,
        catalogRef: match.ref,
      });
    }
  }
  photo("hero", "hero", "대표 사진", c.hero);
  photo("hero", "logo", "로고", c.logo);
  photo("hero", "sharing.image", "공유 이미지", c.sharing?.image);
  same("hero", "name", "이름", c.name, source?.name);
  same("hero", "heroTitle", "대표 제목", c.heroTitle, source?.heroTitle ?? source?.name);
  same("hero", "specialty", "전문 분야", c.specialty, source?.specialty);
  same("hero", "tagline", "한 줄 소개", c.tagline, source?.tagline);
  same("hero", "subtitle", "부제목", c.subtitle, source?.subtitle);
  same("hero", "sharing.title", "공유 제목", c.sharing?.title, source?.sharing?.title);
  same("hero", "sharing.description", "공유 소개", c.sharing?.description, source?.sharing?.description);
  same("hero", "region", "활동 지역", c.region, source?.region);

  // Match within each column, even after a row has moved or been copied.
  function rows<T extends object>(
    part: SitePart,
    key: string,
    current: T[] | undefined,
    original: T[] | undefined,
    columns: Partial<Record<keyof T, string>>,
  ) {
    if (!original?.length && !catalog) return;
    for (const name of Object.keys(columns) as (keyof T & string)[]) {
      const source = (original ?? []).map((r) =>
        typeof r[name] === "string" ? comparable(key + "." + name, String(r[name])) : "",
      );
      current?.forEach((row, i) => {
        const value = row[name];
        if (typeof value !== "string" || !value.trim()) return;
        const originalRow = source.indexOf(comparable(key + "." + name, value));
        const catalogRef = originalRow < 0 ? reference(key + "." + name, value) : undefined;
        if (originalRow >= 0 || catalogRef)
          items.push({
            part,
            path: key + "." + i + "." + name,
            label: i + 1 + "번째 " + columns[name],
            text: value,
            ...(catalogRef ? { catalogRef } : { originalRow }),
          });
      });
    }
  }
  // Filtering hidden targets out of the public view shifts the next button's
  // index. Keep the original indices when linking back to the private panel.
  const actions = draft.actions?.map((row) =>
    row.target !== "external" && draft.navigation?.hidden.includes(row.target)
      ? { ...row, label: "", url: "" }
      : row,
  );
  rows("hero", "actions", actions, source?.actions, { label: "버튼 문구", url: "버튼 연결" });
  rows("hero", "highlights", c.highlights, source?.highlights, { value: "핵심 정보", label: "설명" });
  for (const id of sectionsFor(c, false)) {
    const v = sectionView(c, id);
    const kind = kindFor(c, id);
    for (const [key, value] of Object.entries(v.headings ?? {})) {
      if (key.endsWith("Kicker")) continue;
      if (!key.startsWith(kind) && !(kind === "contact" && key.startsWith("inquiry") && c.inquiryEnabled))
        continue;
      same(
        id,
        "headings." + key,
        key.endsWith("Title") ? "제목" : "안내 문구",
        value,
        source?.headings?.[key as keyof NonNullable<SiteContent["headings"]>],
      );
    }
    if (kind === "about" || kind === "career" || kind === "schedule") {
      if (kind !== "about" || v.aboutLayout !== "text")
        photo(
          id,
          "sectionPhotos." + kind,
          "영역 사진",
          illustrationFor(v, v.sectionPhotos?.[kind], { about: 0, career: 1, schedule: 2 }[kind]),
        );
    }
    switch (kind) {
      case "contact":
        same(id, "phone", "전화번호", c.phone, source?.phone);
        same(id, "email", "이메일", c.email, source?.email);
        same(id, "kakao", "카카오톡", c.kakao, source?.kakao);
        same(id, "address", "주소", c.address, source?.address);
        same(id, "hours", "운영 시간", c.hours, source?.hours);
        same(id, "businessInfo", "사업자 정보", c.businessInfo, source?.businessInfo);
        rows(id, "links", c.links, source?.links, { label: "외부 링크 이름", url: "링크 주소" });
        break;
      case "about":
        same(id, "about", "소개글", v.about, source?.about);
        break;
      case "services":
        v.services.forEach((row, i) =>
          photo(id, "services." + i + ".image", i + 1 + "번째 항목 사진", illustrationFor(v, row.image, i)),
        );
        rows(id, kind, v.services, source?.services, {
          title: "이름",
          meta: "가격 및 정보",
          description: "설명",
        });
        break;
      case "projects":
        v.projects.forEach((row, i) => photo(id, "projects." + i + ".image", i + 1 + "번째 사진", row.image));
        rows(id, kind, v.projects, source?.projects, {
          title: "제목",
          meta: "정보",
          description: "사진 설명",
          story: "상세 이야기",
        });
        break;
      case "reviews":
        rows(id, kind, v.reviews, source?.reviews, { quote: "후기", author: "작성자", role: "직함" });
        break;
      case "faq":
        rows(id, kind, v.faq, source?.faq, { question: "질문", answer: "답변" });
        break;
      case "career":
        rows(id, kind, v.career, source?.career, { period: "기간", title: "경력", detail: "경력 설명" });
        break;
      case "schedule":
        for (const entry of v.schedule ?? []) {
          const example = source?.schedule?.find((e) => e.id === entry.id || e.title === entry.title);
          const original =
            example &&
            (entry.title === example.title ||
              entry.date === example.date ||
              (entry.detail && entry.detail === example.detail));
          const catalogRef = original ? undefined : reference("schedule.title", entry.title);
          if (original || catalogRef)
            items.push({
              ...(catalogRef && { catalogRef }),
              part: id,
              path: "schedule." + entry.id,
              label: "일정",
              text: entry.date + " · " + entry.title,
            });
        }
    }
  }
  if (source || catalog) {
    // Reusing a sample destination on another button must not bypass review.
    const destinations = new Set(
      [
        source?.kakao,
        ...(source?.links ?? []).map((r) => r.url),
        ...(source?.actions ?? []).map((r) => r.url),
        ...(source?.schedule ?? []).map((r) => r.url),
      ]
        .filter(Boolean)
        .map((url) => comparable("kakao", url)),
    );
    function checkLink(part: SitePart, path: string, url?: string) {
      if (
        url &&
        (destinations.has(comparable(path, url)) || reference(path, url)) &&
        !items.some((item) => item.part === part && item.path === path)
      )
        items.push({ part, path, label: "예시 링크", text: url });
    }
    checkLink("contact", "kakao", c.kakao);
    c.links.forEach((row, i) => checkLink("contact", "links." + i + ".url", row.url));
    actions?.forEach((row, i) => checkLink("hero", "actions." + i + ".url", row.url));
    c.schedule?.forEach((row) => checkLink("schedule", "schedule." + row.id + ".url", row.url));
  }
  return items;
}

// Decisions belong to an original value at a particular placement. Moving a
// different sample into that position must not inherit its confirmation.
export function sampleKey(item: SampleItem) {
  return [item.part, item.path, item.image?.id ?? item.catalogRef ?? item.originalRow ?? ""].join("|");
}

export type ReviewKind = "replace" | "facts" | "photos" | "copy";
export function reviewKind(item: SampleItem): ReviewKind {
  if (item.image) return "photos";
  if (item.path.startsWith("objects.")) return item.path.endsWith(".replace") ? "replace" : "facts";
  if (/^(phone|kakao|email|address|businessInfo|reviews\.|.*\.url$)/.test(item.path)) return "replace";
  if (/^(name|hours|region|highlights\.|career\.|schedule\.|services\.|.*\.meta$)/.test(item.path))
    return "facts";
  return "copy";
}

// Public rendering needs field locations only, never the template baseline,
// review history, contact values or any other private draft metadata.
export function sampleNotices(items: SampleItem[]) {
  return [
    ...new Set(
      items.filter((item) => reviewKind(item) === "replace").map((item) => item.part + "." + item.path),
    ),
  ];
}

export function pendingExamples(items: SampleItem[], kept: string[] = []) {
  const allowed = new Set(kept);
  return items.filter((item) => reviewKind(item) === "replace" || !allowed.has(sampleKey(item)));
}

export function confirmExamples(kept: string[], items: SampleItem[], confirm: boolean) {
  const next = new Set(kept);
  for (const item of items) {
    if (reviewKind(item) === "replace") continue;
    if (confirm) next.add(sampleKey(item));
    else next.delete(sampleKey(item));
  }
  return [...next];
}

export type FieldState = "example" | "edited" | "kept" | "removed" | "later";

// Evaluate against the immutable copy in the private record, not the latest
// catalog or a flag set on the first keystroke. Undo restores that state too.
export function fieldState(
  item: SampleItem,
  current: string | SiteImage | null | undefined,
  guide?: SiteRecord["guide"],
): FieldState {
  if (!current) return "removed";
  if (
    typeof current === "string"
      ? comparable(item.path, current) !== comparable(item.path, item.text)
      : current.id !== item.image?.id
  )
    return "edited";
  if (reviewKind(item) !== "replace" && guide?.kept.includes(sampleKey(item))) return "kept";
  return guide?.later.includes(item.part) ? "later" : "example";
}
