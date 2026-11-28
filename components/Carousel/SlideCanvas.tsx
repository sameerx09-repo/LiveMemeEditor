/**
 * Live preview canvas for a single carousel slide.
 * Renders via Canvas 2D so the preview matches the exported JPEG exactly.
 */
import { useEffect, useRef } from "react";
import type { CarouselSlide, CarouselMedia, CarouselAspectRatio } from "@/lib/carousel-types";
import { ASPECT_DIMS } from "@/lib/carousel-types";

interface Props {
  slide: CarouselSlide;
  media: CarouselMedia | null;
  aspectRatio: CarouselAspectRatio;
  fontFamily: string;
  watermark: string;
  watermarkPos: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  /** Override displayed width in px (default: fills container) */
  displayWidth?: number;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export default function SlideCanvas({ slide, media, aspectRatio, fontFamily, watermark, watermarkPos, displayWidth }: Props) {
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

      // 1. BG
      ctx.fillStyle = slide.bgColor || "#111111";
      ctx.fillRect(0, 0, w, h);

      // 2. Media
      const src = media
        ? (media.type === "video" ? (media.thumbnail || media.objectUrl) : media.objectUrl)
        : null;
      if (src) {
        await new Promise<void>((res) => {
          const img = new Image();
          img.onload = () => {
            if (cancelled) { res(); return; }
            // object-fit: contain — show full image, bg color fills remaining area
            const imgA = img.naturalWidth / img.naturalHeight;
            const dstA = w / h;
            let dx: number, dy: number, dw: number, dh: number;
            if (imgA > dstA) { dw = w; dh = w / imgA; dx = 0; dy = (h - dh) / 2; }
            else { dh = h; dw = h * imgA; dy = 0; dx = (w - dw) / 2; }
            ctx.drawImage(img, dx, dy, dw, dh);
            res();
          };
          img.onerror = () => res();
          img.src = src;
        });
      }

      if (cancelled) return;

      // 3. Scrim
      if (slide.overlayOpacity > 0) {
        ctx.fillStyle = `rgba(0,0,0,${slide.overlayOpacity})`;
        ctx.fillRect(0, 0, w, h);
      }

      // 4. Text
      if (slide.text.trim()) {
        const fontSize = slide.textSize;
        ctx.font = `bold ${fontSize}px ${fontFamily || "Arial, sans-serif"}`;
        ctx.fillStyle = slide.textColor || "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.shadowColor = "rgba(0,0,0,0.75)";
        ctx.shadowBlur = fontSize * 0.3;

        const maxW = w * 0.82;
        const lineH = fontSize * 1.3;
        const lines = wrapText(ctx, slide.text, maxW);
        const blockH = lines.length * lineH;
        let startY: number;
        if (slide.textZone === "top") startY = h * 0.12;
        else if (slide.textZone === "bottom") startY = h * 0.88 - blockH;
        else startY = (h - blockH) / 2;

        lines.forEach((line, i) => ctx.fillText(line, w * (slide.textX ?? 0.5), startY + i * lineH, maxW));
        ctx.shadowBlur = 0;
      }

      // 5. Watermark
      if (watermark) {
        const wmSize = Math.round(w * 0.028);
        ctx.font = `600 ${wmSize}px ${fontFamily || "Arial, sans-serif"}`;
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
    }

    draw();
    return () => { cancelled = true; };
  }, [slide, media, aspectRatio, fontFamily, watermark, watermarkPos, w, h]);

  // The canvas renders at full resolution (1080×…) but is displayed at a constrained size.
  // Use max-width + max-height so it fits within BOTH container dimensions (no clipping).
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
