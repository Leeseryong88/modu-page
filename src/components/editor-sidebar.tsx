"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { ImagePlus, Layers3, CalendarDays, LayoutList, Upload, X } from "lucide-react";
import { DesignPresets, SiteBuilder, type ChangeSite } from "./site-builder";
import { ScheduleEditor } from "./schedule";
import { MAX_PHOTOS, reveal, type PageSection } from "@/lib/site-structure";
import { SECTION_INFO, type SiteSection } from "@/lib/section-layouts";
import { IMAGE_DRAG_TYPE } from "@/lib/image-layout";
import { mediaUrl } from "@/lib/media";
import { uploadLibraryImage } from "@/lib/upload-image";
import type { SiteContent, SiteImage } from "@/lib/schema";
import { SectionTemplatePicker } from "./section-template-picker";
import { Button } from "./ui/button";

export type SidebarTab = "templates" | "images" | "structure" | "schedule";

export function EditorSidebar({ content, ownerId, tab, setTab, open, setOpen, disabled, images, selectedImage, onSelect, onUpload, onLayout, onJump, change, choose, addPhotos, onBusy, loading, libraryError, hasMore, loadMore }: {
  content: SiteContent; ownerId: string; tab: SidebarTab; setTab: (tab: SidebarTab) => void;
  open: boolean; setOpen: (open: boolean) => void; disabled: boolean;
  images: SiteImage[]; selectedImage: SiteImage | null; onSelect: (image: SiteImage) => void; onUpload: (image: SiteImage) => void;
  onLayout: (layout: SiteContent["layout"]) => void; onJump: (path: PageSection | "hero") => void;
  choose: (id: PageSection) => void; change:ChangeSite; addPhotos:(images:SiteImage[])=>void;
  onBusy: (delta: number) => void; loading: boolean; libraryError: string; hasMore: boolean; loadMore: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(()=>{ if (panel.current) panel.current.scrollTop = 0; },[tab]);
  const privatePane = tab === "images" ? "projects" : tab === "schedule" ? "schedule" : null;
  const [region, setRegion] = useState<SiteSection>("top");
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadLock = useRef(false);
  const [bulk,setBulk] = useState(false);
  const [chosen,setChosen] = useState<SiteImage[]>([]);
  const [retry,setRetry] = useState<File[]>([]);
  const [direct,setDirect] = useState(true);
  const used = new Set(content.projects.map(row=>row.image?.id));
  const space = MAX_PHOTOS - content.projects.length;
  const pending = chosen.filter(image=>!used.has(image.id));
  const cancelled = useRef(false);
  async function upload(files: File[], intoGallery = direct) {
    if (disabled || uploadLock.current || !files.length) return;
    if (files.length > MAX_PHOTOS) { setErrors(["한 번에 최대 60장까지 선택하세요."]); return; }
    uploadLock.current = true; cancelled.current = false;
    setUploading(true); onBusy(1); setErrors([]); setRetry([]);
    const added: (SiteImage | undefined)[] = Array(files.length);
    const failed: File[] = [];
    const failures:string[] = [];
    let cursor = 0, done = 0;
    const update = () => setUploadMessage(`${files.length}장 중 ${done}장 처리 · 실패 ${failed.length}장`);
    async function worker() {
      while (cursor < files.length && !cancelled.current) {
        const index = cursor++, file = files[index];
        try {
          const image = await uploadLibraryImage(file,percent=> {
            if (files.length === 1) setUploadMessage(`사진 등록 중 ${percent}%`);
          });
          added[index] = image; onUpload(image);
        } catch(error) { failed.push(file); failures.push(file.name+" · "+(error as Error).message); }
        done++; update();
      }
    }
    try {
      update();
      await Promise.all([worker(),worker()]);
      const saved = added.filter((image):image is SiteImage=>!!image);
      const inserted = intoGallery ? saved.slice(0,space) : [];
      if (inserted.length) addPhotos(inserted);
      const remaining = [...failed,...files.slice(cursor)];
      setRetry(remaining); setErrors(failures);
      setUploadMessage(`보관함에 ${saved.length}장 등록`+(intoGallery ? ` · 갤러리에 ${inserted.length}장 추가` : "")+(remaining.length ? ` · 미등록 ${remaining.length}장` : ""));
    } finally { uploadLock.current=false; setUploading(false); onBusy(-1); if(fileInput.current)fileInput.current.value=""; }
  }
  return <aside ref={panel} className={`editor-sidebar ${open ? "sidebar-open" : ""}`} aria-label="홈페이지 편집 도구">
    <nav className="sidebar-tabs" aria-label="편집 도구 선택">{([
      ["structure","구성",LayoutList], ["templates","디자인",Layers3], ["images","사진",ImagePlus], ["schedule","일정",CalendarDays],
    ] as const).map(([value, label, Icon]) => <button type="button" key={value} aria-pressed={tab === value} disabled={uploading} onClick={() => { setTab(value); setOpen(tab !== value || !open); }}><Icon size={18} />{label}</button>)}</nav>
    <div className="sidebar-body" key={tab}>
      <div className="sidebar-heading"><div><span>사이트 편집</span><h2>{tab === "templates" ? "어떤 모습으로 만들까요?" : tab === "images" ? "내 사진으로 채워보세요" : tab === "schedule" ? "공개 일정 관리" : "페이지 구성"}</h2></div><button className="sidebar-close" onClick={() => setOpen(false)} aria-label="편집 도구 접기"><X size={20} /></button></div>
      {privatePane && content.navigation?.hidden.includes(privatePane) && <div className="sidebar-private">이 메뉴를 숨긴 상태예요. 추가한 내용은 초안에만 남습니다.<button disabled={disabled} onClick={()=>{change(c=>reveal(c,privatePane));onJump(privatePane);}}>메뉴에 표시하기</button></div>}
      {tab === "templates" && <fieldset disabled={disabled} className="sidebar-fieldset"><DesignPresets content={content} change={change} choose={choose}/><div className="sidebar-regions" role="group" aria-label="템플릿 영역">{(["top", "middle", "bottom"] as const).map(key => <button type="button" key={key} aria-pressed={region === key} onClick={() => setRegion(key)}>{SECTION_INFO[key].label}</button>)}</div><SectionTemplatePicker section={region} layout={content.layout} onChange={onLayout} /></fieldset>}
      {tab === "images" && <>
        <p className="sidebar-help">여러 장을 함께 올리거나 보관함의 사진을 골라 배치하세요. 제목은 자동으로 붙고 나중에 수정할 수 있어요.</p>
        <label className="direct-upload"><input type="checkbox" checked={direct} disabled={disabled} onChange={event=>setDirect(event.target.checked)}/>업로드하고 갤러리에 바로 추가</label>
        <p className="upload-space">갤러리 {content.projects.length}/{MAX_PHOTOS}장 · 남은 칸을 넘는 사진은 보관함에만 저장됩니다.</p>
        <div className="library-upload" onDragOver={event => { if (!disabled && !uploading && event.dataTransfer.types.includes("Files")) event.preventDefault(); }} onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); void upload(Array.from(event.dataTransfer.files)); } }}>
          <Upload size={23} /><strong>사진을 올려 보관하세요</strong><span>JPG · PNG · WebP / 장당 5MB · 한 번에 60장</span><Button variant="outline" disabled={disabled || uploading} onClick={() => fileInput.current?.click()}>사진 업로드</Button><input ref={fileInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple aria-label="보관함에 사진 업로드" disabled={disabled || uploading} onChange={event => void upload(Array.from(event.target.files ?? []))} />
        </div>
        {uploadMessage && <p className="sidebar-help" role="status">{uploadMessage}</p>}
        {uploading && <button className="batch-button" onClick={()=>{cancelled.current=true;setUploadMessage("현재 파일을 마치고 중단합니다.");}}>남은 업로드 중단</button>}
        {!!retry.length && <button className="batch-button" disabled={disabled} onClick={()=>void upload(retry)}>미등록 {retry.length}장 다시 시도</button>}
        {!!errors.length && <ul className="library-errors" role="alert">{errors.map((message,i) => <li key={i}>{message}</li>)}</ul>}
        <div className="library-count"><strong>내 이미지 <span>{images.length}</span></strong><button className="batch-button" disabled={disabled} onClick={()=>{setBulk(!bulk);setChosen([]);}}>{bulk?"선택 취소":"여러 장 선택"}</button></div>
        {bulk && <div className="photo-actions">
          <button disabled={disabled} onClick={()=>setChosen(images.filter(image=>!used.has(image.id)).slice(0,space))}>보이는 사진 모두 선택</button>
          <button disabled={disabled || !pending.length || !space} onClick={()=>{addPhotos(pending.slice(0,space));setChosen([]);setBulk(false);setOpen(false);}}>{Math.min(space,pending.length)}장 추가</button>
        </div>}
        <div className="library-grid">{images.map((image, index) => <button type="button" key={image.id} disabled={disabled || (bulk && used.has(image.id))} draggable={!disabled && !bulk} aria-pressed={bulk ? pending.some(row=>row.id===image.id) : selectedImage?.id === image.id} aria-label={`보관함 사진 ${index + 1} 선택`} onClick={() => {
          if (!bulk) { onSelect(image); setOpen(false); return; }
          if (pending.some(row=>row.id===image.id)) setChosen(pending.filter(row=>row.id!==image.id));
          else if (pending.length < space) setChosen([...pending,image]);
        }} onDragStart={event => { event.dataTransfer.setData(IMAGE_DRAG_TYPE, image.id); event.dataTransfer.effectAllowed = "copy"; }}><img src={mediaUrl(ownerId, image)+"?size=thumb"} width={image.width} height={image.height} alt={`내 사진 ${index + 1}`} draggable={false} loading="lazy" /><span>{image.width} × {image.height}</span></button>)}</div>
        {!images.length && !loading && <p className="sidebar-help">아직 사진이 없어요. 사진을 올리면 여기에 모아둘 수 있어요.</p>}
        {libraryError && <p className="field-error" role="alert">{libraryError}</p>}
        {(hasMore || libraryError) && <Button variant="outline" className="full-width" disabled={loading} onClick={loadMore}>{loading ? "불러오는 중…" : libraryError ? "다시 불러오기" : "사진 더 보기"}</Button>}
        {loading && <p role="status" className="sidebar-help">사진을 불러오고 있어요…</p>}
      </>}
      {tab === "structure" && <SiteBuilder content={content} disabled={disabled} change={change} choose={choose} jump={onJump}/>}
      {tab === "schedule" && <>
        <p className="sidebar-help">강습, 행사, 상담 일정을 등록하세요. 신청 링크를 비워두면 모집 중인 일정에서 문의 양식으로 연결됩니다.</p>
        <ScheduleEditor entries={content.schedule ?? []} disabled={disabled} onChange={entries=>{
          change(c=>({...c,schedule:entries}));
          if (!content.navigation?.hidden.includes("schedule")) onJump("schedule");
        }}/>
      </>}
    </div>
  </aside>;
}
