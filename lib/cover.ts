import type { AspectRatio, CoverDesign } from "./types";

export const defaultCoverDesign: CoverDesign = { time: 0, headline: "", photo: null, position: "right", shape: "circle" };
// Instagram's profile grid shows the middle 3:4 of a 9:16 cover: y 240 to 1680.
export const COVER_W = 1080, COVER_H = 1920;

export const hasCoverArt = (design: CoverDesign) => !!(design.photo || design.headline.trim());

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The cover photo could not be read"));
    image.src = src;
  });
}

// Mirrors the export framing, so the editor preview matches the rendered video.
export function frameSource(video: HTMLVideoElement, aspectRatio: AspectRatio, fillMode: "letterbox" | "crop", cropZoom: number) {
  const canvas = document.createElement("canvas");
  canvas.width = aspectRatio === "16:9" ? 1920 : 1080;
  canvas.height = aspectRatio === "9:16" ? 1920 : 1080;
  const ctx = canvas.getContext("2d")!;
  const W = canvas.width, H = canvas.height, vw = video.videoWidth, vh = video.videoHeight;
  const scMin = Math.min(W / vw, H / vh), scMax = Math.max(W / vw, H / vh);
  const center = (scale: number) => ctx.drawImage(video, (W - vw * scale) / 2, (H - vh * scale) / 2, vw * scale, vh * scale);
  if (aspectRatio === "9:16") {
    const crop = fillMode === "crop";
    if (!crop || cropZoom < 1) { ctx.filter = "blur(40px) brightness(0.65)"; center(scMax); ctx.filter = "none"; }
    if (crop) center(scMin + (scMax - scMin) * cropZoom);
    else ctx.drawImage(video, 0, (H - W * vh / vw) / 2, W, W * vh / vw);
  } else if (aspectRatio === "1:1") center(scMax);
  else ctx.drawImage(video, 0, 0, W, H);
  return canvas;
}

function drawHeadline(ctx: CanvasRenderingContext2D, text: string, color = "#ffffff") {
  ctx.font = "900 120px Impact, 'Arial Narrow', sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.lineJoin = "round"; ctx.lineWidth = 18; ctx.fillStyle = color;
  // Black lettering needs a light outline to stay readable.
  ctx.strokeStyle = color === "#000000" ? "#fff" : "#000";
  const lines: string[] = [];
  for (const word of text.toUpperCase().split(/\s+/).filter(Boolean)) {
    const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(joined).width <= COVER_W - 120) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  lines.slice(0, 3).forEach((line, i) => {
    ctx.strokeText(line, COVER_W / 2, 290 + i * 140, COVER_W - 100);
    ctx.fillText(line, COVER_W / 2, 290 + i * 140, COVER_W - 100);
  });
}

export const PHOTO_SIZE = 480;

/** Where the photo lands on the cover. A cut-out keeps its own proportions, so it can sit flush with an edge. */
export function photoBox(face: { width: number; height: number }, design: CoverDesign) {
  const size = design.size ?? PHOTO_SIZE, fit = size / Math.max(face.width, face.height);
  const w = design.shape === "cutout" ? face.width * fit : size;
  const h = design.shape === "cutout" ? face.height * fit : size;
  const cx = design.spot?.x ?? (design.position === "left" ? 40 + w / 2 : design.position === "right" ? COVER_W - 40 - w / 2 : COVER_W / 2);
  const cy = design.spot?.y ?? 1640 - h / 2;
  const within = (value: number, length: number, max: number) => Math.min(Math.max(value, length / 2), max - length / 2);
  return { x: within(cx, w, COVER_W) - w / 2, y: within(cy, h, COVER_H) - h / 2, w, h };
}

function drawFace(ctx: CanvasRenderingContext2D, face: HTMLImageElement, design: CoverDesign) {
  const { x, y, w, h } = photoBox(face, design);
  if (design.shape === "cutout") { ctx.drawImage(face, x, y, w, h); return; }
  const outline = new Path2D();
  if (design.shape === "circle") outline.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2);
  else outline.roundRect(x, y, w, h, 32);
  const scale = Math.max(w / face.width, h / face.height);
  ctx.save(); ctx.clip(outline);
  ctx.drawImage(face, x + (w - face.width * scale) / 2, y + (h - face.height * scale) / 2, face.width * scale, face.height * scale);
  ctx.restore();
  ctx.lineWidth = 14; ctx.strokeStyle = "#fff"; ctx.stroke(outline);
}

export function drawCover(ctx: CanvasRenderingContext2D, source: HTMLVideoElement | HTMLCanvasElement, design: CoverDesign, face: HTMLImageElement | null) {
  const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  const fit = (pick: typeof Math.max) => {
    const scale = pick(COVER_W / sw, COVER_H / sh);
    ctx.drawImage(source, (COVER_W - sw * scale) / 2, (COVER_H - sh * scale) / 2, sw * scale, sh * scale);
  };
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, COVER_W, COVER_H);
  ctx.filter = "blur(40px) brightness(0.65)"; fit(Math.max);
  ctx.filter = "none"; fit(Math.min);
  if (face) drawFace(ctx, face, design);
  if (design.headline.trim()) drawHeadline(ctx, design.headline, design.color);
}

/** Cover JPEG (data URL) taken from a rendered video at design.time seconds. */
export async function renderCover(videoUrl: string, design: CoverDesign) {
  const face = design.photo ? await loadImage(design.photo) : null;
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto";
  await new Promise<void>((resolve, reject) => {
    video.onerror = () => reject(new Error("The cover frame could not be read"));
    video.onloadeddata = () => { video.currentTime = design.time || 0.001; };
    video.onseeked = () => resolve();
    video.src = videoUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = COVER_W; canvas.height = COVER_H;
  drawCover(canvas.getContext("2d")!, video, design, face);
  return canvas.toDataURL("image/jpeg", 0.9);
}

export function dataUrlToBlob(url: string) {
  const [head, body] = url.split(",");
  const bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5, head.indexOf(";")) });
}
