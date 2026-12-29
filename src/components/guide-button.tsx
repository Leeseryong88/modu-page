"use client";
import { useRef, useState, type ReactNode } from "react";
import { BriefcaseBusiness } from "lucide-react";
import type { GuideMode } from "@/lib/industry-guides";
import type { Identity } from "@/lib/personalize";
import type { GuidePosition, PhotoPreview } from "@/lib/start-photo";

// Keep the questions and the editor controls out of the gallery's initial load.
type GuideModule = typeof import("./creation-guide");
const loadGuide = () => import("./creation-guide");

function prepareGuide() {
  void loadGuide().catch(() => { /* Clicking the button retries the import. */ });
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

export function GuideButton({ className, label, disabled, children, ...props }: GuideProps & {
  className?: string;
  label?: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const [guideModule, setGuideModule] = useState<GuideModule>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const CreationGuide = guideModule?.default;
  async function open() {
    if (loading || CreationGuide) return;
    setLoading(true);
    setFailed(false);
    try {
      setGuideModule(await loadGuide());
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  const trigger = useRef<HTMLButtonElement>(null);
  const industry = props.mode === "industry";
  return (
    <>
      <button type="button" ref={trigger} className={className} aria-label={label} aria-haspopup="dialog"
        data-guide={props.mode} disabled={disabled} aria-busy={loading} aria-expanded={!!guideModule}
        onFocus={prepareGuide} onPointerEnter={prepareGuide} onClick={open}>
        {loading ? <span role="status">안내 준비 중…</span> : failed ? <span role="alert">다시 불러오기</span>
          : children ?? (industry ? <><BriefcaseBusiness size={17} aria-hidden />내 업종으로 시작하기</> : "이 예시로 시작하기")}
      </button>
      {CreationGuide && (
        <CreationGuide {...props} close={() => setGuideModule(undefined)} opener={trigger}
          onPrepared={props.onPrepared && ((id, slug, photos) => {
            props.onPrepared!(id, slug, photos);
            setGuideModule(undefined);
          })} />
      )}
    </>
  );
}
