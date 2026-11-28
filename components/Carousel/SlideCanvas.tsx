import { useEffect, useRef } from "react";
import type { CarouselSlide, CarouselMedia, CarouselAspectRatio } from "@/lib/carousel-types";
import { ASPECT_DIMS } from "@/lib/carousel-types";
import {
  drawBackground, drawImage, drawOverlay, drawText,
  drawProgressDots, drawSwipeCue, drawWatermark,
} from "@/lib/carousel-canvas";

interface Props {
  slide: CarouselSlide;
  media: CarouselMedia | null;
  aspectRatio: CarouselAspectRatio;
  fontFamily: string;
  watermark: string;
  watermarkPos: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  slideIndex: number;
  totalSlides: number;
  showProgressDots: boolean;
  showSwipeCue: boolean;
  displayWidth?: number;
}

export default function SlideCanvas({
  slide, media, aspectRatio, fontFamily, watermark, watermarkPos,
  slideIndex, totalSlides, showProgressDots, showSwipeCue, displayWidth,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { w, h } = ASPECT_DIMS[aspectRatio];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;

    async function draw() {
      if (!canvas || !ctx) return;
      ctx.clearRect(0, 0, w, h);

      // 1. Background
      drawBackground(ctx, w, h, slide);

      // 2. Media
      const src = media
        ? (media.type === "video" ? (media.thumbnail || media.objectUrl) : media.objectUrl)
        : null;
      if (src) {
        await new Promise<void>((res) => {
          const img = new Image();
          img.onload = () => {
            if (cancelled) { res(); return; }
            drawImage(ctx, img, w, h, slide.fitMode ?? "contain");
            res();
          };
          img.onerror = () => res();
          img.src = src;
        });
      }

      if (cancelled) return;

      // 3. Overlay
      drawOverlay(ctx, w, h, slide.overlayOpacity, slide.overlayType ?? "flat");

      // 4. Text + subtitle
      drawText(ctx, slide, w, h, fontFamily);

      // 5. Progress dots
      if (showProgressDots) drawProgressDots(ctx, w, h, slideIndex, totalSlides);

      // 6. Swipe cue (first slide only)
      if (showSwipeCue && slideIndex === 0) drawSwipeCue(ctx, w, h, fontFamily);

      // 7. Watermark
      drawWatermark(ctx, w, h, watermark, watermarkPos, fontFamily);
    }

    draw();
    return () => { cancelled = true; };
  }, [slide, media, aspectRatio, fontFamily, watermark, watermarkPos,
      slideIndex, totalSlides, showProgressDots, showSwipeCue, w, h]);

  const displayW = displayWidth ?? "100%";
  const style = typeof displayW === "number"
    ? { width: displayW, height: Math.round(displayW * (h / w)) }
    : { width: "auto", height: "auto", maxWidth: "100%", maxHeight: "100%", aspectRatio: `${w}/${h}` };

  return (
    <canvas
      ref={canvasRef}
      width={w}
      height={h}
      style={{ ...style, display: "block", borderRadius: "0.5rem", imageRendering: "auto" }}
    />
  );
}
