import { beforeAll, describe, expect, it, vi } from "vitest";
import { EMPTY_CONTENT, contentSchema, imageIds, publishIssues, type SiteContent } from "@/lib/schema";
import { EXAMPLES } from "@/lib/examples";
import { startSite } from "@/lib/server/start-site";
import { checkpoint, deleteVersion, readVersion } from "@/lib/server/versions";
import { isUnusedMedia } from "../scripts/media-retention.mjs";
import { VERSION_LIMIT } from "@/lib/schema";
import { projectBefore } from "@/lib/experience";
import { admin } from "@/lib/server/firebase";
import { blankEvent, scheduleRows } from "@/lib/schedule";
import { changeSchedule, deleteSite, getSite, getPublicSite, listPublicSites, unpublishSite } from "@/lib/server/sites";
import {saveSite} from "./with-trial";
beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("이 검증은 Firebase Emulator에서만 실행할 수 있습니다. npm run test:firebase를 실행하세요.");
  process.env.FIREBASE_PROJECT_ID = "demo-woori"; process.env.FIREBASE_STORAGE_BUCKET = "demo-woori.appspot.com"; process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
});
function uid() { return `test-${crypto.randomUUID()}`; }
describe("소유자만 열 수 있는 이전 버전",()=>{
  it("정리 판정은 복제한 영역과 이전 공개본을 확인하고 기록이 누락되면 보류한다", async () => {
    const owner = uid();
    const { db } = admin();
    const root = db.doc(`sites/${owner}`);
    const photo = { id: crypto.randomUUID(), width: 1200, height: 900 };
    const ref = root.collection("media").doc(photo.id);
    const version = root.collection("versions").doc(crypto.randomUUID());
    const unused = () => db.runTransaction((tx) => isUnusedMedia(tx, ref));
    await ref.set({ image: photo, state: "ready", createdAt: "2021-01-01T00:00:00.000Z" });
    await root.set({ draft: EMPTY_CONTENT, published: { ...EMPTY_CONTENT, hero: photo } });
    expect(await unused()).toBe(false);
    await root.update({ published: null, versions: [{ id: version.id }] });
    expect(await unused()).toBe(false);
    await version.set({
      ownerId: owner,
      id: version.id,
      draft: { ...EMPTY_CONTENT, blocks: [{ data: { sectionPhotos: { about: photo } } }] },
    });
    expect(await unused()).toBe(false);
    await version.update({ draft: EMPTY_CONTENT });
    expect(await unused()).toBe(true);
  }, 30000);
  it("보관함 표시 이전의 사진도 버전에서만 쓰면 수동 정리 대상에서 빠진다", async () => {
    const owner = uid();
    const { db } = admin();
    const root = db.doc(`sites/${owner}`);
    const photo = { id: crypto.randomUUID(), width: 1600, height: 900 };
    const ref = root.collection("media").doc(photo.id);
    const old = { image: photo, state: "ready", createdAt: "2021-01-01T00:00:00.000Z" };
    await ref.set(old);
    const draft = await saveSite(owner, { ...EMPTY_CONTENT, name: "기록", hero: photo }, 0);
    const saved = await checkpoint(owner, draft.revision);
    const current = await saveSite(owner, { ...saved.draft, hero: null }, saved.revision);
    expect(current.published).toBeNull();
    // Simulate metadata written before library membership was tracked.
    await ref.set(old);
    const unused = (id: string) =>
      db.runTransaction((tx) => isUnusedMedia(tx, root.collection("media").doc(id)));
    expect(await unused(photo.id)).toBe(false);

    const other = root.collection("media").doc(crypto.randomUUID());
    await other.set({ ...old, image: { ...photo, id: other.id } });
    expect(await unused(other.id)).toBe(true);
    await other.update({ library: true });
    expect(await unused(other.id)).toBe(false);

    const snapshot = await readVersion(owner, saved.versions![0].id);
    const restored = await saveSite(
      owner, snapshot.draft, current.revision, undefined, undefined, undefined, false, snapshot,
    );
    expect(restored.draft.hero).toEqual(photo);
    expect((await ref.get()).data()?.library).toBe(true);
  }, 30000);
  it("새 예시를 복사하고 교체한 뒤 사진과 전후 쌍을 공개본에 영향 없이 복원한다",async()=>{
    const owner=uid();
    const slug="room-"+crypto.randomUUID().slice(0,8);
    const start=await startSite(owner,"interior",0,false,undefined,true);
    expect(imageIds(start.draft)).toHaveLength(13);
    expect(projectBefore(start.draft.projects,start.draft.projects[0])).toEqual(start.draft.projects[1]);
    const saved=await checkpoint(owner,start.revision);
    const snap=await readVersion(owner,saved.versions![0].id);
    expect(snap.draft).toEqual(start.draft);
    expect((await checkpoint(owner,start.revision)).versions).toEqual(saved.versions);
    await expect(readVersion(uid(),snap.id)).rejects.toMatchObject({status:404});
    const published=await saveSite(owner,{...start.draft,name:"공개 중인 스튜디오"},start.revision,slug);
    const live=await getPublicSite(slug);
    expect(live).not.toHaveProperty("versions");
    expect(live?.content.name).toBe("공개 중인 스튜디오");
    const fresh=await startSite(owner,null,published.revision,true);
    expect(fresh.versions?.map(v=>v.reason)).toEqual(["replaced","published","manual"]);
    await expect(saveSite(owner,snap.draft,published.revision,undefined,undefined,undefined,false,snap)).rejects.toMatchObject({status:409});
    const back=await saveSite(owner,snap.draft,fresh.revision,undefined,undefined,undefined,false,snap);
    expect(back.draft).toEqual(start.draft);
    expect(back.exampleOrigin).toEqual(start.exampleOrigin);
    expect(back.slug).toBe(slug);
    expect(back.versions?.[0].reason).toBe("restored");
    expect(await getPublicSite(slug)).toEqual(live);
    await expect(saveSite(owner,snap.draft,back.revision,slug,undefined,undefined,false,snap)).rejects.toMatchObject({status:400});
  },60000);
  it("이전 버전 삭제는 목록과 원본 하나만 지우고 다른 사람·옛 화면의 요청은 막는다", async () => {
    const owner = uid();
    const draft = await startSite(owner, "cafe", 0, false, undefined, true);
    const kept = await checkpoint(owner, draft.revision);
    const id = kept.versions![0].id;
    const snap = await readVersion(owner, id);
    const live = await saveSite(owner, { ...draft.draft, name: "내 커피집" }, draft.revision, "my-" + crypto.randomUUID().slice(0,8));
    const other = uid();
    const another = await startSite(other, null, 0);
    await expect(deleteVersion(other, id, another.revision)).rejects.toMatchObject({ status: 404 });
    await expect(deleteVersion(owner, id, kept.revision)).rejects.toMatchObject({ status: 409 });
    expect(await readVersion(owner, id)).toEqual(snap);
    const next = await deleteVersion(owner, id, live.revision);
    expect(next).toEqual({ ...live, versions: live.versions!.filter((row) => row.id !== id) });
    expect((await getPublicSite(live.slug!))?.content).toEqual(live.published);
    await expect(readVersion(owner, id)).rejects.toMatchObject({ status: 404 });
    await expect(deleteVersion(owner, id, next.revision)).rejects.toMatchObject({ status: 404 });
    await expect(saveSite(owner, snap.draft, next.revision, undefined, undefined, undefined, false, snap)).rejects.toMatchObject({ status: 409 });
    expect((await readVersion(owner, next.versions![0].id)).draft).toEqual(live.draft);
  }, 60000);
  it("기록은 최근 여덟 개만 남기며 사이트 삭제 후에는 버전도 남지 않는다",async()=>{
    const owner=uid();
    let site=await startSite(owner,null,0);
    let first="";
    for(let i=0;i<VERSION_LIMIT+2;i++){
      site=await saveSite(owner,{...site.draft,name:"기록 "+i},site.revision);
      site=await checkpoint(owner,site.revision);
      if(!i) first=site.versions![0].id;
    }
    const collection=admin().db.collection(`sites/${owner}/versions`);
    expect((await collection.get()).size).toBe(VERSION_LIMIT);
    await expect(readVersion(owner,first)).rejects.toMatchObject({status:404});
    await expect(checkpoint(owner,site.revision-1)).rejects.toMatchObject({status:409});
    await deleteSite(owner,site.revision);
    expect((await collection.get()).size).toBe(0);
  },30000);
});
describe("예시에서 내 홈페이지 시작하기", () => {
  it("업종 답변에 선택한 디자인이 빠지면 예시 복사나 빈 초안 생성을 중단한다", async () => {
    const owner = uid();
    const identity = { name: "작은 찻집", specialty: "차와 다과", tagline: "",
      preferences: { template: "카페" as const } };
    await expect(startSite(owner, "chef", 0, false, identity, false)).rejects.toMatchObject({ status: 400 });
    await expect(startSite(owner, null, 0, false, identity, true)).rejects.toMatchObject({ status: 400 });
    expect((await getSite(owner)).revision).toBe(0);
    expect((await admin().db.collection(`sites/${owner}/media`).get()).empty).toBe(true);
  });
  it("선택한 예시에서 내 업종으로 바꾸고 교체해도 공개본과 이전 내용이 유지된다", async () => {
    const owner = uid();
    const entry = { id: crypto.randomUUID(), title: "물레 체험", date: "2028-02-29", start: "10:00", place: "실습실" };
    const identity = { name: "햇살 공방", specialty: "도예가", tagline: "손으로 빚어요",
      preferences: { template: "공방" as const, event: entry, phone: "010-0000-0000", about: "나만의 접시를 만들어요." } };
    const site = await startSite(owner, "chef", 0, false, identity, true);
    expect(site.draft).toMatchObject({ name: identity.name, specialty: identity.specialty, layout: { top: "cinema" },
      coverArt: "clay", phone: identity.preferences.phone, about: identity.preferences.about, schedule: [entry] });
    expect(imageIds(site.draft)).toEqual([]);
    expect(site.exampleOrigin).toBeFalsy();
    const slug = "guide-" + crypto.randomUUID().slice(0,8);
    const saved = await saveSite(owner, site.draft, site.revision, slug);
    const other = { ...identity, name: "두 번째 작업실", preferences: { template: "영상 제작자" as const } };
    await expect(startSite(owner, "lawyer", saved.revision, false, other, true)).rejects.toMatchObject({ status: 409 });
    const next = await startSite(owner, "lawyer", saved.revision, true, other, true);
    expect(next.draft).toMatchObject({ name: other.name, phone: "", schedule: [], coverArt: "movie" });
    expect((await getPublicSite(slug))?.content).toEqual(site.draft);
    expect((await readVersion(owner, next.versions![0].id)).draft).toEqual(site.draft);
    await deleteSite(owner, next.revision);
  });
  it("처음부터 시작한 빈 초안도 새로 접속하면 유지한다", async () => {
    const owner = uid(); const site = await startSite(owner, null, 0);
    expect(site.revision).toBe(1); expect(site.draft).toEqual(EMPTY_CONTENT);
    expect(await getSite(owner)).toEqual(site);
  });
  it("내 프로필로 만든 초안에 경력을 추가해 공개한다", async () => {
    const owner = uid();
    const identity = {name: "소라", specialty: "다이빙 강사", tagline:"제주에서 만나요."};
    const site = await startSite(owner,"diver",0,false,identity);
    expect(site.draft).toMatchObject({...identity, career:[], projects:[], services:[], about:""});
    expect(imageIds(site.draft)).toHaveLength(1);
    const content = {...site.draft,career:[{period:"2023",title:"제주 스튜디오 오픈"}]};
    const slug = "personal-" + crypto.randomUUID().slice(0,8);
    await saveSite(owner,content,site.revision,slug);
    expect((await getPublicSite(slug))?.content).toEqual(content);
  });
  it("숨긴 작업물과 일정을 초안에만 유지하고 다시 공개한다",async()=>{
    const owner = uid();
    const {draft,revision} = await startSite(owner,"diver",0);
    const slug = "hidden-"+crypto.randomUUID().slice(0,8);
    const hidden:SiteContent = {...draft,navigation:{...draft.navigation!,hidden:["projects","schedule"]}};
    const saved = await saveSite(owner,hidden,revision,slug);
    expect((await getSite(owner)).draft).toEqual(hidden);
    const published = (await getPublicSite(slug))!.content;
    expect(published.schedule).toEqual([]);
    expect(published.projects).toEqual([]);
    expect(imageIds(published)).not.toContain(draft.projects[0].image!.id);
    await saveSite(owner,draft,saved.revision,slug);
    expect((await getPublicSite(slug))!.content).toEqual(draft);
  });
  it.each(["workshop", "bookclub", "cafe", "chef", "diver", "director", "trainer"])("%s의 디자인·글·사진을 독립된 초안으로 복사하고 수정·공개한다", async exampleSlug => {
    const owner = uid(); const example = EXAMPLES.find(item => item.slug === exampleSlug)!;
    const before = structuredClone(example);
    const site = await startSite(owner, exampleSlug, 0);
    expect(site.status).toBe("draft"); expect(site.published).toBeNull();
    expect(site.draft.layout).toEqual(example.content.layout); expect(site.draft.color).toBe(example.content.color);
    expect(site.draft.name).toBe(example.content.name); expect(site.draft.about).toBe(example.content.about);
    expect(site.draft.projects.map(item => [item.title, item.description])).toEqual(example.content.projects.map(item => [item.title, item.description]));
    expect(site.draft.phone).toBe(""); expect(site.draft.kakao).toBe(""); expect(site.draft.links).toEqual([]);
    expect(contentSchema.safeParse(site.draft).success).toBe(true); expect(publishIssues(site.draft)).toEqual([]);
    const ids = imageIds(site.draft); expect(ids).toHaveLength(4);
    for (const id of ids) {
      expect(imageIds(example.content)).not.toContain(id);
      expect((await admin().db.doc(`sites/${owner}/media/${id}`).get()).data()?.state).toBe("ready");
      const [data] = await admin().bucket.file(`users/${owner}/media/${id}`).download(); expect(data.length).toBeGreaterThan(1000);
    }
    const own = { ...site.draft, name: "내가 만든 홈페이지", projects: site.draft.projects.slice(0, 2) };
    const saved = await saveSite(owner, own, site.revision);
    expect((await getSite(owner)).draft).toEqual(own);
    const slug = `copy-${crypto.randomUUID().slice(0, 8)}`;
    const published = await saveSite(owner, own, saved.revision, slug);
    expect((await getPublicSite(slug))?.content).toEqual(own); expect(example).toEqual(before);
    await unpublishSite(owner, published.revision);
  });
  it("기존 초안 교체에는 명시적 선택이 필요하고 공개본과 주소를 보존한다", async () => {
    const owner = uid(), slug = `keep-${crypto.randomUUID().slice(0, 8)}`;
    const original = await saveSite(owner, await validContent(owner), 0, slug);
    await expect(startSite(owner, "workshop", original.revision)).rejects.toThrow("먼저 확인");
    const replaced = await startSite(owner, "workshop", original.revision, true);
    expect(replaced.draft.name).toBe("주말의 작업실"); expect(replaced.slug).toBe(slug);
    expect(replaced.published).toEqual(original.published); expect(replaced.status).toBe("published");
    expect((await getPublicSite(slug))?.content).toEqual(original.published);
    await expect(startSite(owner, "bookclub", original.revision, true)).rejects.toThrow("다른 창");
    await expect(saveSite(uid(), replaced.draft, 0)).rejects.toThrow("사진 등록");
    await unpublishSite(owner, replaced.revision);
  });
  it("유효하지 않은 예시로 초안을 만들지 않는다", async () => {
    const owner = uid(); await expect(startSite(owner, "../../secret", 0)).rejects.toThrow("예시를 찾지");
    expect((await getSite(owner)).revision).toBe(0);
  });
});
async function validContent(owner: string): Promise<SiteContent> {
  const hero = { id: crypto.randomUUID(), width: 1200, height: 900 };
  await admin().db.doc(`sites/${owner}/media/${hero.id}`).set({ state: "ready", image: hero });
  return { ...EMPTY_CONTENT, name: "온결인테리어", industry: "인테리어", region: "수원·용인·화성", tagline: "주방과 욕실, 생활에 맞게 새롭게.", phone: "010-0000-0000", hero };
}
describe("실제 Firestore 트랜잭션", () => {
  it("서로 다른 작업 사진 60장과 일정 50건이 함께 있는 초안을 공개하고 다시 읽는다",async()=>{
    const owner = uid(), slug = "full-"+crypto.randomUUID().slice(0,8);
    const base = await validContent(owner);
    const db = admin().db;
    const batch = db.batch();
    const projects = Array.from({length:60},()=>{
      const image = { id: crypto.randomUUID(),width:1600,height:900 };
      batch.set(db.doc(`sites/${owner}/media/${image.id}`),{image,state:"ready",library:true});
      return {id:crypto.randomUUID(),image,title:"작업".repeat(25),description:"사진".repeat(100)};
    });
    await batch.commit();
    const schedule = Array.from({length:50},()=>({
      id:crypto.randomUUID(),date:"2027-03-20",until:"2027-03-21",start:"10:00",end:"13:00",
      place:"제주".repeat(40),title:"강습".repeat(35),detail:"일정".repeat(150),url:"https://example.org/"+"a".repeat(480),status:"open",
    }));
    const profile = contentSchema.parse({...base,projects,schedule,gallery:"tiles"});
    const draft = await saveSite(owner,profile,0);
    await saveSite(owner,draft.draft,draft.revision,slug);
    expect((await getPublicSite(slug))?.content).toEqual(profile);
    expect((await getSite(owner)).draft).toEqual(profile);
  });
  it("사진 구도를 초안과 공개본에 따로 보존하고 교체한 사진도 보관한다", async () => {
    const owner = uid(), slug = `crop-${crypto.randomUUID().slice(0, 8)}`;
    const old = await validContent(owner);
    const published = await saveSite(owner, old, 0, slug);
    const crop = { x: 22, y: 70, zoom: 1.8, fit: "contain" as const };
    const modified = { ...old, hero: { ...old.hero!, crop } };
    const saved = await saveSite(owner, modified, published.revision);
    expect((await getSite(owner)).draft.hero?.crop).toEqual(crop);
    expect((await getPublicSite(slug))?.content.hero).toEqual(old.hero);
    const next = await saveSite(owner, modified, saved.revision, slug);
    expect((await getPublicSite(slug))?.content.hero?.crop).toEqual(crop);
    await saveSite(owner, { ...modified, hero: null }, next.revision);
    expect((await admin().db.doc(`sites/${owner}/media/${old.hero!.id}`).get()).data()?.library).toBe(true);
    expect((await getPublicSite(slug))?.content.hero?.crop).toEqual(crop);
    await expect(saveSite(uid(), modified, 0)).rejects.toThrow("사진 등록");
  });
  it("개인 포트폴리오를 전화번호와 지역 없이 저장·공개한다", async () => {
    const owner = uid(), slug = `person-${crypto.randomUUID().slice(0, 8)}`;
    const content = { ...await validContent(owner), industry: "이력서·포트폴리오" as const, name: "김하늘", region: "", phone: "", kakao: "" };
    const draft = await saveSite(owner, content, 0);
    await saveSite(owner, draft.draft, draft.revision, slug);
    expect((await getPublicSite(slug))?.content).toEqual(content);
  });
  it("영역별 모양을 초안과 공개본에 독립적으로 보존한다", async () => {
    const owner = uid(), slug = `layout-${crypto.randomUUID().slice(0, 8)}`;
    const content = { ...await validContent(owner), layout: { top: "cover", middle: "gallery", bottom: "banner" } as const };
    const saved = await saveSite(owner, content, 0);
    expect((await getSite(owner)).draft.layout).toEqual(content.layout);
    const published = await saveSite(owner, saved.draft, saved.revision, slug);
    const edited = await saveSite(owner, { ...content, layout: { top: "centered", middle: "story", bottom: "card" } }, published.revision);
    expect((await getPublicSite(slug))?.content.layout).toEqual(content.layout);
    await saveSite(owner, edited.draft, edited.revision, slug);
    expect((await getPublicSite(slug))?.content.layout).toEqual(edited.draft.layout);
    expect((await getPublicSite(slug))?.content.hero).toEqual(content.hero);
  });
  it("입력 중인 주소도 초안에 저장하지만 예약은 공개 시에만 한다", async () => {
    const owner = uid(); const address = `draft-${crypto.randomUUID().slice(0, 8)}`;
    await saveSite(owner, EMPTY_CONTENT, 0, undefined, address);
    expect((await getSite(owner)).draftSlug).toBe(address);
    expect((await admin().db.doc(`slugs/${address}`).get()).exists).toBe(false);
  });
  it("목록은 최초 공개일 최신순 12개와 다음 페이지로 나누고 중복하지 않는다", async () => {
    const owner = uid(), content = await validContent(owner), prefix = `page-${crypto.randomUUID().slice(0, 6)}`;
    const refs = Array.from({ length: 13 }, (_, i) => admin().db.doc(`publicSites/${prefix}-${i}`));
    try {
      await Promise.all(refs.map((ref, i) => ref.set({ ownerId: owner, slug: ref.id, content, firstPublishedAt: `2099-01-${String(i + 1).padStart(2, "0")}T00:00:00.000Z`, publishedAt: new Date().toISOString() })));
      const first = await listPublicSites(); expect(first.items).toHaveLength(12); expect(first.items[0].slug).toBe(`${prefix}-12`); expect(first.cursor).toBeTruthy();
      const second = await listPublicSites(first.cursor); expect(second.items[0].slug).toBe(`${prefix}-0`);
      expect(second.items.some(s => first.items.some(p => p.slug === s.slug))).toBe(false);
    } finally { await Promise.all(refs.map(ref => ref.delete())); }
  });
  it("미완성 저장/재조회, 공개본 분리, 업데이트, 비공개, 재공개", async () => {
    const owner = uid(), slug = `s-${crypto.randomUUID().slice(0, 10)}`;
    const draft = await saveSite(owner, { ...EMPTY_CONTENT, name: "작성 중" }, 0);
    expect((await getSite(owner)).draft.name).toBe("작성 중"); expect(draft.status).toBe("draft");
    const content = await validContent(owner);
    const published = await saveSite(owner, content, 1, slug);
    expect((await getPublicSite(slug))?.content).toEqual(content);
    const edited = await saveSite(owner, { ...content, name: "새 업체명" }, published.revision);
    expect((await getPublicSite(slug))?.content.name).toBe(content.name);
    const updated = await saveSite(owner, edited.draft, edited.revision, slug);
    expect((await getPublicSite(slug))?.content.name).toBe("새 업체명"); expect(updated.firstPublishedAt).toBe(published.firstPublishedAt);
    const hidden = await unpublishSite(owner, updated.revision);
    expect(await getPublicSite(slug)).toBeNull(); expect((await listPublicSites()).items.some(s => s.slug === slug)).toBe(false);
    expect((await admin().db.doc(`slugs/${slug}`).get()).data()?.ownerId).toBe(owner);
    const again = await saveSite(owner, hidden.draft, hidden.revision, slug);
    expect(again.status).toBe("published"); expect(again.firstPublishedAt).toBe(published.firstPublishedAt);
  });
  it("두 계정이 같은 주소를 동시에 공개하면 하나만 성공", async () => {
    const a = uid(), b = uid(), slug = `race-${crypto.randomUUID().slice(0, 8)}`;
    const [ca, cb] = await Promise.all([validContent(a), validContent(b)]);
    const results = await Promise.allSettled([saveSite(a, ca, 0, slug), saveSite(b, cb, 0, slug)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
  });
  it("동일 계정의 두 탭에서 동시에 다른 주소로 공개해도 한 사이트만 생성", async () => {
    const owner = uid(), content = await validContent(owner); const s1 = `one-${crypto.randomUUID().slice(0, 8)}`, s2 = `two-${crypto.randomUUID().slice(0, 8)}`;
    const result = await Promise.allSettled([saveSite(owner, content, 0, s1), saveSite(owner, content, 0, s2)]);
    expect(result.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const sites = await Promise.all([getPublicSite(s1), getPublicSite(s2)]); expect(sites.filter(Boolean)).toHaveLength(1);
  });
  it("타 계정 사진을 참조하거나 오래된 초안을 덮어쓰지 못한다", async () => {
    const a = uid(), b = uid(), ca = await validContent(a);
    await expect(saveSite(b, ca, 0)).rejects.toThrow("사진 등록");
    await saveSite(a, ca, 0); await expect(saveSite(a, ca, 0)).rejects.toThrow("다른 창");
  });
  it("일반 발행 요청으로 주소 변경을 우회하거나 다른 회원의 비공개 주소를 쓸 수 없다", async () => {
    const a = uid(), b = uid(), ca = await validContent(a), cb = await validContent(b); const slug = `fixed-${crypto.randomUUID().slice(0, 8)}`;
    const site = await saveSite(a, ca, 0, slug);
    await expect(saveSite(a, ca, site.revision, `${slug}-new`)).rejects.toMatchObject({ status: 409 });
    expect((await getSite(a)).slug).toBe(slug);
    expect(await getPublicSite(`${slug}-new`)).toBeNull();
    await unpublishSite(a, site.revision); await expect(saveSite(b, cb, 0, slug)).rejects.toThrow("사용 중");
  });
  it("삭제 전의 오래된 창이 같은 계정의 새 홈페이지를 덮어쓰거나 삭제하지 못한다", async () => {
    const owner = uid();
    const previous = await saveSite(owner, { ...EMPTY_CONTENT, name: "이전 초안" }, 0);
    await deleteSite(owner, previous.revision);
    const next = await saveSite(owner, { ...EMPTY_CONTENT, name: "새 초안" }, 0);
    await expect(saveSite(owner, previous.draft, previous.revision)).rejects.toMatchObject({ status: 409 });
    await expect(deleteSite(owner, previous.revision)).rejects.toMatchObject({ status: 409 });
    expect(await getSite(owner)).toEqual(next);
    await deleteSite(owner, next.revision);
    const third = await startSite(owner, null, 0);
    expect(third.revision).toBeGreaterThan(next.revision);
    await deleteSite(owner, third.revision);
  });
  it("이전 사이트 정리가 시작되기 직전에 새로 등록한 사진과 파생 파일은 삭제하지 않는다", async () => {
    const owner = uid();
    const { db, bucket } = admin();
    const previous = await startSite(owner, "cafe", 0);
    const image = { id: crypto.randomUUID(), width: 50, height: 50 };
    const doc = db.doc(`sites/${owner}/media/${image.id}`);
    const original = bucket.file(`users/${owner}/media/${image.id}`);
    const thumb = bucket.file(original.name + "-thumb");
    // Deterministically simulate a second tab uploading just after the commit.
    const transact = db.runTransaction.bind(db);
    const commit = vi.spyOn(db, "runTransaction").mockImplementationOnce(async (fn) => {
      const result = await transact(fn);
      await original.save("new", {resumable:false});
      await thumb.save("small", {resumable:false});
      await doc.create({ image, state:"ready", library:true });
      return result;
    });
    try {
      await deleteSite(owner, previous.revision);
      expect((await doc.get()).get("state")).toBe("ready");
      expect((await original.exists())[0]).toBe(true);
      expect((await thumb.exists())[0]).toBe(true);
      const next = await saveSite(owner, { ...EMPTY_CONTENT, hero:image }, 0);
      await deleteSite(owner, next.revision);
      expect((await thumb.exists())[0]).toBe(false);
    } finally {
      commit.mockRestore();
      await doc.delete();
      await Promise.all([original, thumb].map(file => file.delete({ignoreNotFound:true})));
    }
  });
  it("홈페이지 삭제는 공개본·초안·사진을 지우고 주소는 같은 계정만 다시 쓸 수 있다", async () => {
    const owner = uid(), other = uid(), slug = `delete-${crypto.randomUUID().slice(0, 8)}`;
    const site = await startSite(owner, "cafe", 0); const ids = imageIds(site.draft);
    const published = await saveSite(owner, site.draft, site.revision, slug);
    await expect(deleteSite(owner, site.revision)).rejects.toThrow("다른 창");
    const deleted = await deleteSite(owner, published.revision);
    expect(deleted.revision).toBe(0); expect(await getSite(owner)).toEqual(deleted); expect(await getPublicSite(slug)).toBeNull();
    for (const id of ids) {
      expect((await admin().db.doc(`sites/${owner}/media/${id}`).get()).exists).toBe(false);
      expect((await admin().bucket.file(`users/${owner}/media/${id}`).exists())[0]).toBe(false);
    }
    await expect(saveSite(other, await validContent(other), 0, slug)).rejects.toThrow("사용 중");
    expect((await saveSite(owner, await validContent(owner), 0, slug)).status).toBe("published");
  });
  it("초안 사진 삭제는 공개본 이미지 참조를 보존", async () => {
    const owner = uid(), content = await validContent(owner), slug = `image-${crypto.randomUUID().slice(0, 8)}`;
    const site = await saveSite(owner, content, 0, slug); await saveSite(owner, { ...content, hero: null }, site.revision);
    expect((await getPublicSite(slug))?.content.hero).toEqual(content.hero); expect((await admin().db.doc(`sites/${owner}/media/${content.hero!.id}`).get()).exists).toBe(true);
  });
});

describe("홈페이지와 독립적인 일정 관리",()=>{
  const make=(title:string)=>({...blankEvent("2027-05-09"),title});
  it("선택한 일정만 즉시 반영하고 글, 이미지, 다른 일정의 비공개 편집을 보호한다",async()=>{
    const owner=uid(),slug="plan-"+crypto.randomUUID().slice(0,8);
    const original={...await validContent(owner),schedule:[make("수업"),make("촬영")]};
    const first=await saveSite(owner,original,0,slug);
    const draft={...original,hero:null,name:"아직 공개하지 않을 초안",schedule:[original.schedule[0],{...original.schedule[1],title:"다른 초안"}]};
    const edited=await saveSite(owner,draft,first.revision);
    const event={...original.schedule[0],title:"수정한 수업",status:"closed" as const};
    const change={action:"save" as const,entry:event,publish:true,revision:edited.revision};
    const saved=await changeSchedule(owner,change);
    expect(saved.revision).toBe(edited.revision+1);
    expect(saved.firstPublishedAt).toBe(first.firstPublishedAt);
    expect(saved.draft).toEqual({...draft,schedule:[event,draft.schedule[1]]});
    expect(saved.published).toEqual({...original,schedule:[event,original.schedule[1]]});
    expect((await getPublicSite(slug))?.content).toEqual(saved.published);
    expect(scheduleRows(saved).filter(row=>row.changed).map(row=>row.entry.title)).toEqual(["다른 초안"]);
    await expect(changeSchedule(owner,change)).rejects.toThrow("다른 창");
    const pending=make("연습");
    const updated=await changeSchedule(owner,{...change,entry:pending,publish:false,revision:saved.revision});
    expect(updated.publishedAt).toBe(saved.publishedAt);
    expect(updated.draft.schedule).toHaveLength(3);
    expect((await getPublicSite(slug))?.content).toEqual(saved.published);
    const removed=await changeSchedule(owner,{action:"delete",id:event.id,revision:updated.revision});
    expect(removed.draft.schedule).toEqual([draft.schedule[1],pending]);
    expect((await getPublicSite(slug))?.content.schedule).toEqual([original.schedule[1]]);
    await unpublishSite(owner,removed.revision);
  });
  it("초안에서 먼저 삭제한 공개 일정도 찾아서 제거하고 비공개 전환 후에는 자동 공개하지 않는다",async()=>{
    const owner=uid(),slug="plan-"+crypto.randomUUID().slice(0,8);
    const entry=make("개별 상담");
    const original={...await validContent(owner),scheduleView:"calendar" as const};
    const first=await saveSite(owner,original,0,slug);
    const added=await changeSchedule(owner,{action:"save",revision:first.revision,entry,publish:true});
    expect((await getPublicSite(slug))?.content.schedule).toEqual([entry]);
    const edited=await saveSite(owner,original,added.revision);
    expect(scheduleRows(edited)[0].onlyPublic).toBe(true);
    const result=await changeSchedule(owner,{action:"delete",revision:edited.revision,id:entry.id});
    expect((await getPublicSite(slug))?.content.schedule).toEqual([]);
    const off=await unpublishSite(owner,result.revision);
    await expect(changeSchedule(owner,{action:"save",revision:off.revision,entry,publish:true})).rejects.toThrow("먼저 공개");
    await changeSchedule(owner,{action:"save",revision:off.revision,entry,publish:false});
    const next=await getSite(owner);
    expect(next.status).toBe("private");
    expect(next.revision).toBe(off.revision+1);
    expect(next.draft.schedule).toEqual([entry]);
    expect(await getPublicSite(slug)).toBeNull();
  });
  it("달력이 없는 초안에서는 추가를 막고 초안에만 달력이 있으면 비공개로 일정을 추가한다",async()=>{
    const owner=uid(),slug="plan-"+crypto.randomUUID().slice(0,8);
    const content=await validContent(owner);
    const first=await saveSite(owner,content,0,slug);
    const entry=make("새 수업");
    for (const publish of [false,true])
      await expect(changeSchedule(owner,{action:"save",revision:first.revision,entry,publish})).rejects.toThrow("홈페이지에 달력을 추가");
    const draft=await saveSite(owner,{...content,scheduleView:"calendar"},first.revision);
    await expect(changeSchedule(owner,{action:"save",revision:draft.revision,entry,publish:true})).rejects.toThrow("공개된 홈페이지");
    const changed=await changeSchedule(owner,{action:"save",revision:draft.revision,entry,publish:false});
    expect(changed.draft.schedule).toEqual([entry]);
    expect(changed.published).toEqual(first.published);
    expect((await getPublicSite(slug))?.content.schedule??[]).toEqual([]);
    await unpublishSite(owner,changed.revision);
  });
  it("공개본 만료 시 방문자 반영을 막고 초안 추가와 수정은 허용한다", async()=>{
    const owner=uid(),slug="plan-"+crypto.randomUUID().slice(0,8);
    const entry=make("기존 수업");
    const first=await saveSite(owner,{...await validContent(owner),schedule:[entry]},0,slug);
    await admin().db.doc("publicSites/"+slug).update({accessUntil:Date.now()-1});
    const plan={...make("복제"),bookingCapacity:3};
    await expect(changeSchedule(owner,{action:"save",revision:first.revision,entry:plan,publish:true})).rejects.toThrow("공개 상태");
    const added=await changeSchedule(owner,{action:"save",revision:first.revision,entry:plan,publish:false});
    expect(added.draft.schedule).toEqual([entry,plan]);
    const edit=await changeSchedule(owner,{action:"save",revision:added.revision,entry:{...entry,title:"연기"},publish:false});
    expect(edit.draft.schedule?.[0].title).toBe("연기");
    await unpublishSite(owner,edit.revision);
  });
  it("일정이 숨겨져 있거나 가득 찬 경우 새 일정을 공개하지 않는다",async()=>{
    const owner=uid(),slug="plan-"+crypto.randomUUID().slice(0,8);
    const content=contentSchema.parse({...await validContent(owner),
      navigation:{hidden:["schedule"],mode:"tabs",names:{},order:["schedule","about","career","services","projects"]}});
    const site=await saveSite(owner,content,0,slug);
    const entry=make("비공개 수업");
    for (const publish of [true,false])
      await expect(changeSchedule(owner,{action:"save",revision:site.revision,entry,publish})).rejects.toThrow("홈페이지에 달력을 추가");
    expect((await getSite(owner)).revision).toBe(site.revision);
    expect((await getPublicSite(slug))?.content.schedule).toEqual([]);
    const full=await saveSite(owner,{...await validContent(owner),schedule:Array.from({length:50},()=>make("수업"))},site.revision,slug);
    await expect(changeSchedule(owner,{action:"save",revision:full.revision,entry,publish:false})).rejects.toThrow("50개");
    expect((await getSite(owner)).revision).toBe(full.revision);
    await unpublishSite(owner,full.revision);
  });
});
