/**
 * Client-side slide renderer — Canvas 2D → JPEG Blob.
 * No server round-trip; runs entirely in the browser.
 */
import type { CarouselSlide, CarouselMedia, CarouselAspectRatio, TextZone } from "./carousel-types";
import { ASPECT_DIMS } from "./carousel-types";

interface RenderOptions {
  aspectRatio: CarouselAspectRatio;
  fontFamily: string;
  watermark: string;
  watermarkPos: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  quality?: number; // 0-1, default 0.88
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function yForZone(zone: TextZone, canvasH: number, blockH: number): number {
  if (zone === "top") return canvasH * 0.12;
  if (zone === "bottom") return canvasH * 0.88 - blockH;
  return (canvasH - blockH) / 2;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Extract the first frame of a video at its objectUrl */
export async function extractVideoFrame(objectUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";
    video.src = objectUrl;
    video.addEventListener("loadeddata", () => {
      video.currentTime = 0;
    });
    video.addEventListener("seeked", () => {
      const c = document.createElement("canvas");
      c.width = video.videoWidth || 640;
      c.height = video.videoHeight || 360;
      c.getContext("2d")!.drawImage(video, 0, 0);
      resolve(c.toDataURL("image/jpeg", 0.8));
    });
    video.addEventListener("error", reject);
  });
}

export async function renderSlide(
  slide: CarouselSlide,
  media: CarouselMedia | null,
  opts: RenderOptions,
): Promise<Blob> {
  const { w, h } = ASPECT_DIMS[opts.aspectRatio];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  // 1. Background
  ctx.fillStyle = slide.bgColor || "#111111";
  ctx.fillRect(0, 0, w, h);

  if (media) {
    const src = media.type === "video" ? (media.thumbnail || media.objectUrl) : media.objectUrl;
    try {
      const img = await loadImage(src);
      const srcA = img.naturalWidth / img.naturalHeight;
      const dstA = w / h;
      let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
      if (srcA > dstA) {
        sw = img.naturalHeight * dstA;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = img.naturalWidth / dstA;
        sy = (img.naturalHeight - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    } catch {
      // keep solid bg on load failure
    }
  }

  // 2. Dark scrim
  if (slide.overlayOpacity > 0) {
    ctx.fillStyle = `rgba(0,0,0,${slide.overlayOpacity})`;
    ctx.fillRect(0, 0, w, h);
  }

  // 3. Text
  if (slide.text.trim()) {
    const fontSize = slide.textSize;
    ctx.font = `bold ${fontSize}px ${opts.fontFamily || "Arial, sans-serif"}`;
    ctx.fillStyle = slide.textColor || "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    const maxW = w * 0.82;
    const lineH = fontSize * 1.3;
    const lines = wrapText(ctx, slide.text, maxW);
    const blockH = lines.length * lineH;
    const startY = yForZone(slide.textZone, h, blockH);
    const cx = w * (slide.textX ?? 0.5);

    // shadow for legibility
    ctx.shadowColor = "rgba(0,0,0,0.75)";
    ctx.shadowBlur = fontSize * 0.3;

    lines.forEach((line, i) => {
      ctx.fillText(line, cx, startY + i * lineH, maxW);
    });
    ctx.shadowBlur = 0;
  }

  // 4. Watermark
  if (opts.watermark) {
    const wm = opts.watermark;
    const wmSize = Math.round(w * 0.028);
    ctx.font = `600 ${wmSize}px ${opts.fontFamily || "Arial, sans-serif"}`;
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.textBaseline = "alphabetic";
    const margin = w * 0.04;
    const wmW = ctx.measureText(wm).width;
    const isLeft = opts.watermarkPos.includes("left");
    const isTop = opts.watermarkPos.includes("top");
    const wx = isLeft ? margin : w - margin - wmW;
    const wy = isTop ? margin + wmSize : h - margin;
    ctx.textAlign = "left";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 4;
    ctx.fillText(wm, wx, wy);
    ctx.shadowBlur = 0;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Canvas toBlob failed"))),
      "image/jpeg",
      opts.quality ?? 0.88,
    );
  });
}

/** Render all slides and return { blob, name }[] */
export async function renderAllSlides(
  slides: CarouselSlide[],
  mediaPool: CarouselMedia[],
  opts: RenderOptions,
  onProgress?: (done: number, total: number) => void,
): Promise<Array<{ blob: Blob; name: string }>> {
  const results: Array<{ blob: Blob; name: string }> = [];
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i];
    const media = slide.mediaId ? (mediaPool.find((m) => m.id === slide.mediaId) ?? null) : null;
    const blob = await renderSlide(slide, media, opts);
    results.push({ blob, name: `slide-${String(i + 1).padStart(2, "0")}.jpg` });
    onProgress?.(i + 1, slides.length);
  }
  return results;
}
