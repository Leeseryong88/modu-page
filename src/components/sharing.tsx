"use client";

import { type ReactNode, useState } from "react";
import { Check, Crop, Globe2, ImagePlus, Link2, MessageCircle, RotateCcw, Search } from "lucide-react";
import { publicSiteUrl } from "@/lib/brand";
import { mediaUrl } from "@/lib/media";
import { imageStyle } from "@/lib/image-layout";
import { SHARE_DESCRIPTION_LIMIT, SHARE_TITLE_LIMIT, shareInfo } from "@/lib/sharing";
import type { SiteContent, SiteImage } from "@/lib/schema";
import "./sharing.css";

type Props = { content: SiteContent; ownerId: string };
type Settings = NonNullable<SiteContent["sharing"]>;

function Photo({ content, ownerId, empty = "대표 사진 없음" }: Props & { empty?: string }) {
  const { image } = shareInfo(content);
  return (
    <span className="share-art" data-picture="share">
      {image ? (
        <img src={mediaUrl(ownerId, image)} alt="공유 대표 이미지" style={imageStyle(image)} />
      ) : (
        <span>
          <ImagePlus size={24} />
          {empty}
        </span>
      )}
    </span>
  );
}

export function SharingSettings({
  content,
  ownerId,
  update,
  disabled,
  pick,
  crop,
}: Props & {
  update: (changes: Settings) => void;
  disabled: boolean;
  pick: () => void;
  crop: (image: SiteImage) => void;
}) {
  const custom = content.sharing;
  const { image } = shareInfo(content);
  function textField(key: "title" | "description", label: string, original: string, maxLength: number) {
    const value = custom?.[key] ?? "";
    const props = {
      id: "share-" + key,
      value,
      maxLength,
      placeholder: original || (key === "title" ? "홈페이지 이름" : "홈페이지 한 줄 소개"),
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        update({ [key]: e.target.value }),
    };
    return (
      <div className="share-field">
        <div className="share-label">
          <label htmlFor={props.id}>{label}</label>
          {value.trim() ? (
            <button onClick={() => update({ [key]: "" })} aria-label={label + " 자동으로 설정"}>
              자동으로
            </button>
          ) : (
            <small>자동</small>
          )}
        </div>
        {key === "title" ? <input {...props} /> : <textarea {...props} rows={4} />}
        <div className="share-field-foot">
          <span>
            {value.trim() ? "직접 입력" : key === "title" ? "홈페이지 이름 사용" : "한 줄 소개 사용"}
          </span>
          <span>
            {value.length}/{maxLength}
          </span>
        </div>
      </div>
    );
  }
  return (
    <fieldset className="share-form" disabled={disabled}>
      <div>
        <div className="share-label">
          <strong>공유 이미지</strong>
          {custom?.image ? (
            <button onClick={() => update({ image: null })}>대표 사진으로 복원</button>
          ) : (
            <small>자동</small>
          )}
        </div>
        <button className="share-pick" aria-label="공유 이미지 선택" onClick={pick}>
          <Photo content={content} ownerId={ownerId} empty="공유 이미지 선택" />
          {image && (
            <span>
              <ImagePlus size={15} />
              공유 이미지 선택
            </span>
          )}
        </button>
        <div className="share-field-foot">
          <span>
            {custom?.image ? "공유 전용 사진" : image ? "홈페이지 대표 사진 사용" : "대표 사진 없음"}
          </span>
          {image && (
            <button onClick={() => crop(image)}>
              <Crop size={14} />
              구도 조절
            </button>
          )}
        </div>
      </div>
      {textField("title", "공유 제목", content.name, SHARE_TITLE_LIMIT)}
      {textField("description", "공유 설명", content.tagline, SHARE_DESCRIPTION_LIMIT)}
      <button
        className="share-reset"
        disabled={!custom}
        onClick={() => update({ title: "", description: "", image: null })}
      >
        <RotateCcw size={15} />
        모두 자동으로 설정
      </button>
    </fieldset>
  );
}

const platforms = [
  ["kakao", "카카오톡"],
  ["facebook", "페이스북"],
  ["x", "X"],
  ["search", "검색"],
] as const;

export function SharingPreview({ content, ownerId, slug, children }: Props & { slug: string; children?: ReactNode }) {
  const [platform, setPlatform] = useState<(typeof platforms)[number][0]>("kakao");
  const info = shareInfo(content);
  const title = info.title || "홈페이지 이름";
  const description = info.description || "한 줄 소개";
  const address = publicSiteUrl(slug || "my-page");
  const domain = new URL(address).host;
  const selected = platforms.find((p) => p[0] === platform)![1];
  const image = <Photo content={content} ownerId={ownerId} />;
  return (
    <section className="share-preview" aria-label="공유 및 검색 미리보기">
      <div className="share-preview-inner">
        <header>
          <span>
            <Link2 size={17} />
            공유 및 검색
          </span>
          <h2>링크 미리보기</h2>
          {children}
        </header>
        <div className="share-switch" role="group" aria-label="미리보기 서비스">
          {platforms.map(([id, name]) => (
            <button key={id} aria-pressed={platform === id} onClick={() => setPlatform(id)}>
              {name}
            </button>
          ))}
        </div>
        <div className={"share-scene share-" + platform} aria-label={selected + " 예상 모습"} role="region">
          {platform === "kakao" ? (
            <div className="share-chat">
              <div className="share-message">{address}</div>
              <div className="share-card">
                {image}
                <div className="share-copy">
                  <strong>{title}</strong>
                  <p>{description}</p>
                  <small>{domain}</small>
                </div>
              </div>
            </div>
          ) : platform === "facebook" ? (
            <div className="share-card">
              {image}
              <div className="share-copy">
                <small>{domain}</small>
                <strong>{title}</strong>
                <p>{description}</p>
              </div>
            </div>
          ) : platform === "x" ? (
            <div className="share-x-card">
              <div className="share-card">
                {image}
                <strong>{title}</strong>
              </div>
              <small>{domain}</small>
            </div>
          ) : (
            <div className="share-result">
              <div>
                <Globe2 size={21} />
                <span>
                  {content.name || domain}
                  <small>{address}</small>
                </span>
              </div>
              <strong>{title}</strong>
              <p>{description}</p>
            </div>
          )}
        </div>
        <div className="share-caption">
          {platform === "search" ? <Search size={16} /> : <MessageCircle size={16} />}
          <span>
            {platform === "search"
              ? "검색 서비스가 검색어에 따라 제목과 설명을 다르게 표시할 수 있어요."
              : "예상 화면입니다. 앱과 기기에 따라 이미지 비율과 글자 수가 달라질 수 있어요."}
          </span>
        </div>
        {platform === "search" && (
          <div className="share-help">
            <Check size={16} />
            <span>검색 서비스가 사이트를 다시 방문하면 변경 내용이 반영돼요.</span>
          </div>
        )}
      </div>
    </section>
  );
}
