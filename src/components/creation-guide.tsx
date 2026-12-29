"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, LockKeyhole, RotateCcw } from "lucide-react";
import { useGuideSteps } from "@/hooks/use-guide-steps";
import { useStartKeyboard } from "@/hooks/use-start-keyboard";
import { useRestoredPhotos, useStartPhotos } from "@/hooks/use-start-photos";
import { customPlan, exampleIndustries, industryFromProfile, plans, suggestedIndustry, type GuidePlan, type GuideStep } from "@/lib/industry-guides";
import { type Identity, type StartPreferences, guideIssue, identitySchema } from "@/lib/personalize";
import { designExample, startContent, starters } from "@/lib/starter";
import { incompleteOffer, recipeFor } from "@/lib/start-brief";
import { exampleEditorHref } from "@/lib/start-path";
import { clearProgress, interruptedGuide, readProgress, rememberSession, requestNewDraft, saveProgress, type StartProgress } from "@/lib/start-photo";
import { startWithPhotos } from "@/lib/photo-plan";
import { matchRecipe } from "@/lib/site-recipes";
import { useAuth } from "./auth-provider";
import type { GuideProps } from "./guide-button";
import { ProfileFields, OfferFields, PhotoFields, VisitFields, EventFields, ReviewFields, stepLabel } from "./guide-fields";
import { IndustryPicker, type PickIndustry } from "./industry-picker";
import { GuidePreview } from "./guide-preview";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./creation-guide.css";

type Props = GuideProps & { close: () => void; opener: RefObject<HTMLElement | null> };
type Owner = { owner: string | null };

export default function CreationGuide(props: Props) {
  const { user, loading } = useAuth();
  const owner = user?.uid ?? null;
  if (loading) return <Waiting close={props.close} />;
  return <ResumeGuide key={owner ?? "guest"} {...props} owner={owner} />;
}

function Waiting({ close }: { close: () => void }) {
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent>
      <DialogTitle>작성 준비 중</DialogTitle>
      <DialogDescription role="status">잠시만 기다려 주세요.</DialogDescription>
    </DialogContent>
  </Dialog>;
}

function ResumeGuide(props: Props & Owner) {
  const [saved] = useState(() => props.initialIdentity?.preferences?.template ? null :
    readProgress(props.owner, "guide") ?? (!props.owner ? interruptedGuide() : null));
  const [resuming, setResuming] = useState(false);
  const active = resuming ? saved : null;
  const restored = useRestoredPhotos(active);
  if (restored.loading) return <Waiting close={props.close} />;
  return <Interview key={active?.id ?? "blank"} {...props}
    initialPhotos={active ? restored.photos : props.initialPhotos}
    initialIdentity={active ? active.identity : props.initialIdentity}
    resume={saved && !active ? () => setResuming(true) : undefined}
    previous={saved} position={active?.guide ?? props.initialGuide} restoreError={!!restored.error} />;
}

function recommended(title: StartPreferences["template"]) {
  const design = title && title !== "직접 입력" ? matchRecipe(title)?.design : "studio";
  return starters.find(entry => entry.design.id === design)?.example ?? starters[0].example;
}

function instructions(plan: GuidePlan, step: GuideStep, fromExample: boolean) {
  switch (step) {
    case "profile": return ["홈페이지에 어떤 이름을 쓸까요?", fromExample
      ? "예시 디자인을 유지해요. 아래로 스크롤하거나 ‘다음’을 눌러 채우세요."
      : "이름을 적으면 표지가 바뀌어요. 아래로 스크롤하거나 ‘다음’을 누르세요."];
    case "photos": return ["어떤 사진으로 기억되면 좋을까요?", plan.photo];
    case "offers": return [plan.question, "아래 항목을 눌러 추가하거나 직접 적어 주세요. 비운 항목은 보이지 않아요."];
    case "schedule": return ["언제, 어디서 만날까요?", "첫 일정을 적으면 일정표가 생겨요. 날짜가 정해지지 않았다면 건너뛰세요."];
    case "visit": return [plan.group === "창작·개인" || plan.group === "기업·기술" ? "함께 일할 분께 무엇을 알려 줄까요?" : plan.group === "모임·행사" ? "참여하려면 어떻게 해야 할까요?" : "방문 전에 무엇을 알려 줄까요?", "공개할 내용만 적어 주세요. 방문자는 홈페이지의 문의 양식으로도 연락할 수 있어요."];
    case "review": return ["내 사이트를 확인해 보세요", "아래에서 수정할 항목을 누르세요. 초안을 만들어도 바로 공개되지 않아요."];
  }
}

function Interview({ source, mode, initialIdentity, initialPhotos, owner, close, opener, createDraft, onPrepared,
  position, previous, resume, restoreError }: Props & Owner & {
    previous: StartProgress | null;
    position?: StartProgress["guide"];
    resume?: () => void;
    restoreError: boolean;
  }) {
  const router = useRouter();
  const origin = designExample(position?.source ?? source) ?? starters[0].example;
  const fromExample = (position?.mode ?? mode) === "example";
  const prepared = !position && !!initialIdentity?.preferences?.template;
  const initial = initialIdentity?.preferences?.template ?? (fromExample ? exampleIndustries[origin.slug] :
    suggestedIndustry(initialIdentity?.specialty ?? "")) ?? "직접 입력";
  const [identity, setIdentity] = useState<Identity>(() => ({
    name: initialIdentity?.name ?? "",
    specialty: initialIdentity?.specialty ?? (initial === "직접 입력" ? "" : initial),
    tagline: initialIdentity?.tagline ?? "",
    preferences: { ...initialIdentity?.preferences, template: initial },
  }));
  const [adaptExample, setAdaptExample] = useState(fromExample && !position && !initialIdentity?.preferences?.template);
  const prefs = identity.preferences!;
  const job = prefs.template!;
  const plan = job === "직접 입력" ? customPlan : plans[job];
  const steps = [...plan.steps];
  // Switching professions should never silently discard a scheduled date.
  if (prefs.event && !steps.includes("schedule")) steps.splice(steps.indexOf("visit"), 0, "schedule");
  const [pendingJob, setPendingJob] = useState<Parameters<PickIndustry> | null>(null);
  const [picking, setPicking] = useState(!fromExample && !position && !prepared);
  const [started, setStarted] = useState(!!position || prepared);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState<{ identity: Identity; captions: Record<string, string>; targets: Record<string, string> } | null>(null);
  const [design, selectDesign] = useState(position?.design ?? origin.slug);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [withoutPhotos, setWithoutPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const selection = useStartPhotos(initialPhotos, position ? previous?.coverId : undefined);
  const { photos, cover, reading } = selection;
  const ordered = useMemo(() => cover ? [cover, ...photos.filter(photo => photo.id !== cover.id)] : photos, [photos, cover]);
  const [captions, setCaptions] = useState<Record<string, string>>(() => Object.fromEntries(
    (initialPhotos ?? []).map((photo, index) => [photo.id, initialIdentity?.preferences?.captions?.[index] ?? ""]),
  ));
  const [targets, setTargets] = useState<Record<string, string>>(() => Object.fromEntries(
    (initialPhotos ?? []).map((photo, index) => [photo.id, initialIdentity?.preferences?.photoTargets?.[index] ?? "auto"]),
  ));
  const answers = useMemo(() => ({
    ...identity,
    preferences: {
      ...identity.preferences,
      captions: ordered.map(photo => captions[photo.id] ?? ""),
      photoTargets: ordered.map(photo => targets[photo.id] || "auto"),
    },
  }), [identity, ordered, captions, targets]);
  function placePhoto(id: string, target: string) {
    mark();
    setTargets(current => {
      const next = { ...current };
      if (target !== "projects" && target !== "auto") {
        for (const key in next) if (next[key] === target) next[key] = "projects";
      }
      next[id] = target;
      return next;
    });
  }
  const [dialog, setDialog] = useState<HTMLDivElement | null>(null);
  const { step, field, jump, scroller, onFocus, onScroll } = useGuideSteps(
    position && steps.includes(position.step) ? position.step : prepared ? "review" : "profile", dialog, picking,
  );
  useStartKeyboard(dialog);

  useEffect(() => {
    if (!started || picking || busy || reading || pending.current || (restoreError && !dirty)) return;
    let current = true;
    void saveProgress(owner, answers, null, ordered, cover?.id, {
      mode: fromExample ? "example" : "industry", source: origin.slug, design, step,
    }).catch(() => { if (current) setStorageError(true); });
    return () => { current = false; };
  }, [owner, started, picking, busy, reading, answers, ordered, cover?.id, origin.slug, fromExample, design, step, restoreError, dirty]);

  const defaultDesign = fromExample ? origin : recommended(job);
  const chosen = designExample(design) ?? defaultDesign;
  const recipe = recipeFor(identity);
  useEffect(() => {
    // Load the editor bundle while a signed-in owner is filling the form.
    // No photos or answers are sent until they confirm the draft.
    if (!owner || onPrepared || !started || picking) return;
    router.prefetch(exampleEditorHref(chosen.slug, true));
  }, [owner, onPrepared, started, picking, router, chosen.slug]);
  const showOriginal = fromExample && !started && !identity.name && !cover && step === "profile";
  const content = useMemo(() => {
    const info = {
      ...answers, name: answers.name.trim() || "나의 이름",
      specialty: answers.specialty.trim(), tagline: answers.tagline.trim(),
    };
    const images = ordered.map(({ id, width, height }) => ({ id, width, height }));
    return startWithPhotos(startContent(chosen, info, true), images, info.preferences);
  }, [answers, chosen, ordered]);
  const site = {
    ...chosen, content, category: content.specialty || "내 홈페이지",
    imageSources: Object.fromEntries(photos.map(photo => [photo.id, photo.src])),
  };
  // A placement selector changes the section shown in the preview only.
  // Stay on the photo step so the user can keep arranging other pictures.
  const selectedPhoto = step === "photos" && field.startsWith("placement-")
    ? photos[Number(field.slice("placement-".length))]?.id : undefined;
  const index = steps.indexOf(step);
  const next = steps[index + 1];
  const locked = busy || !!reading;

  function mark() {
    setStarted(true);
    setDirty(true);
    setError("");
    setWithoutPhotos(false);
  }
  function update(values: Partial<Identity>) {
    mark();
    setIdentity(old => ({ ...old, ...values }));
  }
  function updateProfile(values: Partial<Identity>) {
    if (values.specialty !== undefined && adaptExample && !editing && !prefs.offers?.length && !prefs.event && !prefs.about) {
      // The design always stays the same. New prompts follow only a complete
      // profession, before the owner has entered any industry-specific facts.
      const template = industryFromProfile(values.specialty) ?? initial;
      update({ ...values, preferences: { ...prefs, template } });
    } else update(values);
  }
  function patch(values: StartPreferences) {
    mark();
    setIdentity(old => ({ ...old, preferences: { ...old.preferences, ...values } }));
  }
  const choose: PickIndustry = (template, specialty) => {
    const filled = prefs.offers?.some(item => item.title.trim() || item.meta.trim() || item.description.trim());
    const event = prefs.event;
    if (template !== job && (filled || event && (event.date || event.start || event.title.trim() || event.place.trim()))) {
      setPendingJob([template, specialty]);
      return;
    }
    applyJob(template, specialty);
  };
  function applyJob(template: Parameters<PickIndustry>[0], specialty: string, reset = false) {
    setPendingJob(null);
    setAdaptExample(false);
    if (!fromExample && (!started || job !== template)) selectDesign(recommended(template).slug);
    const keepLabel = template === job && identity.specialty && specialty === template;
    update({
      specialty: keepLabel ? identity.specialty : specialty,
      preferences: { ...prefs, template, ...(reset && { offers: [], event: undefined, priority: "auto" as const }) },
    });
    setPicking(false);
    go("profile", template === "직접 입력" && !specialty ? "specialty" : "");
    selection.endPhotoEdit(true);
    setEditing(null);
  }
  function go(target: GuideStep, name = "") {
    setError("");
    setWithoutPhotos(false);
    jump(target, name);
  }
  function problem(at: GuideStep, name: string, message: string) {
    setError(message);
    jump(at, name);
    return false;
  }
  function valid(all = false) {
    if (!identity.name.trim()) return problem("profile", "name", "이름 또는 상호를 입력해 주세요.");
    if ((all || step === "offers") && incompleteOffer(identity)) {
      const i = prefs.offers!.findIndex(row => !row.title.trim() && (row.meta.trim() || row.description.trim()));
      return problem("offers", "offer-" + i, "세부 정보를 적은 항목의 이름을 채우거나 항목을 빼 주세요.");
    }
    const issue = guideIssue(prefs);
    if (issue && (all || step === issue.step)) return problem(issue.step, issue.field, issue.message);
    return true;
  }
  function edit(target: GuideStep) {
    setEditing({ identity, captions, targets });
    if (target === "photos") selection.beginPhotoEdit();
    go(target);
  }
  function review() {
    if (!valid(true)) return;
    mark();
    selection.endPhotoEdit(true);
    setEditing(null);
    go("review");
  }
  async function finish(textOnly = false) {
    if (locked || pending.current || !valid(true)) return;
    const parsed = identitySchema.safeParse(answers);
    if (!parsed.success) { setError("입력한 내용을 다시 확인해 주세요."); return; }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const files = textOnly ? [] : ordered;
      const id = await rememberSession(parsed.data, files, owner, {
        mode: fromExample ? "example" : "industry", source: origin.slug, design: chosen.slug, step: "review",
      });
      if (onPrepared) onPrepared(id, chosen.slug, files);
      else {
        if (owner) requestNewDraft(id, owner, chosen.slug);
        router.push(exampleEditorHref(chosen.slug, true) + "&setup=" + id);
      }
      clearProgress(owner, "guide");
      if (initialIdentity && !prepared && !position) clearProgress(owner);
    } catch {
      pending.current = false;
      setBusy(false);
      const retry = !textOnly && ordered.length > 0;
      setWithoutPhotos(retry);
      setError(retry ? "사진을 임시 보관하지 못했어요. 다시 시도하거나 글만 이어가세요." :
        "이 기기에 임시 저장하지 못했어요. 브라우저에서 사이트 데이터 저장을 허용해 주세요.");
    }
  }

  const draft = !started && previous && resume && (
    <div className="cg-resume">
      <span>{previous.identity.name || previous.identity.specialty || "내 사이트"} · 작성하던 내용이 있어요.</span>
      <button type="button" onClick={resume}><RotateCcw size={14} />이어쓰기</button>
    </div>
  );
  const back = () => {
    if (editing) {
      setIdentity(editing.identity);
      setCaptions(editing.captions);
      setTargets(editing.targets);
      selection.endPhotoEdit(false);
      setEditing(null);
      go("review");
    } else if (index > 0) go(steps[index - 1]);
    else if (fromExample) close();
    else setPicking(true);
  };
  const forward = () => {
    if (locked) return;
    if (step === "review") void finish();
    else if (editing || next === "review") review();
    else if (valid()) {
      mark();
      go(next);
    }
  };
  const label = step === "review" ? createDraft || (owner && !onPrepared) ? "비공개 초안 만들기" :
      !owner ? "로그인하고 이어가기" : onPrepared ? "기존 초안과 비교" : "편집기로 이어가기"
    : editing ? "수정 마치기" : next === "review" ? "최종 확인" : "다음 · " + stepLabel(next, content);
  return (
    <Dialog open onOpenChange={open => { if (!open && !locked) close(); }}>
      <DialogContent ref={setDialog} className="creation-guide" data-picker={picking} data-step={step}
        aria-busy={busy}
        onOpenAutoFocus={e => {
          e.preventDefault();
          (e.target as HTMLElement).querySelector<HTMLElement>("h2[tabindex]")?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={e => {
          e.preventDefault();
          if (!pending.current) opener.current?.focus({ preventScroll: true });
        }}
        onPointerDownOutside={e => { if (started || locked) e.preventDefault(); }}>
        <DialogDescription className="sr-only">직업이나 업종에 맞춰 한 단계씩 내 홈페이지를 만들어요.</DialogDescription>
        {picking ? (
          <IndustryPicker choose={choose} keepDesign={fromExample}
            selected={started || fromExample || initialIdentity?.specialty ? job : undefined}
            back={started || fromExample ? () => setPicking(false) : undefined}>
            {draft}
            {started && <p className="cg-keep">직접 적은 글과 사진은 유지돼요. 바뀐 업종에 맞춰 확인해 주세요.</p>}
          </IndustryPicker>
        ) : (
          <>
            <GuidePreview site={site} original={origin} showOriginal={showOriginal} exampleMode={fromExample}
              step={step} field={field} selectedPhoto={selectedPhoto} />
            <form className="cg-process" noValidate
              onSubmit={event => {
                event.preventDefault();
                event.stopPropagation();
                // Scrolling to the summary must not turn Enter in a text field into confirmation.
                if (step !== "review" || document.activeElement?.matches(".cg-continue")) forward();
              }}>
              <div className="cg-topline">
                <button type="button" disabled={locked} onClick={() => setPicking(true)}>
                  {job === "직접 입력" ? identity.specialty || "직접 입력" : job} <ChevronRight size={14} />
                </button>
                <label className="cg-jump">
                  <span aria-live="polite">{index + 1} / {steps.length} · {stepLabel(step, content)}</span>
                  {!editing && <>
                    <ChevronDown size={15} aria-hidden />
                    <select aria-label="작성 단계로 이동" disabled={locked} value={step} onChange={event => {
                      const target = steps.find(part => part === event.target.value);
                      if (target === "review") review();
                      else if (target) go(target);
                    }}>
                      {steps.map((part, order) => <option key={part} value={part}>
                        {order + 1}. {stepLabel(part, content)}
                      </option>)}
                    </select>
                  </>}
                </label>
              </div>
              <div className="cg-meter" aria-hidden>
                {steps.map((s, i) => <i key={s} data-active={i <= index} />)}
              </div>
              <DialogTitle className="sr-only">내 홈페이지 만들기</DialogTitle>
              <div className="cg-fields" ref={scroller} onFocus={onFocus} onScroll={onScroll}>
                {(editing ? [step] : steps).map((part) => {
                  const [question, help] = instructions(plan, part, fromExample);
                  return (
                    <section key={part} data-question={part} className="cg-question">
                      {part === "profile" && draft}
                      <h2 tabIndex={-1}>{question}</h2>
                      <p className="cg-help">{help}</p>
                      {position?.step === part && !dirty && <p role="status" className="cg-note">작성하던 내용을 불러왔어요.</p>}
                      {restoreError && part === "photos" && <p role="alert" className="field-error">임시 사진을 불러오지 못했어요. 사진을 다시 골라 주세요.</p>}
                      <fieldset className="cg-inputs" disabled={busy} aria-label={question}>
                        {part === "profile" && <ProfileFields identity={identity} change={updateProfile}
                          adaptedFrom={adaptExample && job !== initial && initial !== "직접 입력" ? initial : undefined}
                          keepDesign={fromExample} applyJob={title => choose(title, identity.specialty)}
                          switchJob={() => setPicking(true)} title={recipe?.headline || "궁금한 점을 편하게 물어보세요."} />}
                        {part === "offers" && <OfferFields value={prefs} plan={plan} change={patch} />}
                        {part === "schedule" && <EventFields value={prefs} plan={plan} change={patch} />}
                        {part === "visit" && <VisitFields value={prefs} plan={plan} change={patch}
                          placeholder={recipe?.guide || "관심 있는 내용과 함께하고 싶은 일을 알려 주세요."} />}
                        {part === "photos" && <PhotoFields selection={selection} c={content} captions={captions}
                          targets={targets} place={placePhoto} onPhotoChange={mark}
                          namePhoto={(id, title) => {
                            placePhoto(id, "projects");
                            setCaptions(old => ({ ...old, [id]: title }));
                          }} />}
                        {part === "review" && !onPrepared && owner && <p className="cg-note">기존 초안이 있으면 교체 전에 한 번 더 확인해요.</p>}
                        {part === "review" && <ReviewFields value={prefs} plan={{ ...plan, steps }} change={patch} c={content}
                          edit={edit}
                          design={chosen.slug} original={defaultDesign.slug}
                          setDesign={slug => { mark(); selectDesign(slug); }} />}
                      </fieldset>
                      {storageError && step === part ? <p role="alert" className="field-error">이 탭에 임시 보관할 수 없어요. 닫기 전에 초안을 만들어 주세요.</p>
                        : part === "profile" && <p className="cg-local"><LockKeyhole size={13} />이 탭에서 한 시간 동안 이어 쓸 수 있어요.</p>}
                    </section>
                  );
                })}
              </div>
              <div className="cg-next">
                {error && <div role="alert" className="field-error">{error}
                  {withoutPhotos && <button type="button" className="cg-text-button" disabled={locked} onClick={() => void finish(true)}>사진은 나중에 넣기</button>}
                </div>}
                {step !== "review" && !editing && (
                  <div className="cg-shortcuts">
                    <span>{step === "profile" ? "이름만 있어도 시작할 수 있어요" : "이 단계는 선택 사항이에요"}</span>
                    <button type="button" disabled={locked} onClick={review}>바로 최종 확인</button>
                  </div>
                )}
                <div>
                  <button type="button" disabled={locked} className="cg-back" onClick={back}>
                    <ArrowLeft size={17} />{editing ? "수정 취소" : index === 0 ? fromExample ? "예시" : "업종" : "이전"}
                  </button>
                  <button type={step === "review" ? "button" : "submit"} className="cg-continue" disabled={locked}
                    onClick={step === "review" ? forward : undefined}>
                    {busy ? "준비 중…" : reading || label}<ArrowRight size={18} />
                  </button>
                </div>
              </div>
            </form>
          </>
        )}
        {pendingJob && (
          <Dialog open onOpenChange={open => { if (!open) setPendingJob(null); }}>
            <DialogContent className="cg-change-job">
              <DialogTitle>{pendingJob[1] || "새 업종"}에 맞춰 바꿀까요?</DialogTitle>
              <DialogDescription>
                이름, 소개, 사진과 연락처는 유지해요. 이전에 작성한 항목과 일정을 어떻게 할까요?
              </DialogDescription>
              <ul>
                {prefs.offers?.map(item => (item.title || item.meta || item.description) &&
                  <li key={item.id}>{item.title || item.meta || item.description}</li>)}
                {prefs.event && <li>{prefs.event.date} {prefs.event.title || prefs.event.place || prefs.event.start}</li>}
              </ul>
              <Button type="button" onClick={() => applyJob(...pendingJob)}>항목과 일정 유지하기</Button>
              <Button type="button" variant="outline" onClick={() => applyJob(...pendingJob, true)}>항목과 일정 비우기</Button>
              <Button type="button" variant="ghost" onClick={() => setPendingJob(null)}>변경 취소</Button>
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  );
}
