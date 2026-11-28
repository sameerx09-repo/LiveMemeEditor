export type CarouselAspectRatio = "1:1" | "4:5" | "9:16";
export type TextZone = "top" | "center" | "bottom";
export type FitMode = "contain" | "cover";
export type OverlayType = "flat" | "grad-bottom" | "grad-top" | "vignette";

export interface CarouselMedia {
  id: string;
  file: File;
  objectUrl: string;
  type: "image" | "video";
  thumbnail?: string;
}

export interface CarouselSlide {
  id: string;
  text: string;
  textZone: TextZone;
  textSize: number;
  textColor: string;
  overlayOpacity: number;
  overlayType: OverlayType;
  bgColor: string;
  bgGradient?: { color1: string; color2: string };
  mediaId: string | null;
  fitMode: FitMode;
  textX: number;
  textY: number;
  subtitle: string;
  subtitleSize: number;
  subtitleColor: string;
}

export interface CarouselConfig {
  slides: CarouselSlide[];
  mediaPool: CarouselMedia[];
  aspectRatio: CarouselAspectRatio;
  fontFamily: string;
  watermark: string;
  watermarkPos: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  showProgressDots: boolean;
  showSwipeCue: boolean;
}

export const ASPECT_DIMS: Record<CarouselAspectRatio, { w: number; h: number }> = {
  "1:1": { w: 1080, h: 1080 },
  "4:5": { w: 1080, h: 1350 },
  "9:16": { w: 1080, h: 1920 },
};
