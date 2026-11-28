export type CarouselAspectRatio = "1:1" | "4:5" | "9:16";
export type TextZone = "top" | "center" | "bottom";

export interface CarouselMedia {
  id: string;
  file: File;
  objectUrl: string;
  type: "image" | "video";
  /** First-frame JPEG data URL, populated after load */
  thumbnail?: string;
}

export interface CarouselSlide {
  id: string;
  text: string;
  textZone: TextZone;
  textSize: number;      // px at 1080-wide canvas
  textColor: string;     // hex
  overlayOpacity: number; // 0–0.85
  bgColor: string;       // used when no media assigned
  mediaId: string | null;
  /** X offset for text box 0–1 (default 0.5 = centred) */
  textX: number;
  /** Y offset override — only used when textZone is "custom" */
  textY: number;
}

export interface CarouselConfig {
  slides: CarouselSlide[];
  mediaPool: CarouselMedia[];
  aspectRatio: CarouselAspectRatio;
  fontFamily: string;
  watermark: string;
  watermarkPos: "top-left" | "top-right" | "bottom-left" | "bottom-right";
}

export const ASPECT_DIMS: Record<CarouselAspectRatio, { w: number; h: number }> = {
  "1:1": { w: 1080, h: 1080 },
  "4:5": { w: 1080, h: 1350 },
  "9:16": { w: 1080, h: 1920 },
};
