import { toCanvas } from "qrcode";
import { COLORS, SITE_ORIGIN } from "./brand";
import { mediaUrl } from "./media";
import { shareInfo } from "./sharing";
import type { SiteContent } from "./schema";

function writeLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  limit: number,
  lines: number,
  x: number,
  y: number,
  lineHeight: number,
) {
  const glyphs = Array.from(text.replace(/\s+/g, " ").trim());
  let line = "";
  for (let i = 0; i < glyphs.length; i++) {
    const glyph = glyphs[i];
    const tail = lines === 1 && i < glyphs.length - 1 ? "…" : "";
    if (ctx.measureText(line + glyph + tail).width > limit) {
      if (lines === 1) {
        ctx.fillText(line.trimEnd() + "…", x, y);
        return;
      }
      ctx.fillText(line, x, y);
      y += lineHeight;
      lines--;
      line = "";
    }
    line = (line + glyph).trimStart();
  }
  ctx.fillText(line, x, y);
}

// Created locally from the published snapshot. A pending draft must never
// supply text, pictures or URLs for a shareable card.
export async function makeShareCard(content: SiteContent, ownerId: string, slug: string, textOnly = false) {
  const page = document.createElement("canvas");
  page.width = 1080;
  page.height = 1350;
  const ctx = page.getContext("2d");
  if (!ctx) throw new Error("현재 브라우저에서는 이미지를 만들 수 없어요.");
  const info = shareInfo(content);
  const url = SITE_ORIGIN + "/" + slug;
  const palette = COLORS[content.color];
  const font = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  ctx.fillStyle = palette.soft;
  ctx.fillRect(0, 0, 1080, 1350);
  const withPhoto = info.image && !textOnly;
  if (info.image && withPhoto) {
    const pic = new Image();
    pic.src = mediaUrl(ownerId, info.image, slug);
    try {
      await pic.decode();
    } catch {
      throw new Error("공개 사진을 읽지 못했어요. 다시 시도하거나 글로만 만들어 주세요.");
    }
    const { x, y, fit, zoom } = info.image.crop;
    const scale = (fit === "contain" ? Math.min : Math.max)(1080 / pic.width, 715 / pic.height) * zoom;
    const w = pic.width * scale,
      h = pic.height * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 1080, 715);
    ctx.clip();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(pic, ((1080 - w) * x) / 100, ((715 - h) * y) / 100, w, h);
    ctx.restore();
  } else {
    ctx.fillStyle = palette.value;
    ctx.fillRect(0, 0, 1080, 740);
    ctx.fillStyle = "white";
    ctx.font = "600 32px " + font;
    ctx.fillText(content.specialty || content.industry || "modu.page", 70, 113, 934);
    ctx.fillRect(70, 161, 58, 5);
  }
  await document.fonts?.ready;
  ctx.fillStyle = withPhoto ? palette.value : "#ffffff";
  ctx.font = (withPhoto ? "bold 70px " : "bold 96px ") + font;
  writeLines(ctx, info.title, 940, withPhoto ? 2 : 4, 68, withPhoto ? 822 : 306, withPhoto ? 84 : 116);
  ctx.fillStyle = palette.value;
  ctx.font = (withPhoto ? "500 36px " : "500 44px ") + font;
  writeLines(ctx, info.description, 936, withPhoto ? 2 : 4, 70, withPhoto ? 984 : 841, withPhoto ? 50 : 60);
  ctx.fillRect(70, 1088, 940, 2);
  const qr = document.createElement("canvas");
  await toCanvas(qr, url, {
    width: 202,
    margin: 4,
    errorCorrectionLevel: "M",
    color: { dark: "#171819", light: "#ffffff" },
  });
  ctx.drawImage(qr, 808, 1112);
  ctx.font = "600 33px " + font;
  ctx.fillText("홈페이지 바로가기 ↗", 70, 1190);
  ctx.font = "500 29px " + font;
  ctx.fillText(new URL(url).host + "/" + slug, 70, 1252, 700);
  return new Promise<Blob>((resolve, reject) =>
    page.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("이미지를 만들지 못했어요. 다시 시도해 주세요."))),
      "image/png",
    ),
  );
}
