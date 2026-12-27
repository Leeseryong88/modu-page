"use client";
import { useState, useEffect } from "react";
import { useAuth } from "@/components/auth-provider";
import { SiteHeader } from "@/components/site-header";
import { DashboardNav } from "@/components/dashboard-nav";
import { api } from "@/lib/api-client";
import { dateK, labels, PRICE, type Directory, type Member } from "@/lib/subscription";

const actions = {
  grant: "지원 이용권 지급",
  cancel: "구독 해지",
  suspend: "공개 제한",
  restore: "제한 해제",
  approve: "환불 승인",
  reject: "환불 반려",
  settle: "환불 지급 확인",
};
type Action = keyof typeof actions;
const query = (search = "", cursor?: string) =>
  api<Directory>("/api/admin", { method: "POST", body: JSON.stringify({ action: "list", search, cursor }) });
function Detail({ user, refresh }: { user: Member; refresh: () => Promise<void> }) {
  const [action, choose] = useState<Action>(),
    [note, setNote] = useState(""),
    [days, setDays] = useState(30),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const refund = user.refund;
  const [amount, setAmount] = useState(refund?.amount ?? 0);
  const paid = user.state === "paid";
  const choices: Action[] = [];
  if (!user.admin) {
    choices.push(user.state === "suspended" ? "restore" : "suspend");
    if (user.renew || ["trial", "support"].includes(user.state)) choices.push("cancel");
    if (refund?.status !== "pending" && !["suspended", "paid", "legacy", "trial"].includes(user.state))
      choices.push("grant");
    if (refund?.status === "pending") choices.push("approve", "reject");
    if (refund?.status === "approved") choices.push("settle");
  }
  async function run() {
    if (!action || busy) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/admin", {
        method: "POST",
        body: JSON.stringify({
          uid: user.uid,
          version: user.version,
          action,
          note,
          ...(action === "grant" ? { days } : {}),
          ...(action === "approve" ? { amount } : {}),
          requestId: refund?.id,
        }),
      });
      choose(undefined);
      setNote("");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="mp-card">
      <h2>{user.email || user.uid}</h2>
      <dl>
        <dt>회원 UID</dt>
        <dd>{user.uid}</dd>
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
          {user.slug ? "/" + user.slug : "주소 없음"} · {user.live ? "공개 중" : "비공개"}
        </dd>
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
        {user.end && (
          <>
            <dt>이용 기한</dt>
            <dd>{dateK(user.end)}</dd>
          </>
        )}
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
      <div className="mp-actions">
        {choices.map((k) => (
          <button
            key={k}
            disabled={busy}
            aria-pressed={action === k}
            className="mp-quiet"
            onClick={() => {
              choose(k);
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
          className="mp-info"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <h3>
            {actions[action]} · {user.email}
          </h3>
          <p>
            {
              {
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
          <label>
            {["approve", "reject", "settle"].includes(action)
              ? "회원에게 표시할 처리 내용"
              : "관리 기록용 사유"}
            <textarea
              maxLength={300}
              required
              minLength={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="mp-actions">
            <button disabled={busy || note.trim().length < 2} className="mp-primary">
              {actions[action]} 확정
            </button>
            <button type="button" disabled={busy} className="mp-quiet" onClick={() => choose(undefined)}>
              취소
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <h3>최근 처리 기록</h3>
      {user.history?.map((h, i) => (
        <div key={i} className="mp-log">
          <strong>{h.action}</strong> · {dateK(h.at)}
          <p>{h.note}</p>
          <small>처리 UID · {h.actor}</small>
        </div>
      ))}
      {!user.history?.length && <p>아직 처리한 내역이 없습니다.</p>}
    </article>
  );
}

export default function AdminPage() {
  const { admin } = useAuth();
  const [data, setData] = useState<Directory>(),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    if (!admin) return;
    let active = true;
    query()
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [admin]);
  async function load(value: string, cursor?: string, updated = false) {
    setBusy(true);
    setError("");
    setNotice("");
    setSearch(value);
    try {
      const d = await query(value.trim(), cursor);
      setSelected(!!value.trim());
      setData(d);
      if (updated) setNotice("변경 사항을 저장했습니다.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <SiteHeader />
      <main className="mp-plan mp-manage" id="main">
        <DashboardNav />
        <h1>운영 관리</h1>
        {!admin ? (
          <p role="alert">관리자로 등록된 계정만 이용할 수 있어요.</p>
        ) : (
          <>
            <p>회원과 공개 권한을 관리합니다. 결제 서비스 연결 전에는 실제 청구·환급이 실행되지 않습니다.</p>
            {error && (
              <p role="alert">
                {error} <button onClick={() => load("")}>다시 시도</button>
              </p>
            )}
            {notice && <p role="status">{notice}</p>}
            {data ? (
              <>
                <div className="mp-summary">
                  <div>
                    약관 동의 회원<b>{data.counts.members}</b>
                  </div>
                  <div>
                    누적 체험 회원<b>{data.counts.trials}</b>
                  </div>
                  <div>
                    공개 제한 회원<b>{data.counts.restricted}</b>
                  </div>
                </div>
                <div className="mp-info">
                  <strong>
                    환불 처리 대기 {data.queue.length}
                    {data.queue.length === 50 ? "+" : ""}건
                  </strong>
                  {data.queue.map((r) => (
                    <button key={r.id} className="mp-row" disabled={busy} onClick={() => load(r.uid)}>
                      {r.status === "pending" ? "검토" : "지급 대기"} · {dateK(r.requested)} ·{" "}
                      {r.amount.toLocaleString()}원
                    </button>
                  ))}
                </div>
                <form
                  className="mp-actions"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void load(search);
                  }}
                >
                  <input
                    type="search"
                    aria-label="회원 검색"
                    placeholder="이메일 전체, UID 또는 /사이트주소"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <button disabled={busy} className="mp-primary">
                    조회
                  </button>
                  <button type="button" disabled={busy} className="mp-quiet" onClick={() => load("")}>
                    전체 목록
                  </button>
                </form>
                <fieldset disabled={busy}>
                  {!data.items.length ? (
                    <p>일치하는 회원이 없습니다.</p>
                  ) : selected ? (
                    <Detail
                      key={data.items[0].uid + ":" + data.items[0].version}
                      user={data.items[0]}
                      refresh={() => load(data.items[0].uid, undefined, true)}
                    />
                  ) : (
                    <>
                      {data.items.map((u) => (
                        <button className="mp-row" key={u.uid} onClick={() => load(u.uid)}>
                          <strong>{u.email || u.uid}</strong>
                          <span>
                            {u.slug ? "/" + u.slug : "주소 없음"} · {u.live ? "공개" : "비공개"}
                          </span>
                          <span>{labels[u.state]} ›</span>
                        </button>
                      ))}
                      {data.next && (
                        <button className="mp-quiet" onClick={() => load("", data.next)}>
                          다음 회원 보기
                        </button>
                      )}
                    </>
                  )}
                </fieldset>
              </>
            ) : (
              !error && <p role="status">회원 정보를 불러오고 있어요…</p>
            )}
          </>
        )}
      </main>
    </>
  );
}
