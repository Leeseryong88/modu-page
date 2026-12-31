import { acknowledgesWrite } from "@/lib/editor-recovery";
import { EXAMPLES } from "@/lib/examples";
import { statSync, readFileSync } from "node:fs";
import { imageSize } from "image-size";
import { describe, expect, it } from "vitest";
import { galleryExamples, resolveTemplate, selectionSchema } from "@/lib/template-catalog";
import { recipes, isIndustryTitle } from "@/lib/site-recipes";
import professions from "@/lib/industry-professions.json";
import { contentSchema, imageIds, placedImages, publishIssues } from "@/lib/schema";
import { finishGuide, finishSections, markForRemoval, restoreSection, assignPage, insertSection, moveSection, removeSection, toggleSection } from "@/lib/section-edit";
import {
  editorSections,
  labelFor,
  illustrationFor,
  menuSections,
  navigationFor,
  onlyVisible,
  pageFor,
  sectionPeers,
  sectionsFor,
} from "@/lib/page-model";
import {
  careerFields,
  requiredForPublication,
  editorSteps,
  guideFor,
  guideSchema,
  missingDestinations,
  newGuide,
  retainEmptySections,
  visitStep,
} from "@/lib/editor-guide";
import {
  confirmExamples,
  fieldState,
  pendingExamples,
  remainingExamples,
  reviewKind,
} from "@/lib/sample-review";

it("연결이 끊긴 저장 요청은 같은 소유자와 같은 요청의 바로 다음 버전만 인정", () => {
  const site = { ownerId: "first", revision: 5, lastDraftWrite: crypto.randomUUID() };
  const write = { revision: 4, writeId: site.lastDraftWrite };
  expect(acknowledgesWrite(site, "first", write)).toBe(true);
  expect(acknowledgesWrite(site, "second", write)).toBe(false);
  expect(acknowledgesWrite(site, "first", { ...write, writeId: crypto.randomUUID() })).toBe(false);
  expect(acknowledgesWrite({ ...site, revision: 6 }, "first", write)).toBe(false);
  expect(acknowledgesWrite({ ...site, lastDraftWrite: undefined }, "first", write)).toBe(false);
});

describe("완성본 카탈로그", () => {
  it.each(galleryExamples)("예시 $slug 원본과 동일", (example) => {
    const selected = resolveTemplate({ kind: "example", slug: example.slug })!;
    expect(selected).toEqual(example);
    expect(contentSchema.parse(selected.content)).toEqual(example.content);
    expect(imageIds(selected.content).length).toBeGreaterThan(0);
    for (const item of placedImages(selected.content)) {
      const size = imageSize(readFileSync("public" + selected.imageSources[item.id]));
      expect([item.width, item.height]).toEqual([size.width, size.height]);
    }
  });
  it("업종마다 소개, 한 줄 안내와 제공 항목을 따로 준비하고 섹션 순서를 구분", () => {
    const models = recipes.map(
      ({ title }) => resolveTemplate({ kind: "industry", title, specialty: "" })!.content,
    );
    expect(new Set(models.map((c) => c.about)).size).toBe(models.length);
    expect(new Set(models.map((c) => c.tagline)).size).toBe(models.length);
    expect(new Set(models.map((c) => c.services.map((s) => s.title).join("|"))).size).toBe(models.length);
    expect(new Set(models.map((c) => editorSteps(c).join("|"))).size).toBeGreaterThan(1);
  });
  it("갤러리 첫 사진을 빼도 다른 영역에 보이는 사진은 그대로 유지", () => {
    const all = [
      ...galleryExamples,
      ...recipes.map(({ title }) => resolveTemplate({ kind: "industry", title, specialty: "" })!),
    ];
    const otherImages = (c: (typeof all)[number]["content"]) => [
      c.hero,
      c.logo,
      c.sharing?.image,
      illustrationFor(c, c.sectionPhotos?.about, 0),
      illustrationFor(c, c.sectionPhotos?.career, 1),
      illustrationFor(c, c.sectionPhotos?.schedule, 2),
      ...c.services.map((row, i) => illustrationFor(c, row.image, i)),
    ];
    for (const { content: c } of all) {
      expect(otherImages({ ...c, projects: c.projects.slice(1) }), c.name).toEqual(otherImages(c));
    }
  });
  it.each(recipes)("업종 $title 사진과 문구, 연락 방법, 순서, 공개 형식", ({ title, order }) => {
    const model = resolveTemplate({ kind: "industry", title, specialty: "" })!;
    const c = contentSchema.parse(model.content);
    expect(c.name && c.about && c.tagline).toBeTruthy();
    expect(c.services.length).toBeGreaterThanOrEqual(2);
    expect(c.projects.length).toBeGreaterThanOrEqual(3);
    expect(publishIssues(c)).toEqual([]);
    expect(editorSteps(c)).toEqual(["overview", "menu", "hero", ...sectionsFor(c, false), "review"]);
    for (const action of c.actions ?? []) expect(sectionsFor(c, false)).toContain(action.target);
    if (!c.experience) for (const id of order) expect(sectionsFor(c, false)).toContain(id);
    expect(c.inquiryEnabled).toBe(true);
    const names = menuSections(c).map((id) => labelFor(c, id));
    expect(new Set(names).size).toBe(names.length);
    for (const id of imageIds(c)) {
      expect(model.imageSources[id]).toMatch(/^\/images\//);
      expect(statSync("public" + model.imageSources[id]).size).toBeGreaterThan(1024);
    }
  });
  it.each(
    Object.entries(professions).flatMap(([title, terms]) => terms.map((specialty) => ({ title, specialty }))),
  )("직업 $specialty → $title", ({ title, specialty }) => {
    if (!isIndustryTitle(title)) throw new Error(title);
    const model = resolveTemplate({ kind: "industry", title, specialty })!;
    const plain = resolveTemplate({ kind: "industry", title, specialty: "" })!;
    expect(model.content.specialty).toBe(specialty);
    expect(model.content).toEqual({ ...plain.content, specialty });
  });
  it("구분 기호만 뺀 전화번호와 다른 곳에 붙인 예시 링크도 공개하지 않음", () => {
    const source = resolveTemplate({ kind: "example", slug: "moving" })!.content;
    const site = { exampleOrigin: { slug: "moving", baseline: source, images: [], personalized: false } };
    const draft = {
      ...source,
      phone: source.phone.replaceAll("-", ""),
      kakao: "",
      actions: [{ target: "external" as const, label: "주문", url: source.kakao + "/?from=button" }],
    };
    const rows = remainingExamples(draft, site);
    expect(
      pendingExamples(rows, confirmExamples([], rows, true))
        .map((item) => item.path)
        .sort(),
    ).toEqual(["actions.0.url", "phone"]);
  });
  it("숨김 처리된 첫 번째 버튼이 있어도 두 번째 연결의 검토 위치는 바뀌지 않음", () => {
    const source = resolveTemplate({ kind: "example", slug: "cafe" })!.content;
    const site = { exampleOrigin: { slug: "cafe", baseline: source, images: [], personalized: false } };
    const hidden = toggleSection(source, "services");
    const rows = remainingExamples(hidden, site).filter((item) => item.path.startsWith("actions."));
    expect(rows.map((item) => item.path)).toEqual(["actions.1.label"]);
  });
  it("예시 상담 링크를 일정에 넣어도 교체해야 함", () => {
    const source = resolveTemplate({ kind: "example", slug: "moving" })!.content;
    const event = resolveTemplate({ kind: "example", slug: "diver" })!.content.schedule![0];
    const site = { exampleOrigin: { slug: "moving", baseline: source, images: [], personalized: false } };
    const rows = remainingExamples({ ...source, schedule: [{ ...event, url: source.kakao }] }, site);
    expect(rows.filter((r) => reviewKind(r) === "replace").map((r) => r.path)).toContain(
      "schedule." + event.id + ".url",
    );
  });
  it("새 초안은 예시만 허용하고 업종 시작, 직접 입력, 임의 경로와 문서를 거절", () => {
    expect(selectionSchema.safeParse({ kind: "example", slug: "cafe" }).success).toBe(true);
    for (const choice of [
      { kind: "example", slug: "../../private" },
      { kind: "industry", title: "카페", specialty: "" },
      { kind: "custom", specialty: "조명 설계사" },
      { kind: "industry", title: "없는 업종", specialty: "" },
      { kind: "example", slug: "cafe", content: { phone: "010-0000-0000" } },
    ])
      expect(selectionSchema.safeParse(choice).success).toBe(false);
    expect(resolveTemplate({ kind: "example", slug: "constructor" })).toBeUndefined();
  });
});

describe("순서와 보존", () => {
  const c = resolveTemplate({ kind: "industry", title: "영어학원", specialty: "" })!.content;
  const tabs = { ...c, navigation: { ...navigationFor(c), mode: "tabs" as const } };
  it("연결 대상이 비면 대표 버튼 수정 위치를 안내하고 명시적으로 숨긴 경우는 제외", () => {
    const empty = { ...c, about: "", actions: [{ target: "about" as const, label: "학교 소개" }] };
    expect(missingDestinations(empty).map((issue) => issue.path)).toEqual(["actions.0.target"]);
    expect(missingDestinations(toggleSection(empty, "about"))).toEqual([]);
    expect(missingDestinations({ ...empty, about: c.about })).toEqual([]);
  });
  it("마지막 문구나 항목을 지워도 다시 작성할 때까지 단계가 유지됨", () => {
    const cleared = retainEmptySections(c, { ...c, about: "", services: [] });
    expect(editorSteps(cleared)).toEqual(editorSteps(c));
    expect(editorSteps(retainEmptySections(cleared, removeSection(cleared, "about")))).not.toContain("about");
    expect(contentSchema.safeParse(cleared).success).toBe(true);
  });
  it("페이지를 묶고 숨기고 다시 풀어도 원래 영역에 닿을 수 있음", () => {
    const joined = assignPage(tabs, "schedule", "services");
    expect(pageFor(joined, "schedule")).toBe("services");
    const all = sectionsFor(joined, false);
    expect(sectionPeers(joined, "services", all)).not.toContain("schedule");
    expect(sectionPeers(joined, "schedule", all)).toEqual(["schedule"]);
    expect(menuSections(joined)).not.toContain("schedule");
    expect(editorSteps(joined)).toContain("schedule");
    const hidden = onlyVisible(toggleSection(joined, "services"));
    expect(pageFor(hidden, "schedule")).toBe("schedule");
    expect(menuSections(hidden)).toContain("schedule");
    const removed = removeSection(joined, "services");
    expect(removed.schedule).toEqual(c.schedule);
    expect(removed.navigation?.groups).toEqual({});
    expect(contentSchema.safeParse(removed).success).toBe(true);
    expect(
      contentSchema.safeParse({
        ...joined,
        navigation: { ...joined.navigation, groups: { services: "about", about: "services" } },
      }).success,
    ).toBe(false);
  });
  it("새 영역, 이동, 삭제를 따라가고 표시 상태는 ID로 유지", () => {
    const { id, content } = insertSection(c, "about", "hero");
    expect(editorSteps(content)[3]).toBe(id);
    const changed = moveSection(content, id, 2);
    const guide = visitStep({ ...newGuide(), current: id }, "about", "later");
    expect(guideFor(changed, guide).later).toContain(id);
    expect(guideFor(removeSection(changed, id), guide).later).toEqual([]);
    expect(guideSchema.safeParse(guide).success).toBe(true);
    expect(guideSchema.safeParse({ ...guide, baseline: c }).success).toBe(false);
  });
  it("예시, 나중에, 유지, 수정, 삭제와 실행 취소 구분", () => {
    const origin = {
      exampleOrigin: { slug: "industry-books", baseline: c, images: imageIds(c), personalized: false },
    };
    const samples = remainingExamples(c, origin);
    const item = samples.find((s) => s.path === "about")!;
    expect(fieldState(item, c.about)).toBe("example");
    const later = visitStep({ ...newGuide(), current: "about" }, "career", "later");
    expect(fieldState(item, c.about, later)).toBe("later");
    const kept = confirmExamples([], samples, true);
    expect(fieldState(item, c.about, { ...later, kept })).toBe("kept");
    expect(fieldState(item, "직접 작성했습니다.")).toBe("edited");
    expect(fieldState(item, "")).toBe("removed");
    expect(fieldState(item, c.about)).toBe("example");
    expect(pendingExamples(samples, kept)).toEqual([]);
    expect(remainingExamples({ ...c, name: "새 이름" }, origin)).toEqual(
      samples.filter((s) => s.path !== "name"),
    );
  });
  it("예시 후기와 연락처는 유지 버튼으로 통과하지 않음", () => {
    for (const slug of ["moving", "chef"]) {
      const baseline = resolveTemplate({ kind: "example", slug })!.content;
      const items = remainingExamples(baseline, {
        exampleOrigin: { slug, baseline, images: [], personalized: false },
      });
      const pending = pendingExamples(items, confirmExamples([], items, true));
      expect(pending.length).toBeGreaterThan(0);
      expect(pending.every((item) => reviewKind(item) === "replace")).toBe(true);
    }
  });
});

describe("다른 예시의 내용을 포함한 이전 초안", () => {
  const cafe = resolveTemplate({ kind: "example", slug: "cafe" })!.content;
  const site = { exampleOrigin: { slug: "cafe", baseline: cafe, images: [], personalized: false } };
  it("이전 초안의 상담처가 다른 양식의 버튼이나 일정으로 옮겨져도 차단", () => {
    const moving = resolveTemplate({ kind: "example", slug: "moving" })!.content;
    const event = resolveTemplate({ kind: "example", slug: "diver" })!.content.schedule![0];
    const source = {
      ...moving,
      phone: moving.phone.replace(/\D/g, ""),
      schedule: [{ ...event, url: moving.kakao + "?ref=calendar" }],
    };
    const incoming = contentSchema.parse(source);
    expect(incoming).toBeTruthy();
    const restored = remainingExamples(incoming, site);
    const required = pendingExamples(restored, confirmExamples([], restored, true));
    expect(required.map((row) => row.path)).toEqual(
      expect.arrayContaining(["phone", "kakao", "schedule." + event.id + ".url"]),
    );
    expect(
      remainingExamples(toggleSection(incoming, "contact"), site).some((row) => row.path === "phone"),
    ).toBe(false);
    const manual = remainingExamples(
      { ...cafe, actions: [{ label: "상담", target: "external", url: moving.kakao }] },
      site,
    );
    expect(manual.find((row) => row.path === "actions.0.url")).toBeTruthy();
  });
  it("직접 수정한 경력, 가격과 새 후기는 예시로 남기지 않고 원본은 다시 확인", () => {
    const trainer = resolveTemplate({ kind: "example", slug: "trainer" })!.content;
    const imported = contentSchema.parse(trainer);
    const rows = remainingExamples(imported, site);
    const approved = confirmExamples([], remainingExamples(cafe, site), true);
    const required = pendingExamples(rows, approved);
    expect(required.some((row) => row.path === "career.0.title")).toBe(true);
    expect(required.some((row) => row.path === "services.0.title")).toBe(true);
    expect(required.some((row) => row.path === "services.0.meta")).toBe(true);
    expect(
      pendingExamples(rows, confirmExamples(approved, rows, true)).some(
        (row) => row.path === "reviews.0.quote",
      ),
    ).toBe(true);
    const actual = {
      ...imported,
      reviews: [{ author: "우리 고객", role: "", quote: "토요일 상담을 친절하게 도와주셨어요" }],
      career: [{ period: "2016", title: "주말반 전담 코치", detail: "토요일 오전반 지도 담당" }],
      services: [
        {
          ...imported.services[0],
          title: "주말 요가",
          meta: "123,456원",
          description: "주말반에서 함께 요가를 배워요.",
        },
      ],
    };
    expect(
      remainingExamples(actual, site).filter((row) => /^(career|reviews|services)\./.test(row.path)),
    ).toEqual([]);
  });
  it("기존 편집기에서 보관한 파일의 예시 연락처도 새 초안이나 안내 사용 시 확인", () => {
    for (const slug of ["cafe", "florist", "interior"]) {
      const old = EXAMPLES.find((item) => item.slug === slug)!.content;
      expect(old.phone && old.kakao).toBeTruthy();
      expect(remainingExamples(old, {})).toEqual([]);
      for (const origin of [site, { guide: newGuide() }]) {
        const rows = remainingExamples(old, origin);
        expect(pendingExamples(rows, confirmExamples([], rows, true)).map((row) => row.path)).toEqual(
          expect.arrayContaining(["phone", "kakao"]),
        );
      }
    }
  });
  it("모든 업종의 가상 후기와 같은 문장을 바꿔 붙여도 차단", () => {
    const all = [
      ...galleryExamples,
      ...recipes.map(({ title }) => resolveTemplate({ kind: "industry", title, specialty: "" })!),
    ];
    let checked = 0;
    for (const { content } of all) {
      for (const original of content.reviews ?? []) {
        const reviews = [{ author: "다른 이름", role: "", quote: original.quote.replace(/\s+/g, "") + "!" }];
        const items = remainingExamples({ ...cafe, reviews }, site);
        expect(pendingExamples(items, confirmExamples([], items, true)).map((row) => row.path)).toContain(
          "reviews.0.quote",
        );
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("단계별 입력 안내", () => {
  it("업종에 따라 구성원, 진행 단계, 작업 또는 경력에 맞는 표현을 쓴다", () => {
    expect(careerFields("영어학원")).toMatchObject({ item: "구성원", title: "이름", period: "담당 분야" });
    expect(careerFields("제조업체")).toMatchObject({ item: "단계", title: "단계 이름", detail: "진행 내용" });
    expect(careerFields("개발자")).toMatchObject({ item: "작업", detail: "맡은 일" });
    expect(careerFields()).toMatchObject({ item: "경력", period: "기간" });
  });
  it("공개 시 필요한 본문 입력과 선택 내용을 구분한다", () => {
    const required = [
      "name",
      "industry",
      "tagline",
      "reviews.1.quote",
      "reviews.1.author",
      "services.3.title",
      "projects.14.title",
      "projects.14.image",
      "career.0.title",
      "faq.3.question",
      "faq.4.answer",
      "links.4.url",
      "links.4.label",
      "actions.2.label",
      "actions.2.url",
      "highlights.3.value",
      "highlights.3.label",
    ];
    const optional = [
      "heroTitle",
      "subtitle",
      "about",
      "email",
      "phone",
      "address",
      "services.3.description",
      "services.1.image",
      "services.1.meta",
      "career.2.period",
      "projects.8.description",
      "reviews.3.role",
      "faqTitle",
      "linksTitle",
    ];
    for (const key of required) expect(requiredForPublication(key), key).toBe(true);
    for (const key of optional) expect(requiredForPublication(key), key).toBe(false);
  });
});

describe("삭제 예정인 영역은 최종 저장 때만 비운다", () => {
  const original = resolveTemplate({ kind: "example", slug: "cafe" })!.content;
  it("저장과 복구 후 순서, 이름, 사진, 하위 페이지, 버튼이 유지된다", () => {
    const tabs = assignPage({
      ...original,
      navigation: { ...navigationFor(original), mode: "tabs" },
    }, "about", "services");
    const removed = markForRemoval(tabs, "services");
    expect(editorSections(removed)).toEqual(editorSections(tabs));
    expect(editorSteps(removed)).not.toContain("services");
    expect(pageFor(removed, "about")).toBe("about");
    expect(removed.services).toEqual(tabs.services);
    expect(removed.actions).toEqual(tabs.actions);
    expect(onlyVisible(removed).services).toHaveLength(0);
    expect(onlyVisible(removed).navigation?.pendingRemoval).toBeUndefined();
    expect(restoreSection(contentSchema.parse(removed), "services")).toEqual(contentSchema.parse(tabs));
    const saved = finishSections(removed);
    expect(saved.services).toHaveLength(0);
    expect(editorSections(saved)).not.toContain("services");
    expect(saved.about).toEqual(tabs.about);
    expect(saved.navigation?.groups).toEqual({});
    expect(saved.actions).toEqual(tabs.actions!.slice(1));
    expect(finishSections(saved)).toBe(saved);
    expect(contentSchema.safeParse(saved).success).toBe(true);
  });
  it("이전부터 감춘 영역은 보존하고, 직접 삭제한 영역과 복제본만 정리한다", () => {
    const previous = toggleSection(original, "about");
    const { id, content } = insertSection(previous, "services", "hero", "services");
    const staged = markForRemoval(markForRemoval(content, "contact"), id);
    const first = restoreSection(staged, id);
    expect(first.navigation?.pendingRemoval).toEqual(["contact"]);
    expect(editorSections(staged)).toEqual(editorSections(content));
    expect(finishSections(first).blocks).toEqual(content.blocks);
    const final = finishSections(staged);
    expect(final.navigation?.pendingRemoval).toBeUndefined();
    expect(final.blocks).toEqual([]);
    expect(final.about).toEqual(previous.about);
    expect(final.services).toEqual(original.services);
    expect(final.navigation?.hidden).toContain("about");
    expect(editorSections(final)).toContain("about");
    expect(editorSections(final)).not.toContain("contact");
    expect(editorSections(final)).not.toContain(id);
    expect(contentSchema.safeParse(final).success).toBe(true);
  });
  it("확인한 두 번째 버튼의 승인만 함께 이동한다", () => {
    const site = { exampleOrigin: { slug: "cafe", baseline: original, images: [], personalized: false } };
    const staged = markForRemoval(original, "services");
    const kept = confirmExamples([], remainingExamples(staged, site), true);
    const approved = finishGuide(staged, { ...newGuide(), kept });
    const final = finishSections(staged);
    const actions = remainingExamples(final, site).filter((r) => r.path.startsWith("actions."));
    expect(actions).toHaveLength(1);
    expect(pendingExamples(actions, approved.kept)).toHaveLength(0);
    expect(pendingExamples(actions, finishGuide(staged, newGuide()).kept)).toHaveLength(1);
  });
  it("표시 중인 영역이나 존재하지 않는 복제본은 삭제 대기로 받을 수 없다", () => {
    const navigation = navigationFor(original);
    for (const id of ["services", "block-" + crypto.randomUUID()]) {
      expect(contentSchema.safeParse({
        ...original,
        navigation: { ...navigation, pendingRemoval: [id] },
      }).success).toBe(false);
    }
  });
});
