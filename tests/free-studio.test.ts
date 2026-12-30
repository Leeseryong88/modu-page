import { afterEach, describe, expect, it, vi } from "vitest";
import {
  constrainBox,
  copyObject,
  createObject,
  editObject,
  deleteObject,
  MAX_OBJECTS,
  stackObject,
  transformBox,
} from "@/lib/canvas-objects";
import { canvasObjectSchema, contentSchema, imageIds, type SiteRecord } from "@/lib/schema";
import { newGuide, editorSteps, guideSchema } from "@/lib/editor-guide";
import { finishSections, insertSection, markForRemoval, restoreSection } from "@/lib/section-edit";
import { onlyVisible, sectionsFor } from "@/lib/page-model";
import {
  confirmExamples,
  pendingExamples,
  remainingExamples,
  sampleNotices,
  usesGuideReview,
} from "@/lib/sample-review";
import { visitorView } from "@/lib/visitor-view";
import { blankEvent } from "@/lib/schedule";
import { resolveTemplate } from "@/lib/template-catalog";
import { checkoutRevision, publicationPlan } from "@/lib/publication";
import { editorCheckoutReturn, hasCheckoutReview, rememberReview } from "@/lib/checkout-review";
import { type Summary } from "@/lib/subscription";

const cafe = resolveTemplate({ kind: "example", slug: "cafe" })!.content;
const bounds = { width: 1000, height: 800 };
const point = { x: 50, y: 40 };
const image = { id: crypto.randomUUID(), width: 1200, height: 800 };
const text = createObject("hero", bounds, point);
const photo = createObject("about", bounds, point, image);

describe("자유편집의 사진과 글상자", () => {
  it("드래그와 모서리 조절은 영역을 넘지 않으며 확대와 축소 후에도 비율이 유지된다", () => {
    for (const action of ["move", "nw", "ne", "sw", "se"] as const) {
      for (const distance of [-9000, -110, 0, 51, 9500]) {
        const move = transformBox(photo, action, distance, -distance, bounds, false);
        expect(canvasObjectSchema.safeParse({ ...photo, ...move }).success).toBe(true);
        const smaller = transformBox(
          photo,
          action,
          distance / 2,
          -distance / 2,
          { width: 500, height: 400 },
          false,
        );
        // 32 × 28 screen-pixel drag minimums apply before storing percentages.
        if (move.width >= 6.4 && move.height >= 7) expect(move).toEqual(smaller);
        expect(smaller.width * 5).toBeGreaterThanOrEqual(32);
        expect(smaller.height * 4).toBeGreaterThanOrEqual(28);
        const resize = transformBox(photo, action, distance, distance, bounds, true, true);
        expect(resize.width / resize.height).toBeCloseTo(photo.width / photo.height, 2);
        expect(canvasObjectSchema.safeParse({ ...photo, ...resize }).success).toBe(true);
      }
    }
    expect(constrainBox({ x: -1, y: 101, width: 600, height: 1 })).toEqual({
      x: 0,
      y: 99,
      width: 100,
      height: 1,
    });
  });
  it("모바일에서 아주 긴 페이지와 작은 사진도 안전한 범위 안에 둔다", () => {
    for (const height of [120, 350, 577, 4560, 90000]) {
      for (const width of [291, 375, 430, 1024, 1920]) {
        const item = createObject("hero", { width, height }, { x: 101, y: -4 }, { ...image, width: 54 });
        expect(canvasObjectSchema.safeParse(item).success).toBe(true);
      }
    }
  });
  it("같은 사진 복제와 배치 순서, 교체, 삭제는 다른 요소와 본문을 변경하지 않는다", () => {
    const clone = copyObject(photo);
    expect(clone.id).not.toBe(photo.id);
    const content = { ...cafe, objects: [text, photo, clone] };
    const front = stackObject(content, text.id, true);
    expect(front.objects).toEqual([photo, clone, text]);
    expect(stackObject(front, text.id, false).objects).toEqual(content.objects);
    const updated = editObject(content, { ...clone, width: 10 });
    expect(updated.objects?.slice(0, 2)).toEqual([text, photo]);
    expect(deleteObject(updated, clone.id)).toEqual({ ...cafe, objects: [text, photo] });
    expect(imageIds(content).filter((id) => id === image.id)).toHaveLength(1);
    expect(deleteObject({ ...cafe, objects: [photo] }, photo.id)).toEqual(cafe);
  });
  it("영역과 같이 복사·삭제·복구되고 공개본의 사진 목록에서도 제외된다", () => {
    const original = { ...cafe, objects: [text, photo] };
    const { content, id } = insertSection(original, "about", "hero", "about");
    const duplicate = content.objects!.find((o) => o.part === id)!;
    expect(duplicate.id).not.toBe(photo.id);
    expect({ ...duplicate, id: photo.id, part: photo.part }).toEqual(photo);
    const staged = markForRemoval(markForRemoval(content, id), "about");
    expect(imageIds(staged)).toContain(image.id);
    expect(onlyVisible(staged).objects).toEqual([text]);
    expect(imageIds(onlyVisible(staged))).not.toContain(image.id);
    expect(restoreSection(restoreSection(staged, id), "about")).toEqual(content);
    const final = finishSections(staged);
    expect(final.objects).toEqual([text]);
    expect(imageIds(final)).not.toContain(image.id);
    expect(contentSchema.safeParse(final).success).toBe(true);
    const blank = { ...original, about: "" };
    expect(editorSteps(blank)).toContain("about");
    expect(sectionsFor(blank, false)).toContain("about");
  });
  it("허용하지 않은 스타일과 문서 외의 참조, 중복 식별자는 거부한다", () => {
    for (const objects of [
      [text, { ...text, y: 1 }],
      [{ ...text, color: "url(file)" }],
      [{ ...text, x: -1 }],
      [{ ...text, part: "block-" + crypto.randomUUID() }],
      [{ ...photo, width: 99, x: 77 }],
      [{ ...photo, image: { ...image, id: "other" } }],
      Array.from({ length: MAX_OBJECTS + 1 }, () => copyObject(text)),
    ]) {
      expect(contentSchema.safeParse({ ...cafe, objects }).success).toBe(false);
    }
  });
  it("복사한 예시 정보는 기존 문서에서도 글상자, 여러 줄 붙여넣기와 사진 설명에 표시한다", () => {
    const trainer = resolveTemplate({ kind: "example", slug: "trainer" })!.content;
    const moving = resolveTemplate({ kind: "example", slug: "moving" })!.content;
    const box = { ...text, text: "평일 열 시부터 여섯 시까지\n문의 " + moving.phone.replaceAll("-", " ") };
    const caption = { ...photo, alt: "수업 후기 “" + trainer.reviews![0].quote + "”" };
    const link = { ...copyObject(text), text: "채팅으로 보기 https://pf.kakao.com/example?channel=test" };
    const regular = { ...copyObject(text), text: "입장료 10,000원\n행사 기간 1월 1일부터 6월 30일까지" };
    const draft = { ...cafe, objects: [box, caption, link, regular] };
    expect(usesGuideReview({})).toBe(false);
    expect(usesGuideReview({}, draft)).toBe(true);
    expect(usesGuideReview({ draft })).toBe(true);
    const items = remainingExamples(draft, {}).filter((i) => i.path.startsWith("objects."));
    expect(items.map((i) => i.text)).toEqual([box.text, caption.alt, link.text]);
    expect(confirmExamples([], items, true)).toEqual([]);
    expect(remainingExamples(markForRemoval(draft, "about"), {}).some((i) => i.text === caption.alt)).toBe(
      false,
    );
  });
  it("사진을 다른 영역에 복사해도 이전 사진의 위치와 자르기 값은 유지한다", () => {
    const picture = { ...photo, x: 23, y: 12 };
    const copy = copyObject(picture, "hero");
    expect(copy.id).not.toBe(picture.id);
    expect(copy).toMatchObject({ ...picture, id: copy.id, part: "hero" });
    expect(copy.type === "image" && picture.type === "image" && copy.image !== picture.image).toBe(true);
  });
  it("일반 예시 유지 기록은 공개 전 연락처와 후기 안내를 대신하지 않는다", () => {
    const moving = resolveTemplate({ kind: "example", slug: "moving" })!.content;
    const trainer = resolveTemplate({ kind: "example", slug: "trainer" })!.content;
    const draft = {
      ...cafe,
      objects: [
        photo,
        { ...text, text: moving.phone },
        { ...copyObject(text), text: trainer.reviews![0].quote },
        { ...copyObject(text), text: moving.services[0].title },
      ],
    };
    const items = remainingExamples(draft, { guide: newGuide() }, [image.id]).filter((row) =>
      row.path.startsWith("objects."),
    );
    expect(items).toHaveLength(4);
    const kept = confirmExamples([], items, true);
    expect(kept).toHaveLength(2);
    expect(guideSchema.safeParse({ ...newGuide(), kept }).success).toBe(true);
    expect(pendingExamples(items, kept).map((i) => i.text)).toEqual([
      moving.phone,
      trainer.reviews![0].quote,
    ]);
    expect(confirmExamples(kept, items, false)).toEqual([]);
  });
});

describe("현재 상태로 공개할 때의 방문자 화면", () => {
  const moving = resolveTemplate({ kind: "example", slug: "moving" })!.content;
  const trainer = resolveTemplate({ kind: "example", slug: "trainer" })!.content;
  const guide = newGuide();
  it("기존 공개본을 바꾸지 않고 예시 연락처와 외부 링크만 분리한다", () => {
    const url = moving.kakao;
    const own = { id: crypto.randomUUID(), label: "예약", url: "https://owner.example.test/booking" };
    const draft = {
      ...moving,
      email: "owner@example.test",
      links: [{ id: crypto.randomUUID(), label: "예시 채널", url }, own],
      actions: [
        { target: "about" as const, label: "소개" },
        { target: "external" as const, label: "예시 링크", url },
      ],
      schedule: [{ ...blankEvent("2031-08-02"), title: "정기 모임", url }],
      objects: [{ ...text, text: moving.phone }],
    };
    const before = structuredClone(draft);
    expect(visitorView(draft)).toBe(draft);
    const view = onlyVisible(markForRemoval(draft, "about"));
    const fields = sampleNotices(remainingExamples(view, { guide }));
    const visible = visitorView(view, fields);
    expect(visible.phone).toBe("");
    expect(visible.kakao).toBe("");
    expect(visible.email).toBe(draft.email);
    expect(visible.inquiryEnabled).toBe(draft.inquiryEnabled);
    expect(visible.links).toEqual([own]);
    expect(visible.actions).toEqual([]);
    expect(visible.schedule?.[0].url).toBe("");
    expect(visible.objects?.[0]).toMatchObject({ text: "예시 · " + moving.phone });
    expect(visible.projects).toBe(draft.projects);
    expect(fields).toContain("hero.actions.0.url");
    expect(fields.every((key) => !key.includes("@") && !key.includes("|"))).toBe(true);
    expect(draft).toEqual(before);
  });

  it("복제한 예시 후기와 실제 후기를 구분하고 작성 중인 빈 행은 숨긴다", () => {
    const { id, content } = insertSection(trainer, "reviews", "hero", "reviews");
    const own = { quote: "여행 가기 전에 잘 배웠습니다.", author: "참가자 42", role: "" };
    const draft = { ...content, reviews: [own, { quote: "", author: "", role: "" }] };
    const fields = sampleNotices(remainingExamples(draft, { guide }));
    const visible = visitorView(draft, fields);
    expect(visible.reviews).toEqual([own]);
    expect(visible.blocks?.find((b) => b.id === id)?.data.reviews?.[0].quote).toBe(
      "예시 후기 · " + trainer.reviews![0].quote,
    );
    expect(draft.blocks?.find((b) => b.id === id)?.data.reviews).toEqual(trainer.reviews);
    expect(draft.reviews).toHaveLength(2);
  });
});

const info: Summary = {
  state: "free",
  canStart: true,
  admin: false,
  renew: false,
  version: 0,
  live: false,
  liveBilling: true,
};
describe("최종 확인과 구독", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each(["paid", "trial", "support", "legacy"] as const)("%s 이용권은 즉시 공개할 수 있다", (state) => {
    const user = { ...info, state, canStart: false };
    expect(publicationPlan(user, false)).toEqual({ route: "publish", label: "공개하기", blocked: false });
    expect(publicationPlan(user, true).label).toBe("공개 내용 업데이트");
  });
  it.each(["free", "expired", "cancelled"] as const)(
    "%s 비구독자는 이용 이력에 맞춰 결제로 이어진다",
    (state) => {
      expect(publicationPlan({ ...info, state }, false)).toMatchObject({
        route: "subscribe",
        label: "1개월 무료로 공개하기",
        blocked: false,
      });
      expect(publicationPlan({ ...info, state, canStart: false }, false)).toMatchObject({
        route: "subscribe",
        label: "구독하고 공개하기",
        blocked: false,
      });
    },
  );
  it("구독 확인과 제한 상태, 에뮬레이터 체험, 카드 테스트를 구분한다", () => {
    expect(publicationPlan(undefined, false).blocked).toBe(true);
    expect(publicationPlan({ ...info, state: "suspended" }, false).blocked).toBe(true);
    expect(publicationPlan({ ...info, liveBilling: false }, false).route).toBe("subscribe");
    expect(publicationPlan({ ...info, liveBilling: false, sandboxTrial: true }, false).route).toBe("sandbox");
    expect(
      publicationPlan({ ...info, liveBilling: false, sandboxTrial: true, checkout: true }, false).route,
    ).toBe("test");
    expect(publicationPlan({ ...info, sandboxTrial: true, checkout: true }, false).route).toBe("subscribe");
  });
  it("결제 복귀는 같은 계정, 같은 버전, 30분 이내에만 이전 확인을 인정한다", () => {
    const site = { ownerId: "local", revision: 15 } as SiteRecord;
    const map = new Map();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => map.get(key),
      setItem: (key: string, val: string) => map.set(key, val),
    });
    vi.stubGlobal("location", { search: "?step=5&returned=15" });
    expect(hasCheckoutReview(site)).toBe(false);
    rememberReview(site);
    expect(hasCheckoutReview(site)).toBe(true);
    vi.stubGlobal("location", { search: "?step=5&returned=15&payment=live&result=finish" });
    expect(editorCheckoutReturn(site)).toBeUndefined();
    rememberReview(site, "test");
    expect(editorCheckoutReturn(site)).toBeUndefined();
    rememberReview(site, "live");
    expect(editorCheckoutReturn(site)).toEqual({ mode: "live", result: "finish", revision: 15 });
    expect(editorCheckoutReturn({ ...site, ownerId: "other" })).toBeUndefined();
    expect(editorCheckoutReturn({ ...site, revision: 16 })).toBeUndefined();
    expect(hasCheckoutReview({ ...site, ownerId: "other" })).toBe(false);
    expect(hasCheckoutReview({ ...site, revision: 16 })).toBe(false);
    vi.stubGlobal("location", { search: "?step=5&returned=16" });
    expect(hasCheckoutReview({ ...site, revision: 16 })).toBe(false);
    vi.stubGlobal("location", { search: "?step=5&returned=15" });
    for (const [key, val] of map)
      map.set(key, JSON.stringify({ ...JSON.parse(val), time: Date.now() - 2000000 }));
    expect(hasCheckoutReview(site)).toBe(false);
    expect(checkoutRevision("13")).toBe("13");
    for (const value of ["-7", "13&url=https://example.org", "0", null, "abc"])
      expect(checkoutRevision(value)).toBeUndefined();
  });
});
