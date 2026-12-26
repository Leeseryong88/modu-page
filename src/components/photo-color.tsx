import { useState } from "react";
import { Palette } from "lucide-react";
import { COLORS } from "@/lib/brand";
import { colorForPixels } from "@/lib/photo-color";
import { mediaUrl } from "@/lib/media";
import type { SiteContent, SiteImage } from "@/lib/schema";

export function PhotoColor({
  photo,
  ownerId,
  current,
  apply,
}: {
  photo: SiteImage;
  ownerId: string;
  current: SiteContent["color"];
  apply: (color: SiteContent["color"]) => void;
}) {
  const [result, setResult] = useState<SiteContent["color"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function suggest() {
    setBusy(true);
    setError(false);
    try {
      const source = new Image();
      source.src = mediaUrl(ownerId, photo, undefined, "thumb");
      await source.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 36;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error();
      ctx.drawImage(source, 0, 0, 36, 36);
      setResult(colorForPixels(ctx.getImageData(0, 0, 36, 36).data));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="photo-color" aria-live="polite">
      {result ? (
        <>
          <span style={{ background: COLORS[result].soft, color: COLORS[result].value }}>
            <i style={{ backgroundColor: COLORS[result].value }} />
            {COLORS[result].name}
          </span>
          {current === result ? (
            <small>대표 사진과 어울리는 색이에요.</small>
          ) : (
            <button type="button" onClick={() => apply(result)}>
              추천 색 적용
            </button>
          )}
        </>
      ) : (
        <>
          <button type="button" onClick={() => void suggest()} disabled={busy}>
            <Palette size={16} />
            {busy ? "색상을 살펴보고 있어요…" : error ? "대표 사진 다시 확인" : "대표 사진에 맞는 색 추천"}
          </button>
          {error && <small>사진을 불러오지 못했어요. 아래에서 직접 고를 수 있어요.</small>}
        </>
      )}
    </div>
  );
}
