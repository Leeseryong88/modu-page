import { type ChangeEvent } from "react";
export function ContentCheck({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <div
      className="content-check"
      style={{ marginBlock: 14, fontSize: 14, lineHeight: 1.6, wordBreak: "keep-all" }}
    >
      <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
        <input
          required
          type="checkbox"
          style={{ flexShrink: 0, width: 19, height: 19, marginTop: 2 }}
          checked={checked}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.checked)}
        />
        <span>
          게시할 권리와 필요한 동의를 확보했으며, 불법·사칭·권리 침해 콘텐츠를 올리지 않습니다. (필수)
        </span>
      </label>
      <a
        style={{ display: "inline-flex", alignItems: "center", minHeight: 44, textDecoration: "underline" }}
        href="/terms#content-policy"
        target="_blank"
        rel="noopener"
      >
        게시자 책임 및 공개 제한 기준
      </a>
    </div>
  );
}
