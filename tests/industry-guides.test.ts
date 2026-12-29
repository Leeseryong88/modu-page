import { describe, expect, it } from "vitest";
import professionNames from "@/lib/industry-professions.json";
import { EXAMPLES } from "@/lib/examples";
import { exampleIndustries, findIndustries, industryFromProfile, industryGroups, plans, professionLabel } from "@/lib/industry-guides";
import { contentSchema, imageIds, publishIssues } from "@/lib/schema";
import { firstEvent, guideIssue, identitySchema, type Identity } from "@/lib/personalize";
import { startWithPhotos } from "@/lib/photo-plan";
import { sectionsFor } from "@/lib/page-model";
import { compactName, recipes, matchRecipe } from "@/lib/site-recipes";
import { designExample, startContent, starters } from "@/lib/starter";
import { recipeFor } from "@/lib/start-brief";
import { readOfferList } from "@/lib/guide-offers";

const id = () => crypto.randomUUID();
const photo = (width: number, height: number) => ({ width, height, id: id() });
const answers: Identity = {
  name: "새로 만든 홈페이지", specialty: "활동명", tagline: "내가 쓴 한 줄",
  preferences: {
    template: "카페", offers: [{ id: id(), title: "첫 메뉴", meta: "개별 문의", description: "직접 적은 설명" }],
    hours: "화요일 오후", address: "가상시 시험길", phone: "010-0000-0000", about: "첫째 줄\n둘째 줄",
  },
};
const event = { id: id(), title: "첫 모임", date: "2028-02-29", start: "14:30", place: "가상의 장소" };

describe("제작 단계에서 직접 적은 여러 항목 추가", () => {
  it("표의 열, 줄바꿈과 한글 금액을 유지하고 그 밖의 숫자는 이름으로 둔다", () => {
    expect(readOfferList("메뉴명\t가격\t설명\r\n홍차\t4,000원\t인도, 스리랑카\n\n원두 15,000원\n수업 2027\n대관｜60분｜별도 문의\n작품 | | 전시", 5)).toEqual({
      rows: [
        { title:"홍차", meta:"4,000원", description:"인도, 스리랑카" },
        { title:"원두", meta:"15,000원", description:"" },
        { title:"수업 2027", meta:"", description:"" },
        { title:"대관", meta:"60분", description:"별도 문의" },
        { title:"작품", meta:"", description:"전시" },
      ], error: "",
    });
  });
  it("잘못된 줄을 임의로 줄이거나 일부만 입력하지 않는다", () => {
    for (const text of ["이름\t금액", "|500원", "밀크티 | 500원 | 2인 | 뜨겁게", "가".repeat(31),
        "메뉴 | " + "가".repeat(81), "가격||" + "가".repeat(401), "한 줄\n두 줄\n세 줄", "가".repeat(3601)]) {
      const parsed = readOfferList(text, 2);
      expect(parsed.rows).toHaveLength(0);
      expect(parsed.error.length).toBeGreaterThan(0);
    }
    expect(readOfferList("먼저 입력\n\t100원", 4).error).toContain("2번째 줄");
  });
});

describe("업종을 먼저 고르는 제작 안내", () => {
  it("예시를 고른 뒤에 입력한 직업의 완성 여부를 구분한다", () => {
    for (const entry of recipes) expect(industryFromProfile(entry.title)).toBe(entry.title);
    expect(industryFromProfile("플로리스트")).toBe("꽃집");
    expect(industryFromProfile("필라테스 강사")).toBe("필라테스");
    expect(industryFromProfile("공연 자막 제작자")).toBeUndefined();
    expect(industryFromProfile("카페 전문 인테리어 디자이너")).toBeUndefined();
    expect(industryFromProfile("법률")).toBeUndefined();
  });

  it("등록한 직업마다 단 한 업종으로 연결하고 선택한 직함을 보존한다", () => {
    const names = new Set<string>();
    for (const [title, labels] of Object.entries(professionNames)) {
      expect(Object.hasOwn(plans, title)).toBe(true);
      for (const label of labels) {
        const compact = compactName(label);
        expect(names.has(compact)).toBe(false);
        names.add(compact);
        const top = findIndustries(compact)[0];
        expect(top.title).toBe(title);
        expect(industryFromProfile(label)).toBe(title);
        expect(professionLabel(top.title, label)).toBe(label);
        expect(professionLabel(top.title, compact)).toBe(compact);
      }
    }
  });

  it.each([
    ["바리스타", "카페"], ["파티시에", "베이커리"], ["영어 강사", "영어학원"],
    ["수학강사", "수학학원"], ["미용사", "미용실"], ["애견 미용사", "반려동물 미용"],
    ["도예가", "공방"], ["네일 아티스트", "네일아트"], ["의사", "병원·의원"],
    ["수의사", "동물병원"], ["영상 감독", "영상 제작자"], ["피아노 선생님", "음악 레슨"],
  ])("검색과 예시 직업란에서 %s에 같은 %s 구성을 우선한다", (role, title) => {
    const first = findIndustries(role)[0];
    expect(first?.title).toBe(title);
    expect(industryFromProfile(role)).toBe(title);
    expect(professionLabel(first.title, role)).toBe(role);
  });

  it("모호한 직업을 검색한 뒤 더 구체적인 업종을 고르면 그 선택을 우선한다", () => {
    expect(professionLabel("필라테스", "강사")).toBe("필라테스");
    expect(professionLabel("동물병원", "의사")).toBe("동물병원");
    expect(professionLabel("반려동물 미용", "미용사")).toBe("반려동물 미용");
  });

  it("작품 사진이 없는 꽃집과 공방은 입력한 상품이나 수업부터 보여 준다", () => {
    for (const template of ["꽃집", "공방"] as const) {
      const info = { ...answers, preferences: { ...answers.preferences, template } };
      const site = startContent(starters[1].example, info, true);
      expect(site.actions?.[0].target).toBe("services");
      const pics = startWithPhotos(site, [photo(800, 640), photo(550, 800)], info.preferences);
      expect(pics.actions?.[0].target).toBe("projects");
    }
  });

  it("완성된 직업명은 표지에 유지하고 짧은 검색어로 표시 이름을 덮지 않는다", () => {
    expect(professionLabel("카페", "바리스타")).toBe("바리스타");
    expect(professionLabel("꽃집", "플로리스트")).toBe("플로리스트");
    expect(professionLabel("꽃집", "플로")).toBe("꽃집");
    expect(professionLabel("필라테스", "필라테스 강사")).toBe("필라테스 강사");
    expect(professionLabel("법률사무소", "법률")).toBe("법률사무소");
    expect(professionLabel("법률사무소", "세무사")).toBe("법률사무소");
  });
  it("직접 적은 직업의 일부가 다른 업종과 일치해도 해당 업종으로 바꾸지 않는다", () => {
    const info = { ...answers, specialty: "공연 자막 제작자", preferences: { template: "직접 입력" } } as const;
    expect(recipeFor(info)).toBeUndefined();
    expect(startContent(starters[0].example, info, true).specialty).toBe(info.specialty);
  });

  it("자동 배치보다 직접 선택한 메뉴 사진, 소개와 사진 제목을 우선한다", () => {
    const images = [photo(900, 600), photo(500, 700), photo(750, 600), photo(600, 600)];
    const menu = answers.preferences!.offers![0];
    const info = identitySchema.parse({ ...answers, preferences: { ...answers.preferences,
      photoTargets: ["auto", menu.id, "about", "projects"], captions: ["", "", "", "우리 가게"] } });
    for (const source of EXAMPLES) {
      const site = startWithPhotos(startContent(source, info, true), images, info.preferences);
      expect(site.hero).toEqual(images[0]);
      expect(site.services[0].image).toEqual(images[1]);
      expect(site.sectionPhotos?.about).toEqual(images[2]);
      expect(site.projects).toMatchObject([{ image: images[3], title: "우리 가게" }]);
      expect(contentSchema.safeParse(site).success).toBe(true);
      expect(imageIds(site)).toHaveLength(images.length);
    }
  });

  it("사진을 지정했던 항목이 지워지거나 위치가 겹쳐도 사진을 잃지 않는다", () => {
    const images = Array.from({ length: 6 }, () => photo(550, 800));
    const menu = answers.preferences!.offers![0].id;
    const info = identitySchema.parse({ ...answers, preferences: { ...answers.preferences,
      photoTargets: ["auto", "about", "about", menu, menu, id()] } });
    for (const offers of [info.preferences!.offers, []]) {
      const edited = { ...info, preferences: { ...info.preferences, offers } };
      const site = startWithPhotos(startContent(starters[0].example, edited, true), images, edited.preferences);
      expect(site.sectionPhotos?.about).toEqual(images[1]);
      expect(site.projects.map(p => p.image)).toEqual(offers?.length
        ? [images[2], images[4], images[5]] : images.slice(2));
      expect(imageIds(site).sort()).toEqual(images.map(i => i.id).sort());
    }
    expect(identitySchema.safeParse({ ...info, preferences: { ...info.preferences, photoTargets: ["x"] } }).success).toBe(false);
  });

  it("메뉴, 작품, 숙소와 모임은 각각 대표 내용으로 안내하고 직접 고른 우선순위를 지킨다", () => {
    const expected = [
      ["카페", "services"], ["음식점", "services"], ["베이커리", "services"],
      ["사진작가", "projects"], ["풀빌라", "projects"], ["펜션·숙박", "projects"],
      ["독서 모임", "schedule"], ["행사·이벤트", "schedule"],
    ] as const;
    for (const [template, first] of expected) {
      const example = starters[0].example;
      for (const priority of ["auto", "contact", "about", "projects", "schedule", "services"] as const) {
        const owner = { ...answers, preferences: { ...answers.preferences, template, priority, event } };
        const draft = startContent(example, owner, true);
        const c = startWithPhotos(draft, [photo(1200, 600), photo(800, 800)], owner.preferences);
        expect(c.actions?.[0].target).toBe(priority === "auto" ? first : priority);
      }
    }
  });

  it("모든 업종에 하나씩 작성 순서와 전용 질문이 있고 검색할 수 있다", () => {
    expect(recipes.length).toBeGreaterThanOrEqual(60);
    expect(findIndustries("")).toHaveLength(recipes.length);
    expect(new Set(recipes.map(row => row.art)).size).toBe(recipes.length);
    expect(new Set(Object.values(plans).map(plan => plan.question)).size).toBe(recipes.length);
    expect(new Set(Object.values(plans).map(plan => plan.photo)).size).toBe(recipes.length);
    expect(new Set(Object.values(plans).map(plan => plan.group))).toEqual(new Set(industryGroups));
    expect(new Set(Object.values(plans).map(plan => plan.steps.join())).size).toBeGreaterThanOrEqual(8);
    for (const { title } of recipes) {
      const plan = plans[title];
      expect(plan.steps[0]).toBe("profile");
      expect(plan.steps.at(-1)).toBe("review");
      expect(plan.steps).toEqual(expect.arrayContaining(["photos", "visit", "offers"]));
      expect(new Set(plan.steps).size).toBe(plan.steps.length);
      expect(plan.steps.includes("schedule")).toBe(!!plan.event);
      expect(plan.examples.every(choice => choice.length > 0 && choice.length <= 30)).toBe(true);
      expect(findIndustries(title, plan.group).map(row => row.title)).toContain(title);
      expect(matchRecipe(title)?.title).toBe(title);
    }
  });

  it.each([
    ["헤어 디자이너", "미용실"], ["웨딩 촬영", "웨딩스튜디오"], ["카 센터", "자동차 정비소"],
    ["피아노", "음악 레슨"], ["펫시터", "반려동물 돌봄"], ["개발자", "개발자"],
    ["변호사", "법률사무소"], ["PT", "퍼스널 트레이너"], ["크리에이티브디렉터", "크리에이티브 디렉터"],
    ["bookclub", "독서 모임"], ["제과점", "베이커리"], ["바리스타", "카페"],
  ])("%s로 %s 찾기", (alias, title) => {
    expect(findIndustries(alias).map(row => row.title)).toContain(title);
  });

  for (const row of recipes) it(row.title + " 전용 질문과 저장 결과가 일치한다", () => {
    const example = starters.find(s => s.design.id === row.design)!.example;
    const scheduled = plans[row.title].steps.includes("schedule");
    const owner = identitySchema.parse({
      ...answers, specialty: "활동명을 따로 적은 사람",
      preferences: { ...answers.preferences, template: row.title, ...(scheduled && {event}),
        captions: ["대표", "소개", "작품 제목"] },
    });
    expect(recipeFor(owner)).toBe(row);
    const draft = startContent(example, owner, true);
    const photos = [photo(1200, 700), photo(650, 900), photo(900, 600)];
    for (const picked of [[], photos.slice(0,1), photos]) {
      const c = contentSchema.parse(startWithPhotos(draft, picked, owner.preferences));
      expect(c.industry).toBe(row.industry);
      expect(c.coverArt).toBe(row.art);
      expect(c.specialty).toBe(owner.specialty);
      expect(c.layout).toEqual(example.content.layout);
      expect(c.services[0]).toMatchObject(answers.preferences!.offers![0]);
      expect(c.phone).toBe(answers.preferences!.phone);
      expect(c.about).toBe(answers.preferences!.about);
      expect(c.hours).toBe(answers.preferences!.hours);
      expect(c.address).toBe(answers.preferences!.address);
      expect(c.schedule).toHaveLength(scheduled ? 1 : 0);
      if (scheduled) expect(c.schedule?.[0]).toMatchObject({ ...event, status: "notice", url: "" });
      expect(new Set(imageIds(c))).toEqual(new Set(picked.map(image => image.id)));
      if (picked.length===3) expect(c.projects[0].title).toBe("작품 제목");
      expect(c.actions?.every(a => a.target !== "external" && sectionsFor(c,false).includes(a.target))).toBe(true);
      expect(c.actions?.[0]?.target).toBe(sectionsFor(c,false)[0]);
      expect(publishIssues(c)).toEqual([]);
    }
  });

  it("사용자가 고르지 않은 업종의 내용을 넣지 않는다", () => {
    const owner = { ...answers, specialty: "연극 무대 자막가",
      preferences: { template: "직접 입력" as const } };
    const c = contentSchema.parse(startContent(starters[4].example, owner, true));
    expect(c.specialty).toBe(owner.specialty);
    expect(c.industry).toBe("기타");
    expect(c.experience).toBeUndefined();
    expect(JSON.stringify(c)).not.toContain("커피");
    expect(publishIssues(c)).toEqual([]);
  });

  it("예시 14개에서 업종을 바꾸더라도 선택한 레이아웃과 색을 유지한다", () => {
    expect(Object.keys(exampleIndustries).sort()).toEqual(EXAMPLES.map(row => row.slug).sort());
    for (const { slug } of EXAMPLES) {
      const example = designExample(slug)!;
      const copy = structuredClone(example.content);
      for (const { title } of recipes) {
        const owner = { ...answers, preferences: { template: title } };
        const c = contentSchema.parse(startContent(example, owner, true));
        expect(c.layout).toEqual(copy.layout);
        expect(c.color).toBe(copy.color);
        expect(c.typography).toBe(copy.typography);
        // Firestore rejects explicit undefined even on an optional field.
        expect(c).toStrictEqual(JSON.parse(JSON.stringify(c)));
        expect(c.name).toBe(answers.name);
        expect([c.kakao,c.hours,c.phone,c.address,c.region].join("")).toBe("");
        expect([c.highlights,c.reviews,c.projects,c.career,c.services,c.links,c.faq,c.schedule].flat()).toEqual([]);
        expect(imageIds(c)).toEqual([]);
        expect(publishIssues(c)).toEqual([]);
      }
      const owner = { ...answers, preferences: { template: exampleIndustries[slug] } };
      const pics = Array.from({ length: 8 }, () => photo(1200, 800));
      for (let n = 1; n <= pics.length; n++) {
        const draft = startContent(example, owner, true);
        const c = contentSchema.parse(startWithPhotos(draft, pics.slice(0, n), owner.preferences));
        expect(c).toStrictEqual(JSON.parse(JSON.stringify(c)));
        expect(imageIds(c)).toHaveLength(n);
      }
      expect(example.content).toEqual(copy);
    }
  });
  it("빈 일정은 생략하고 잘못된 입력은 진행 전에 표시한다", () => {
    expect(firstEvent({ id: id(), title:"", date:"", start:"", place:"" })).toBeUndefined();
    for (const invalid of [
      { ...event, title: " " }, { ...event, date: "2027-02-29" }, { ...event, start: "25:00" },
    ]) {
      expect(guideIssue({ event: invalid })?.step).toBe("schedule");
      expect(identitySchema.safeParse({ ...answers, preferences: { template: "공방", event: invalid } }).success).toBe(false);
    }
    for (const prefs of [{phone:"1234"}, {template:"임의업종"}, {template:"__proto__"}, {captions:Array(13).fill("")}])
      expect(identitySchema.safeParse({ ...answers, preferences: prefs }).success).toBe(false);
  });
});
