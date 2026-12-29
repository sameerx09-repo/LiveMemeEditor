import { useEffect, useRef, useState, type RefObject } from "react";
import { COVER_H, COVER_W, drawCover, frameSource, loadImage, photoBox, PHOTO_SIZE } from "@/lib/cover";
import type { AspectRatio, CoverDesign } from "@/lib/types";

const MAX_PHOTOS = 5;
const COLORS = [["White", "#ffffff"], ["Yellow", "#ffe600"], ["Red", "#ff3b30"], ["Green", "#39ff14"], ["Blue", "#00c2ff"], ["Pink", "#ff4fa3"], ["Black", "#000000"]];
const photosKey = (userId: string) => `clipmeme_cover_photos:${userId}`;
function savedPhotos(userId: string): string[] {
  try {
    const saved = localStorage.getItem(photosKey(userId));
    if (saved) return JSON.parse(saved);
    const earlier = localStorage.getItem(`clipmeme_cover_face:${userId}`);
    return earlier ? [earlier] : [];
  } catch { return []; }
}

// Downscaled so several photos fit in localStorage; PNG stays PNG to keep a transparent background.
async function readPhoto(file: File) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.9);
}

interface Props {
  videoUrl?: string;
  /** Where the clip begins in videoUrl, and how long it is. */
  start?: number; length: number;
  /** Set when videoUrl is the unrendered source. */
  framing?: { aspectRatio: AspectRatio; fillMode: "letterbox" | "crop"; cropZoom: number };
  design: CoverDesign; onDesign: (design: CoverDesign) => void;
  canvasRef?: RefObject<HTMLCanvasElement | null>; userId: string; disabled?: boolean;
}

export default function CoverDesigner({ videoUrl, start = 0, length, framing, design, onDesign, canvasRef, userId, disabled }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const ownCanvas = useRef<HTMLCanvasElement>(null);
  const canvas = canvasRef ?? ownCanvas;
  const [face, setFace] = useState<HTMLImageElement | null>(null);
  const [photos, setPhotos] = useState(() => savedPhotos(userId));
  const [error, setError] = useState("");
  const max = Number.isFinite(length) ? Math.max(0, length - 0.1) : 0;
  const time = Math.min(design.time, max);
  const seekTo = start + time || 0.001;

  useEffect(() => {
    let current = true;
    void (design.photo ? loadImage(design.photo) : Promise.resolve(null)).then(image => { if (current) setFace(image); }).catch(() => {});
    return () => { current = false; };
  }, [design.photo]);

  // Bumped when the video has a new frame to draw.
  const [frame, setFrame] = useState(0);
  const redraw = () => setFrame(n => n + 1);
  useEffect(() => {
    const video = videoRef.current, ctx = canvas.current?.getContext("2d");
    if (!video || !ctx || video.readyState < 2 || !video.videoWidth) return;
    const source = framing ? frameSource(video, framing.aspectRatio, framing.fillMode, framing.cropZoom) : video;
    drawCover(ctx, source, design, design.photo ? face : null);
  }, [canvas, design, face, framing, frame]);
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.readyState >= 1) video.currentTime = seekTo;
  }, [seekTo]);

  // Where the pointer grabbed the photo, relative to its centre.
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * COVER_W / rect.width, y: (event.clientY - rect.top) * COVER_H / rect.height };
  }
  function startDrag(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled || !design.photo || !face) return;
    const at = point(event), box = photoBox(face, design);
    if (at.x < box.x || at.x > box.x + box.w || at.y < box.y || at.y > box.y + box.h) return;
    grab.current = { dx: box.x + box.w / 2 - at.x, dy: box.y + box.h / 2 - at.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function drag(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!grab.current) return;
    const at = point(event);
    onDesign({ ...design, spot: { x: Math.round(at.x + grab.current.dx), y: Math.round(at.y + grab.current.dy) } });
  }
  const endDrag = () => { grab.current = null; };

  function keep(next: string[]) {
    setPhotos(next);
    try { localStorage.setItem(photosKey(userId), JSON.stringify(next)); return true; }
    catch { return false; }
  }
  async function addPhoto(file: File) {
    setError("");
    try {
      const data = await readPhoto(file);
      onDesign({ ...design, photo: data });
      if (!keep([data, ...photos.filter(photo => photo !== data)].slice(0, MAX_PHOTOS))) setError("Photo added, but it could not be saved for next time");
    } catch { setError("This image could not be read"); }
  }

  const pill = (active: boolean) => `border rounded px-2 py-1 capitalize ${active ? "bg-[#444] border-[#888]" : "border-[#444]"}`;
  return <div className="text-xs text-[#ddd] space-y-2">
    <video ref={videoRef} src={videoUrl} muted playsInline preload="auto" className="hidden" onSeeked={redraw} onLoadedData={redraw}
      onLoadedMetadata={event => {event.currentTarget.currentTime = seekTo;}}/>
    <div className="relative w-full max-w-[260px] mx-auto">
      <canvas ref={canvas} width={COVER_W} height={COVER_H} aria-label="Cover preview" onPointerDown={startDrag} onPointerMove={drag} onPointerUp={endDrag} onPointerCancel={endDrag}
        className={`w-full aspect-[9/16] rounded bg-black ${design.photo ? "cursor-move touch-none" : ""}`}/>
      <div aria-hidden className="absolute inset-x-0 top-[12.5%] bottom-[12.5%] border-y border-dashed border-[#53c6be] pointer-events-none"/>
    </div>
    <p className="text-[#aaa]">Dashed lines mark your profile grid crop and are not saved.{design.photo ? " Drag your photo to move it." : ""}</p>
    <p>My photos</p>
    <div className="flex flex-wrap gap-2">
      {photos.map((photo, i) => <div key={photo} className="relative">
        <button type="button" disabled={disabled} aria-label={`Use photo ${i + 1}`} aria-pressed={design.photo === photo} onClick={() => onDesign({ ...design, photo: design.photo === photo ? null : photo })}
          className={`block w-12 h-12 rounded border-2 overflow-hidden ${design.photo === photo ? "border-[#ff4444]" : "border-[#444]"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt="" className="w-full h-full object-cover"/>
        </button>
        <button type="button" disabled={disabled} aria-label={`Delete photo ${i + 1}`} onClick={() => {keep(photos.filter(item => item !== photo));if (design.photo === photo) onDesign({ ...design, photo: null });}}
          className="absolute -top-1 -right-1 w-4 h-4 leading-4 rounded-full bg-[#53282c] text-[10px]">✕</button>
      </div>)}
      <label className="w-12 h-12 rounded border-2 border-dashed border-[#555] flex items-center justify-center text-lg cursor-pointer" title="Add a photo">+
        <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Add a photo" disabled={disabled} className="hidden" onChange={event => {const file = event.target.files?.[0];event.target.value = "";if (file) void addPhoto(file);}}/>
      </label>
    </div>
    {!design.photo && photos.length > 0 && <p className="text-[#aaa]">Click a photo to add it, then resize or move it.</p>}
    {design.photo && <label className="block">Photo size
      <input type="range" aria-label="Photo size" min={200} max={1080} step={20} value={design.size ?? PHOTO_SIZE} disabled={disabled} className="block w-full mt-1"
        onChange={event => onDesign({ ...design, size: Number(event.target.value) })}/>
    </label>}
    {design.photo && <div className="flex flex-wrap gap-1">
      {(["left", "center", "right"] as const).map(position => <button type="button" key={position} disabled={disabled} aria-pressed={!design.spot && design.position === position} className={pill(!design.spot && design.position === position)} onClick={() => onDesign({ ...design, position, spot: null })}>{position}</button>)}
      <span className="w-2"/>
      {(["circle", "box", "cutout"] as const).map(shape => <button type="button" key={shape} disabled={disabled} aria-pressed={design.shape === shape} className={pill(design.shape === shape)} onClick={() => onDesign({ ...design, shape })}>{shape === "cutout" ? "cut-out" : shape}</button>)}
    </div>}
    <label className="block">Frame: {time.toFixed(1)}s
      <input type="range" aria-label="Cover frame time" min={0} max={max} step={0.1} value={time} disabled={disabled || !max} className="block w-full mt-1"
        onChange={event => onDesign({ ...design, time: Number(event.target.value) })}/>
    </label>
    <label className="block">Headline
      <input type="text" maxLength={60} value={design.headline} disabled={disabled} onChange={event => onDesign({ ...design, headline: event.target.value })} className="block w-full mt-1 p-2 bg-[#222] rounded"/>
    </label>
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Headline color">
      {COLORS.map(([name, color]) => <button type="button" key={color} disabled={disabled} title={name} aria-label={`${name} headline`} aria-pressed={(design.color ?? "#ffffff") === color} onClick={() => onDesign({ ...design, color })}
        style={{ backgroundColor: color }} className={`w-6 h-6 rounded-full border-2 ${(design.color ?? "#ffffff") === color ? "border-[#ff4444] ring-2 ring-[#ff4444]" : "border-[#666]"}`}/>)}
      <input type="color" aria-label="Custom headline color" title="Custom color" disabled={disabled} value={design.color ?? "#ffffff"} onChange={event => onDesign({ ...design, color: event.target.value })} className="w-8 h-6 bg-transparent cursor-pointer"/>
    </div>
    {error && <p role="alert" className="text-red-400">{error}</p>}
  </div>;
}
