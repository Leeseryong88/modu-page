"use client";
import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CircleCheck, CreditCard, LockKeyhole } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { ContentCheck } from "@/components/content-check";
import { CONTENT_POLICY } from "@/lib/content-policy";
import { api } from "@/lib/api-client";
import { checkout, checkoutApi } from "@/lib/checkout";
import { publicSiteUrl } from "@/lib/brand";
import { formatKRW, MONTHLY_PRICE, POLICY, dateK, monthAfter, type Summary } from "@/lib/subscription";
import type { Registration, TestView } from "@/lib/toss-test";
import type { SiteRecord } from "@/lib/schema";
import "@/components/plans.css";
import "./checkout.css";

const management = "/dashboard/subscription";
const editor = "/dashboard/editor?step=5";
type Published = { slug: string; end: number };

async function loadCheckout() {
  const url = new URL(location.href);
  const result = url.searchParams.get("result");
  const revision = Number(url.searchParams.get("revision")) || 0;
  const preview = url.searchParams.get("preview") === "1";
  if (result) {
    url.searchParams.delete("result");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }
  const [info, run, site] = await Promise.all([
    api<Summary>("/api/subscription"),
    checkout(result === "finish" ? "finish" : "status"),
    revision ? api<SiteRecord>("/api/site") : undefined,
  ]);
  return { info, run, site, revision, preview, result, today: Date.now() };
}

export default function TestCheckout() {
  const ref = useRef<ReturnType<typeof loadCheckout> | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadCheckout>>>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [sdk, setSdk] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [rights, setRights] = useState(false);
  const [published, setPublished] = useState<Published>();
  const [done, setDone] = useState<TestView>();
  useEffect(() => {
    let live = true;
    ref.current ??= loadCheckout();
    ref.current
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  const site = data?.site;
  const slug = site?.slug || site?.draftSlug;
  const run = data?.run;
  const preview = data?.preview || (!data?.revision && data && !data.info.canStart);
  const trial = !preview;
  const fromEditor = !!data?.revision;
  const ready = !!run?.registered;
  const scheduled = run?.stage === "scheduled";
  const back = fromEditor ? editor : management;
  const stale = fromEditor && (data?.revision !== site?.revision || !slug || !data?.info.canStart);
  const blocked =
    !!run &&
    (data?.info.state === "suspended" ||
      stale ||
      (ready && !["ready", "failed", "refunded"].includes(run.stage) && !(preview && scheduled)));
  const registering = !ready;
  const toEditor = ready && trial && !fromEditor;

  async function submit() {
    if (!data || !run || pending || blocked) return;
    setError("");
    setPending(true);
    try {
      const version = run.version;
      if (registering) {
        if (!window.TossPayments) throw new Error("결제창을 불러오지 못했어요. 새로고침해 주세요.");
        const { clientKey, customerKey } = await checkout<Registration>("start", { version });
        if (!clientKey.startsWith("test_ck_")) throw new Error("테스트 설정을 확인해 주세요.");
        const callback = new URL(checkoutApi + "/return", location.origin);
        if (fromEditor) callback.searchParams.set("revision", String(data.revision));
        else if (preview) callback.searchParams.set("preview", "1");
        try {
          await window.TossPayments(clientKey).payment({ customerKey }).requestBillingAuth({
            method: "CARD",
            successUrl: callback.href,
            failUrl: callback.href,
            windowTarget: "self",
          });
        } catch {
          throw new Error("등록창을 열 수 없어요. 잠시 후 다시 시도해 주세요.");
        }
      } else if (accepted) {
        if (preview) {
          setDone(await checkout("charge", { version, accept: POLICY }));
        } else if (site && slug && rights) {
          setPublished(
            await checkout<Published>("publish", {
              version,
              revision: site.revision,
              slug,
              accept: POLICY,
              rights: CONTENT_POLICY,
              publishAsIs: true,
            }),
          );
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "처리하지 못했어요. 다시 확인해 주세요.");
      await checkout("status")
        .then((run) => setData({ ...data, run, result: null }))
        .catch(() => {});
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <SiteHeader />
      <main className="mp-plan mp-checkout" id="main">
        <Link className="co-back" href={back}>
          <ArrowLeft size={16} />
          {fromEditor ? "편집기로 돌아가기" : "구독 관리"}
        </Link>
        {published || done ? (
          <section className="co-complete" role="status">
            <CircleCheck size={54} aria-hidden />
            <h1>
              {published
                ? "사이트를 공개했어요"
                : done?.stage === "paid"
                  ? "테스트 결제가 완료됐어요"
                  : "취소된 주문이에요"}
            </h1>
            {published ? (
              <>
                <p>오늘 결제 금액은 0원이에요. {dateK(published.end)}까지 무료로 이용할 수 있어요.</p>
                <p>무료 기간이 끝나면 {MONTHLY_PRICE} 테스트 승인을 한 번 요청해요. 실제 청구는 없어요.</p>
                <a className="mp-primary" href={publicSiteUrl(published.slug)}>
                  내 홈페이지 보기
                </a>
              </>
            ) : (
              <>
                <p>테스트 주문 금액 {done?.orderAmount ? formatKRW(done.orderAmount) : MONTHLY_PRICE} · 실제 청구 0원</p>
                <p>주문번호 {done?.orderId}</p>
              </>
            )}
            <Link href={management} className="mp-quiet">
              구독 및 결제 내역 보기
            </Link>
          </section>
        ) : (
          <>
            <div className="co-heading">
              <h1>{preview ? "월 구독 결제" : "구독 및 결제"}</h1>
              <span>테스트 모드</span>
            </div>
            {!data && !error && <p role="status">구독 정보를 확인하고 있어요…</p>}
            {data && run && (
              <>
                {registering && (
                  <Script
                    src="https://js.tosspayments.com/v2/standard"
                    onReady={() => setSdk(true)}
                    onError={() =>
                      setError("토스페이먼츠를 불러오지 못했어요. 네트워크 연결을 확인해 주세요.")
                    }
                  />
                )}
                {data.result === "cancel" && (
                  <p className="co-message" role="status">
                    카드 등록을 취소했어요. 결제나 공개는 진행되지 않았어요.
                  </p>
                )}
                <div className="co-grid">
                  <section className="co-main">
                    <p className="co-caption">이즈마이페이지 · 전체 기능</p>
                    <h2>{trial ? "첫 한 달은 무료예요" : "한 달 이용료를 확인하세요"}</h2>
                    {site && slug && (
                      <p className="co-address">
                        <strong>{site.draft.name}</strong>
                        <br />
                        {publicSiteUrl(slug)}
                      </p>
                    )}
                    <ul>
                      <li>
                        <Check size={17} /> 모든 디자인과 편집 기능
                      </li>
                      <li>
                        <Check size={17} /> 홈페이지 한 곳 공개 · 링크와 QR 공유
                      </li>
                      <li>
                        <Check size={17} /> 방문 통계 · 문의함 · 일정 관리
                      </li>
                    </ul>
                    <h3>결제수단</h3>
                    <div className="co-card">
                      <CreditCard size={22} />
                      <div>
                        <b>{ready ? "테스트 카드 등록 완료" : "신용카드 · 체크카드"}</b>
                        <small>
                          {ready
                            ? "토스페이먼츠 · 구독 관리에서 변경 가능"
                            : "토스페이먼츠에서 안전하게 등록해요."}
                        </small>
                      </div>
                    </div>
                    <p className="co-note">
                      {trial
                        ? "무료 기간은 등록일이 아닌 첫 공개일부터 한 달이에요."
                        : "무료 기간 종료 후 결제를 미리 체험할 수 있어요."}{" "}
                      실제 돈은 청구되지 않아요. 테스트용 정보만 입력해 주세요.
                    </p>
                  </section>
                  <section className="co-total">
                    <h2>결제 금액</h2>
                    <div className="co-line">
                      <span>월 이용료</span>
                      <b>{MONTHLY_PRICE}</b>
                    </div>
                    {trial && (
                      <div className="co-line co-saving">
                        <span>첫 달 무료</span>
                        <b>−{MONTHLY_PRICE}</b>
                      </div>
                    )}
                    <div className="co-line co-sum">
                      <b>{preview ? "테스트 결제" : "오늘 결제"}</b>
                      <strong>{trial ? "0원" : MONTHLY_PRICE}</strong>
                    </div>
                    <small>부가세 포함 · 실제 청구 0원</small>
                    {trial ? (
                      <p>
                        첫 공개 후 한 달 뒤 {MONTHLY_PRICE}의 테스트 결제가 한 번 예약돼요.
                        {fromEditor && (
                          <>
                            {" "}
                            오늘 공개하면 <strong>{dateK(monthAfter(data.today))}경</strong>에 진행돼요.
                          </>
                        )}{" "}
                        무료 기간 중 해지하면 즉시 비공개로 전환되고 예약이 취소돼요.
                      </p>
                    ) : (
                      <p>
                        {scheduled ? "지금 테스트 결제를 진행하면 기존 예약은 사라져요. " : ""}테스트 승인은
                        실제 공개 기간이나 구독 요금을 변경하지 않아요. 구독 관리에서 승인을 취소할 수 있어요.
                      </p>
                    )}
                    <p className="co-note">
                      테스트 중에는 무료 기간까지만 공개돼요. 정식 서비스의 월 자동결제에는 별도 동의가
                      필요해요.
                    </p>
                    {blocked ? (
                      <div className="co-message" role="alert">
                        {stale
                          ? "처음 확인한 초안이나 구독 상태가 바뀌었어요. 편집기에서 다시 확인해 주세요."
                          : "현재 구독 및 결제 상태를 먼저 확인해 주세요."}
                        <Link className="mp-quiet" href={stale ? editor : management}>
                          {stale ? "편집기로 돌아가기" : "구독 관리 열기"}
                        </Link>
                      </div>
                    ) : toEditor ? (
                      <>
                        <p>카드 등록이 끝났어요. 편집기에서 공개할 내용을 확인해 주세요.</p>
                        <Link className="mp-primary" href={editor}>
                          홈페이지 공개 준비하기
                        </Link>
                      </>
                    ) : (
                      <>
                        {ready && trial && <ContentCheck checked={rights} onChange={setRights} />}
                        {ready && (
                          <label>
                            <input
                              type="checkbox"
                              checked={accepted}
                              onChange={(e) => setAccepted(e.target.checked)}
                            />
                            {trial
                              ? "현재 초안 공개와 첫 달 무료 구독, 한 달 뒤 1회 테스트 결제에 동의합니다."
                              : MONTHLY_PRICE + " 테스트 결제를 1회 진행하는 데 동의합니다."}
                          </label>
                        )}
                        <button
                          type="button"
                          className="mp-primary"
                          onClick={submit}
                          disabled={pending || (registering ? !sdk : !accepted || (trial && !rights))}
                        >
                          <LockKeyhole size={17} />
                          {pending
                            ? "처리 중…"
                            : registering
                              ? "결제카드 등록"
                              : trial
                                ? "0원으로 구독하고 공개하기"
                                : MONTHLY_PRICE + " 테스트 결제하기"}
                        </button>
                      </>
                    )}
                    <div className="co-links">
                      <a href="/terms" target="_blank" rel="noopener">
                        이용약관
                      </a>{" "}
                      ·{" "}
                      <a href="/service/refunds" target="_blank" rel="noopener">
                        해지·환불 규정
                      </a>
                    </div>
                  </section>
                </div>
              </>
            )}
            {error && (
              <p className="co-message" role="alert">
                {error} <button onClick={() => location.reload()}>다시 확인</button> ·{" "}
                <Link href={management}>구독 관리</Link>
              </p>
            )}
          </>
        )}
      </main>
    </>
  );
}
