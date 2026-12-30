import { demoGoogleAccount } from "../scripts/demo-google.mjs";
import { admin } from "@/lib/server/firebase";
import {POLICY} from "@/lib/subscription";
import {CONTENT_POLICY} from "@/lib/content-policy";
import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { EMPTY_CONTENT, type SiteImage, type SiteRecord } from "@/lib/schema";
import { insertSection, toggleSection, updateSection } from "@/lib/section-edit";
const base = process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3000";
type Account = { idToken: string; localId: string; email: string; cookie: string };
let a: Account, b: Account;
async function account(): Promise<Account> {
  const email = `http-${crypto.randomUUID()}@example.test`;
  const user = await demoGoogleAccount(email);
  const session = await fetch(`${base}/api/session`, { method: "POST", body:JSON.stringify({version:POLICY,terms:true,privacy:true,age14:true}), headers: { Origin: base, Authorization: `Bearer ${user.idToken}` } });
  expect(session.status).toBe(200); return { ...user, email, cookie: session.headers.get("set-cookie")!.split(";")[0] };
}
function request(user: Account, path: string, method = "GET", body?: unknown) { return fetch(base + path, { method, headers: { Origin: base, Authorization: `Bearer ${user.idToken}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(path==="/api/site/publish"?{trial:POLICY,rights:CONTENT_POLICY,...body as object}:body) }) }); }
async function upload(user: Account, color = "#526449", dimensions = { width: 450, height: 900 }): Promise<SiteImage> {
  const data = await sharp({ create: { ...dimensions, channels: 3, background: color } }).png().toBuffer();
  const response = await fetch(`${base}/api/media/upload`, { method: "POST", headers: { Origin: base, Authorization: `Bearer ${user.idToken}`, "Content-Type": "image/png", "X-Image-Id": crypto.randomUUID() }, body: new Uint8Array(data) });
  expect(response.status).toBe(200); return response.json();
}
beforeAll(async () => {
  if (process.env.FIREBASE_PROJECT_ID !== "demo-woori") throw new Error("로컬 에뮬레이터 전용 테스트입니다.");
  [a, b] = await Promise.all([account(), account()]);
});
describe("브라우저가 사용하는 실제 HTTP 흐름", () => {
  it("동의 전에는 회원 API를 차단하고 동의가 구독·관리 권한을 부여하지 않는다",async()=>{
    const u = await demoGoogleAccount("consent-"+crypto.randomUUID()+"@example.test");
    expect((await request(u,"/api/site")).status).toBe(403);
    expect((await request(u,"/api/session","POST",{terms:true,privacy:false,age14:true,version:POLICY})).status).toBe(400);
    expect((await request(u,"/api/session","POST",{terms:true,privacy:true,age14:true,version:POLICY})).status).toBe(200);
    expect((await request(u,"/api/admin","POST",{action:"list"})).status).toBe(403);
    expect((await request(u,"/api/admin","POST",{action:"overview"})).status).toBe(403);
    expect((await request(u,"/api/admin","POST",{action:"note",uid:a.localId,note:"메모",requestId:crypto.randomUUID()})).status).toBe(403);
    expect(await (await request(u,"/api/subscription")).json()).not.toHaveProperty("uid");
    expect((await request(u,"/api/subscription","POST",{action:"grant",version:0,days:30})).status).toBe(400);
    expect((await (await request(u,"/api/subscription")).json()).state).toBe("free");
    const hero=await upload(u);
    const slug="check-"+crypto.randomUUID().slice(0,8);
    const content={...EMPTY_CONTENT,name:"체험 검증",industry:"기타",tagline:"첫 공개",hero};
    const pub=async (revision:number,trial?:string,rights:string|null=CONTENT_POLICY)=>fetch(base+"/api/site/publish",{method:"POST",headers:{Origin:base,Authorization:"Bearer "+u.idToken,"Content-Type":"application/json"},body:JSON.stringify({revision,slug,content,trial,rights:rights??undefined})});
    expect((await pub(0,POLICY,null)).status).toBe(400);
    expect((await pub(0,POLICY,"old-policy")).status).toBe(400);
    expect((await pub(0)).status).toBe(402);
    expect((await pub(0,POLICY)).status).toBe(200);
    const photo=base+"/api/media/"+u.localId+"/"+hero.id+"?site="+slug;
    expect((await fetch(photo)).status).toBe(200);
    expect((await request(u,"/api/subscription","POST",{action:"cancel",version:1})).status).toBe(200);
    expect((await fetch(photo)).status).toBe(404);
    expect((await fetch(base+"/"+slug)).status).toBe(404);
    expect((await pub(1,POLICY)).status).toBe(402);
    expect((await (await request(u,"/api/site")).json()).draft.name).toBe(content.name);
  },30000);
  it("버전 조회·복원·삭제가 계정별로 분리되고 현재 수정과 충돌하면 초안이 보존된다", async () => {
    const owner = await account();
    const path = "/api/site/versions";
    const first = { ...EMPTY_CONTENT, name: "첫 초안", tagline: "처음 쓴 글" };
    const save = async (content: typeof first, revision: number) => {
      const response = await request(owner, "/api/site", "PUT", { content, revision });
      expect(response.status).toBe(200);
      return (await response.json()) as SiteRecord;
    };
    const draft = await save(first, 0);
    const copy = await request(owner, path, "POST", { action: "keep", revision: draft.revision });
    expect(copy.status).toBe(200);
    const saved = (await copy.json()) as SiteRecord;
    const id = saved.versions![0].id;
    const preview = await request(owner, path + "?id=" + id);
    expect(preview.headers.get("cache-control")).toContain("no-store");
    expect(await preview.json()).toEqual({ draft: draft.draft });
    expect((await request(b, path + "?id=" + id)).status).toBe(404);
    const edited = await save({ ...first, name: "새 초안" }, draft.revision);
    const restore = (revision: number) => request(owner, path, "POST", { action: "restore", revision, id });
    expect((await restore(draft.revision)).status).toBe(409);
    expect((await (await request(owner, "/api/site")).json()).draft).toEqual(edited.draft);
    const result = await restore(edited.revision);
    expect(result.status).toBe(200);
    const restored = (await result.json()) as SiteRecord;
    expect(restored.draft).toEqual(draft.draft);
    expect(restored.published).toBeNull();
    expect(restored.versions?.[0]).toMatchObject({ reason: "restored", name: "새 초안" });
    const remove = { action: "delete", id, revision: restored.revision };
    expect((await request(b, path, "POST", remove)).status).toBe(404);
    expect((await request(owner, path, "POST", { ...remove, ownerId: "another" })).status).toBe(400);
    expect((await request(owner, path, "POST", { ...remove, revision: edited.revision })).status).toBe(409);
    const removed = await request(owner, path, "POST", remove);
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ ...restored, versions: restored.versions!.slice(0, 1) });
    expect((await request(owner, path + "?id=" + id)).status).toBe(404);
    expect((await request(owner, path, "POST", remove)).status).toBe(404);
    expect((await request(owner, path + "?id=" + restored.versions![0].id)).status).toBe(200);
    expect((await (await request(owner, "/api/site")).json()).draft).toEqual(restored.draft);
  });

  it("추가 영역을 숨겨 공개하면 HTML·초기 데이터·사진에서 빠지고 초안에는 보존된다", async () => {
    const owner = await account();
    const [hero, photo] = await Promise.all([upload(owner), upload(owner, "#765100")]);
    const slug = "draft-" + crypto.randomUUID().slice(0, 10);
    const { content, id } = insertSection({
      ...EMPTY_CONTENT, hero, name: "기록 공방", tagline: "목공예 작업실", industry: "기타",
    }, "about", "hero");
    const draft = updateSection(content, id, view => ({
      ...view, about: "출시 전 작품 이야기", sectionPhotos: { about: photo },
    }));
    const hidden = toggleSection(draft, id);
    const missing=await request(owner,"/api/site/publish","POST",{content:hidden,revision:0,slug,rights:undefined});
    expect(missing.status).toBe(400);
    const blocked = await request(owner,"/api/site/publish","POST",{content:{...hidden,tagline:"사설 토토 회원 모집"},revision:0,slug});
    expect(blocked.status).toBe(400);
    expect((await blocked.json()).error).toContain("불법 도박");
    const result = await request(owner, "/api/site/publish", "POST", { content: hidden, revision: 0, slug });
    expect(result.status).toBe(200);
    const saved: SiteRecord = await result.json();
    expect(saved.draft.blocks).toEqual(draft.blocks);
    expect(saved.publicationCheck?.policy).toBe(CONTENT_POLICY);
    const rejected = await request(owner,"/api/site/publish","POST",{content:{...hidden,tagline:"카드 비밀번호를 문자로 보내주세요"},revision:saved.revision,slug});
    expect(rejected.status).toBe(400);
    expect((await rejected.json()).error).toContain("인증 정보");
    const report={requestId:crypto.randomUUID(),contact:"rights@example.test",reason:"사칭·사기",message:"피해 의심 상황을 신고합니다.",slug,consent:"report-v1",website:""};
    for(let i=0;i<2;i++){
      const response=await fetch(base+"/api/reports",{method:"POST",headers:{"Content-Type":"application/json",Origin:base},body:JSON.stringify(report)});
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({received:true});
    }
    expect((await request(owner,"/api/admin","POST",{action:"quotes",reports:true})).status).toBe(403);
    expect(saved.published?.blocks).toEqual([]);
    const url = base + "/" + slug;
    const media = base + "/api/media/" + owner.localId + "/" + photo.id + "?size=thumb&site=" + slug;
    const visitor = await fetch(url);
    expect(visitor.status).toBe(200);
    expect(visitor.headers.get("cache-control")).toContain("no-store");
    const markup = await visitor.text();
    expect(markup).toContain("/service/report?site="+slug);
    expect(markup).not.toContain("rights@example.test");
    expect(markup).not.toContain("publicationCheck");
    expect(markup).toContain("기록 공방");
    expect(markup).not.toContain("출시 전 작품 이야기");
    expect(markup).not.toContain(photo.id);
    expect(markup).not.toContain(id);
    expect((await fetch(media)).status).toBe(404);
    const changed = await request(owner, "/api/site", "PUT", { content: draft, revision: saved.revision });
    expect(changed.status).toBe(200);
    expect(await (await fetch(url)).text()).not.toContain(photo.id);
    const updated = await request(owner, "/api/site/publish", "POST", {
      content: draft, revision: (await changed.json()).revision, slug,
    });
    expect(updated.status).toBe(200);
    expect(await (await fetch(url)).text()).toContain("출시 전 작품 이야기");
    expect((await fetch(media)).status).toBe(200);
  }, 30000);
  it("공개한 작은 사진은 확대 없이 AVIF와 WebP를 구분하고 비공개 전환 후 캐시도 차단한다", async () => {
    const owner = await account();
    const hero = await upload(owner);
    const photo = await upload(owner, "#904321", { width: 400, height: 320 });
    const slug = "mini-" + crypto.randomUUID().slice(0, 10);
    const { content, id } = insertSection({
      ...EMPTY_CONTENT, name: "계절 식탁", tagline: "여름의 맛", industry: "기타", hero,
    }, "about", "hero");
    const draft = updateSection(content, id, (view) => ({
      ...view, about: "이번 주의 요리", sectionPhotos: { about: photo },
    }));
    const url = base + "/api/media/" + owner.localId + "/" + photo.id + "?size=thumb&site=" + slug;
    const Accept = "image/avif,image/webp,*/*";
    expect((await fetch(url, { headers: { Accept } })).status).toBe(404);
    const publish = await request(owner, "/api/site/publish", "POST", { content: draft, revision: 0, slug });
    expect(publish.status).toBe(200);
    const site = await publish.json() as SiteRecord;
    const [thumb, again] = await Promise.all([fetch(url, { headers: { Accept } }), fetch(url, { headers: { Accept } })]);
    expect(thumb.status).toBe(200);
    expect(thumb.headers.get("content-type")).toBe("image/avif");
    expect(thumb.headers.get("vary")).toContain("Accept");
    expect(thumb.headers.get("cache-control")).toContain("no-cache");
    const data = Buffer.from(await thumb.arrayBuffer());
    expect(data.equals(Buffer.from(await again.arrayBuffer()))).toBe(true);
    expect(await sharp(data).metadata()).toMatchObject({ format: "heif", width: 400, height: 320 });
    const tag = thumb.headers.get("etag")!;
    expect(tag).toBeTruthy();
    const headers = { Accept, "If-None-Match": tag };
    expect((await fetch(url, { headers })).status).toBe(304);
    const webp = await fetch(url, { headers: { ...headers, Accept: "image/webp,image/avif;q=0" } });
    expect(webp.status).toBe(200);
    expect(webp.headers.get("content-type")).toBe("image/webp");
    expect(webp.headers.get("etag")).not.toBe(tag);
    expect(await sharp(Buffer.from(await webp.arrayBuffer())).metadata())
      .toMatchObject({ format: "webp", width: 400, height: 320 });
    const other = await fetch(url.replace("size=thumb", "size=compact"), { headers });
    expect(other.status).toBe(200);
    expect(other.headers.get("content-type")).toBe("image/avif");
    expect(other.headers.get("etag")).not.toBe(tag);
    const big = await fetch(url.replace(photo.id, hero.id), { headers: { Accept } });
    expect(big.headers.get("content-type")).toBe("image/webp");
    expect((await fetch(url.replace(owner.localId, b.localId), { headers })).status).toBe(404);
    expect((await request(owner, "/api/site/unpublish", "POST", { revision: site.revision })).status).toBe(200);
    expect((await fetch(url, { headers })).status).toBe(404);
    const privatePhoto = await fetch(url, { headers: { ...headers, Cookie: owner.cookie } });
    expect(privatePhoto.status).toBe(200);
    expect(privatePhoto.headers.get("cache-control")).toContain("no-store");
  }, 30000);
  it("메인 주소의 최초 응답에 카카오톡과 SNS용 대표 이미지가 포함된다", async () => {
    const headers = { "User-Agent": "Kakaotalk-scrap/1.0" };
    const response = await fetch(base + "/", { headers });
    expect(response.status).toBe(200);
    const head = (await response.text()).split("</head>")[0];
    expect(head).toContain('property="og:site_name" content="이즈마이페이지"');
    expect(head).toContain('property="og:title" content="이즈마이페이지 | 코딩 없이 만드는 나만의 홈페이지"');
    expect(head).toContain('property="og:description" content="코딩 없이 만드는 나만의 홈페이지');
    const canonical = head.match(/property="og:url" content="([^"]+)"/)?.[1];
    expect(new URL(canonical!).href).toBe(new URL("/", base).href);
    expect(head).toContain('property="og:image:width" content="1200"');
    expect(head).toContain('property="og:image:height" content="630"');
    expect(head).toContain('name="twitter:card" content="summary_large_image"');
    const images = Array.from(head.matchAll(/property="og:image" content="([^"]+)"/g), match => match[1]);
    expect(images).toHaveLength(1);
    expect(images[0]).toMatch(/^https?:\/\//);
    expect(new URL(images[0]).origin).toBe(base);
    expect(head).toContain('name="twitter:image" content="' + images[0] + '"');
    const image = await fetch(images[0], { headers, redirect: "error" });
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/jpeg");
    expect(await sharp(Buffer.from(await image.arrayBuffer())).metadata()).toMatchObject({format:"jpeg",width:1200,height:630});
  });
  it("브라우저에서 최적화한 WebP는 재압축하지 않고 전송 한도와 메타데이터 제거를 지킨다", async()=>{
    const owner=await account();
    const send=(image:Buffer)=>fetch(base+"/api/media/upload",{method:"POST",headers:{
      Origin:base,Authorization:"Bearer "+owner.idToken,"Content-Type":"image/webp","X-Image-Id":crypto.randomUUID()
    },body:new Uint8Array(image)});
    const load=async (image:Buffer)=>{
      const result=await send(image);
      expect(result.status).toBe(200);
      const info=await result.json();
      const file=await fetch(base+"/api/media/"+owner.localId+"/"+info.id,{headers:{Cookie:owner.cookie}});
      expect(file.status).toBe(200);
      return Buffer.from(await file.arrayBuffer());
    };
    const input=sharp({create:{width:3200,height:800,channels:3,background:"#b23674"}});
    const clean=await input.clone().webp({quality:94}).toBuffer();
    expect((await load(clean)).equals(clean)).toBe(true);
    const tagged=await input.clone().withMetadata().webp().toBuffer();
    expect((await sharp(tagged).metadata()).exif).toBeDefined();
    expect((await sharp(await load(tagged)).metadata()).exif).toBeUndefined();
    expect((await send(Buffer.alloc(4000001))).status).toBe(413);
  });
  it("카카오톡과 SNS는 공개본의 공유 문구와 전용 사진만 읽고, 초기화하면 홈페이지 정보를 사용한다", async()=>{
    const owner=await account();
    const hero=await upload(owner,"#174ac7"), photo=await upload(owner,"#f22525");
    const slug="share-"+crypto.randomUUID().slice(0,8);
    const content={...EMPTY_CONTENT,hero,name:"한지우",tagline:"브랜드 디자이너",industry:"프리랜서·창작자"};
    const sharing={title:"한지우 작업실",description:"브랜드 디자인과 협업 문의",image:photo};
    const url=base+"/"+slug;
    const raw=base+"/api/media/"+owner.localId+"/"+photo.id;
    const head=async (agent="Kakaotalk-scrap/1.0")=>{
      const res=await fetch(url,{headers:{"User-Agent":agent}});
      expect(res.status).toBe(200);
      return (await res.text()).split("</head>")[0];
    };
    const imageUrl=(html:string)=>{
      const src=html.match(/property="og:image" content="([^"]+)"/)?.[1];
      expect(src?.startsWith(url+"/share/")).toBe(true);
      return src!;
    };
    const custom={...content,sharing};
    const save=async (revision:number,publish:boolean,draft:unknown)=>{
      const res=await request(owner,publish?"/api/site/publish":"/api/site",publish?"POST":"PUT",{content:draft,revision,...(publish?{slug}:{})});
      expect(res.status).toBe(200);
      return (await res.json()) as SiteRecord;
    };
    const draft=await save(0,false,custom);
    expect(draft.draft.sharing).toEqual(sharing);
    expect((await fetch(raw)).status).toBe(404);
    expect((await fetch(url+"/share/1.jpg")).status).toBe(404);
    const published=await save(draft.revision,true,custom);
    const html=await head();
    // Next adds head tracking attributes. Exactly one title must carry the public text.
    expect(Array.from(html.matchAll(/<title\b[^>]*>([^<]*)<\/title>/gi),m=>m[1])).toEqual([sharing.title]);
    expect(html).toContain('name="description" content="'+sharing.description+'"');
    expect(html).toContain('property="og:title" content="'+sharing.title+'"');
    expect(html).toContain('property="og:description" content="'+sharing.description+'"');
    const photoUrl=imageUrl(html);
    const twitter=await head("Twitterbot/1.0");
    expect(twitter).toContain('name="twitter:card" content="summary_large_image"');
    expect(twitter).toContain('name="twitter:image" content="'+photoUrl+'"');
    const jpeg=await fetch(photoUrl);
    expect(jpeg.headers.get("content-type")).toBe("image/jpeg");
    const data=Buffer.from(await jpeg.arrayBuffer());
    expect(await sharp(data).metadata()).toMatchObject({width:1200,height:630});
    expect((await sharp(data).stats()).channels[0].mean).toBeGreaterThan(220);
    const next=await save(published.revision,false,content);
    expect(imageUrl(await head())).toBe(photoUrl);
    const reset=await save(next.revision,true,content);
    const restored=await head();
    expect(restored).toContain('property="og:title" content="'+content.name+'"');
    expect(restored).toContain('property="og:description" content="'+content.tagline+'"');
    const heroUrl=imageUrl(restored);
    expect(heroUrl).not.toBe(photoUrl);
    expect((await fetch(photoUrl)).status).toBe(404);
    expect((await fetch(raw)).status).toBe(404);
    expect((await fetch(heroUrl)).status).toBe(200);
    expect((await request(owner,"/api/site/unpublish","POST",{revision:reset.revision})).status).toBe(200);
    expect((await fetch(heroUrl)).status).toBe(404);
  },60000);
  it("이미지 보관함은 소유자만 조회하며 미배치 사진은 공개하지 않는다", async () => {
    const owner = await account();
    const image = await upload(owner);
    expect((await fetch(`${base}/api/media`)).status).toBe(401);
    const list = await request(owner, "/api/media");
    expect(list.status).toBe(200); expect(list.headers.get("cache-control")).toContain("no-store");
    expect((await list.json()).images).toContainEqual(image);
    expect((await (await request(b, `/api/media?ownerId=${owner.localId}`)).json()).images).not.toContainEqual(image);
    expect((await request(owner, "/api/media?cursor=../invalid")).status).toBe(400);
    const url = `${base}/api/media/${owner.localId}/${image.id}`;
    expect((await fetch(url)).status).toBe(404);
    expect((await fetch(url, { headers: { Cookie: owner.cookie } })).status).toBe(200);
    expect((await fetch(url, { headers: { Cookie: b.cookie } })).status).toBe(404);
    const thumb = url+"?size=thumb";
    expect((await fetch(thumb)).status).toBe(404);
    expect((await fetch(thumb,{headers:{Cookie:b.cookie}})).status).toBe(404);
    const small = await fetch(thumb,{headers:{Cookie:owner.cookie}});
    expect(small.status).toBe(200);
    expect(await sharp(Buffer.from(await small.arrayBuffer())).metadata()).toMatchObject({format:"webp",width:320,height:640});
    const content = { ...EMPTY_CONTENT, hero: { ...image, crop: { x: 25, y: 75, zoom: 2, fit: "cover" } } };
    const savedResponse = await request(owner, "/api/site", "PUT", { content, revision: 0 });
    expect(savedResponse.status).toBe(200); const saved = await savedResponse.json();
    expect((await (await request(owner, "/api/site")).json()).draft.hero.crop).toEqual(content.hero.crop);
    expect((await request(owner, "/api/site", "PUT", { content: { ...content, hero: { ...image, crop: { ...content.hero.crop, zoom: 20 } } }, revision: saved.revision })).status).toBe(400);
    const removed = await request(owner, "/api/site", "PUT", { content: EMPTY_CONTENT, revision: saved.revision });
    expect(removed.status).toBe(200);
    expect((await (await request(owner, "/api/media")).json()).images).toContainEqual(image);
  });
  it("예시 복사는 인증·Origin·소유권을 확인하고 저장·공개한 사진을 제공한다", async () => {
    const owner = await account();
    const payload = { exampleSlug: "workshop", revision: 0 };
    expect((await fetch(`${base}/api/site/start`, { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify(payload) })).status).toBe(401);
    expect((await fetch(`${base}/api/site/start`, { method: "POST", headers: { Origin: "https://evil.example", Authorization: `Bearer ${owner.idToken}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) })).status).toBe(403);
    expect((await request(owner, "/api/site/start", "POST", { ...payload, ownerId: b.localId })).status).toBe(400);
    expect((await request(owner, "/api/site/start", "POST", { ...payload, exampleSlug: "missing" })).status).toBe(400);
    const response = await request(owner, "/api/site/start", "POST", payload); expect(response.status).toBe(200);
    let site: SiteRecord = await response.json(); expect(site.draft.name).toBe("주말의 작업실");
    const imageUrl = `${base}/api/media/${owner.localId}/${site.draft.hero!.id}`;
    expect((await fetch(imageUrl)).status).toBe(404);
    expect((await fetch(imageUrl, { headers: { Cookie: owner.cookie } })).status).toBe(200);
    expect((await fetch(imageUrl, { headers: { Cookie: b.cookie } })).status).toBe(404);
    expect((await request(owner, "/api/site/start", "POST", { exampleSlug: "bookclub", revision: site.revision })).status).toBe(409);
    const slug = `start-${crypto.randomUUID().slice(0, 8)}`;
    const published = await request(owner, "/api/site/publish", "POST", { content: { ...site.draft, name: "나의 작업실" }, revision: site.revision, slug });
    expect(published.status).toBe(200); site = await published.json();
    expect((await fetch(imageUrl)).status).toBe(200);
    expect((await fetch(`${base}/${slug}`)).status).toBe(200);
    const small = imageUrl+"?size=thumb&site="+slug;
    const first = await fetch(small);
    expect(first.status).toBe(200);
    const photo = await sharp(Buffer.from(await first.arrayBuffer())).metadata();
    expect(photo.format).toBe("webp");
    expect(Math.max(photo.width!,photo.height!)).toBeLessThanOrEqual(640);
    expect(first.headers.get("cache-control")).toMatch(/no-cache/);
    const tag = first.headers.get("etag");
    expect(tag).toBeTruthy();
    const headers = { "If-None-Match": tag! };
    const variant=small.replace("size=thumb","size=compact");
    const avif=await fetch(variant,{headers:{Accept:"image/avif,image/webp,*/*"}});
    expect(avif.headers.get("content-type")).toBe("image/avif");
    expect(avif.headers.get("vary")).toContain("Accept");
    expect((await sharp(Buffer.from(await avif.arrayBuffer())).metadata()).format).toBe("heif");
    const legacy=await fetch(variant,{headers:{Accept:"image/webp","If-None-Match":avif.headers.get("etag")!}});
    expect(legacy.status).toBe(200);
    expect(legacy.headers.get("content-type")).toBe("image/webp");
    expect((await fetch(small,{headers})).status).toBe(304);
    expect((await fetch(small.replace(slug,"invalid-site"))).status).toBe(404);
    await request(owner, "/api/site/unpublish", "POST", { revision: site.revision });
    expect((await fetch(small,{headers})).status).toBe(404);
    expect((await fetch(imageUrl+"?size=thumb",{headers})).status).toBe(404);
    const privateImage = await fetch(small,{headers:{...headers,Cookie:owner.cookie}});
    expect(privateImage.status).toBe(200);
    expect(privateImage.headers.get("cache-control")).toContain("no-store");
  });
  it("인증 없이 초안 조회 차단, 다른 Origin 변경 요청 차단", async () => { expect((await fetch(`${base}/api/site`)).status).toBe(401); expect((await fetch(`${base}/api/site`, { method: "PUT", headers: { Origin: "https://evil.example", Authorization: `Bearer ${a.idToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ content: EMPTY_CONTENT, revision: 0 }) })).status).toBe(403); });
  it("이전 비밀번호 토큰과 쿠키는 동의·초안·관리·사진 경로에서 거부하고 같은 UID의 Google 세션만 허용한다", async () => {
    const email = "previous-" + crypto.randomUUID() + "@example.test";
    const response = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", {
      method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error",
      body: JSON.stringify({ email, password: crypto.randomUUID(), returnSecureToken: true }),
    });
    expect(response.status).toBe(200);
    const old = await response.json() as Account;
    const auth = admin().auth;
    await auth.updateUser(old.localId, {emailVerified: true});
    const oldCookie = await auth.createSessionCookie(old.idToken, {expiresIn: 3600000});
    const consent = {version: POLICY, terms: true, privacy: true, age14: true};
    expect((await request(old, "/api/session", "POST")).status).toBe(401);
    expect((await request(old, "/api/session", "POST", consent)).status).toBe(401);
    expect((await admin().db.doc("agreements/"+old.localId).get()).exists).toBe(false);
    const google = await demoGoogleAccount(email);
    expect(google.localId).toBe(old.localId);
    const session = await request(google, "/api/session", "POST", consent);
    expect(session.status).toBe(200);
    expect((await request(old, "/api/site")).status).toBe(401);
    expect((await request(old, "/api/admin", "POST", {action:"overview"})).status).toBe(401);
    expect((await request(google, "/api/site")).status).toBe(200);
    const photo = await upload(google);
    const src = base+"/api/media/"+google.localId+"/"+photo.id;
    const read = (cookie: string) => fetch(src, {headers:{ Cookie: cookie }});
    expect((await read("__session="+oldCookie)).status).toBe(404);
    expect((await read(session.headers.get("set-cookie")!.split(";")[0])).status).toBe(200);
  });
  it("임의 ownerId 주입 차단, 미완성 초안 재접속 유지, 다른 계정에는 노출하지 않음", async () => {
    expect((await request(a, "/api/site", "PUT", { content: EMPTY_CONTENT, revision: 0, ownerId: b.localId })).status).toBe(400);
    expect((await request(a, "/api/site", "PUT", { content: { ...EMPTY_CONTENT, name: "HTTP 임시저장" }, revision: 0 })).status).toBe(200);
    expect((await (await request(a, "/api/site")).json()).draft.name).toBe("HTTP 임시저장");
    expect((await (await request(b, "/api/site")).json()).draft.name).toBe("");
  });
  it("서버에서 형식 위장 SVG 파일도 차단", async () => {
    const response = await fetch(`${base}/api/media/upload`, { method: "POST", headers: { Origin: base, Authorization: `Bearer ${a.idToken}`, "Content-Type": "image/png", "X-Image-Id": crypto.randomUUID() }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" /></svg>' }); expect(response.status).toBe(400);
  });
  it("초안 사진 접근 제어, 최초 공개, 사진 교체·삭제, 공개 업데이트, 비공개·재공개", async () => {
    const hero = await upload(a), other = await upload(a, "#7f4c38"); const url = `/api/media/${a.localId}/${hero.id}`, otherUrl = `/api/media/${a.localId}/${other.id}`;
    expect((await fetch(base + url)).status).toBe(404);
    expect((await fetch(base + url, { headers: { Cookie: b.cookie } })).status).toBe(404);
    expect((await fetch(base + url, { headers: { Cookie: a.cookie } })).status).toBe(200);
    const slug = `http-${crypto.randomUUID().slice(0, 8)}`;
    const content = { ...EMPTY_CONTENT, name: "온결인테리어", industry: "인테리어", region: "수원·용인·화성", tagline: "주방과 욕실, 생활에 맞게 새롭게.", phone: "010-0000-0000", hero };
    let response = await request(a, "/api/site/publish", "POST", { content, revision: 1, slug }); expect(response.status).toBe(200); let site: SiteRecord = await response.json();
    const publicPage = await fetch(`${base}/${slug}`); expect(publicPage.status).toBe(200); const html = await publicPage.text(); expect(html).toContain("온결인테리어"); expect(html).toContain('rel="canonical"'); expect(html).toContain('property="og:image"'); expect(html).not.toContain("업체명을 입력해주세요");
    expect((await fetch(base + url)).status).toBe(200); expect((await fetch(base + otherUrl)).status).toBe(404);
    response = await request(a, "/api/site", "PUT", { content: { ...content, hero: null }, revision: site.revision }); expect(response.status).toBe(200); site = await response.json();
    expect((await fetch(base + url)).status).toBe(200);
    response = await request(a, "/api/site/publish", "POST", { content: { ...content, hero: other }, revision: site.revision, slug }); expect(response.status).toBe(200); site = await response.json();
    expect((await fetch(base + url)).status).toBe(404); expect((await fetch(base + otherUrl)).status).toBe(200);
    response = await request(a, "/api/site/unpublish", "POST", { revision: site.revision }); expect(response.status).toBe(200); site = await response.json();
    expect((await fetch(`${base}/${slug}`)).status).toBe(404); expect((await fetch(base + otherUrl)).status).toBe(404);
    const items = (await (await fetch(`${base}/api/sites`)).json()).items; expect(items.some((s: { slug: string }) => s.slug === slug)).toBe(false);
    response = await request(a, "/api/site/publish", "POST", { content: site.draft, revision: site.revision, slug }); expect(response.status).toBe(200); site = await response.json();
    expect((await fetch(`${base}/${slug}`)).status).toBe(200);
    // Keep integration fixtures out of the UI review's public list.
    await request(a, "/api/site/unpublish", "POST", { revision: site.revision });
  });
  it("로그아웃은 서버 이미지 세션 쿠키를 제거한다", async () => { const response = await fetch(`${base}/api/session`, { method: "DELETE", headers: { Origin: base, Cookie: a.cookie } }); expect(response.status).toBe(200); expect(response.headers.get("set-cookie")).toContain("Expires=Thu, 01 Jan 1970"); });
});

describe("일정 관리 API",()=>{
  it("공개 전에도 달력에 공유 일정과 예약 일정을 함께 저장한다", async()=>{
    const owner=await account(), path="/api/site/schedule";
    const content={...EMPTY_CONTENT,scheduleView:"calendar",schedulePurpose:"share"};
    const first=await request(owner,"/api/site","PUT",{content,revision:0});
    expect(first.status).toBe(200);
    const entry={id:crypto.randomUUID(),date:"2034-02-02",title:"방문 일정",place:"서울",status:"open",until:"",start:"",end:"",url:"",detail:""};
    const save={action:"save",entry,revision:1,publish:false};
    expect((await request(owner,path,"PATCH",save)).status).toBe(200);
    const offer={...entry,id:crypto.randomUUID(),title:"방문 예약",bookingCapacity:6};
    const withBooking={...save,entry:offer,revision:2};
    expect((await request(owner,path,"PATCH",{...withBooking,publish:true,rights:CONTENT_POLICY})).status).toBe(400);
    expect((await request(owner,path,"PATCH",withBooking)).status).toBe(200);
    expect((await request(owner,path,"PATCH",withBooking)).status).toBe(409);
    const site=await (await request(owner,"/api/site")).json();
    expect(site.draft.schedule).toEqual([entry,offer]);
    expect(site.published).toBeNull();
    expect(site.slug).toBeNull();
    expect((await request(owner,path)).status).toBe(409);
  });
  it("인증과 요청 출처, 소유자, 수정 충돌을 확인하고 일정만 변경한다",async()=>{
    const owner=await account(), other=await account();
    const path="/api/site/schedule";
    const entry={id:crypto.randomUUID(),date:"2027-02-02",title:"일정 테스트",place:"서울",status:"open",until:"",start:"",end:"",url:"",detail:""};
    const change={action:"save",entry,revision:1,publish:false};
    for(const user of [owner,other])
      expect((await request(user,"/api/site","PUT",{content:EMPTY_CONTENT,revision:0})).status).toBe(200);
    expect((await fetch(base+path,{method:"PATCH",headers:{Origin:base}})).status).toBe(401);
    expect((await fetch(base+path,{method:"PATCH",headers:{Origin:"https://example.org",Authorization:"Bearer "+owner.idToken}})).status).toBe(403);
    expect((await request(owner,path,"PATCH",{...change,ownerId:other.localId})).status).toBe(400);
    expect((await request(owner,path,"PATCH",{...change,entry:{...entry,date:"2027-02-30"}})).status).toBe(400);
    expect((await request(owner,path,"PATCH",{...change,publish:true})).status).toBe(400);
    expect((await request(owner,path,"PATCH",change)).status).toBe(400);
    expect((await request(owner,path)).status).toBe(409);
    expect((await fetch(base+path)).status).toBe(401);
    const hero=await upload(owner),slug="plan-"+crypto.randomUUID().slice(0,8);
    const content={...EMPTY_CONTENT,hero,name:"수업 안내",industry:"클래스·교육",region:"서울",tagline:"공개 수업 일정",phone:"010-0000-0000",scheduleView:"calendar"};
    const published=await request(owner,"/api/site/publish","POST",{content,revision:1,slug});
    expect(published.status).toBe(200);
    change.revision=(await published.json()).revision;
    const saved=await request(owner,path,"PATCH",change);
    expect(saved.status).toBe(200);
    const calendar=await request(owner,path);
    expect(calendar.status).toBe(200);
    expect(calendar.headers.get("cache-control")).toContain("no-store");
    expect((await calendar.json()).schedule??[]).toEqual([]);
    expect((await request(other,path)).status).toBe(409);
    expect((await saved.json()).draft.schedule).toEqual([entry]);
    expect((await request(owner,path,"PATCH",change)).status).toBe(409);
    expect((await request(other,path,"PATCH",{action:"delete",revision:1,id:entry.id})).status).toBe(404);
    expect((await (await request(owner,"/api/site")).json()).draft.schedule).toEqual([entry]);
    expect((await request(owner,path,"PATCH",{action:"delete",revision:change.revision+1,id:entry.id})).status).toBe(200);
    const final=await (await request(owner,"/api/site")).json();
    expect(final.draft.schedule).toEqual([]);
    expect((await request(owner,"/api/site/unpublish","POST",{revision:final.revision})).status).toBe(200);
  });
});
