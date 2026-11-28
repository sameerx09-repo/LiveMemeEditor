/**
 * Shared canvas drawing helpers used by both SlideCanvas (live preview)
 * and carousel-render.ts (export).  All functions are pure — they only
 * write to the ctx passed in.
 */
import type { CarouselSlide, FitMode, OverlayType } from "./carousel-types";

// ── Text wrapping ────────────────────────────────────────────────────────────

export function wrapText(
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

// ── Background ───────────────────────────────────────────────────────────────

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  slide: CarouselSlide,
): void {
  if (slide.bgGradient) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, slide.bgGradient.color1);
    g.addColorStop(1, slide.bgGradient.color2);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = slide.bgColor || "#111111";
  }
  ctx.fillRect(0, 0, w, h);
}

// ── Image fit ────────────────────────────────────────────────────────────────

export function drawImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  fitMode: FitMode,
): void {
  if (fitMode === "cover") {
    const srcA = img.naturalWidth / img.naturalHeight;
    const dstA = w / h;
    let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
    if (srcA > dstA) { sw = img.naturalHeight * dstA; sx = (img.naturalWidth - sw) / 2; }
    else { sh = img.naturalWidth / dstA; sy = (img.naturalHeight - sh) / 2; }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  } else {
    // contain — full image visible with bg bars
    const imgA = img.naturalWidth / img.naturalHeight;
    const dstA = w / h;
    let dx: number, dy: number, dw: number, dh: number;
    if (imgA > dstA) { dw = w; dh = w / imgA; dx = 0; dy = (h - dh) / 2; }
    else { dh = h; dw = h * imgA; dy = 0; dx = (w - dw) / 2; }
    ctx.drawImage(img, dx, dy, dw, dh);
  }
}

// ── Overlay ──────────────────────────────────────────────────────────────────

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opacity: number,
  type: OverlayType,
): void {
  if (opacity <= 0) return;
  let grad: CanvasGradient;
  switch (type) {
    case "grad-bottom":
      grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `rgba(0,0,0,0)`);
      grad.addColorStop(0.45, `rgba(0,0,0,${(opacity * 0.5).toFixed(2)})`);
      grad.addColorStop(1, `rgba(0,0,0,${opacity.toFixed(2)})`);
      ctx.fillStyle = grad;
      break;
    case "grad-top":
      grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `rgba(0,0,0,${opacity.toFixed(2)})`);
      grad.addColorStop(0.55, `rgba(0,0,0,${(opacity * 0.5).toFixed(2)})`);
      grad.addColorStop(1, `rgba(0,0,0,0)`);
      ctx.fillStyle = grad;
      break;
    case "vignette":
      grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.sqrt(w * w + h * h) / 2);
      grad.addColorStop(0, `rgba(0,0,0,0)`);
      grad.addColorStop(0.55, `rgba(0,0,0,0)`);
      grad.addColorStop(1, `rgba(0,0,0,${opacity.toFixed(2)})`);
      ctx.fillStyle = grad;
      break;
    default: // flat
      ctx.fillStyle = `rgba(0,0,0,${opacity.toFixed(2)})`;
  }
  ctx.fillRect(0, 0, w, h);
}

// ── Text ─────────────────────────────────────────────────────────────────────

export function drawText(
  ctx: CanvasRenderingContext2D,
  slide: CarouselSlide,
  w: number,
  h: number,
  fontFamily: string,
): void {
  const hasTitle = slide.text.trim().length > 0;
  const hasSubtitle = (slide.subtitle ?? "").trim().length > 0;
  if (!hasTitle && !hasSubtitle) return;

  const fontSize = slide.textSize;
  const subSize = slide.subtitleSize ?? Math.round(fontSize * 0.5);
  const lineH = fontSize * 1.3;
  const subLineH = subSize * 1.3;
  const maxW = w * 0.82;
  const cx = w * (slide.textX ?? 0.5);

  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  // Measure blocks
  ctx.font = `bold ${fontSize}px ${fontFamily}`;
  const titleLines = hasTitle ? wrapText(ctx, slide.text, maxW) : [];
  ctx.font = `${subSize}px ${fontFamily}`;
  const subLines = hasSubtitle ? wrapText(ctx, slide.subtitle, maxW) : [];

  const titleH = titleLines.length * lineH;
  const subH = subLines.length * subLineH;
  const gap = hasTitle && hasSubtitle ? fontSize * 0.4 : 0;
  const blockH = titleH + gap + subH;

  let startY: number;
  if (slide.textZone === "top") startY = h * 0.1;
  else if (slide.textZone === "bottom") startY = h * 0.9 - blockH;
  else startY = (h - blockH) / 2;

  // Title
  if (hasTitle) {
    ctx.font = `bold ${fontSize}px ${fontFamily}`;
    ctx.fillStyle = slide.textColor || "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.75)";
    ctx.shadowBlur = fontSize * 0.3;
    titleLines.forEach((line, i) => ctx.fillText(line, cx, startY + i * lineH, maxW));
    ctx.shadowBlur = 0;
  }

  // Subtitle
  if (hasSubtitle) {
    const subStartY = startY + titleH + gap;
    ctx.font = `${subSize}px ${fontFamily}`;
    ctx.fillStyle = slide.subtitleColor || "#dddddd";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = subSize * 0.25;
    subLines.forEach((line, i) => ctx.fillText(line, cx, subStartY + i * subLineH, maxW));
    ctx.shadowBlur = 0;
  }
}

// ── Progress dots ────────────────────────────────────────────────────────────

export function drawProgressDots(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  slideIndex: number,
  totalSlides: number,
): void {
  if (totalSlides <= 1) return;
  const r = w * 0.013;
  const spacing = r * 2.8;
  const totalW = (totalSlides - 1) * spacing + r * 2;
  const startX = (w - totalW) / 2 + r;
  const y = h - r * 3.5;
  for (let i = 0; i < totalSlides; i++) {
    ctx.beginPath();
    ctx.arc(startX + i * spacing, y, r, 0, Math.PI * 2);
    ctx.fillStyle = i === slideIndex ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.3)";
    ctx.fill();
  }
}

// ── Swipe cue ────────────────────────────────────────────────────────────────

export function drawSwipeCue(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fontFamily: string,
): void {
  const size = Math.round(w * 0.026);
  ctx.font = `600 ${size}px ${fontFamily}`;
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 6;
  ctx.fillText("swipe →", w - w * 0.04, h - w * 0.07);
  ctx.shadowBlur = 0;
}

// ── Watermark ────────────────────────────────────────────────────────────────

export function drawWatermark(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  watermark: string,
  watermarkPos: string,
  fontFamily: string,
): void {
  if (!watermark) return;
  const wmSize = Math.round(w * 0.028);
  ctx.font = `600 ${wmSize}px ${fontFamily}`;
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 4;
  const margin = w * 0.04;
  const wmW = ctx.measureText(watermark).width;
  const isLeft = watermarkPos.includes("left");
  const isTop = watermarkPos.includes("top");
  ctx.textAlign = "left";
  ctx.fillText(watermark, isLeft ? margin : w - margin - wmW, isTop ? margin + wmSize : h - margin);
  ctx.shadowBlur = 0;
}
