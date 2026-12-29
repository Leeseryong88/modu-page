"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { Identity, StartPreferences } from "@/lib/personalize";
import { moods, parseStartBrief } from "@/lib/start-brief";

export function BriefEntry({ update, disabled }: { update: (value: Identity) => void; disabled: boolean }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const ref = useRef<HTMLDetailsElement>(null);
  function fill() {
    const value = parseStartBrief(note);
    if (!value) {
      setError("상호와 업종 사이에 | 를 넣어 구분해 주세요. 상호 30자, 업종 60자, 소개 80자까지 입력할 수 있어요.");
      return;
    }
    update(value);
    setNote("");
    setError("");
    if (ref.current) {
      ref.current.open = false;
      ref.current.querySelector("summary")?.focus();
    }
  }
  return (
    <details className="start-brief" ref={ref}>
      <summary>한 문장으로 채우기</summary>
      <label>
        <span>상호와 업종, 소개</span>
        <textarea rows={3} maxLength={220} value={note} disabled={disabled}
          placeholder="‘창가의 하루’라는 카페, 직접 내린 커피와 제철 과일 타르트"
          onChange={(event) => { setNote(event.target.value); setError(""); }} />
      </label>
      <p>‘창가의 하루’라는 카페, 직접 내린 커피와 제철 과일 타르트</p>
      <p>또는 상호 | 업종 | 소개 순서로 붙여 넣으세요.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="brief-fill" type="button" disabled={disabled || !note.trim()} onClick={fill}>
        입력한 문장으로 세 칸 채우기
      </button>
    </details>
  );
}

type Offer = NonNullable<StartPreferences["offers"]>[number];
export function StartOptions({ value = {}, change, serviceLabel, gallery, about, disabled }: {
  value?: StartPreferences;
  change: (prefs: StartPreferences) => void;
  serviceLabel: string;
  gallery: boolean;
  about: boolean;
  disabled: boolean;
}) {
  const rows = value.offers ?? [];
  const patch = (part: StartPreferences) => change({ ...value, ...part });
  const edit = (row: Offer, changes: Partial<Offer>) => {
    patch({ offers: rows.map((item) => item === row ? { ...item, ...changes } : item) });
  };
  const summary = useRef<HTMLElement>(null);
  const added = useRef<string | null>(null);
  useLayoutEffect(() => {
    // Focus during the commit that adds the input. A later animation frame
    // can steal focus back after the user has already moved to the price.
    if (!added.current) return;
    const id = added.current;
    added.current = null;
    document.getElementById("offer-" + id)?.focus();
  }, [value.offers]);
  function add() {
    const id = crypto.randomUUID();
    added.current = id;
    patch({ offers: [...rows, { id, title: "", meta: "", description: "" }] });
  }
  return (
    <details className="start-options">
      <summary ref={summary}>분위기와 세부 정보 <small>선택</small></summary>
      <div className="start-choices">
        <label>분위기
          <select name="mood" value={value.mood ?? "auto"} disabled={disabled}
            onChange={(e) => patch({ mood: e.target.value as StartPreferences["mood"] })}>
            {Object.entries(moods).map(([key, mood]) => <option key={key} value={key}>{mood.title}</option>)}
          </select>
        </label>
        <label>먼저 보여줄 내용
          <select name="priority" value={value.priority ?? "auto"} disabled={disabled}
            onChange={(e) => patch({ priority: e.target.value as StartPreferences["priority"] })}>
            <option value="auto">자동 선택</option>
            <option value="contact">문의 버튼</option>
            <option value="services">{serviceLabel}</option>
            <option value="about">소개</option>
            <option value="projects">사진</option>
          </select>
        </label>
      </div>
      {((value.priority === "projects" && !gallery) || (value.priority === "services" && !rows.some(row => row.title.trim())) ||
        (value.priority === "about" && !about)) && (
        <p role="status">선택한 영역에 내용이 없으면 다른 내용부터 보여요.</p>
      )}
      <p>직접 선택한 디자인은 유지해요. ‘추천’을 누르면 추천 디자인으로 돌아가요.</p>
      <div className="start-offers">
        <strong>{serviceLabel}</strong>
        {rows.map((item, i) => (
          <fieldset key={item.id}>
            <legend>{i+1}번째 항목</legend>
            <div className="start-offer-heading">
              <label htmlFor={"offer-" + item.id}>항목 이름</label>
              <button type="button" disabled={disabled} aria-label={i+1 + "번째 항목 빼기"}
                onClick={() => {
                  patch({ offers: rows.filter(row => row !== item) });
                  summary.current?.focus();
                }}>항목 빼기</button>
            </div>
            <input id={"offer-" + item.id} maxLength={30} name={"offer-" + i} value={item.title}
              onChange={(e) => edit(item, { title: e.target.value })} disabled={disabled} />
            <label>가격 또는 소요 시간
              <input maxLength={80} name={"meta-" + i} value={item.meta}
                onChange={(e) => edit(item, { meta: e.target.value })} disabled={disabled} />
            </label>
            <label>자세한 설명
              <textarea rows={2} maxLength={400} name={"description-" + i} value={item.description}
                onChange={(e) => edit(item, { description: e.target.value })} disabled={disabled} />
            </label>
          </fieldset>
        ))}
        {rows.length < 6 && <button type="button" disabled={disabled} onClick={add}><Plus size={16} />항목 추가</button>}
      </div>
      <label>운영시간
        <input name="hours" maxLength={100} value={value.hours ?? ""} disabled={disabled}
          onChange={(e) => patch({ hours: e.target.value })} />
      </label>
      <label>방문 주소
        <input name="address" maxLength={200} value={value.address ?? ""} disabled={disabled}
          onChange={(e) => patch({ address: e.target.value })} />
      </label>
      <p>입력한 정보만 홈페이지에 표시해요. 전체 보기에서 먼저 확인할 수 있어요.</p>
    </details>
  );
}

export function QuestionGuide({ step, disabled, change }: {
  step: number;
  disabled: boolean;
  change: (step: number | null) => void;
}) {
  return (
    <div className="start-guide">
      <span role="status" aria-live="polite">
        {step + 1} / 3 · {["어떤 이름을 보여 줄까요?", "어떤 일을 하시나요?", "처음 온 분께 어떤 말을 전할까요?"][step]}
      </span>
      <p>{[
        "상호나 이름을 적어 주세요. 나중에 바꿀 수 있어요.",
        "업종에 따라 디자인과 메뉴를 추천해요. 비워 두어도 괜찮아요.",
        "한 줄 소개는 나중에 직접 쓸 수 있어요. 사진과 세부 정보도 선택 사항이에요.",
      ][step]}</p>
      <div>
        {step > 0 && <button type="button" disabled={disabled} onClick={() => change(step - 1)}>이전 질문</button>}
        <button type="button" disabled={disabled} onClick={() => change(null)}>한 번에 입력하기</button>
      </div>
    </div>
  );
}
