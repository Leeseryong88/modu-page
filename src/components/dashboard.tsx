"use client";
import { clearEditorData } from "@/lib/editor-recovery";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  History,
  Eye,
  Globe2,
  Link2,
  Pencil,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import { dateK } from "@/lib/subscription";
import { publicSiteUrl } from "@/lib/brand";
import { formatDate } from "@/lib/utils";
import { api } from "@/lib/api-client";
import type { SiteRecord } from "@/lib/schema";
import { usePublishPlan } from "@/hooks/use-publish-plan";
import { useSite } from "@/hooks/use-site";
import { ManagementFrame } from "./management-frame";
import { BusinessTemplate } from "./business-template";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { unpublishedChanges } from "@/lib/section-edit";
import { VisitStats } from "./visit-stats";
import { ShareActions } from "./share-actions";
import { SiteQr } from "./site-qr";
import { ChangeAddress } from "./change-address";
import "./dashboard-home.css";

const VersionDialog = dynamic(() => import("./version-dialog").then((mod) => mod.VersionDialog));
const DashboardSharing = dynamic(() => import("./dashboard-sharing").then((mod) => mod.DashboardSharing));

function PublicationLink({ site }: { site: SiteRecord }) {
  const plan = usePublishPlan(site.ownerId, site.status === "published", false);
  return (
    <Button asChild className="home-publish">
      <Link href="/dashboard/editor?step=5">
        <Globe2 size={17} aria-hidden />
        {plan.route === "publish" && site.status === "private"
          ? "현재 초안으로 다시 공개"
          : plan.blocked
            ? "공개 조건 확인"
            : plan.label}
      </Link>
    </Button>
  );
}

function DraftCover({ site }: { site: SiteRecord }) {
  const viewport = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = viewport.current,
      sheet = page.current;
    if (!frame || !sheet) return;
    const resize = () => {
      if (!sheet.offsetWidth || !frame.clientWidth) return;
      const scale = frame.clientWidth / sheet.offsetWidth;
      sheet.style.transform = "scale(" + scale + ")";
      frame.style.height = Math.round(Math.min(sheet.offsetHeight * scale, frame.clientWidth * 0.73)) + "px";
    };
    const observer = new ResizeObserver(resize);
    observer.observe(frame);
    observer.observe(sheet);
    resize();
    return () => observer.disconnect();
  }, []);
  return (
    <div className="home-cover" ref={viewport} aria-hidden="true" inert>
      <div ref={page}>
        <BusinessTemplate content={site.draft} ownerId={site.ownerId} preview outline previewPart="hero" />
      </div>
    </div>
  );
}

function SiteStatus({ site }: { site: SiteRecord }) {
  return (
    <span className="home-status" data-visibility={site.status}>
      {site.status === "published" ? "공개 중" : site.status === "private" ? "비공개" : "작성 중"}
    </span>
  );
}

function SiteHome({
  site,
  share,
  copy,
  deleteButton,
  history,
}: {
  site: SiteRecord;
  share: () => void;
  copy: () => void;
  deleteButton: ReactNode;
  history: () => void;
}) {
  const live = site.status === "published";
  const changed = !!(live && site.published && unpublishedChanges(site.draft, site.published));
  return (
    <>
      <div className="home-head">
        <h1>내 사이트</h1>
        {(!live || changed) && <PublicationLink site={site} />}
      </div>
      <section className="home-panel" aria-label="홈페이지 관리">
        <div className="home-site">
          <DraftCover site={site} />
          <div className="home-content">
            <div className="home-site-tools">
              <SiteStatus site={site} />
              {deleteButton}
            </div>
            <h2>{site.draft.name || "이름 없는 홈페이지"}</h2>
            {changed && <p className="home-pending">아직 공개하지 않은 수정 내용이 있어요.</p>}
            <dl className="home-dates">
              <div>
                <dt>마지막 저장</dt>
                <dd>{formatDate(site.savedAt)}</dd>
              </div>
              {live && site.accessUntil && (
                <div>
                  <dt>공개 이용 기한</dt>
                  <dd>{dateK(site.accessUntil)}</dd>
                </div>
              )}
            </dl>
            <div className="home-actions">
              <Button asChild>
                <Link href="/dashboard/editor">
                  <Pencil size={17} aria-hidden />
                  홈페이지 편집
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/preview">
                  <Eye size={17} aria-hidden />
                  미리보기
                </Link>
              </Button>
            </div>
          </div>
        </div>
        {site.slug && (
          <div className="home-url">
            <div>
              <Link2 size={19} aria-hidden />
              {live ? (
                <a
                  href={publicSiteUrl(site.slug)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="홈페이지 열기"
                >
                  <span>{publicSiteUrl(site.slug)}</span>
                  <ArrowUpRight size={17} aria-hidden />
                </a>
              ) : (
                <span>{publicSiteUrl(site.slug)}</span>
              )}
            </div>
            {live ? (
              <div>
                <Button variant="ghost" size="sm" onClick={copy}>
                  <Copy size={16} aria-hidden />
                  주소 복사
                </Button>
                <Button variant="outline" size="sm" onClick={share}>
                  <Share2 size={16} aria-hidden />
                  공유하기
                </Button>
              </div>
            ) : (
              <p>다시 공개하면 같은 주소를 쓸 수 있어요.</p>
            )}
          </div>
        )}
      </section>
      <div className="home-panel home-versions">
        <History size={21} aria-hidden />
        <span>
          <button type="button" aria-describedby="history-summary" aria-haspopup="dialog" onClick={history}>
            이전 버전 관리
          </button>
          <small id="history-summary">
            {site.versions?.length
              ? `최근 저장 ${formatDate(site.versions[0].createdAt)} · ${site.versions.length}개 보관 중`
              : "편집기에서 저장한 버전을 확인하고 복원할 수 있어요."}
          </small>
        </span>
        <ChevronRight size={17} aria-hidden />
      </div>
    </>
  );
}

export function Dashboard({ view = "home" }: { view?: "home" | "settings" | "stats" | "sharing" }) {
  const { site, setSite, loading, error, reload } = useSite();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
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
        await api<SiteRecord>(
          "/api/site/unpublish",
          {
            method: "POST",
            body: JSON.stringify({ revision: site.revision }),
          },
          site.ownerId,
        ),
      );
      setConfirm(false);
      setNotice("홈페이지를 비공개로 전환했어요.");
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const deleteButton = (
    <Button
      type="button"
      className="home-delete"
      variant="outline"
      aria-haspopup="dialog"
      disabled={busy}
      onClick={() => {
        setActionError("");
        setNotice("");
        setConfirmDelete(true);
      }}
    >
      <Trash2 size={16} aria-hidden />
      삭제하기
    </Button>
  );
  async function remove() {
    if (!site?.revision || busy || !confirmDelete) return;
    setBusy(true);
    setActionError("");
    try {
      const result = await api<SiteRecord & { mediaCleanupPending?: boolean }>(
        "/api/site/delete",
        {
          method: "POST",
          body: JSON.stringify({ revision: site.revision }),
        },
        site.ownerId,
      );
      clearEditorData(site.ownerId);
      setSite(result);
      setConfirmDelete(false);
      setNotice(
        result.mediaCleanupPending
          ? "홈페이지를 삭제했어요. 일부 사진 파일의 정리가 끝나지 않아 고객센터 확인이 필요해요."
          : "홈페이지를 삭제했어요.",
      );
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      if (!site?.slug) return;
      setActionError("");
      setNotice("");
      await navigator.clipboard.writeText(publicSiteUrl(site.slug));
      setNotice("주소를 복사했어요.");
    } catch {
      setActionError("복사하지 못했어요. 표시된 주소를 직접 복사해주세요.");
    }
  }
  return (
    <>
      <ManagementFrame current={view} className="dashboard manager-home">
        {loading ? (
          <div className="state-panel" role="status" aria-busy="true">
            홈페이지를 불러오는 중이에요…
          </div>
        ) : error ? (
          <div className="state-panel" role="alert">
            <p>{error}</p>
            <Button onClick={() => void reload()}>다시 시도</Button>
          </div>
        ) : (
          site &&
          (site.revision === 0 ? (
            <section className="home-empty home-panel">
              <h1>첫 홈페이지를 만들어 보세요</h1>
              <p>예시를 고르고 사진과 글을 바꾸면 내 홈페이지가 완성돼요.</p>
              <Button asChild>
                <Link href="/dashboard/editor">
                  <Plus size={18} aria-hidden />
                  홈페이지 만들기
                </Link>
              </Button>
            </section>
          ) : view === "sharing" ? (
            <DashboardSharing site={site} onSaved={setSite} />
          ) : view === "stats" ? (
            site.slug && site.status === "published" && site.published ? (
              <VisitStats
                content={site.published}
                slug={site.slug}
                enabled={!!site.statsEnabled}
                onChange={(value) =>
                  setSite((old) => (old && old.slug === site.slug ? { ...old, statsEnabled: value } : old))
                }
              />
            ) : (
              <section className="home-empty home-panel">
                <h1>방문 통계</h1>
                <p>홈페이지를 공개한 뒤 방문 통계를 켤 수 있어요.</p>
                <PublicationLink site={site} />
              </section>
            )
          ) : view === "settings" ? (
            <>
              <div className="home-head">
                <h1>사이트 설정</h1>
              </div>
              <section className="home-panel home-settings" aria-label="사이트 설정">
                <div className="home-setting">
                  <div>
                    <h2>
                      공개 상태 <SiteStatus site={site} />
                    </h2>
                    <p>
                      {site.status === "published"
                        ? "비공개로 바꿔도 구독은 유지돼요."
                        : "현재 사이트는 나만 볼 수 있어요."}
                    </p>
                  </div>
                  {site.status === "published" ? (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setActionError("");
                        setNotice("");
                        setConfirm(true);
                      }}
                    >
                      비공개로 전환
                    </Button>
                  ) : (
                    <PublicationLink site={site} />
                  )}
                </div>
                {site.slug && (
                  <div className="home-setting">
                    <div>
                      <h2>홈페이지 주소</h2>
                      {site.status === "published" ? (
                        <a href={publicSiteUrl(site.slug)} target="_blank" rel="noopener noreferrer">
                          {publicSiteUrl(site.slug)}
                        </a>
                      ) : (
                        <p>{publicSiteUrl(site.slug)}</p>
                      )}
                    </div>
                    <ChangeAddress
                      slug={site.slug}
                      revision={site.revision}
                      addressChangedAt={site.addressChangedAt}
                      disabled={busy}
                      onChanged={(change) => {
                        setSite((current) => current && { ...current, ...change });
                        setActionError("");
                        setNotice("홈페이지 주소를 변경했어요. 이전 링크와 QR 코드도 계속 사용할 수 있어요.");
                      }}
                    />
                  </div>
                )}
                <div className="home-setting">
                  <div>
                    <h2>홈페이지 삭제</h2>
                    <p>삭제한 홈페이지와 사진은 복구할 수 없어요.</p>
                  </div>
                  {deleteButton}
                </div>
              </section>
            </>
          ) : (
            <SiteHome
              history={() => {
                setActionError("");
                setNotice("");
                setVersionsOpen(true);
              }}
              deleteButton={deleteButton}
              site={site}
              copy={() => void copy()}
              share={() => {
                setActionError("");
                setNotice("");
                setSharing(true);
              }}
            />
          ))
        )}
        {notice && (
          <p className="home-feedback" role="status">
            <Check size={17} aria-hidden />
            {notice}
          </p>
        )}
        {actionError && !confirm && !confirmDelete && (
          <p className="home-feedback" role="alert">
            {actionError}
          </p>
        )}
      </ManagementFrame>
      {versionsOpen && site && view === "home" && (
        <VersionDialog
          site={site}
          close={() => setVersionsOpen(false)}
          onChange={(next, message) => {
            setSite(next);
            setNotice(message);
          }}
        />
      )}
      {sharing && site?.slug && site.published && site.status === "published" && (
        <Dialog open onOpenChange={setSharing}>
          <DialogContent className="home-share">
            <DialogTitle>홈페이지 공유</DialogTitle>
            <DialogDescription>{site.published.name} · 공개된 주소와 사진을 사용해요.</DialogDescription>
            <SiteQr
              url={publicSiteUrl(site.slug)}
              label={site.published.name + " QR 코드"}
              fileName={site.slug + "-qr.png"}
            />
            <ShareActions slug={site.slug} ownerId={site.ownerId} published={site.published} />
          </DialogContent>
        </Dialog>
      )}
      <Dialog
        open={confirm}
        onOpenChange={(v) => {
          if (!busy) setConfirm(v);
        }}
      >
        <DialogContent>
          <DialogTitle>홈페이지를 비공개로 전환할까요?</DialogTitle>
          <DialogDescription>
            홈페이지 주소로 접속할 수 없게 됩니다. 입력 내용과 주소는 보관돼요.{" "}
            {site?.accessUntil
              ? "비공개로 바꿔도 구독은 유지돼요. 해지는 구독 관리에서 해주세요."
              : "기존 무료 공개가 종료되며 다시 공개하려면 구독이 필요해요."}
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
        <DialogContent className="home-delete-dialog">
          <DialogTitle>홈페이지를 삭제할까요?</DialogTitle>
          <DialogDescription asChild>
            <div className="home-delete-details">
              <div>
                <strong>{site?.draft.name || "이름 없는 홈페이지"}</strong>
                {site?.slug && <span>{publicSiteUrl(site.slug)}</span>}
              </div>
              <p>
                {site?.status === "published" && "공개 중인 홈페이지도 즉시 내려갑니다. "}
                초안{site?.published ? "과 공개본" : ""}, 이전 버전, 보관함 사진과 방문 통계를 삭제하면 복구할
                수 없어요.
              </p>
              <p>기존 문의, 예약 신청 내역과 홈페이지 주소 예약은 남아요. 구독은 유지되며 구독 관리에서 해지할 수 있어요.</p>
            </div>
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
