"use client";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  BringToFront,
  Copy,
  Crop,
  Minus,
  Plus,
  SendToBack,
  Trash2,
} from "lucide-react";
import { constrainBox } from "@/lib/canvas-objects";
import type { CanvasObject, SiteContent } from "@/lib/schema";
import type { SitePart } from "@/lib/page-model";
import { stepTitle } from "@/lib/editor-guide";

export function ObjectTools({
  item,
  parts,
  content,
  relocate,
  disabled,
  update,
  order,
  duplicate,
  remove,
  crop,
  clear,
}: {
  item: CanvasObject;
  content: SiteContent;
  parts: SitePart[];
  relocate: (next: SitePart) => void;
  disabled: boolean;
  update: (item: CanvasObject) => void;
  order: (front: boolean) => void;
  duplicate: () => void;
  remove: () => void;
  crop: () => void;
  clear: () => void;
}) {
  return (
    <fieldset className="object-tools" disabled={disabled}>
      <legend>{item.type === "text" ? "글상자 꾸미기" : "사진 편집"}</legend>
      {item.type === "text" ? (
        <>
          <textarea
            rows={3}
            maxLength={300}
            value={item.text}
            aria-label="글상자 문구"
            data-field={"object-panel-" + item.id}
            placeholder="글을 입력하세요"
            onChange={(e) => update({ ...item, text: e.target.value })}
          />
          <div className="object-group">
            <button
              type="button"
              aria-label="글자 작게"
              disabled={item.size <= 12}
              onClick={() => update({ ...item, size: Math.max(12, item.size - 2) })}
            >
              <Minus />
            </button>
            <output aria-label="글자 크기">{item.size}</output>
            <button
              type="button"
              aria-label="글자 크게"
              disabled={item.size >= 128}
              onClick={() => update({ ...item, size: Math.min(128, item.size + 2) })}
            >
              <Plus />
            </button>
            <button
              type="button"
              aria-label="굵게"
              aria-pressed={item.bold}
              onClick={() => update({ ...item, bold: !item.bold })}
            >
              <Bold />
            </button>
            {(
              [
                ["left", "왼쪽", AlignLeft],
                ["center", "가운데", AlignCenter],
                ["right", "오른쪽", AlignRight],
              ] as const
            ).map(([align, label, Icon]) => (
              <button
                type="button"
                key={align}
                aria-label={label + " 정렬"}
                aria-pressed={item.align === align}
                onClick={() => update({ ...item, align })}
              >
                <Icon />
              </button>
            ))}
          </div>
          <div className="object-colors">
            <label>
              <input
                type="color"
                value={item.color}
                onChange={(e) => update({ ...item, color: e.target.value })}
              />
              글자
            </label>
            <label>
              <input
                type="color"
                value={item.fill ?? "#ffffff"}
                onChange={(e) => update({ ...item, fill: e.target.value })}
              />
              배경
            </label>
            <button
              type="button"
              aria-pressed={item.fill === null}
              onClick={() => update({ ...item, fill: item.fill ? null : "#ffffff" })}
            >
              투명 배경
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="object-group">
            <button type="button" onClick={crop}>
              <Crop />
              구도 조절
            </button>
            <button
              type="button"
              aria-pressed={item.round === 0}
              onClick={() => update({ ...item, round: 0 })}
            >
              사각형
            </button>
            <button
              type="button"
              aria-pressed={item.round === 6}
              onClick={() => update({ ...item, round: 6 })}
            >
              둥글게
            </button>
            <button
              type="button"
              aria-pressed={item.round === 50}
              onClick={() => update({ ...item, round: 50 })}
            >
              타원
            </button>
          </div>
          <input
            type="text"
            aria-label="사진 설명"
            maxLength={120}
            placeholder="사진 설명 (선택)"
            value={item.alt}
            onChange={(e) => update({ ...item, alt: e.target.value })}
          />
        </>
      )}
      <div className="object-group layer-order">
        <button type="button" onClick={() => order(true)}>
          <BringToFront />맨 앞
        </button>
        <button type="button" onClick={() => order(false)}>
          <SendToBack />맨 뒤
        </button>
        <button type="button" onClick={duplicate}>
          <Copy />
          복제
        </button>
        <button type="button" onClick={remove}>
          <Trash2 />
          삭제
        </button>
      </div>
      <details>
        <summary>위치와 크기 조절</summary>
        <label className="object-location">
          놓을 영역
          <select value={item.part} onChange={(e) => relocate(e.target.value as SitePart)}>
            {parts.map((part, index) => (
              <option value={part} key={part}>
                {index + 1}. {stepTitle(content, part)}
              </option>
            ))}
          </select>
        </label>
        {(["x", "y", "width", "height"] as const).map((name, i) => (
          <label key={name} className="object-slider">
            {["가로 위치", "세로 위치", "너비", "높이"][i]}
            <input
              type="range"
              min={name === "width" ? 5 : name === "height" ? 0.1 : 0}
              step={0.1}
              max={name === "x" ? 100 - item.width : name === "y" ? 100 - item.height : 100}
              value={item[name]}
              onChange={(e) =>
                update({ ...item, ...constrainBox({ ...item, [name]: Number(e.target.value) }) })
              }
            />
            <output>{Math.round(item[name] * 10) / 10}%</output>
          </label>
        ))}
        <p>방향키로 움직이거나 Alt와 방향키로 크기를 바꾸세요. Shift를 누르면 더 크게 조절돼요.</p>
      </details>
      <button type="button" className="object-done" onClick={clear}>
        선택 해제
      </button>
    </fieldset>
  );
}
