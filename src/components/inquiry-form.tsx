"use client";
import {
  useId,
  useState,
  useImperativeHandle,
  useRef,
  type Ref,
  type FormEvent,
  type ReactNode,
} from "react";
import { CheckCircle2, Inbox, Settings2, Send } from "lucide-react";
import { INQUIRY_KINDS } from "@/lib/inquiry-kinds";
import { experiences, type Experience } from "@/lib/experience";
import { type InquiryInput } from "@/lib/inquiries";

const EMPTY_FORM = {
  name: "",
  phone: "",
  kind: "일반 문의" as InquiryInput["kind"],
  region: "",
  message: "",
  consent: false,
  website: "",
};
export type InquiryHandle = {
  selectEvent: (name: string) => void;
  selectItem: (name: string, kind?: InquiryInput["kind"]) => void;
};
export function InquiryForm({
  eventTarget,
  siteName,
  slug,
  mode = "public",
  onConfigure,
  anchorId = "inquiry",
  experience,
  intro,
}: {
  eventTarget?: Ref<InquiryHandle>;
  siteName: string;
  slug?: string;
  mode?: "public" | "preview" | "example";
  onConfigure?: () => void;
  anchorId?: string;
  experience?: Experience;
  intro: { kicker: ReactNode; title: ReactNode; text: ReactNode };
}) {
  const instance = useId();
  const readOnly = mode === "preview" || !!onConfigure;
  const Form = readOnly ? "div" : "form";
  // There is one inquiry form per published page. A stable prefix also works
  // when React hydrates only the site subtree of the server-rendered document.
  const prefix = mode === "public" && slug ? "public-inquiry" : instance;
  const profile = experience && experiences[experience];
  const defaults = { ...EMPTY_FORM, kind: profile?.kind ?? EMPTY_FORM.kind };
  const [form, setForm] = useState(defaults),
    [requestId, setRequestId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({}),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(false),
    [received, setReceived] = useState(false),
    [demoNotice, setDemoNotice] = useState(false);
  const eventPrefix = useRef("");
  function prepareMessage(prefix: string, kind: InquiryInput["kind"]) {
    if (readOnly || busy) return;
    const original = form.message.startsWith(eventPrefix.current)
      ? form.message.slice(eventPrefix.current.length)
      : form.message;
    if (original.length + prefix.length > 2000) {
      setError("입력한 글이 길어 선택한 항목을 덧붙일 수 없어요.");
      return;
    }
    setReceived(false);
    setDemoNotice(false);
    setRequestId("");
    setError("");
    eventPrefix.current = prefix;
    setForm({ ...form, kind, message: prefix + original });
    setErrors((previous) => ({ ...previous, message: "", kind: "" }));
  }
  useImperativeHandle(eventTarget, () => ({
    selectEvent(name) {
      prepareMessage(`[${name}] 일정 문의드립니다.\n`, "참여·수강 문의");
    },
    selectItem(name, kind) {
      prepareMessage(`[${name}] 문의드립니다.\n`, kind ?? defaults.kind);
    },
  }));
  function change<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
    setRequestId("");
    setErrors((previous) => ({ ...previous, [key]: "" }));
    setError("");
    setDemoNotice(false);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (readOnly || busy) return;
    const id = requestId || crypto.randomUUID();
    setRequestId(id);
    setBusy(true);
    try {
      const { inquiryInputSchema } = await import("@/lib/inquiries");
      const parsed = inquiryInputSchema.safeParse({ ...form, requestId: id });
      if (!parsed.success) {
        const issues = Object.fromEntries(
          parsed.error.issues.map((issue) => [issue.path.join("."), issue.message]),
        );
        setErrors(issues);
        requestAnimationFrame(() =>
          document.getElementById(`${prefix}-${String(parsed.error.issues[0].path[0])}`)?.focus(),
        );
        return;
      }
      setErrors({});
      setError("");
      if (mode === "example") {
        setDemoNotice(true);
        return;
      }
      if (!slug) {
        setError("문의할 홈페이지를 확인하지 못했어요. 페이지를 새로고침해주세요.");
        return;
      }
      const response = await fetch(`/api/public/inquiries/${encodeURIComponent(slug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const result = await response.json();
      if (!response.ok || !result.received)
        throw new Error(result.error || "접수하지 못했어요. 다시 시도해주세요.");
      setReceived(true);
      setForm(defaults);
      eventPrefix.current = "";
    } catch (e) {
      setError(e instanceof Error ? e.message : "접수하지 못했어요. 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  }
  const fieldProps = (key: keyof typeof form) => ({
    id: `${prefix}-${key}`,
    "aria-invalid": !!errors[key],
    "aria-describedby":
      [key === "message" && profile ? `${prefix}-hint` : null, errors[key] ? `${prefix}-${key}-error` : null]
        .filter(Boolean)
        .join(" ") || undefined,
  });
  const fieldError = (key: keyof typeof form) =>
    errors[key] && (
      <p id={`${prefix}-${key}-error`} className="inquiry-field-error">
        {errors[key]}
      </p>
    );
  return (
    <section
      id={anchorId}
      className="inquiry-section"
      {...(intro.title ? { "aria-labelledby": `${prefix}-title` } : { "aria-label": "문의 남기기" })}
    >
      <div className="inquiry-intro">
        {intro.kicker && (
          <p className="section-kicker" data-path="headings.inquiryKicker">
            {intro.kicker}
          </p>
        )}
        {intro.title && (
          <h3 data-path="headings.inquiryTitle" id={`${prefix}-title`} className="preserve-lines">
            {intro.title}
          </h3>
        )}
        {intro.text && (
          <p data-path="headings.inquiryIntro" className="preserve-lines">
            {intro.text}
          </p>
        )}
        {!onConfigure && mode !== "public" && (
          <p className="inquiry-demo-label">
            {mode === "example"
              ? "예시 양식 · 실제 문의는 전송되지 않아요."
              : "미리보기에서는 입력할 수 없어요."}
          </p>
        )}
      </div>
      {onConfigure ? (
        <div className="inquiry-settings">
          <strong><Inbox size={19} aria-hidden /> 방문자용 문의 양식</strong>
          <p>공개한 홈페이지에서 방문자가 남긴 문의는 내 사이트의 문의함에서 확인할 수 있어요.</p>
          <button type="button" data-path="inquiryEnabled" onClick={onConfigure}>
            <Settings2 size={16} aria-hidden /> 문의 접수 설정
          </button>
        </div>
      ) : received ? (
        <div className="inquiry-received" role="status">
          <CheckCircle2 size={28} />
          <h4>문의가 접수됐어요.</h4>
          <p>{siteName}에서 내용을 확인한 뒤 연락드릴 예정이에요.</p>
          <button
            type="button"
            className="business-button secondary"
            onClick={() => {
              setReceived(false);
              setRequestId("");
            }}
          >
            새 문의 작성
          </button>
        </div>
      ) : (
        <Form {...(readOnly ? { inert: true } : { onSubmit: submit, noValidate: true })} className="inquiry-form">
          <fieldset disabled={busy || readOnly}>
            <div className="inquiry-field-row">
              <div>
                <label htmlFor={`${prefix}-name`}>
                  성함 <span>필수</span>
                </label>
                <input
                  {...fieldProps("name")}
                  value={form.name}
                  onChange={(e) => change("name", e.target.value)}
                  maxLength={40}
                  autoComplete="name"
                  placeholder={profile ? "이름" : "성함을 적어주세요"}
                />
                {fieldError("name")}
              </div>
              <div>
                <label htmlFor={`${prefix}-phone`}>
                  연락처 <span>필수</span>
                </label>
                <input
                  {...fieldProps("phone")}
                  type="tel"
                  value={form.phone}
                  onChange={(e) => change("phone", e.target.value)}
                  maxLength={24}
                  autoComplete="tel"
                  placeholder="010-0000-0000"
                />
                {fieldError("phone")}
              </div>
            </div>
            <div className="inquiry-field-row">
              <div>
                <label htmlFor={`${prefix}-kind`}>문의 종류</label>
                <select
                  {...fieldProps("kind")}
                  value={form.kind}
                  onChange={(e) => change("kind", e.target.value as InquiryInput["kind"])}
                >
                  {INQUIRY_KINDS.map((kind) => (
                    <option key={kind}>{kind}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${prefix}-region`}>
                  지역 <span className="inquiry-optional">선택</span>
                </label>
                <input
                  {...fieldProps("region")}
                  value={form.region}
                  onChange={(e) => change("region", e.target.value)}
                  maxLength={80}
                  placeholder={profile ? "예) 수원" : "예: 수원 영통구"}
                />
                {fieldError("region")}
              </div>
            </div>
            <div>
              <label htmlFor={`${prefix}-message`}>
                문의 내용 <span>필수</span>
              </label>
              {profile && (
                <p className="fo-inquiry-hint" id={`${prefix}-hint`}>
                  {profile.hint}
                </p>
              )}
              <textarea
                {...fieldProps("message")}
                rows={5}
                value={form.message}
                onChange={(e) => change("message", e.target.value)}
                maxLength={2000}
                placeholder={
                  profile
                    ? "10자 이상 적어주세요."
                    : "함께하고 싶은 일, 원하시는 일정, 궁금한 점을 10자 이상 적어주세요."
                }
              />
              <p className="inquiry-length">{form.message.length} / 2,000자</p>
              {fieldError("message")}
            </div>
            <div className="inquiry-honeypot" aria-hidden="true">
              <label htmlFor={`${prefix}-website`}>Website</label>
              <input
                id={`${prefix}-website`}
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={form.website}
                onChange={(e) => change("website", e.target.value)}
              />
            </div>
            <p className="inquiry-privacy">
              문의 확인과 답변을 위해 이름·연락처·문의 내용을 {siteName || "홈페이지 운영자"}에 전달합니다.
              입력한 내용은 공개되지 않습니다.
            </p>
            <label className="inquiry-consent" htmlFor={`${prefix}-consent`}>
              <input
                {...fieldProps("consent")}
                type="checkbox"
                checked={form.consent}
                onChange={(e) => change("consent", e.target.checked)}
              />
              <span>문의 답변을 위한 정보 제공에 동의합니다. (필수)</span>
            </label>
            {fieldError("consent")}
            {error && (
              <p className="inquiry-field-error" role="alert">
                {error} 입력한 내용은 유지되어 있어요.
              </p>
            )}
            {demoNotice && (
              <p className="inquiry-demo-notice" role="status">
                양식 체험을 완료했어요. 실제 문의는 전송하지 않았습니다. 공개한 홈페이지에서는 접수 내용이
                홈페이지 운영자의 문의함에 저장돼요.
              </p>
            )}
            <button type={readOnly ? "button" : "submit"} className="business-button inquiry-submit" disabled={busy || readOnly}>
              <Send size={17} />
              {busy ? "접수하고 있어요…" : mode === "example" ? "문의 양식 체험하기" : "문의 보내기"}
            </button>
          </fieldset>
        </Form>
      )}
    </section>
  );
}
