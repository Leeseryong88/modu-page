import { ImagePlus, Menu, X } from "lucide-react";
import { mediaUrl } from "@/lib/media";
import type { SiteContent } from "@/lib/schema";
import type { ChangeSite } from "./site-builder";
import type { BadgeFor } from "./guide-panels";

export function MenuNotice({ count, characters }: { count: number; characters: number }) {
  return (
    <div className="slide-menu-notice" role="status">
      <Menu size={20} aria-hidden />
      <div>
        <strong>
          {count > 8 ? "상단 메뉴가 " + count + "개라서" : "메뉴 이름을 합쳐 " + characters + "자라서"}{" "}
          데스크톱에서도 메뉴를 접어 보여요.
        </strong>
        <p>
          오른쪽 위 메뉴 버튼을 눌러 항목을 확인하세요. 메뉴가 8개 이하이고 이름이 모두 합쳐 36자 이내면
          펼쳐서 보여요.
        </p>
      </div>
    </div>
  );
}

export function SiteIdentity({
  content: c,
  owner,
  badge,
  disabled,
  change,
  logo,
  compact,
}: {
  content: SiteContent;
  owner: string;
  badge: BadgeFor;
  disabled: boolean;
  change: ChangeSite;
  logo: () => void;
  compact: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="gm-form">
      <label className="cp-field">
        <span>
          홈페이지 이름<small>권장</small>
          {badge("hero", "name", c.name)}
        </span>
        <input
          value={c.name}
          data-field="name"
          maxLength={30}
          placeholder="상호 또는 이름"
          onChange={(e) => {
            const name = e.target.value;
            change((old) => ({ ...old, name }));
          }}
        />
      </label>
      <div className="gm-logo">
        <button type="button" onClick={logo}>
          {c.logo ? (
            <img alt="" src={mediaUrl(owner, c.logo, undefined, "thumb")} />
          ) : (
            <ImagePlus size={18} />
          )}
          로고 {c.logo ? "교체" : "추가"} <small>선택</small>
        </button>
        {c.logo && (
          <button
            type="button"
            aria-label="로고 삭제"
            onClick={() => change((old) => ({ ...old, logo: null }))}
          >
            <X size={17} />
          </button>
        )}
      </div>
      <p>
        위 메뉴를 눌러 이름을 바꿀 수 있어요. 순서는 {compact ? "전체 슬라이드에서" : "왼쪽 미리보기에서"}{" "}
        끌어서 바꿔 주세요.
      </p>
    </fieldset>
  );
}
