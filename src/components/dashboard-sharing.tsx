"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronRight, ImagePlus, Save } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { acknowledgesWrite } from "@/lib/editor-recovery";
import { mediaUrl } from "@/lib/media";
import { PHOTO_ACCEPT } from "@/lib/photo-limits";
import { CARD_RATIO } from "@/lib/sharing";
import { uploadLibraryImage } from "@/lib/upload-image";
import type { SiteContent, SiteImage, SiteRecord } from "@/lib/schema";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { ImageCropDialog } from "./image-crop-dialog";
import { SharingSettings, SharingPreview } from "./sharing";

type LibraryPage = { images: SiteImage[]; examples?: string[]; cursor: string | null };
type Settings = NonNullable<SiteContent["sharing"]>;

function ShareImagePicker({
  owner,
  pick,
  close,
  restoreFocus,
}: {
  owner: string;
  pick: (image: SiteImage) => void;
  close: () => void;
  restoreFocus: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const loading = useRef<AbortController | null>(null);
  const uploading = useRef(false);
  const [page, setPage] = useState<LibraryPage>();
  const [retry, setRetry] = useState<File>();
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [libraryError, setLibraryError] = useState(false);
  const [busy, setBusy] = useState(true);

  const load = useCallback(
    async (cursor?: string | null) => {
      loading.current?.abort();
      const { signal } = (loading.current = new AbortController());
      setBusy(true);
      setLibraryError(false);
      try {
        const url = "/api/media" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
        const next = await api<LibraryPage>(url, { signal }, owner);
        if (!signal.aborted)
          setPage((old) =>
            !cursor || !old
              ? next
              : {
                  images: [...old.images, ...next.images],
                  examples: [...(old.examples ?? []), ...(next.examples ?? [])],
                  cursor: next.cursor,
                },
          );
      } catch {
        if (!signal.aborted) setLibraryError(true);
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    },
    [owner],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => {
      window.clearTimeout(timer);
      loading.current?.abort();
    };
  }, [load]);

  async function upload(image: File) {
    if (uploading.current) return;
    uploading.current = true;
    setError("");
    setRetry(undefined);
    setProgress("사진을 준비하고 있어요…");
    try {
      pick(await uploadLibraryImage(image, setProgress, owner));
    } catch (e) {
      setRetry(image);
      setError(e instanceof Error ? e.message : "사진을 올리지 못했어요.");
    } finally {
      setProgress("");
      uploading.current = false;
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !uploading.current) close();
      }}
    >
      <DialogContent
        className="sns-picker"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <DialogTitle>공유 이미지 선택</DialogTitle>
        <DialogDescription>
          링크에 쓸 사진을 골라 주세요. 홈페이지 대표 사진은 바뀌지 않아요.
        </DialogDescription>
        <input
          type="file"
          hidden
          accept={PHOTO_ACCEPT}
          ref={file}
          onChange={(event) => {
            const image = event.target.files?.[0];
            event.target.value = "";
            if (image) void upload(image);
          }}
        />
        <Button className="sns-upload" onClick={() => file.current?.click()} disabled={!!progress}>
          <ImagePlus aria-hidden size={18} /> {progress || "새 사진 올리기"}
        </Button>
        {error && (
          <p role="alert">
            {error}{" "}
            {retry && (
              <Button size="sm" variant="outline" onClick={() => void upload(retry)}>
                다시 올리기
              </Button>
            )}
          </p>
        )}
        <h3>사진 보관함</h3>
        <div className="sns-images">
          {page?.images.map((image, index) => (
            <button key={image.id} type="button" disabled={!!progress} onClick={() => pick(image)}>
              <img alt={"보관함 사진 " + (index + 1)} loading="lazy" src={mediaUrl(owner, image)} />
              {page.examples?.includes(image.id) && <span>예시</span>}
            </button>
          ))}
        </div>
        {busy ? (
          <p role="status">사진을 불러오고 있어요…</p>
        ) : libraryError ? (
          <p role="alert">
            보관함을 불러오지 못했어요.{" "}
            <Button variant="outline" onClick={() => void load(page?.cursor)}>
              다시 시도
            </Button>
          </p>
        ) : !page?.images.length ? (
          <p>올린 사진이 없어요. 새 사진을 추가해 보세요.</p>
        ) : (
          page.cursor && (
            <Button variant="outline" onClick={() => void load(page.cursor)}>
              사진 더 보기
            </Button>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

function unpack(settings?: Settings) {
  return JSON.stringify([settings?.title ?? "", settings?.description ?? "", settings?.image ?? null]);
}

export function DashboardSharing({
  site,
  onSaved,
}: {
  site: SiteRecord;
  onSaved: (next: SiteRecord) => void;
}) {
  const [settings, setSettings] = useState(site.draft.sharing);
  const [pick, setPick] = useState(false);
  const [crop, setCrop] = useState<SiteImage>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conflict, setConflict] = useState<SiteRecord>();
  const [error, setError] = useState("");
  const returnTo = useRef<HTMLElement | null>(null);
  const lock = useRef(false);
  const dirty = unpack(settings) !== unpack(site.draft.sharing);
  const content = { ...site.draft, sharing: settings };
  const owner = site.ownerId;
  const published = site.status === "published";
  const returnFocus = () => returnTo.current?.focus({ preventScroll: true });

  useEffect(() => {
    if (!dirty) return;
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    function guard(event: MouseEvent) {
      if (
        !(event.target instanceof Element) ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.metaKey
      )
        return;
      const link = event.target.closest('a[href]:not([target="_blank"]), .manager-account > button');
      if (!link || link.getAttribute("href")?.startsWith("#")) return;
      if (lock.current || !window.confirm("저장하지 않은 SNS 공유설정이 있어요. 저장하지 않고 나갈까요?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", guard, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", guard, true);
    };
  }, [dirty]);

  function update(patch: Settings) {
    setSaved(false);
    setError("");
    setSettings((old) => {
      const next = { ...old, ...patch };
      if (!next.image) delete next.image;
      if (!next.title) delete next.title;
      if (!next.description) delete next.description;
      return Object.keys(next).length ? next : undefined;
    });
  }

  async function save() {
    if (!dirty || lock.current || conflict) return;
    lock.current = true;
    setSaving(true);
    setError("");
    setSaved(false);
    const write = { revision: site.revision, writeId: crypto.randomUUID() };
    try {
      const next = await api<SiteRecord>(
        "/api/site",
        {
          method: "PUT",
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({ ...write, content, draftSlug: site.draftSlug, guide: site.guide }),
        },
        owner,
      ).catch(async (err: unknown) => {
        // A lost response does not mean the write was lost. Verify its private
        // receipt before offering a retry or showing a competing draft.
        if (err instanceof ApiError && err.status < 500 && err.status !== 409) throw err;
        const latest = await api<SiteRecord>("/api/site", { signal: AbortSignal.timeout(12000) }, owner);
        if (acknowledgesWrite(latest, owner, write)) return latest;
        if (latest.revision !== site.revision && latest.revision) {
          setConflict(latest);
          return;
        }
        throw err;
      });
      if (next) {
        onSaved(next);
        setSettings(next.draft.sharing);
        setSaved(true);
      }
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : "저장 결과를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
      );
    } finally {
      setSaving(false);
      lock.current = false;
    }
  }

  return (
    <div className="dashboard-sharing">
      <div className="home-head">
        <h1>SNS 공유설정</h1>
        <a className="sns-jump" href="#sns-preview">
          미리보기 <ChevronRight aria-hidden size={16} />
        </a>
      </div>
      <p className="sns-lead">
        링크를 보낼 때 보이는 사진과 문구를 정해요. 비워 둔 항목은 홈페이지에서 가져와요.
      </p>
      <div className="sns-panels">
        <section className="home-panel sns-fields" aria-label="공유 설정">
          <SharingSettings
            content={content}
            ownerId={owner}
            disabled={saving}
            update={update}
            pick={() => {
              returnTo.current = document.activeElement as HTMLElement;
              setPick(true);
            }}
            crop={(image) => {
              returnTo.current = document.activeElement as HTMLElement;
              setCrop(image);
            }}
          />
          <div className="sns-save">
            {conflict ? (
              <div role="alert">
                다른 창에서 홈페이지가 바뀌었어요. 저장하지 않은 공유설정을 버리고 최신 초안을 불러올까요?
                <Button
                  variant="outline"
                  onClick={() => {
                    onSaved(conflict);
                    setSettings(conflict.draft.sharing);
                    setConflict(undefined);
                  }}
                >
                  최신 초안 불러오기
                </Button>
              </div>
            ) : error ? (
              <p role="alert">{error}</p>
            ) : (
              <p role="status">
                {saved && (
                  <strong>
                    <Check size={16} aria-hidden /> 초안에 저장했어요.
                  </strong>
                )}
                {published
                  ? "홈페이지를 업데이트하면 공유 링크에 반영돼요."
                  : "홈페이지를 공개하면 공유 링크에 반영돼요."}
              </p>
            )}
            {saved && !dirty ? (
              <Button asChild variant="outline">
                <Link href="/dashboard/editor?step=5">
                  공개 설정 열기
                  <ChevronRight size={16} aria-hidden />
                </Link>
              </Button>
            ) : (
              <Button disabled={!dirty || saving || !!conflict} onClick={() => void save()}>
                <Save size={17} aria-hidden />
                {saving ? "저장 중…" : "공유 설정 저장"}
              </Button>
            )}
          </div>
        </section>
        <div className="home-panel sns-showcase" id="sns-preview" tabIndex={-1}>
          <SharingPreview content={content} ownerId={owner} slug={site.slug || site.draftSlug || ""} />
        </div>
      </div>
      {pick && (
        <ShareImagePicker
          owner={owner}
          close={() => setPick(false)}
          restoreFocus={returnFocus}
          pick={(image) => {
            update({ image });
            setPick(false);
          }}
        />
      )}
      {crop && (
        <ImageCropDialog
          image={crop}
          src={mediaUrl(owner, crop)}
          ratio={CARD_RATIO}
          position="center"
          logo={false}
          restoreFocus={returnFocus}
          onClose={() => setCrop(undefined)}
          onApply={(value) => {
            update({ image: { ...crop, crop: value } });
            setCrop(undefined);
          }}
        />
      )}
    </div>
  );
}
