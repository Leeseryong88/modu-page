"use client";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { BriefcaseBusiness } from "lucide-react";
import { clearExampleStart, rememberExampleStart } from "@/lib/example-start";
import { useDraftAccess } from "@/hooks/use-draft-access";
import type { GuideMode } from "@/lib/industry-guides";
import type { Identity } from "@/lib/personalize";
import type { GuidePosition, PhotoPreview } from "@/lib/start-photo";

// Keep the questions and the editor controls out of the gallery's initial load.
type GuideModule = typeof import("./creation-guide");
const loadGuide = () => import("./creation-guide");

function prepareGuide() {
  void loadGuide().catch(() => {
    /* Clicking the button retries the import. */
  });
}

export type GuideProps = {
  source: string;
  mode: GuideMode;
  initialIdentity?: Identity;
  initialGuide?: GuidePosition;
  initialPhotos?: PhotoPreview[];
  onPrepared?: (id: string, slug: string, photos: PhotoPreview[]) => void;
  createDraft?: boolean;
};

export function GuideButton({
  className,
  label,
  disabled,
  children,
  ...props
}: GuideProps & {
  className?: string;
  label?: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const { owner, accountId, requireAccess, editorHref } = useDraftAccess();
  const [opened, setOpened] = useState<{ owner: string; module: GuideModule }>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const resume = owner && (props.initialIdentity || props.onPrepared);
  const CreationGuide = opened?.owner === owner ? opened?.module.default : undefined;
  async function open() {
    if (loading || CreationGuide) return;
    const account = requireAccess(props.source, props.mode);
    if (!account) return;
    setLoading(true);
    setFailed(false);
    try {
      setOpened({ owner: account, module: await loadGuide() });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  const trigger = useRef<HTMLButtonElement>(null);
  const industry = props.mode === "industry";
  const caption =
    children ??
    (industry ? (
      <>
        <BriefcaseBusiness size={17} aria-hidden />내 업종으로 시작하기
      </>
    ) : (
      "이 예시로 시작하기"
    ));
  if (!resume && !disabled)
    return (
      <Link
        className={className}
        aria-label={label}
        data-guide={props.mode}
        prefetch={false}
        onNavigate={() => {
          if (props.mode === "example") rememberExampleStart(props.source, accountId);
          else clearExampleStart();
        }}
        href={editorHref(props.source, props.mode)}
      >
        {caption}
      </Link>
    );
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className={className}
        aria-label={label}
        aria-haspopup={resume ? "dialog" : undefined}
        data-guide={props.mode}
        disabled={disabled}
        aria-busy={loading}
        aria-expanded={resume ? !!CreationGuide : undefined}
        onFocus={resume ? prepareGuide : undefined}
        onPointerEnter={resume ? prepareGuide : undefined}
        onClick={open}
      >
        {loading ? (
          <span role="status">안내 준비 중…</span>
        ) : failed ? (
          <span role="alert">다시 불러오기</span>
        ) : (
          caption
        )}
      </button>
      {CreationGuide && (
        <CreationGuide
          {...props}
          close={() => setOpened(undefined)}
          opener={trigger}
          onPrepared={
            props.onPrepared &&
            ((id, slug, photos) => {
              props.onPrepared!(id, slug, photos);
              setOpened(undefined);
            })
          }
        />
      )}
    </>
  );
}
