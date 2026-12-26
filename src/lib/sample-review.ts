import { getExample } from "./examples";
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
};

type Origin = Pick<SiteRecord, "sample" | "exampleOrigin">;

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
  if (!slug && !origin?.images.length && !libraryExamples.length) return [];
  const images = new Set([...(origin?.images ?? []), ...libraryExamples]);
  if (!slug || origin?.personalized) return matchSample(draft, images);
  // Changing the industry setting must never unmark sample text, including
  // old drafts saved before the new gallery was introduced.
  const prior = getExample(slug)?.content;
  const recent = starters.find((s) => s.example.slug === slug)?.example.content;
  const hits = matchSample(draft, images, recent ?? prior);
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

function matchSample(draft: SiteContent, images: Set<string>, source?: SiteContent): SampleItem[] {
  const c = onlyVisible(draft);
  const items: SampleItem[] = [];
  function photo(part: SitePart, path: string, label: string, image?: SiteImage | null) {
    if (image && images.has(image.id)) items.push({ part, path, label, image, text: "예시 사진" });
  }
  function same(part: SitePart, path: string, label: string, value?: string, original?: string) {
    if (value?.trim() && value.trim() === original?.trim()) items.push({ part, path, label, text: value });
  }
  photo("hero", "hero", "대표 사진", c.hero);
  photo("hero", "logo", "로고", c.logo);
  photo("hero", "sharing.image", "공유 이미지", c.sharing?.image);
  same("hero", "name", "이름", c.name, source?.name);
  same("hero", "specialty", "전문 분야", c.specialty, source?.specialty);
  same("hero", "tagline", "한 줄 소개", c.tagline, source?.tagline);

  // Match within each column, even after a row has moved or been copied.
  function rows<T extends object>(
    part: SitePart,
    key: string,
    current: T[] | undefined,
    original: T[] | undefined,
    columns: Partial<Record<keyof T, string>>,
  ) {
    if (!original?.length) return;
    for (const name of Object.keys(columns) as (keyof T & string)[]) {
      const values = new Set(original.map((r) => r[name]));
      current?.forEach((row, i) => {
        const value = row[name];
        if (typeof value === "string" && value.trim() && values.has(value))
          items.push({
            part,
            path: key + "." + i + "." + name,
            label: i + 1 + "번째 " + columns[name],
            text: value,
          });
      });
    }
  }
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
          if (
            example &&
            (entry.title === example.title ||
              entry.date === example.date ||
              (entry.detail && entry.detail === example.detail))
          )
            items.push({
              part: id,
              path: "schedule." + entry.id,
              label: "일정",
              text: entry.date + " · " + entry.title,
            });
        }
    }
  }
  return items;
}
