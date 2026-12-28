"use client";
import { publicSiteUrl } from "@/lib/brand";
import { ChangeAddress } from "@/components/change-address";
import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { periodBlocked, periodInput, periodIssue, periodTime } from "@/lib/access-period";
import { dateK, labels, PRICE, type Member } from "@/lib/subscription";

const actions = {
  setEnd: "이용 기간 수정",
  note: "내부 메모",
  grant: "지원 이용권 지급",
  cancel: "구독 해지",
  suspend: "공개 제한",
  restore: "제한 해제",
  approve: "환불 승인",
  reject: "환불 반려",
  settle: "환불 지급 확인",
};
type Action = keyof typeof actions;
export function MemberDetail({
  user,
  refresh,
  busy,
  setBusy,
  clearNotice,
}: {
  user: Member;
  refresh: (message: string) => Promise<void>;
  busy: boolean;
  setBusy: (value: boolean) => void;
  clearNotice: () => void;
}) {
  const noteId = useRef("");
  const [conflict, setConflict] = useState(false);
  const [action, choose] = useState<Action>(),
    [note, setNote] = useState(""),
    [days, setDays] = useState(30),
    [error, setError] = useState("");
  const refund = user.refund;
  const [openedAt, setOpenedAt] = useState(0);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const blocked = periodBlocked(user.state, refund?.status);
  const end = periodTime(day + "T" + time);
  const editing = action === "setEnd";
  const shortening = !!user.end && end < user.end;
  const unchanged = !!user.end && day + "T" + time === periodInput(user.end);
  const problem = editing ? periodIssue(user, end, openedAt) : "";
  function pickEnd(ms: number) {
    const [date, clock] = periodInput(ms).split("T");
    setDay(date);
    setTime(clock);
    setConfirmed(false);
  }
  const [amount, setAmount] = useState(refund?.amount ?? 0);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (action) form.current?.scrollIntoView({ block: "nearest" });
  }, [action]);
  const paid = user.state === "paid";
  const choices: Action[] = [];
  if (!user.admin) {
    if (!blocked) choices.push("setEnd");
    choices.push("note");
    if (user.renew || ["trial", "support"].includes(user.state)) choices.push("cancel");
    if (!blocked && !["paid", "trial"].includes(user.state))
      choices.push("grant");
    if (refund?.status === "pending") choices.unshift("approve", "reject");
    if (refund?.status === "approved") choices.unshift("settle");
    choices.push(user.state === "suspended" ? "restore" : "suspend");
  }
  async function run() {
    if (!action || busy || conflict || problem || (editing && shortening && !confirmed)) return;
    if (action === "note") noteId.current ||= crypto.randomUUID();
    setBusy(true);
    setError("");
    try {
      await api("/api/admin", {
        method: "POST",
        body: JSON.stringify(
          action === "note"
            ? { uid: user.uid, action, note, requestId: noteId.current }
            : {
                uid: user.uid,
                version: user.version,
                action,
                note,
                ...(action === "grant" ? { days } : {}),
                ...(action === "approve" ? { amount } : {}),
                ...(action === "settle" ? { payoutConfirmed: true } : {}),
                ...(editing ? { end, confirmShorten: confirmed } : { requestId: refund?.id }),
              },
        ),
      });
      choose(undefined);
      setNote("");
      noteId.current = "";
      await refresh(editing ? "이용 기간 수정 완료 · " + dateK(end) + "까지 이용할 수 있어요."
        : action === "note" ? "내부 메모를 저장했어요." : actions[action] + " 처리를 완료했어요.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(true);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article>
      <dl>
        <dt>계정</dt>
        <dd>{user.admin ? "관리자" : user.disabled ? "사용 중지" : "일반"}</dd>
        <dt>인증 계정 생성</dt>
        <dd>{dateK(Date.parse(user.created))}</dd>
        <dt>마지막 로그인</dt>
        <dd>{user.lastLogin ? dateK(Date.parse(user.lastLogin)) : "기록 없음"}</dd>
        <dt>약관 동의</dt>
        <dd>{user.agreedAt ? dateK(user.agreedAt) : "미완료"}</dd>
        <dt>홈페이지</dt>
        <dd>
          {user.live && user.slug ? (
            <a className="ops-link" href={publicSiteUrl(user.slug)} target="_blank" rel="noreferrer">
              {user.publicName} · {publicSiteUrl(user.slug)} · 홈페이지 보기 <ExternalLink size={14} />{" "}
              <span className="sr-only">새 창</span>
            </a>
          ) : user.slug ? (
            publicSiteUrl(user.slug)
          ) : (
            "주소 없음"
          )}
        </dd>
        {user.publicationCheck && (
          <>
            <dt>게시 기준 확인</dt>
            <dd>
              {dateK(Date.parse(user.publicationCheck.at))} · {user.publicationCheck.policy} ·{" "}
              {user.publicationCheck.revision}판
            </dd>
          </>
        )}
        {user.email && (
          <>
            <dt>회원 연락</dt>
            <dd>
              <a
                className="ops-link"
                href={
                  "mailto:" +
                  encodeURIComponent(user.email).replace("%40", "@") +
                  "?subject=" +
                  encodeURIComponent("이즈마이페이지 게시물 관련 안내")
                }
              >
                회원에게 메일 쓰기
              </a>
            </dd>
          </>
        )}
        <dt>구독</dt>
        <dd>
          {labels[user.state]} · {user.renew ? "정기결제 예정" : "갱신 없음"}
        </dd>
        {user.trialAt && (
          <>
            <dt>무료 체험 시작</dt>
            <dd>{dateK(user.trialAt)}</dd>
          </>
        )}
        {user.start && (
          <>
            <dt>이용 시작</dt>
            <dd>{dateK(user.start)}</dd>
          </>
        )}
        {user.end && (
          <>
            <dt>이용 기한</dt>
            <dd>{dateK(user.end)}</dd>
          </>
        )}
        <dt>회원 UID</dt>
        <dd className="selectable">{user.uid}</dd>
      </dl>
      {refund && (
        <div className="mp-info">
          <strong>
            환불{" "}
            {{ pending: "접수", approved: "승인", rejected: "반려", settled: "지급 확인" }[refund.status]} ·{" "}
            {refund.amount.toLocaleString()}원
          </strong>
          <p>
            {dateK(refund.requested)} · {refund.paymentId}
          </p>
          <p>{refund.reason}</p>
          <p>{refund.answer}</p>
        </div>
      )}
      {user.admin && <p>관리자 계정은 이 화면에서 변경할 수 없습니다.</p>}
      {!user.admin && blocked && <p>{blocked}</p>}
      <div className="mp-actions">
        {!user.admin && user.slug && (
          <ChangeAddress slug={user.slug} uid={user.uid} disabled={busy || conflict}
            onChanged={({ slug }) => {
              choose(undefined);
              setError("");
              void refresh("홈페이지 주소 변경 완료 · " + publicSiteUrl(slug));
            }} />
        )}
        {choices.map((k) => (
          <button
            key={k}
            disabled={busy || conflict}
            aria-pressed={action === k}
            className={k === "approve" || k === "settle" ? "mp-primary" : "mp-quiet"}
            onClick={() => {
              if (k === action) return;
              clearNotice();
              choose(k);
              if (k === "setEnd") {
                const now = Date.now();
                setOpenedAt(now);
                pickEnd(user.end && user.end > now ? user.end : now + 30 * 86400000);
              }
              noteId.current = "";
              setAmount(refund?.amount ?? 0);
              setNote("");
              setError("");
            }}
          >
            {actions[k]}
          </button>
        ))}
      </div>
      {action && (
        <form
          ref={form}
          key={action}
          className="mp-info"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <h3>
            {actions[action]} · {user.email || user.uid}
          </h3>
          <p>
            {
              {
                setEnd: user.live
                  ? "지금 공개 중인 홈페이지에도 새 기한이 적용돼요. 기한이 지나면 비공개로 전환돼요."
                  : "기한을 변경해도 홈페이지는 비공개로 유지돼요. 회원이 직접 공개할 수 있어요.",
                note: "운영자만 볼 수 있어요. 구독 상태는 바뀌지 않아요. 카드 정보나 민감한 개인정보는 적지 마세요.",
                suspend: "공개를 즉시 중단하고 다음 결제를 취소합니다. 결제 내역은 유지됩니다.",
                restore: "제한만 해제합니다. 자동 재공개나 결제는 없습니다.",
                grant: "결제 내역 없이 지원 기간을 부여합니다. 기존 비공개 사이트는 회원이 직접 공개합니다.",
                cancel: paid ? "다음 결제만 취소합니다." : "즉시 비공개로 바뀌고 무료 이용이 끝납니다.",
                approve: "해당 이용권의 공개를 종료합니다. 지급은 별도로 처리해 주세요.",
                reject: "반려 이유를 회원에게 알립니다. 갱신은 재개하지 않습니다.",
                settle: "실제 환급이 완료된 경우에만 기록하세요. 이 작업은 돈을 이체하지 않습니다.",
              }[action]
            }
          </p>
          {editing && (
            <fieldset className="ops-period" disabled={busy || conflict}>
              <legend>새 이용 기한 · 한국 시간</legend>
              <p>기존 기한 · {user.end ? dateK(user.end) : "없음"}</p>
              <div className="ops-period-fields">
                <label>
                  종료 날짜
                  <input type="date" required min={periodInput(openedAt).slice(0, 10)} max="9999-12-31"
                    value={day} onChange={(e) => { setDay(e.target.value); setConfirmed(false); }} />
                </label>
                <label>
                  종료 시각
                  <input type="time" required value={time}
                    onChange={(e) => { setTime(e.target.value); setConfirmed(false); }} />
                </label>
              </div>
              <div className="ops-period-quick">
                {[7, 30, 90].map((days) => (
                  <button key={days} type="button" className="mp-quiet"
                    onClick={() => pickEnd(Math.max(openedAt, user.end ?? 0) + days * 86400000)}>
                    +{days}일
                  </button>
                ))}
              </div>
              <p role="status" className="ops-period-result">
                {unchanged ? "날짜나 시각을 바꾸거나 연장할 일수를 선택해 주세요."
                  : problem || "변경 후 · " + dateK(end)}
              </p>
              {["free", "expired", "cancelled"].includes(user.state) && (
                <p>지금부터 새 기한까지 결제 없이 지원 이용권을 지급해요.</p>
              )}
              {user.state === "trial" && <p>예약된 테스트 결제가 있다면 새 종료 시각으로 옮겨져요.</p>}
              {user.renew && <p>다음 자동결제도 새 종료 시각으로 미뤄져요.</p>}
              {user.paidUntil && <p>결제한 기간은 {dateK(user.paidUntil)}까지 보장돼요. 환불 계산 기준은 유지돼요.</p>}
              {!problem && shortening && (
                <label className="ops-confirm">
                  <input type="checkbox" checked={confirmed} required
                    onChange={(e) => setConfirmed(e.target.checked)} /> 이용 기간이 짧아지는 것을 확인했습니다.
                </label>
              )}
            </fieldset>
          )}
          {action === "grant" && (
            <label>
              일수 (1~365)
              <input
                type="number"
                required
                min={1}
                max={365}
                value={days || ""}
                onChange={(e) => setDays(+e.target.value)}
              />
            </label>
          )}
          {action === "approve" && (
            <label>
              승인 금액 (원)
              <input
                type="number"
                required
                min={refund?.amount}
                max={PRICE}
                value={amount || ""}
                onChange={(e) => setAmount(+e.target.value)}
              />
            </label>
          )}
          {action === "settle" && (
            <label className="ops-confirm">
              <input type="checkbox" required /> {refund?.amount.toLocaleString("ko-KR")}원이 실제로 환급된
              것을 확인했습니다.
            </label>
          )}
          <label>
            {["approve", "reject", "settle"].includes(action)
              ? "회원에게 표시할 처리 내용"
              : action === "note"
                ? "관리자 전용 메모"
                : "관리 기록용 사유"}
            <textarea
              maxLength={300}
              required
              minLength={2}
              value={note}
              disabled={busy}
              onChange={(e) => {
                noteId.current = "";
                setNote(e.target.value);
              }}
            />
          </label>
          <div className="mp-actions">
            <button disabled={busy || conflict || note.trim().length < 2 || !!problem || (editing && shortening && !confirmed)} className="mp-primary">
              {busy ? "저장 중…" : action === "note" ? "메모 저장" : actions[action] + " 확정"}
            </button>
            <button
              type="button"
              disabled={busy}
              className="mp-quiet"
              onClick={() => {
                choose(undefined);
                setError("");
              }}
            >
              취소
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {conflict && (
        <button
          disabled={busy}
          className="mp-quiet"
          onClick={async () => {
            await refresh("");
            setConflict(false);
            choose(undefined);
            setError("");
          }}
        >
          최신 상태 불러오기
        </button>
      )}
      <h3>최근 처리 기록</h3>
      {user.history?.map((h, i) => (
        <div key={i} className="mp-log" data-note={h.action === "내부 메모"}>
          <strong>{h.action}</strong> · {dateK(h.at)}
          {h.period && <p>{h.period.before ? dateK(h.period.before) : "기한 없음"} → {dateK(h.period.after)}</p>}
          <p>{h.note}</p>
          <small>
            {h.actor === user.uid
              ? "회원 본인"
              : h.actor === "billing"
                ? "결제 시스템"
                : "관리자 · " + h.actor}
          </small>
        </div>
      ))}
      {!user.history?.length && <p>아직 처리한 내역이 없습니다.</p>}
    </article>
  );
}
