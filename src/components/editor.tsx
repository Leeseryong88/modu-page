"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Undo2, Redo2, CheckCircle2, Copy, ExternalLink, Eye, Monitor, Pencil, Save, Smartphone } from "lucide-react";
import { SITE_ORIGIN } from "@/lib/brand";
import { appendPhotos, navigationFor, partFor, type SitePart } from "@/lib/site-structure";

import { suggestedAddress } from "@/lib/personalize";
import { api, ApiError } from "@/lib/api-client";
import { contentSchema, fieldStep, publishIssues, slugError, type SiteContent, type SiteRecord, type ValidationIssue, type SiteImage } from "@/lib/schema";
import { DEFAULT_LAYOUT } from "@/lib/section-layouts";
import { formatDate } from "@/lib/utils";
import { useSite } from "@/hooks/use-site";
import { BrandLogo } from "./site-header";
import { BusinessTemplate } from "./business-template";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { SiteStarter } from "./site-starter";
import "./editor.css";
import "./editor-sidebar.css";
import "./photo-editing.css";
import "./workspace.css";
import { EditorSidebar, type SidebarTab } from "./editor-sidebar";
import { ImageCropDialog } from "./image-crop-dialog";
import { defaultCrop, placeImage, type ImageTarget } from "@/lib/image-layout";
import { mediaUrl } from "@/lib/media";
import { PublishSharing, SharingPreview } from "./sharing";
import { CARD_RATIO } from "@/lib/sharing";
import { SiteQr } from "./site-qr";

function fieldId(path: string) { return `field-${path.replaceAll(".", "-")}`; }
function withLayout(content: SiteContent): SiteContent { return { ...content, layout: { ...DEFAULT_LAYOUT, ...content.layout } }; }
function inputIssues(content: SiteContent) {
  const result = contentSchema.safeParse(content);
  return result.success ? [] : result.error.issues.map(i => ({ path: i.path.join("."), message: i.message, step: fieldStep(i.path.join(".")) }));
}
export function Editor({ exampleSlug }: { exampleSlug?: string }) {
  const { site, loading, error, reload } = useSite();
  const [started, setStarted] = useState<SiteRecord | null>(null);
  const [exampleName, setExampleName] = useState("");
  const [continueDraft, setContinueDraft] = useState(false);
  if (loading) return <div className="state-panel" role="status" aria-busy="true">저장한 내용을 불러오고 있어요…</div>;
  if (error || !site) return <div className="state-panel" role="alert"><p>{error}</p><Button onClick={() => void reload()}>다시 시도</Button></div>;
  if (!started && !continueDraft && (site.revision === 0 || exampleSlug !== undefined)) return <SiteStarter site={site} exampleSlug={exampleSlug} onStarted={(next, name) => { setExampleName(name ?? ""); setStarted(next); }} onContinue={() => { window.history.replaceState(null, "", "/dashboard/editor"); setContinueDraft(true); }} />;
  return <EditorWorkspace initial={started ?? site} exampleName={exampleName} />;
}
function EditorWorkspace({ initial, exampleName }: { initial: SiteRecord; exampleName: string }) {
  const [site, setSite] = useState(initial);
  const [history,setHistory] = useState(()=>({before:[] as SiteContent[],current:withLayout(initial.draft),after:[] as SiteContent[]}));
  const content=history.current;
  function setContent(update:SiteContent|((c:SiteContent)=>SiteContent)) {
    setHistory(old=>{
      if(typeof update!=="function")return {...old,current:update};
      return {current:update(old.current),before:[...old.before.slice(-39),old.current],after:[]};
    });
  }
  function restore(back:boolean){
    const previous=back?history.before.at(-1):history.after[0];
    if(!previous)return;
    setHistory(back?{current:previous,before:history.before.slice(0,-1),after:[content,...history.after]}:
      {current:previous,before:[...history.before,content],after:history.after.slice(1)});
    setNotice("");setError("");setIssues([]);setPicking(null);
    if(current!=="hero" && current!=="contact" && previous.navigation?.hidden.includes(current)) choose("hero");
  }
  const [slug, setSlug] = useState(initial.slug || initial.draftSlug || "");
  const [slugResult, setSlugResult] = useState<{ value: string; message: string; available: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [preview, setPreview] = useState(false);
  const [publishOpen, setPublishOpen] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("step") === "5");
  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [success, setSuccess] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("content");
  const [selectedPart,setCurrent] = useState<SitePart>("hero");
  const current = selectedPart!=="hero" && selectedPart!=="contact" && content.navigation?.hidden.includes(selectedPart) ? "hero" : selectedPart;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [library, setLibrary] = useState<SiteImage[]>(() => [initial.draft.hero, initial.draft.logo, ...initial.draft.projects.map(p => p.image)].filter((image): image is SiteImage => !!image));
  const [libraryCursor, setLibraryCursor] = useState<string | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [picking,setPicking] = useState<{target:ImageTarget;label:string}|null>(null);
  const [cropTarget, setCropTarget] = useState<{ target: ImageTarget; image: SiteImage; ratio: number } | null>(null);
  const libraryLock = useRef(false);
  const loadLibrary = useCallback(async (cursor?: string | null) => {
    if (libraryLock.current) return;
    libraryLock.current = true; setLibraryLoading(true); setLibraryError("");
    try {
      const page = await api<{ images: SiteImage[]; cursor: string | null }>("/api/media" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""));
      setLibrary(old => [...new Map([...old, ...page.images].map(image => [image.id, image])).values()]); setLibraryCursor(page.cursor);
    } catch (error) { setLibraryError((error as Error).message); }
    finally { libraryLock.current = false; setLibraryLoading(false); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void loadLibrary(), 0);
    return () => window.clearTimeout(timer);
  }, [loadLibrary]);
  const images = [...new Map([...library, content.hero, content.logo,content.sharing?.image,...Object.values(content.sectionPhotos??{}),...content.services.map(s=>s.image), ...content.projects.map(p => p.image)].filter((image): image is SiteImage => !!image).map(({ id, width, height }) => [id, { id, width, height }])).values()];
  function putImage(target: ImageTarget, image: SiteImage) {
    setContent(c=>placeImage(c,target,{...image,...(target==="logo" ? {crop:defaultCrop("center","contain")}:{})}));
    setError("");setNotice("");setPicking(null);
  }
  function selectPhoto(image: SiteImage) {
    if (!picking) return;
    const {target}=picking;
    putImage(target,image);
    if (target==="share") { setSidebarTab("sharing"); setSidebarOpen(true); return; }
    const field = target.startsWith("project:") ? `projects.${content.projects.findIndex(row=>"project:"+row.id===target)}.image`
      : target.startsWith("service:") ? `services.${content.services.findIndex(row=>"service:"+row.id===target)}.image`
      : target==="hero" || target==="logo" ? target : "sectionPhotos."+target;
    edit(current,field);
  }
  const returnFocus = useRef<HTMLElement | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(content) !== JSON.stringify(withLayout(site.draft)) || slug !== (site.slug || site.draftSlug || "");
  const locked = busy || uploads > 0 || cropTarget !== null;
  const onBusy = useCallback((delta: number) => setUploads(n => n + delta), []);
  useEffect(() => {
    if (!dirty && !uploads && !cropTarget) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    const leave = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a");
      if (!link || link.target === "_blank" || !link.getAttribute("href") || link.getAttribute("href")!.startsWith("#")) return;
      if (!window.confirm("저장하지 않은 변경사항이 있어요. 저장하지 않고 나갈까요?")) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload); document.addEventListener("click", leave, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", leave, true); };
  }, [dirty, uploads, cropTarget]);
  function rememberFocus() { returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }
  function choose(part:SitePart) {
    setCurrent(part);
    requestAnimationFrame(()=>{
      const frame=canvas.current;
      if(!frame)return;
      const target=frame.querySelector<HTMLElement>('[data-part="'+part+'"]');
      if(part==="hero")frame.scrollTop=0;
      else target?.scrollIntoView({block:"start",behavior:"instant"});
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        target?.animate([{opacity:.56},{opacity:1}],{duration:260});
    });
  }
  function edit(part:SitePart,path?:string) {
    if (busy || uploads || cropTarget) return;
    if (path==="addHero") {setCurrent("hero");setPicking({target:"hero",label:"대표 사진"});setSidebarTab("images");setSidebarOpen(true);return;}
    setPicking(null);setSidebarTab("content");setSidebarOpen(true);setCurrent(part);
    if(path) requestAnimationFrame(()=>{
      const input=document.querySelector<HTMLElement>('.content-panel [data-field="'+CSS.escape(path)+'"]');
      const details=input?.closest("details");
      if(details)details.open=true;
      if (input?.dataset.openOnEdit) {input.click();return;}
      input?.focus({preventScroll:true});
      input?.scrollIntoView({block:"nearest",behavior:"instant"});
    });
  }
  function jump(part:SitePart,path?:string){
    choose(part);edit(part,path);
  }
  function highlight(path?:string){
    const frame=canvas.current;
    if(!frame)return;
    frame.querySelector(".fo-focus")?.classList.remove("fo-focus");
    if(!path)return;
    const target=frame.querySelector<HTMLElement>('[data-path="'+CSS.escape(path)+'"]') ??
      frame.querySelector<HTMLElement>('[data-part="'+current+'"]');
    if(!target)return;
    target.classList.add("fo-focus");
    const rect=target.getBoundingClientRect(),bounds=frame.getBoundingClientRect();
    if(rect.top<bounds.top+62 || rect.top>bounds.bottom-40 || rect.bottom<bounds.top)
      target.scrollIntoView({block:rect.height>bounds.height*.75?"start":"center",behavior:"instant"});
  }
  function focusField(path:string) {
    if (path==="slug") {setPublishOpen(true);setTimeout(()=>document.getElementById(fieldId("slug"))?.focus(),100);return;}
    setPreview(false);setPublishOpen(false);
    if (path.startsWith("sharing.")) {setSidebarTab("sharing");setSidebarOpen(true);setPicking(null);return;}
    const key=partFor(path);
    if(key!=="hero" && key!=="contact" && navigationFor(content).hidden.includes(key)){
      setSidebarTab("structure");setSidebarOpen(true);return;
    }
    jump(key,path);
  }
  async function save(publishing = false) {
    if (uploads || busy) return;
    const found = inputIssues(content);
    if (publishing) { found.push(...publishIssues(content)); const message = slugError(slug); if (message) found.push({ path: "slug", message, step: 4 }); }
    setIssues(found); setError(""); setNotice("");
    if (found.length) { setError("입력한 내용을 확인해주세요."); if (publishing) setPublishOpen(true); else focusField(found[0].path); return; }
    setBusy(true);
    try {
      const next = await api<SiteRecord>(publishing ? "/api/site/publish" : "/api/site", { method: publishing ? "POST" : "PUT", body: JSON.stringify({ content: contentSchema.parse(content), revision: site.revision, ...(publishing ? { slug } : { draftSlug: slug }) }) });
      setSite(next); setContent(withLayout(next.draft)); setNotice(publishing ? "홈페이지가 공개되었습니다." : "초안을 저장했어요. 공개된 내용은 바뀌지 않아요.");
      if (publishing) { setPublishOpen(false); setSuccess(true); }
    } catch (e) { setError((e as Error).message); if (e instanceof ApiError && e.issues) setIssues(e.issues.map(i => ({ ...i, path: i.path.replace(/^content\./, ""), step: i.step ?? fieldStep(i.path.replace(/^content\./, "")) }))); }
    finally { setBusy(false); }
  }
  async function checkSlug(value = slug) {
    const invalid = slugError(value); if (invalid) { setSlugResult({ value, message: invalid, available: false }); return; }
    setChecking(true);
    try { const result = await api<{ available: boolean }>(`/api/slugs?slug=${encodeURIComponent(value)}`); setSlugResult({ value, available: result.available, message: result.available ? "사용할 수 있는 주소예요. 공개할 때 확정돼요." : "이미 사용 중인 주소예요. 다른 주소를 입력해주세요." }); }
    catch (e) { setSlugResult({ value, available: false, message: (e as Error).message }); } finally { setChecking(false); }
  }
  const sharing = !preview && (sidebarTab==="sharing" || picking?.target==="share");
  const pending = publishIssues(content);
  const feedback = error && <div className="editor-errors" role="alert"><h2>{error}</h2>{issues.length > 0 && <ul>{issues.map((issue, i) => <li key={`${issue.path}-${i}`}><button onClick={() => focusField(issue.path)}>{issue.message}</button></li>)}</ul>}</div>;
  return <div className="assembly-editor new-workspace" onFocus={event=>highlight((event.target as HTMLElement).dataset.field)}>
    <header className="assembly-header"><BrandLogo /><span className="assembly-heading">홈페이지 편집</span><div className="assembly-header-actions">
      <div className="assembly-save-status" role="status"><strong>{busy ? "저장 중…" : uploads ? "사진 등록 중…" : dirty ? "저장할 변경사항이 있어요" : site.savedAt ? "저장 완료" : "첫 홈페이지를 만들어보세요"}</strong>{site.savedAt && <span>마지막 저장 {formatDate(site.savedAt)}</span>}</div>
      <Button variant="outline" size="sm" onClick={() => void save()} disabled={busy || uploads > 0}><Save size={16} />임시저장</Button><Button size="sm" onClick={() => {
        rememberFocus();
        if (!slug && !site.slug) {
          const suggested = suggestedAddress(content.name, crypto.randomUUID());
          setSlug(suggested);
          void checkSlug(suggested);
        }
        setPublishOpen(true);
      }} disabled={locked}>{site.slug && site.status === "published" ? "공개 내용 업데이트" : "공개하기"}</Button><Link href="/dashboard" className="assembly-exit">관리 화면</Link>
    </div></header>
    <main id="main" className={`assembly-main sidebar-workspace ${preview ? "workspace-preview" : ""}`}>
      {!preview && <EditorSidebar content={content} ownerId={site.ownerId} tab={sidebarTab}
        setTab={tab=>{setSidebarTab(tab);setPicking(null);}} cancelPick={()=>{setSidebarTab(picking?.target==="share"?"sharing":"content");setPicking(null);}} open={sidebarOpen} setOpen={setSidebarOpen}
        disabled={locked} images={images} issues={issues} part={current} picking={picking?.label??""}
        media={{
          pick:(target,label)=>{setPicking(target?{target,label}:null);setSidebarTab("images");setSidebarOpen(true);},
          crop:(target,image)=>{
            rememberFocus();
            const rect=canvas.current?.querySelector<HTMLElement>('[data-picture="'+CSS.escape(target)+'"] img')?.getBoundingClientRect();
            setCropTarget({target,image,ratio:target==="share" ? CARD_RATIO : rect?.height ? rect.width/rect.height : 1});
          },
        }}
        onSelect={selectPhoto}
        onUpload={image=>setLibrary(old=>[image,...old])}
        onJump={jump} choose={choose} change={update=>{setContent(update);setIssues([]);setError("");setNotice("");}}
        addPhotos={photos=>{setContent(c=>appendPhotos(c,photos));if(!content.navigation?.hidden.includes("projects"))choose("projects");setNotice(photos.length+"장을 갤러리에 추가했어요.");}}
        onBusy={onBusy} loading={libraryLoading} libraryError={libraryError} hasMore={!!libraryCursor} loadMore={()=>void loadLibrary(libraryCursor)}/>}
      <div className="editor-workspace-page">
        <div className="work-bar">
          {!preview && <div className="work-history">
            <button aria-label="실행 취소" title="실행 취소" disabled={locked||!history.before.length} onClick={()=>restore(true)}><Undo2/></button>
            <button aria-label="다시 실행" title="다시 실행" disabled={locked||!history.after.length} onClick={()=>restore(false)}><Redo2/></button>
          </div>}
          <span role="status">{preview?"방문자 화면":notice || (sharing ? "공유 및 검색 미리보기" : exampleName&&!dirty?"예시의 경력과 일정을 내 정보로 바꿔주세요.":"수정할 글이나 사진을 누르세요.")}</span>
          {!sharing && <div className="work-size">
            <button aria-label="데스크톱 화면" aria-pressed={device==="desktop"} onClick={()=>setDevice("desktop")}><Monitor/></button>
            <button aria-label="모바일 화면" aria-pressed={device==="mobile"} onClick={()=>setDevice("mobile")}><Smartphone/></button>
          </div>}
          <Button size="sm" variant={preview?"default":"outline"} aria-pressed={preview} disabled={locked}
            onClick={()=>{setPreview(!preview);setSidebarOpen(false);setPicking(null);setNotice("");}}>
            {preview?<Pencil size={16}/>:<Eye size={16}/>}{preview?"편집으로 돌아가기":sharing?"홈페이지 보기":"미리보기"}
          </Button>
        </div>
        {!publishOpen && feedback}
        <div ref={canvas} className={`work-canvas ${sharing?"work-sharing":device}`} aria-busy={busy}>
          {sharing ? <SharingPreview content={content} ownerId={site.ownerId} slug={slug}/> :
          <BusinessTemplate content={content} ownerId={site.ownerId} preview current={current}
            onSection={part=>{if(locked)return;setCurrent(part);if(!preview){setSidebarTab("content");setPicking(null);setSidebarOpen(false);}}}
            editing={preview?undefined:{open:edit,drop:(target,id)=>{
              const image=images.find(i=>i.id===id);
              if(!locked&&image)putImage(target,image);
            }}}/>}
        </div>
      </div>
    </main>
    {cropTarget && <ImageCropDialog restoreFocus={() => returnFocus.current?.focus()} image={cropTarget.image} src={mediaUrl(site.ownerId, cropTarget.image)} ratio={cropTarget.ratio} position={cropTarget.target === "hero" ? content.heroPosition : "center"} logo={cropTarget.target === "logo"} onClose={() => setCropTarget(null)} onApply={crop => { setContent(c => placeImage(c, cropTarget.target, { ...cropTarget.image, crop })); setCropTarget(null); setNotice("사진 구도를 적용했어요. 임시저장을 눌러 보관해주세요."); }} />}
    <Dialog open={publishOpen} onOpenChange={open => { if (!busy) setPublishOpen(open); }}><DialogContent className="publish-dialog" onCloseAutoFocus={e => { e.preventDefault(); returnFocus.current?.focus(); }} onEscapeKeyDown={e => { if (busy) e.preventDefault(); }}>
      <DialogTitle>내 사이트 공개하기</DialogTitle><DialogDescription>주소를 정해 공개하면 링크와 QR 코드가 바로 만들어져요.</DialogDescription><fieldset disabled={busy} className="editor-fieldset">
        <div className="field"><label htmlFor={fieldId("slug")}>홈페이지 주소<span className="required">필수</span></label><div className="slug-input"><span>{new URL(SITE_ORIGIN).host}/</span><input id={fieldId("slug")} value={slug} maxLength={30} disabled={!!site.slug} onChange={e => { setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-")); setSlugResult(null); setIssues(old => old.filter(i => i.path !== "slug")); }} placeholder="my-page" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="slug-help" /></div><p className="field-hint" id="slug-help">영문 소문자·숫자·하이픈 3~30자. 처음과 끝은 영문 또는 숫자. 공개 후 주소는 고정됩니다.</p>{site.slug ? <p className="notice compact">처음 공개한 주소는 변경할 수 없어요.</p> : <Button variant="outline" size="sm" onClick={() => void checkSlug()} disabled={checking || !slug}>{checking ? "확인 중…" : "주소 사용 가능 여부 확인"}</Button>}{slugResult?.value === slug && <p className={slugResult.available ? "field-success" : "field-error"} role="status">{slugResult.message}</p>}</div>
        <PublishSharing content={content} ownerId={site.ownerId} open={()=>{setPublishOpen(false);setPreview(false);setPicking(null);setSidebarTab("sharing");setSidebarOpen(true);}}/>
        <div className="publish-checklist">
          <h2>{pending.length?"공개 전에 확인해 주세요":"공개할 준비가 되었어요"}</h2>
          {pending.map(issue=><button key={issue.path} onClick={()=>focusField(issue.path)}>
            <span className="check-pending"><Pencil size={14}/></span>{issue.message}<span>수정</span></button>)}
        </div>
        <p className="notice">공개하면 누구나 이 주소로 방문할 수 있어요. 임시저장한 변경사항도 함께 공개돼요.</p>{feedback}<Button className="full-width" onClick={() => void save(true)} disabled={busy || uploads > 0}>{busy ? "공개 중…" : site.status === "published" ? "공개 내용 업데이트" : site.status === "private" ? "현재 초안으로 다시 공개" : "홈페이지 공개"}</Button>
      </fieldset></DialogContent></Dialog>
    <Dialog open={success} onOpenChange={setSuccess}><DialogContent><div className="publish-success-icon"><CheckCircle2 size={32} /></div><DialogTitle>홈페이지가 공개되었습니다.</DialogTitle><DialogDescription>나만의 공간이 열렸어요. 아래 주소나 QR로 새로운 사람들과 만나보세요.</DialogDescription><p className="success-url selectable">{SITE_ORIGIN}/{site.slug}</p>{site.slug && <SiteQr url={`${SITE_ORIGIN}/${site.slug}`} label={`${content.name || "홈페이지"} 사이트 QR 코드`} fileName={`${site.slug}-qr.png`} />}<div className="dialog-actions"><Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(`${SITE_ORIGIN}/${site.slug}`); setNotice("주소를 복사했어요."); } catch { setNotice("표시된 주소를 직접 선택해 복사해주세요."); } }}><Copy size={16} />주소 복사</Button><Button asChild><a href={`/${site.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />홈페이지 열기</a></Button></div><Button variant="ghost" className="full-width" onClick={() => setSuccess(false)}>계속 수정하기</Button><p role="status" className="field-hint">{notice}</p></DialogContent></Dialog>
  </div>;
}
