"use client";
import { clearEditorData } from "@/lib/editor-recovery";
import Link from "next/link";
import { useState } from "react";
import { Copy, ExternalLink, Eye, ImageIcon, Pencil, Plus, Check, Trash2 } from "lucide-react";
import { dateK } from "@/lib/subscription";
import { publicSiteUrl } from "@/lib/brand";
import { formatDate } from "@/lib/utils";
import { api } from "@/lib/api-client";
import type { SiteRecord } from "@/lib/schema";
import { usePublishPlan } from "@/hooks/use-publish-plan";
import { useSite } from "@/hooks/use-site";
import { useAuth } from "./auth-provider";
import { SiteHeader } from "./site-header";
import { DashboardNav } from "./dashboard-nav";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { mediaUrl } from "@/lib/media";
import { artSource } from "@/lib/cover-art";
import { unpublishedChanges } from "@/lib/section-edit";
import { VisitStats } from "./visit-stats";
import { ShareActions } from "./share-actions";
import { SiteQr } from "./site-qr";
import { ChangeAddress } from "./change-address";
function PublicationLink({site}:{site:SiteRecord}){
  const plan=usePublishPlan(site.ownerId,false,false);
  return <Button asChild>
    <Link href="/dashboard/editor?step=5">
      {plan.route==="publish" && site.status==="private" ? "현재 초안으로 다시 공개" : plan.blocked ? "공개 조건 확인" : plan.label}
    </Link>
  </Button>;
}

export function Dashboard() {
  const { site, setSite, loading, error, reload } = useSite();
  const { user, logout } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  async function unpublish() {
    if (!site) return;
    setBusy(true);
    setActionError("");
    try {
      setSite(
        await api<SiteRecord>("/api/site/unpublish", {
          method: "POST",
          body: JSON.stringify({ revision: site.revision }),
        }),
      );
      setConfirm(false);
      setNotice("홈페이지를 비공개로 전환했어요.");
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!site) return;
    setBusy(true);
    setActionError("");
    try {
      const result = await api<SiteRecord & { mediaCleanupPending?: boolean }>("/api/site/delete", {
        method: "POST",
        body: JSON.stringify({ revision: site.revision }),
      });
      clearEditorData(site.ownerId);
      setSite(result);
      setConfirmDelete(false);
      setNotice(result.mediaCleanupPending
        ? "홈페이지를 삭제했어요. 일부 사진 파일의 정리가 끝나지 않아 고객센터 확인이 필요해요."
        : "홈페이지를 삭제했어요.");
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      if (!site?.slug) return;
      await navigator.clipboard.writeText(publicSiteUrl(site.slug));
      setNotice("주소를 복사했어요.");
    } catch {
      setActionError("복사하지 못했어요. 표시된 주소를 직접 복사해주세요.");
    }
  }
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell dashboard">
        <DashboardNav />
        <div className="dashboard-heading">
          <div>
            <p className="eyebrow">나만의 온라인 공간</p>
            <h1>내 홈페이지 관리</h1>
            <p>{site?.status==="published"?(site.accessUntil?"공개 이용 기한 · "+dateK(site.accessUntil):"기존 공개 상태를 유지하고 있어요."):"만들기와 저장은 무료예요. 공개할 때 구독을 확인해요."}</p>
          </div>
          <div className="account-menu">
            <span>{user?.email}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                try {
                  await logout();
                } catch (e) {
                  setActionError((e as Error).message);
                }
              }}
            >
              로그아웃
            </Button>
          </div>
        </div>
        {loading ? (
          <div className="state-panel" aria-busy="true" role="status">
            홈페이지를 불러오는 중이에요…
          </div>
        ) : error ? (
          <div className="state-panel" role="alert">
            <p>{error}</p>
            <Button onClick={() => void reload()}>다시 시도</Button>
          </div>
        ) : (
          site && (
            <>
              {site.revision === 0 ? (
                <section className="dashboard-welcome">
                  <div className="welcome-icon">
                    <LayoutMark />
                  </div>
                  <h2>나만의 첫 홈페이지를 만들어볼까요?</h2>
                  <p>
                    마음에 드는 예시나 업종을 골라보세요. 완성된 홈페이지에서 사진과 글을 하나씩 바꿀 수 있어요.
                  </p>
                  <Button asChild>
                    <Link href="/dashboard/editor">
                      <Plus size={18} />
                      홈페이지 만들기
                    </Link>
                  </Button>
                  <div className="welcome-steps">
                    {["예시 고르기", "이름과 메뉴", "글과 사진 바꾸기", "저장 또는 공개"].map((s, i) => (
                      <span key={s}>
                        <b>{i + 1}</b>
                        {s}
                      </span>
                    ))}
                  </div>
                </section>
              ) : (
                <section className="dashboard-site">
                  <div className="dashboard-photo">
                    {site.draft.hero ? (
                      <img
                        src={mediaUrl(site.ownerId, site.draft.hero, undefined, "thumb")}
                        alt="초안 대표 사진"
                        width={site.draft.hero.width}
                        height={site.draft.hero.height}
                        style={{ objectPosition: site.draft.heroPosition }}
                      />
                    ) : site.draft.coverArt && site.draft.textCover ? (
                      <img src={artSource(site.draft.coverArt)} alt="초안 표지 그림" width={1200} height={900} />
                    ) : (
                      <div>
                        <ImageIcon size={38} strokeWidth={1} />
                        <span>{site.draft.textCover ? "글 중심 표지" : "대표 사진을 등록해주세요"}</span>
                      </div>
                    )}
                    <span className="photo-caption">현재 초안</span>
                  </div>
                  <div className="dashboard-site-info">
                    <span className={`status-badge ${site.status}`}>
                      {site.status === "published"
                        ? "공개 중"
                        : site.status === "private"
                          ? "비공개"
                          : "작성 중"}
                    </span>
                    <h2>{site.draft.name || "이름을 입력하지 않은 홈페이지"}</h2>
                    <p>{site.draft.tagline || "한 줄 소개를 작성해주세요."}</p>
                    <dl className="dashboard-dates">
                      <div>
                        <dt>마지막 저장</dt>
                        <dd>{formatDate(site.savedAt)}</dd>
                      </div>
                      {site.publishedAt && (
                        <div>
                          <dt>마지막 공개</dt>
                          <dd>{formatDate(site.publishedAt)}</dd>
                        </div>
                      )}
                    </dl>
                    {site.published && unpublishedChanges(site.draft, site.published) && (
                      <p className="notice compact">아직 공개하지 않은 변경사항이 있어요.</p>
                    )}
                    <div className="dashboard-actions">
                      <Button asChild>
                        <Link href="/dashboard/editor">
                          <Pencil size={17} />
                          홈페이지 편집
                        </Link>
                      </Button>
                      <Button asChild variant="outline">
                        <Link href="/dashboard/preview">
                          <Eye size={17} />
                          미리보기
                        </Link>
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => {
                          setActionError("");
                          setConfirmDelete(true);
                        }}
                      >
                        <Trash2 size={17} />
                        삭제하기
                      </Button>
                    </div>
                  </div>
                </section>
              )}
              {site.slug && (
                <section className="dashboard-address">
                  <div>
                    <span className="eyebrow">나만의 홈페이지 주소</span>
                    <p className="selectable">
                      {publicSiteUrl(site.slug)}
                    </p>
                    {site.status === "private" && (
                      <p className="notice compact">
                        비공개 중에는 QR로 접속할 수 없어요. 다시 공개하면 같은 주소의 QR을 쓸 수 있어요.
                      </p>
                    )}
                  </div>
                  <div>
                    <ChangeAddress slug={site.slug} revision={site.revision} addressChangedAt={site.addressChangedAt}
                      disabled={busy} onChanged={(change) => {
                        setSite((current) => current && { ...current, ...change });
                        setActionError("");
                        setNotice("홈페이지 주소를 변경했어요. 기존 링크와 QR 코드도 계속 사용할 수 있어요.");
                      }} />
                    <Button variant="outline" size="sm" onClick={() => void copy()}>
                      <Copy size={16} />
                      주소 복사
                    </Button>
                    {site.status === "published" && (
                      <Button asChild variant="outline" size="sm">
                        <a href={publicSiteUrl(site.slug)} target="_blank" rel="noopener noreferrer">
                          <ExternalLink size={16} />
                          홈페이지 열기
                        </a>
                      </Button>
                    )}
                  </div>
                </section>
              )}
              {site.slug && site.status === "published" && (
                <section className="dashboard-qr" aria-label="홈페이지 접속 QR">
                  <div>
                    <span className="eyebrow">접속 QR</span>
                    <h3>휴대폰 카메라로 열 수 있어요.</h3>
                    <p>공개된 주소가 들어 있어요. 명함이나 안내문에 붙여 공유하세요.</p>
                    {site.published && (
                      <ShareActions slug={site.slug} ownerId={site.ownerId} published={site.published} />
                    )}{" "}
                  </div>
                  <SiteQr
                    url={publicSiteUrl(site.slug)}
                    label={`${site.published?.name || "홈페이지"}로 이동하는 QR 코드`}
                    fileName={`${site.slug}-qr.png`}
                  />
                </section>
              )}
              {site.slug && site.status === "published" && site.published && (
                <VisitStats
                  content={site.published}
                  slug={site.slug}
                  enabled={!!site.statsEnabled}
                  onChange={(value) =>
                    setSite((old) => (old && old.slug === site.slug ? { ...old, statsEnabled: value } : old))
                  }
                />
              )}
              {site.revision > 0 && (
                <section className="dashboard-publish">
                  <div>
                    <h3>
                      {site.status === "published"
                        ? "공개 상태 관리"
                        : site.status === "private"
                          ? "다시 방문자를 맞이할 준비가 됐나요?"
                          : "홈페이지를 완성했다면, 공개해보세요."}
                    </h3>
                    <p>
                      {site.status === "published"
                        ? "일정 관리에서 원하는 일정만 바로 공개할 수 있어요. 다른 변경사항은 편집기에서 업데이트하세요."
                        : "현재 초안을 확인하고 공개해요. 공개하면 내 홈페이지 주소로 방문자가 방문할 수 있어요."}
                    </p>
                  </div>
                  {site.status === "published" ? (
                    <Button variant="outline" onClick={() => setConfirm(true)}>
                      비공개로 전환
                    </Button>
                  ) : (
                    <PublicationLink site={site} />
                  )}
                </section>
              )}
            </>
          )
        )}
        {notice && (
          <p className="feedback success" role="status">
            <Check size={18} />
            {notice}
          </p>
        )}
        {actionError && (
          <p className="feedback error" role="alert">
            {actionError}
          </p>
        )}
        <div className="dashboard-help">
          <h3>저장과 공개, 이렇게 달라요.</h3>
          <div>
            <p>
              <strong>초안 자동 저장</strong>작성 중인 내용은 나만 볼 수 있게 자동으로 저장돼요.
            </p>
            <p>
              <strong>홈페이지 공개</strong>완성된 내용을 내 주소로 방문한 방문자에게 보여줘요.
            </p>
            <p>
              <strong>공개 내용 업데이트</strong>수정한 초안을 방문자에게 보여줄 내용으로 바꿔요.
            </p>
          </div>
        </div>
      </main>
      <Dialog
        open={confirm}
        onOpenChange={(v) => {
          if (!busy) setConfirm(v);
        }}
      >
        <DialogContent>
          <DialogTitle>홈페이지를 비공개로 전환할까요?</DialogTitle>
          <DialogDescription>
            홈페이지 주소로 접속할 수 없게 됩니다. 입력 내용과 주소는 보관돼요. {site?.accessUntil?"비공개로 바꿔도 구독은 유지돼요. 해지는 구독 관리에서 해주세요.":"기존 무료 공개가 종료되며 다시 공개하려면 구독이 필요해요."}
          </DialogDescription>
          <div className="dialog-actions">
            <Button variant="outline" onClick={() => setConfirm(false)} disabled={busy}>
              취소
            </Button>
            <Button variant="destructive" onClick={() => void unpublish()} disabled={busy}>
              {busy ? "변경 중…" : "비공개로 전환"}
            </Button>
          </div>
          {actionError && (
            <p className="field-error" role="alert">
              {actionError}
            </p>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={confirmDelete}
        onOpenChange={(v) => {
          if (!busy) setConfirmDelete(v);
        }}
      >
        <DialogContent>
          <DialogTitle>정말 홈페이지를 삭제할까요?</DialogTitle>
          <DialogDescription>
            초안과 공개본, 이전 버전, 보관함 사진을 지우면 복구할 수 없어요. 기존 문의와 주소 예약은
            남아요. 홈페이지를 삭제해도 구독은 유지되며 해지는 구독 관리에서 할 수 있어요.
          </DialogDescription>
          <div className="dialog-actions">
            <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={busy}>
              취소
            </Button>
            <Button variant="destructive" onClick={() => void remove()} disabled={busy}>
              {busy ? "삭제 중…" : "삭제하기"}
            </Button>
          </div>
          {actionError && (
            <p className="field-error" role="alert">
              {actionError}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
function LayoutMark() {
  return <span aria-hidden="true">▤</span>;
}
