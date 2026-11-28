import type { CarouselSlide, CarouselMedia, CarouselAspectRatio } from "./carousel-types";
import { ASPECT_DIMS } from "./carousel-types";
import {
  drawBackground, drawImage, drawOverlay, drawText,
  drawProgressDots, drawSwipeCue, drawWatermark,
} from "./carousel-canvas";

interface RenderOptions {
  aspectRatio: CarouselAspectRatio;
  fontFamily: string;
  watermark: string;
  watermarkPos: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  showProgressDots: boolean;
  showSwipeCue: boolean;
  totalSlides: number;
  quality?: number;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function extractVideoFrame(objectUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";
    video.src = objectUrl;
    video.addEventListener("loadeddata", () => { video.currentTime = 0; });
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
  slideIndex: number,
  opts: RenderOptions,
): Promise<Blob> {
  const { w, h } = ASPECT_DIMS[opts.aspectRatio];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  drawBackground(ctx, w, h, slide);

  if (media) {
    const src = media.type === "video" ? (media.thumbnail || media.objectUrl) : media.objectUrl;
    try {
      const img = await loadImage(src);
      drawImage(ctx, img, w, h, slide.fitMode ?? "contain");
    } catch { /* keep bg on load failure */ }
  }

  drawOverlay(ctx, w, h, slide.overlayOpacity, slide.overlayType ?? "flat");
  drawText(ctx, slide, w, h, opts.fontFamily);

  if (opts.showProgressDots) drawProgressDots(ctx, w, h, slideIndex, opts.totalSlides);
  if (opts.showSwipeCue && slideIndex === 0) drawSwipeCue(ctx, w, h, opts.fontFamily);

  drawWatermark(ctx, w, h, opts.watermark, opts.watermarkPos, opts.fontFamily);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Canvas toBlob failed"))),
      "image/jpeg",
      opts.quality ?? 0.88,
    );
  });
}

export async function renderAllSlides(
  slides: CarouselSlide[],
  mediaPool: CarouselMedia[],
  opts: Omit<RenderOptions, "totalSlides">,
  onProgress?: (done: number, total: number) => void,
): Promise<Array<{ blob: Blob; name: string }>> {
  const results: Array<{ blob: Blob; name: string }> = [];
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i];
    const media = slide.mediaId ? (mediaPool.find((m) => m.id === slide.mediaId) ?? null) : null;
    const blob = await renderSlide(slide, media, i, { ...opts, totalSlides: slides.length });
    results.push({ blob, name: `slide-${String(i + 1).padStart(2, "0")}.jpg` });
    onProgress?.(i + 1, slides.length);
  }
  return results;
}
