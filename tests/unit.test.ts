import { blankEvent, copyEvent, includesDate, scheduleChangeSchema } from "@/lib/schedule";
import { applyDesign, designs, eventSchema, illustrationFor, scheduleSchema, appendPhotos, navigationFor, navigationSchema, sectionsFor, onlyVisible } from "@/lib/site-structure";
import { identitySchema, personalize, suggestedAddress } from "@/lib/personalize";
import { describe, expect, it } from "vitest";
import { COLORS, SITE_ORIGIN } from "@/lib/brand";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";
import { dashboardOrigin, legacyOrigin, newSlugError, publishedUrl, serviceOrigin, tenantSlug, visitorOriginMatches } from "@/lib/domains";
import { authReturnPath, exampleEditorHref } from "@/lib/start-path";
import { EXAMPLES, SIGNATURES } from "@/lib/examples";
import { getExampleStory } from "@/lib/example-stories";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_LAYOUT, SECTION_TEMPLATES, sectionForField } from "@/lib/section-layouts";
import { contentSchema, EMPTY_CONTENT, imageIds, kakaoUrl, publishIssues, safeHttpUrl, slugError } from "@/lib/schema";
import { defaultCrop, dragCrop, imageStyle, placeImage } from "@/lib/image-layout";
import { shareInfo, sharingPublication } from "@/lib/sharing";
import { renderShareImage } from "@/lib/server/share-image";
import sharp from "sharp";

it("검색용 사이트맵에는 서비스 소개와 공개 디자인 예시만 한 번씩 포함한다", () => {
  expect(robots().sitemap).toBe(SITE_ORIGIN + "/sitemap.xml");
  const urls = sitemap().map(({ url }) => url);
  expect(new Set(urls).size).toBe(urls.length);
  const pages = ["/", "/examples", "/service/pricing", "/service/quote"];
  expect(urls.sort()).toEqual(
    [...pages, ...EXAMPLES.map(({ slug }) => "/examples/" + slug)].map(path => SITE_ORIGIN + path).sort(),
  );
});

describe("개별 홈페이지 주소", () => {
  it("구독 확인은 같은 서비스 주소로만 돌아간다", () => {
    expect(dashboardOrigin(serviceOrigin, "modu-page.vercel.app")).toBe(legacyOrigin);
    expect(dashboardOrigin(legacyOrigin, "www.ismypage.com")).toBe(serviceOrigin);
    expect(dashboardOrigin(serviceOrigin, "blue-cafe.ismypage.com")).toBe(serviceOrigin);
    expect(dashboardOrigin(serviceOrigin, "example.com")).toBe(serviceOrigin);
    expect(dashboardOrigin("http://localhost:3000", "www.ismypage.com")).toBe("http://localhost:3000");
  });

  it("운영 주소는 도메인으로 통일하고 로컬 경로와 이전 특수 이름은 보존한다", () => {
    for (const origin of [serviceOrigin, "https://ismypage.com", legacyOrigin]) {
      expect(publishedUrl(origin, "blue-cafe")).toBe("https://blue-cafe.ismypage.com");
    }
    expect(publishedUrl("http://localhost:3000", "blue-cafe")).toBe("http://localhost:3000/blue-cafe");
    expect(publishedUrl(serviceOrigin, "xn--old")).toBe(serviceOrigin + "/xn--old");
    expect(slugError("xn--old")).toBeNull();
    expect(newSlugError("xn--old")).toBeTruthy();
  });

  it("사용 가능한 한 단계 주소만 구분하고 서비스 주소를 제외한다", () => {
    expect(tenantSlug("Blue-Cafe.ismypage.com:443")).toBe("blue-cafe");
    expect(tenantSlug("a".repeat(30) + ".ismypage.com")).toBe("a".repeat(30));
    for (const label of ["www", "admin", "api", "404", "500", "xn--test", "a.b", "ab", "abc-", "-abc", "a".repeat(31)]) {
      expect(tenantSlug(label + ".ismypage.com")).toBeNull();
    }
    for (const host of [null, "ismypage.com", "abc.ismypage.com.example", "abc.example.com"]) {
      expect(tenantSlug(host)).toBeNull();
    }
  });

  it("문의와 통계는 현재 홈페이지의 주소와 이름이 일치해야 한다", () => {
    const host = "blue-cafe.ismypage.com";
    expect(visitorOriginMatches("https://" + host, host, "blue-cafe")).toBe(true);
    expect(visitorOriginMatches("https://" + host, host, "other")).toBe(false);
    expect(visitorOriginMatches("https://other.ismypage.com", host, "blue-cafe")).toBe(false);
    expect(visitorOriginMatches(serviceOrigin, host, "blue-cafe")).toBe(false);
    expect(visitorOriginMatches(null, host, "blue-cafe")).toBe(false);
  });
});

describe("공유 및 검색", () => {
  const original = SIGNATURES[0].content;
  const image = original.projects[0].image!;
  const live = { status: "published", slug: "studio", draft: original, published: original } as const;
  it("자동으로 채운 제목과 설명, 사진 구도가 실제 공개본과 다르면 표시한다", () => {
    const published = { ...original, hero: image, sharing: undefined, heroPosition: "center" as const };
    const draft = { ...published, name: "새 이름", tagline: "새 소개", hero: { ...image, crop: defaultCrop("top") } };
    expect(sharingPublication({ ...live, draft, published })).toMatchObject({
      state: "pending", changes: ["제목", "설명", "이미지"],
    });
    expect(sharingPublication({ ...live, draft: { ...published, hero: null }, published }).changes).toEqual(["이미지"]);
  });
  it("공유 결과가 같으면 다른 편집 내용이나 자동 설정 여부와 무관하게 반영 완료다", () => {
    const info = shareInfo(original);
    const draft = { ...original, projects: [], sharing: { ...info, title: " " + info.title + " " } };
    expect(sharingPublication({ ...live, draft })).toMatchObject({ state: "live", changes: [] });
  });
  it("비공개, 첫 공개 전, 공개 기간이 지난 경우에는 이전 공유 주소를 제공하지 않는다", () => {
    expect(sharingPublication({ ...live, status: "private" })).toEqual({ state: "private" });
    expect(sharingPublication({ ...live, status: "draft", published: null, slug: null })).toEqual({ state: "draft" });
    expect(sharingPublication({ ...live, accessUntil: 100 }, 100)).toEqual({ state: "expired" });
  });
  it("이전 사이트와 비어 있는 항목은 현재 이름, 소개, 표지 사진을 따라간다", () => {
    const info = shareInfo(original);
    expect(info).toMatchObject({title:original.name,description:original.tagline,image:{id:original.hero!.id}});
    const c = {...original,sharing:{title:"  ",description:" 새 소개 ",image:null},name:"이름 수정",heroPosition:"top" as const};
    expect(shareInfo(c)).toMatchObject({title:"이름 수정",description:"새 소개",image:{crop:{y:0}}});
    expect(shareInfo({...c,hero:null}).image).toBeNull();
    expect(shareInfo({...original,sharing:{title:"다른 제목"}}).description).toBe(original.tagline);
  });
  it("공유 사진과 구도는 표지 및 포트폴리오와 독립적으로 저장한다", () => {
    const changed=placeImage({...original,projects:[],sharing:{title:"새 제목"}},"share",{...image,crop:defaultCrop("bottom")});
    expect(shareInfo(changed)).toMatchObject({title:"새 제목",image:{id:image.id,crop:{y:100}}});
    expect(changed.hero).toEqual(original.hero);
    expect(imageIds(changed)).toEqual([original.hero!.id,image.id]);
    expect(contentSchema.parse(changed)).toEqual(changed);
    expect(imageIds(placeImage(changed,"share",original.hero!))).toEqual([original.hero!.id]);
  });
  it.each([{title:"글".repeat(81)},{description:"글".repeat(201)},{image:{...image,id:"다른경로"}},{url:"https://example.org"}])("공유 설정의 잘못된 입력 차단 %#", sharing=>{
    expect(contentSchema.safeParse({...original,sharing}).success).toBe(false);
  });
  it("미리보기 구도를 따라 위·아래 선택과 전체 보기 여백을 공유용 JPEG에 반영한다", async()=>{
    const data = await sharp({create:{width:80,height:160,channels:3,background:"#ff0000"}})
      .composite([{input:{create:{width:80,height:80,channels:3,background:"#0000ff"}},top:80,left:0}]).png().toBuffer();
    const first=await renderShareImage(data,defaultCrop("top"));
    expect(await sharp(first).metadata()).toMatchObject({format:"jpeg",width:1200,height:630});
    const color=async (jpeg:Buffer)=>Array.from(await sharp(jpeg).extract({left:10,top:10,width:1,height:1}).raw().toBuffer());
    expect((await color(first))[0]).toBeGreaterThan(245);
    expect((await color(await renderShareImage(data,{...defaultCrop("bottom"),zoom:2})))[2]).toBeGreaterThan(245);
    expect(Math.min(...await color(await renderShareImage(data,defaultCrop("center","contain"))))).toBeGreaterThan(230);
  });
});

describe("개인 사이트 디자인과 메뉴 편집", () => {
  it("시작 화면의 네 표지가 실제 편집 디자인과 일치한다", () => {
    expect(SIGNATURES.map(s=>s.content.layout.top)).toEqual(["cinema","ocean","studio","motion"]);
    expect(SIGNATURES.map(s=>s.content.layout)).toEqual(designs.map(d=>d.layout));
    expect(designs.some(d=>d.id===EMPTY_CONTENT.layout.top)).toBe(true);
  });
  it.each(designs)("$name 디자인으로 바꿔도 내 사진, 문구, 탭과 비공개 설정을 보존한다", design=>{
    const c = SIGNATURES[1].content;
    const navigation = navigationSchema.parse({...navigationFor(c),hidden:["career"]});
    const next = applyDesign({...c,navigation},design);
    expect(contentSchema.parse(next)).toEqual({...c,navigation,layout:design.layout,color:design.color,gallery:design.gallery});
    expect(navigationFor(applyDesign(SIGNATURES[0].content,design))).toEqual(navigationFor(SIGNATURES[0].content));
  });
  it("공개에서 제외한 소개·서비스·일정에만 등록된 사진과 제목을 제거한다",()=>{
    const src = SIGNATURES[1].content;
    const photo=()=>({id:crypto.randomUUID(),width:900,height:600});
    const about=photo(), service=photo(), schedule=photo(), career=photo();
    let draft=placeImage(src,"about",about);
    draft=placeImage(draft,"schedule",schedule);
    draft=placeImage(draft,"career",career);
    draft=placeImage(draft,`service:${draft.services[1].id}`,service);
    const saved=contentSchema.parse({...draft,navigation:{...navigationFor(src),hidden:["about","services","schedule"]}});
    expect(saved.services[1].image).toEqual(service);
    expect(imageIds(saved)).toEqual(expect.arrayContaining([about.id,service.id,schedule.id,career.id]));
    const visible=onlyVisible(saved);
    expect(visible.sectionPhotos).toEqual({career});
    expect(visible.headings?.servicesIntro).toBeUndefined();
    expect(visible.navigation?.names.services).toBeUndefined();
    expect(imageIds(visible).sort()).toEqual([...imageIds(src),career.id].sort());
  });
  it("명시적으로 지운 사진과 비공개 작업을 자동 배치하지 않는다",()=>{
    const c=SIGNATURES[1].content;
    expect(illustrationFor(c,undefined,0)).toEqual(c.projects[0].image);
    expect(illustrationFor(c,null,0)).toBeNull();
    expect(illustrationFor({...c,navigation:{...navigationFor(c),hidden:["projects"]}},undefined,0)).toBeUndefined();
  });
});

describe("사진 배치와 구도 호환성", () => {
  const image = { id: "00000000-0000-4000-8000-000000000001", width: 1200, height: 800 };
  it("구도 설정이 없는 기존 사진과 위·아래 정렬을 변경하지 않는다", () => {
    const legacy = { ...EMPTY_CONTENT, hero: image, heroPosition: "bottom" as const };
    expect(contentSchema.parse(legacy)).toEqual(legacy);
    expect(imageStyle(image, "bottom")).toEqual({ objectPosition: "bottom" });
    expect(defaultCrop("bottom").y).toBe(100);
  });
  it("같은 사진의 배치별 구도를 독립적으로 저장하고 기존 콘텐츠를 보존한다", () => {
    const original = { ...EMPTY_CONTENT, hero: image, logo: image, name: "원래 이름" };
    const crop = { x: 20, y: 80, zoom: 2, fit: "cover" as const };
    const changed = placeImage(original, "hero", { ...image, crop });
    expect(changed.hero?.crop).toEqual(crop); expect(changed.logo).toEqual(image);
    expect(original.hero).toEqual(image); expect(changed.name).toBe(original.name);
    expect(contentSchema.parse(changed)).toEqual(changed);
    expect(imageIds(changed)).toEqual([image.id]);
  });
  it.each([{ zoom: 0 }, { zoom: 4 }, { x: -1 }, { y: 101 }, { fit: "fill" }, { zoom: NaN }])("비정상 구도를 저장하지 않는다: %o", invalid => {
    expect(contentSchema.safeParse({ ...EMPTY_CONTENT, hero: { ...image, crop: { ...defaultCrop(), ...invalid } } }).success).toBe(false);
  });
  it("사진 순서가 달라도 고유 ID로 교체하고 60개 제한을 지킨다", () => {
    const a = { id: crypto.randomUUID(), title: "A", description: "설명", image: null };
    const b = { id: crypto.randomUUID(), title: "B", description: "", image: null };
    const changed = placeImage({ ...EMPTY_CONTENT, projects: [b, a] }, `project:${a.id}`, image);
    expect(changed.projects[0].image).toBeNull(); expect(changed.projects[1]).toEqual({ ...a, image });
    const full = { ...EMPTY_CONTENT, projects: Array.from({ length: 60 }, () => ({ ...a, id: crypto.randomUUID() })) };
    expect(placeImage(full, "new-project", image)).toBe(full);
  });
  it("끌기 이동을 비율로 환산하고 사진 끝을 넘기지 않는다", () => {
    const crop = { ...defaultCrop(), zoom: 2 };
    const moved = dragCrop(crop, image, 300, 200, 30, -20);
    expect(moved.x).toBe(40); expect(moved.y).toBe(60);
    expect(dragCrop(crop, image, 300, 200, 9999, -9999)).toMatchObject({ x: 0, y: 100 });
    expect(dragCrop(defaultCrop(), image, 300, 200, 10, 10)).toEqual(defaultCrop());
  });
});
describe("선택한 예시로 로그인 후 돌아가기", () => {
  it("로그인 전후 예시 선택을 유지한다", () => {
    expect(authReturnPath(exampleEditorHref("workshop"))).toBe("/dashboard/editor?example=workshop");
    expect(authReturnPath("/dashboard/inquiries?status=new")).toBe("/dashboard/inquiries?status=new");
  });
  it.each(["https://evil.example", "//evil.example/dashboard", "/\\evil.example", "/dashboard/../../signup", "/signup", ["/dashboard"], null, "/dashboard\n"])("외부 주소와 잘못된 경로를 사용하지 않는다: %s", value => {
    expect(authReturnPath(value)).toBe("/dashboard");
  });
});
describe("예시 홈페이지의 콘텐츠 품질", () => {
  it("네 카테고리마다 둘 이상의 홈페이지를 제공한다", () => {
    for (const audience of ["개인·창작자", "전문가", "클래스·모임", "매장·비즈니스"]) expect(EXAMPLES.filter(example => example.audience === audience).length).toBeGreaterThanOrEqual(2);
  });
  it.each(EXAMPLES)("$slug의 대표·상세 사진은 서로 다르고 실제 파일과 활용 설명이 존재한다", example => {
    const sources = [example.imageSources[example.content.hero!.id], ...example.content.projects.map(project => example.imageSources[project.image!.id])];
    expect(example.content.projects.length).toBeGreaterThanOrEqual(3);
    expect(new Set(sources).size).toBe(sources.length);
    for (const source of sources) expect(existsSync(resolve("public", source.slice(1)))).toBe(true);
    const story = getExampleStory(example);
    expect(story.scene.name).toBe(example.content.name);
    expect(story.usage.length).toBeGreaterThan(10);
  });
  it("서로 다른 예시의 대표·상세 사진도 돌려 쓰지 않는다", () => {
    const sources = EXAMPLES.flatMap(example => Object.values(example.imageSources));
    expect(new Set(sources).size).toBe(sources.length);
  });
});
describe("공개 입력 검증", () => {
  it("개인 페이지는 전화번호와 지역을 공개하지 않고도 게시할 수 있다", () => {
    const content = { ...EMPTY_CONTENT, name: "나의 포트폴리오", industry: "이력서·포트폴리오" as const, tagline: "작업과 경험", hero: { id: crypto.randomUUID(), width: 1200, height: 800 } };
    expect(publishIssues(content)).toEqual([]);
    expect(publishIssues({ ...content, inquiryEnabled: false })).toEqual([]);
    expect(contentSchema.safeParse({ ...content, phone: "잘못된 번호" }).success).toBe(false);
  });
  it.each(EXAMPLES)("$slug 예시가 실제 편집·공개 규칙과 일치한다", example => {
    expect(contentSchema.safeParse(example.content).success).toBe(true);
    expect(publishIssues(example.content)).toEqual([]);
    expect(imageIds(example.content).every(id => !!example.imageSources[id])).toBe(true);
  });
  it("미완성 초안은 저장할 수 있지만 공개 필수 항목 4개를 안내한다", () => { expect(contentSchema.safeParse(EMPTY_CONTENT).success).toBe(true); expect(publishIssues(EMPTY_CONTENT)).toHaveLength(4); });
  it.each(["api", "dashboard", "signup", "login", "reset-password", "admin", "preview", "examples", "use-cases", "_next", "ab", "a".repeat(31), "-store", "store-", "My-Store", "우리업체", "../foo"])("예약어/잘못된 주소 %s 차단", slug => { expect(slugError(slug)).not.toBeNull(); });
  it.each(["카페", "꽃집", "이사·운송", "인테리어", "이력서·포트폴리오", "프리랜서·창작자", "전문가·상담", "클래스·교육", "모임·커뮤니티", "행사·프로젝트"])("다양한 업종 %s 초안을 저장할 수 있다", industry => { expect(contentSchema.safeParse({ ...EMPTY_CONTENT, industry }).success).toBe(true); });
  it.each(["my-store", "abc", "123", "a".repeat(30)])("정상 주소 %s 허용", slug => { expect(slugError(slug)).toBeNull(); });
  it.each(["javascript:alert(1)", "data:text/html,x", "//evil.test", "https://name:password@example.com", "file:///tmp/a"])("위험한 링크 차단 %s", url => { expect(safeHttpUrl(url)).toBe(false); });
  it("카카오 링크의 호스트와 프로토콜 검증", () => { expect(kakaoUrl("https://pf.kakao.com/_test")).toBe(true); expect(kakaoUrl("https://pf.kakao.com.attacker.test")).toBe(false); expect(kakaoUrl("http://pf.kakao.com/a")).toBe(false); });
  it("선택 항목을 추가했다면 빈 서비스/작업/링크를 공개하지 않는다", () => { const c = { ...EMPTY_CONTENT, services: [{ id: crypto.randomUUID(), title: "", description: "" }], projects: [{ id: crypto.randomUUID(), title: "", description: "", image: null }], links: [{ id: crypto.randomUUID(), label: "", url: "" }] }; expect(publishIssues(c).map(i => i.path)).toEqual(expect.arrayContaining(["services.0.title", "projects.0.title", "projects.0.image", "links.0.label"])); });
  it("최대 길이/최대 개수를 서버 스키마로 제한한다", () => { expect(contentSchema.safeParse({ ...EMPTY_CONTENT, name: "가".repeat(31) }).success).toBe(false); expect(contentSchema.safeParse({ ...EMPTY_CONTENT, projects: Array.from({ length: 61 }, () => ({ id: crypto.randomUUID(), title: "사례", description: "", image: null })) }).success).toBe(false); });
  it("영역 제목은 비워두거나 바꿀 수 있고 길이와 항목을 제한한다", () => {
    const headings = { aboutKicker: "", projectsTitle: "우리의 작업", contactTitle: "언제든\n연락주세요." };
    expect(contentSchema.parse({ ...EMPTY_CONTENT, headings })).toEqual({ ...EMPTY_CONTENT, headings });
    expect(contentSchema.parse(EMPTY_CONTENT).headings).toBeUndefined();
    expect(contentSchema.safeParse({ ...EMPTY_CONTENT, headings: { aboutKicker: "A".repeat(31) } }).success).toBe(false);
    expect(contentSchema.safeParse({ ...EMPTY_CONTENT, headings: { footer: "임의 문구" } }).success).toBe(false);
  });
  it("이미지 참조를 중복 없이 모은다", () => { const image = { id: crypto.randomUUID(), width: 800, height: 600 }; expect(imageIds({ ...EMPTY_CONTENT, hero: image, logo: image })).toEqual([image.id]); });
  it("모든 포인트 버튼은 흰 글씨와 WCAG AA 대비를 충족한다", () => {
    for (const color of Object.values(COLORS)) { const rgb = color.value.slice(1).match(/../g)!.map(x => parseInt(x, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); const lum = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]; expect(1.05 / (lum + .05)).toBeGreaterThanOrEqual(4.5); }
  });
});

describe("온라인 문의 설정", () => {
  it("기존 홈페이지에는 문의 기능을 유지하고 명시적인 비활성 설정을 보존한다", () => {
    const legacy = { ...EMPTY_CONTENT }; delete (legacy as Partial<typeof EMPTY_CONTENT>).inquiryEnabled;
    expect(contentSchema.parse(legacy).inquiryEnabled).toBe(true);
    expect(contentSchema.parse({ ...EMPTY_CONTENT, inquiryEnabled: false }).inquiryEnabled).toBe(false);
    expect(contentSchema.safeParse({ ...EMPTY_CONTENT, inquiryEnabled: "false" }).success).toBe(false);
  });
});

describe("상단·중단·하단 조립", () => {
  it("기존 저장 데이터와 부분 설정에 기본 모양을 채운다", () => {
    const legacy = { ...EMPTY_CONTENT, layout: undefined };
    expect(contentSchema.parse(legacy).layout).toEqual(DEFAULT_LAYOUT);
    expect(contentSchema.parse({ ...legacy, layout: { top: "cover" } }).layout).toEqual({ ...DEFAULT_LAYOUT, top: "cover" });
  });
  it("128가지 조합을 저장해도 입력 내용과 이미지 참조를 유지한다", () => {
    const hero = { id: crypto.randomUUID(), width: 1000, height: 800 };
    const original = { ...EMPTY_CONTENT, name: "모로커피", hero, about: "우리 가게 소개", services: [{ id: crypto.randomUUID(), title: "커피", description: "오늘의 커피" }], inquiryEnabled: false };
    for (const top of SECTION_TEMPLATES.top) for (const middle of SECTION_TEMPLATES.middle) for (const bottom of SECTION_TEMPLATES.bottom) {
      const layout = { top: top.id, middle: middle.id, bottom: bottom.id };
      expect(contentSchema.parse({ ...original, layout })).toEqual({ ...original, layout });
    }
  });
  it("지원하지 않는 템플릿과 다른 영역의 템플릿을 거부한다", () => {
    expect(contentSchema.safeParse({ ...EMPTY_CONTENT, layout: { ...DEFAULT_LAYOUT, top: "gallery" } }).success).toBe(false);
    expect(contentSchema.safeParse({ ...EMPTY_CONTENT, layout: { ...DEFAULT_LAYOUT, middle: "unknown" } }).success).toBe(false);
  });
  it.each([["hero", "top"], ["name", "top"], ["region", "top"], ["about", "middle"], ["services.2.title", "middle"], ["projects.1.image", "middle"], ["phone", "bottom"], ["links.0.url", "bottom"], ["inquiryEnabled", "bottom"], ["layout.bottom", "bottom"]])("검증 항목 %s를 %s 편집창에 연결한다", (path, section) => { expect(sectionForField(path)).toBe(section); });
});

describe("퍼스널 브랜딩 빠른 시작", () => {
  const profile = {name:"김다온",specialty:"이미지 디렉터",tagline:"공간과 빛을 기록합니다."};
  it("예시 인물의 경력이나 작업을 새 사용자에게 귀속하지 않는다", () => {
    const example = EXAMPLES.find(item => item.slug === "director")!.content;
    const own = personalize(example,profile);
    expect(own).toMatchObject({...profile, career:[], services:[], projects:[],about:"",reviews:[],faq:[],actions:[],highlights:[]});
    expect(imageIds(own)).toEqual([example.hero!.id]);
    expect(example.career?.length).toBeGreaterThan(0);
    expect(publishIssues(own)).toEqual([]);
    expect(identitySchema.safeParse({...profile, name:"  "}).success).toBe(false);
  });
  it("비어 있는 경력은 임시저장만 허용하고 경력 크기를 제한한다", () => {
    const site = {...EXAMPLES[0].content,career:[{period:"2024",title:""}]};
    expect(contentSchema.safeParse(site).success).toBe(true);
    expect(publishIssues(site)[0].path).toBe("career.0.title");
    expect(contentSchema.safeParse({...site,career:Array(11).fill(site.career[0])}).success).toBe(false);
  });
  it.each(["Seo Jun","박진","admin","a","--","Jenny's Studio"])("추천 주소 유효성 %s", name => {
    expect(slugError(suggestedAddress(name, "da4e9af0-568b-44bb-911c-8142f9233ab2"))).toBeNull();
  });
});

describe("내 사이트 구성과 일정", () => {
  const event = {id:crypto.randomUUID(),title:"수업",date:"2027-02-28",until:"",start:"09:00",end:"10:00",place:"제주",detail:"",status:"open" as const,url:""};
  it("기존 단일 페이지를 읽고 탭 순서와 빈 섹션을 반영한다",()=>{
    expect(navigationFor(EMPTY_CONTENT).mode).toBe("scroll");
    const navigation = navigationSchema.parse({ mode:"tabs", order:["schedule","projects","services","about","career"], hidden:[], names:{schedule:"강의"} });
    const profile = {...EMPTY_CONTENT,navigation,schedule:[event],about:"소개"};
    expect(sectionsFor(profile,false)).toEqual(["schedule","about","contact"]);
    expect(sectionsFor(profile,true)).toEqual([...navigation.order,"reviews","faq","contact"]);
    expect(navigationSchema.safeParse({...navigation,order:Array(5).fill("schedule")}).success).toBe(false);
    expect(navigationSchema.safeParse({...navigation,names:{schedule:"a".repeat(13)}}).success).toBe(false);
  });
  it.each(SIGNATURES)("$slug 예시의 버튼은 공개된 메뉴로 이동하며 후기와 질문이 있다",ex=>{
    const c=ex.content;
    expect(c.actions).toHaveLength(2);
    for(const button of c.actions!) expect(sectionsFor(c,false)).toContain(button.target);
    expect(c.reviews).toHaveLength(3);
    expect(c.faq).toHaveLength(3);
    expect(c.highlights?.length).toBeGreaterThanOrEqual(3);
  });
  it("숨긴 후기, 질문과 연결 버튼은 공개 데이터에 남지 않는다",()=>{
    const src=SIGNATURES[3].content;
    const c=contentSchema.parse({...src,navigation:{...navigationFor(src),hidden:["reviews","faq"]},
      actions:[{label:"문의",target:"contact"},{label:"수강 후기",target:"reviews"}]});
    const visible=onlyVisible(c);
    expect(visible).toMatchObject({reviews:[],faq:[],actions:[{label:"문의",target:"contact"}]});
    expect(visible.headings?.reviewsTitle).toBeUndefined();
    expect(visible.headings?.faqTitle).toBeUndefined();
    expect(c.reviews).toHaveLength(3);
    expect(publishIssues(visible)).toEqual([]);
  });
  it("새로 추가한 빈 항목은 초안으로만 저장하고 안전한 외부 주소만 허용한다",()=>{
    const c=contentSchema.parse({...SIGNATURES[3].content,reviews:[{quote:"",author:"",role:""}],faq:[{question:"",answer:""}],
      actions:[{label:"예약",target:"external"}],highlights:[{value:"",label:"경력"}]});
    expect(publishIssues(c).map(i=>i.path)).toEqual(["actions.0.url","highlights.0.value","reviews.0.quote","reviews.0.author","faq.0.question","faq.0.answer"]);
    const button={label:"예약",target:"external",url:"https://example.com/signup"};
    expect(contentSchema.safeParse({...c,actions:[button]}).success).toBe(true);
    for(const url of ["http://example.com","javascript:alert(1)","https://user@example.com"])
      expect(contentSchema.safeParse({...c,actions:[{...button,url}]}).success).toBe(false);
    for(const [k,n] of [["reviews",13],["faq",17],["highlights",5],["actions",3]] as const)
      expect(contentSchema.safeParse({...c,[k]:Array(n).fill(c[k]![0])}).success).toBe(false);
  });
  it("일정 기간과 시간, 참가 링크, 중복을 검증한다",()=>{
    expect(eventSchema.safeParse(event).success).toBe(true);
    expect(eventSchema.safeParse({...event,until:"2027-03-01",end:"08:00"}).success).toBe(true);
    for (const override of [{date:"2027-02-29"},{until:"2027-01-01"},{end:"09:00"},{start:""},{url:"http://example.org"},{url:"javascript:alert(1)"}])
      expect(eventSchema.safeParse({...event,...override}).success).toBe(false);
    expect(scheduleSchema.safeParse([event,event]).success).toBe(false);
    const many = Array.from({length:50},()=>({...event,id:crypto.randomUUID()}));
    expect(scheduleSchema.safeParse(many).success).toBe(true);
    expect(scheduleSchema.safeParse([...many,event]).success).toBe(false);
  });
  it("여러 사진을 선택 순서대로 중복 없이 60장까지 저장하고 숨김 처리한다",()=>{
    const images = Array.from({length:65},()=>({id:crypto.randomUUID(),width:200,height:300}));
    const draft = appendPhotos(appendPhotos(EMPTY_CONTENT,[images[0]]),[images[0],...images]);
    expect(draft.projects.map(p=>p.image)).toEqual(images.slice(0,60));
    expect(contentSchema.safeParse(draft).success).toBe(true);
    const published = onlyVisible({...draft,headings:{projectsTitle:"비밀"},navigation:{...navigationFor(draft),hidden:["projects"]}});
    expect(imageIds(published)).toEqual([]);
    expect(published.headings).toEqual({});
    expect(draft.projects).toHaveLength(60);
  });
});

describe("일정 관리",()=>{
  it("복제하면 기간과 시간을 유지하면서 다음 주의 독립적인 일정이 된다",()=>{
    const event={...blankEvent("2028-02-23"),title:"개인 레슨",until:"2028-02-25",start:"12:30",end:"13:30",place:"스튜디오"};
    const copy=copyEvent(event);
    expect(copy).toEqual({...event,id:expect.any(String),date:"2028-03-01",until:"2028-03-03"});
    expect(copy.id).not.toBe(event.id);
    expect(includesDate(copy,"2028-03-02")).toBe(true);
    expect(includesDate(copy,"2028-03-04")).toBe(false);
  });
  it("날짜·신청 주소와 변경 범위를 검증하고 이름 없는 일정을 거부한다",()=>{
    const entry={...blankEvent(),title:"상담"};
    const valid={action:"save",entry,publish:false,revision:1};
    expect(scheduleChangeSchema.safeParse(valid).success).toBe(true);
    for (const override of [{title:"   "},{date:"2027-02-29"},{url:"javascript:alert(1)"},{status:"test"}])
      expect(scheduleChangeSchema.safeParse({...valid,entry:{...entry,...override}}).success).toBe(false);
    expect(scheduleChangeSchema.safeParse({...valid,content:EMPTY_CONTENT}).success).toBe(false);
    expect(scheduleChangeSchema.safeParse({...valid,publish:"true"}).success).toBe(false);
  });
});
