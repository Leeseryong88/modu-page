"use client";

import { useEffect, useId, useState } from "react";
import { Pencil } from "lucide-react";
import { api } from "@/lib/api-client";
import { publicSiteUrl, siteSuffix } from "@/lib/brand";
import { addressChangeInterval, newSlugError, type AddressUpdate } from "@/lib/domains";
import { dateK } from "@/lib/subscription";
import { useAuth } from "./auth-provider";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";
import "./change-address.css";

type Props = {
  slug: string;
  disabled?: boolean;
  onChanged: (change: AddressUpdate) => void;
} & (
  | { revision: number; addressChangedAt?: number; uid?: never }
  | { uid: string; revision?: never; addressChangedAt?: never }
);

export function ChangeAddress(props: Props) {
  const { admin } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  function toggle(next: boolean) {
    if (busy) return;
    const available = (props.addressChangedAt ?? 0) + addressChangeInterval;
    if (next) setWaitUntil(!admin && available > Date.now() ? available : 0);
    setOpen(next);
  }
  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={props.disabled}>
          <Pencil size={15} aria-hidden /> 주소 변경
        </Button>
      </DialogTrigger>
      <DialogContent className="address-dialog">
        <DialogTitle>홈페이지 주소 변경</DialogTitle>
        <DialogDescription>
          기존 링크와 QR 코드는 새 주소로 연결돼요. 공개 상태와 작성 중인 내용은 그대로 유지돼요.
        </DialogDescription>
        <div className="address-current">현재 주소<strong>{publicSiteUrl(props.slug)}</strong></div>
        {waitUntil ? (
          <>
            <p className="address-wait">주소는 30일에 한 번 변경할 수 있어요. {dateK(waitUntil)}부터 다시 변경할 수 있어요.</p>
            <div className="dialog-actions"><Button onClick={() => toggle(false)}>확인</Button></div>
          </>
        ) : open && (
          <AddressForm
            target={props}
            admin={!!admin}
            busy={busy}
            setBusy={setBusy}
            close={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddressForm({ target, admin, busy, setBusy, close }: {
  target: Props; admin: boolean; busy: boolean; setBusy: (value: boolean) => void; close: () => void;
}) {
  const id = useId();
  const [slug, setSlug] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [availability, setAvailability] = useState<{ slug: string; available: boolean }>();
  const issue = slug === target.slug ? "현재 주소와 다른 이름을 입력해 주세요." : newSlugError(slug);
  const checked = availability?.slug === slug;
  const ready = !issue && checked && availability.available && (!target.uid || reason.trim().length >= 2);

  useEffect(() => {
    if (issue) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ slug });
      if (target.uid) params.set("uid", target.uid);
      try {
        const result = await api<{ available: boolean }>("/api/slugs?" + params, { signal: controller.signal });
        if (!controller.signal.aborted) setAvailability({ slug, available: result.available });
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [slug, issue, target.uid]);

  async function submit() {
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    try {
      const update = await api<AddressUpdate>("/api/site/address", {
        method: "POST",
        body: JSON.stringify({
          from: target.slug, slug,
          ...(target.uid ? { uid: target.uid, reason } : { revision: target.revision }),
        }),
      });
      close();
      target.onChanged(update);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label htmlFor={id}>새 주소</label>
      <div className="address-input">
        <input id={id} required maxLength={30} placeholder="my-page" autoFocus autoCapitalize="none"
          autoComplete="off" autoCorrect="off" spellCheck={false} value={slug} disabled={busy}
          aria-describedby={id + "-help"} aria-invalid={!!slug && (!!issue || (checked && !availability.available))}
          onChange={(e) => {
            const next = e.target.value.toLowerCase().replace(/\s+/g, "-");
            if (next === slug) return;
            setSlug(next);
            setAvailability(undefined);
            setError("");
          }} />
        {siteSuffix && <span>{siteSuffix}</span>}
      </div>
      {(!slug || !issue) && <strong className="address-next">{slug ? publicSiteUrl(slug) : "예시 · " + publicSiteUrl("my-page")}</strong>}
      <p id={id + "-help"} role="status" className={error || (slug && (issue || (checked && !availability.available)))
        ? "field-error" : checked && availability.available ? "field-success" : "field-hint"}>
        {error || issue || (!checked ? "사용할 수 있는 주소인지 확인 중…"
          : availability.available ? "사용할 수 있는 주소예요." : "이미 사용 중인 주소예요. 다른 이름을 입력해 주세요.")}
      </p>
      {target.uid && (
        <label>변경 사유
          <textarea required minLength={2} maxLength={300} value={reason} disabled={busy}
            onChange={(e) => setReason(e.target.value)} placeholder="운영 기록에 남길 사유를 적어 주세요." />
        </label>
      )}
      <p className="address-wait">
        {admin ? "변경 즉시 적용되며 처리 기록에 남아요." : "변경 즉시 적용돼요. 다음 변경은 30일 뒤부터 가능해요."}
      </p>
      <div className="dialog-actions">
        <Button type="button" variant="outline" onClick={close} disabled={busy}>취소</Button>
        <Button type="submit" disabled={busy || !ready}>{busy ? "변경 중…" : "새 주소로 변경"}</Button>
      </div>
    </form>
  );
}
