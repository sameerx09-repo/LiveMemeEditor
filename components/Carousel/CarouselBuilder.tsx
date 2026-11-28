import { useState, useRef, useCallback, useEffect } from "react";
import { generateId } from "@/lib/utils";
import type {
  CarouselSlide,
  CarouselMedia,
  CarouselAspectRatio,
  TextZone,
  FitMode,
  OverlayType,
  CarouselConfig,
} from "@/lib/carousel-types";
import { ASPECT_DIMS } from "@/lib/carousel-types";
import SlideCanvas from "./SlideCanvas";

// ── Default helpers ──────────────────────────────────────────────────────────

function makeSlide(text = ""): CarouselSlide {
  return {
    id: generateId(),
    text,
    textZone: "center",
    textSize: 72,
    textColor: "#ffffff",
    overlayOpacity: 0.42,
    overlayType: "flat",
    bgColor: "#111111",
    bgGradient: undefined,
    mediaId: null,
    fitMode: "contain",
    textX: 0.5,
    textY: 0.5,
    subtitle: "",
    subtitleSize: 36,
    subtitleColor: "#dddddd",
  };
}

// Role presets
function applyRole(slide: CarouselSlide, role: "cover" | "content" | "cta"): CarouselSlide {
  if (role === "cover") return { ...slide, textZone: "center", textSize: 88, overlayOpacity: 0.5, overlayType: "grad-bottom" };
  if (role === "cta")   return { ...slide, textZone: "bottom", textSize: 64, overlayOpacity: 0.6, overlayType: "grad-bottom" };
  return { ...slide, textZone: "top", textSize: 60, overlayOpacity: 0.4, overlayType: "flat" };
}

const DEFAULT_SLIDES: CarouselSlide[] = [makeSlide("Slide 1 — your text here")];

// ── Types ────────────────────────────────────────────────────────────────────

type LeftTab = "slides" | "media" | "settings";
type ExportStatus = "idle" | "rendering" | "uploading" | "publishing" | "done" | "error";

// ── Component ────────────────────────────────────────────────────────────────

export default function CarouselBuilder({ userId }: { userId: string }) {
  const [slides, setSlides] = useState<CarouselSlide[]>(DEFAULT_SLIDES);
  const [mediaPool, setMediaPool] = useState<CarouselMedia[]>([]);
  const [aspectRatio, setAspectRatio] = useState<CarouselAspectRatio>("1:1");
  const [fontFamily, setFontFamily] = useState("Arial, sans-serif");
  const [watermark, setWatermark] = useState("");
  const [watermarkPos, setWatermarkPos] = useState<CarouselConfig["watermarkPos"]>("bottom-right");
  const [showProgressDots, setShowProgressDots] = useState(true);
  const [showSwipeCue, setShowSwipeCue] = useState(true);

  const [leftTab, setLeftTab] = useState<LeftTab>("slides");
  const [activeIdx, setActiveIdx] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);

  // AI split
  const [rawText, setRawText] = useState("");
  const [aiSlideCount, setAiSlideCount] = useState(5);
  const [aiSplitting, setAiSplitting] = useState(false);
  const [aiError, setAiError] = useState("");

  // Export / publish
  const [exportStatus, setExportStatus] = useState<ExportStatus>("idle");
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState("");
  const [caption, setCaption] = useState("");
  const [showPublish, setShowPublish] = useState(false);

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const safeIdx = Math.min(activeIdx, slides.length - 1);
  const activeSlide = slides[safeIdx];
  const activeMedia = activeSlide?.mediaId
    ? mediaPool.find((m) => m.id === activeSlide.mediaId) ?? null
    : null;

  // Clamp active index when slides are removed
  useEffect(() => {
    if (activeIdx >= slides.length) setActiveIdx(Math.max(0, slides.length - 1));
  }, [slides.length, activeIdx]);

  // ── Slide mutations ──────────────────────────────────────────────────────

  const updateSlide = useCallback((id: string, patch: Partial<CarouselSlide>) => {
    setSlides((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  const addSlide = () => {
    const newSlide = makeSlide();
    const usedIds = new Set(slides.map((s) => s.mediaId));
    const nextMedia = mediaPool.find((m) => !usedIds.has(m.id));
    if (nextMedia) newSlide.mediaId = nextMedia.id;
    setSlides((prev) => [...prev, newSlide]);
    setActiveIdx(slides.length);
  };

  const duplicateSlide = (idx: number) => {
    const clone = { ...slides[idx], id: generateId(), mediaId: null };
    setSlides((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
    setActiveIdx(idx + 1);
  };

  const removeSlide = (idx: number) => {
    setSlides((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveSlide = (from: number, to: number) => {
    setSlides((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setActiveIdx(to);
  };

  const applyThemeToAll = () => {
    if (!activeSlide) return;
    const theme = {
      textSize: activeSlide.textSize,
      textColor: activeSlide.textColor,
      subtitleSize: activeSlide.subtitleSize,
      subtitleColor: activeSlide.subtitleColor,
      overlayOpacity: activeSlide.overlayOpacity,
      overlayType: activeSlide.overlayType,
      bgColor: activeSlide.bgColor,
      bgGradient: activeSlide.bgGradient,
      fitMode: activeSlide.fitMode,
    };
    setSlides((prev) => prev.map((s) => ({ ...s, ...theme })));
  };

  // ── Media pool ───────────────────────────────────────────────────────────

  const addMediaFiles = async (files: FileList | File[]) => {
    const { extractVideoFrame } = await import("@/lib/carousel-render");
    const newMedia: CarouselMedia[] = [];
    for (const file of Array.from(files)) {
      const type = file.type.startsWith("video/") ? "video" : "image";
      const objectUrl = URL.createObjectURL(file);
      const item: CarouselMedia = { id: generateId(), file, objectUrl, type };
      if (type === "video") {
        try { item.thumbnail = await extractVideoFrame(objectUrl); } catch { /* skip */ }
      }
      newMedia.push(item);
    }
    setMediaPool((prev) => {
      const updated = [...prev, ...newMedia];
      setSlides((prevSlides) => {
        const usedIds = new Set(prevSlides.map((s) => s.mediaId).filter(Boolean) as string[]);
        return prevSlides.map((slide) => {
          if (slide.mediaId !== null) return slide;
          const unassigned = updated.find((m) => !usedIds.has(m.id));
          if (unassigned) { usedIds.add(unassigned.id); return { ...slide, mediaId: unassigned.id }; }
          return slide;
        });
      });
      return updated;
    });
  };

  const removeMedia = (id: string) => {
    const url = mediaPool.find((m) => m.id === id)?.objectUrl;
    if (url) URL.revokeObjectURL(url);
    setMediaPool((prev) => prev.filter((m) => m.id !== id));
    setSlides((prev) => prev.map((s) => (s.mediaId === id ? { ...s, mediaId: null } : s)));
  };

  // ── AI split ─────────────────────────────────────────────────────────────

  const handleAiSplit = async () => {
    if (!rawText.trim()) return;
    setAiSplitting(true);
    setAiError("");
    try {
      const { data: { session } } = await (await import("@/lib/supabase-browser")).createClient().auth.getSession();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
      const r = await fetch("/api/carousel-split", {
        method: "POST",
        headers,
        body: JSON.stringify({ text: rawText, slideCount: aiSlideCount }),
      });
      let d: { error?: string; slides?: string[] } = {};
      try { d = await r.json(); } catch { /* non-JSON error body */ }
      if (!r.ok) { setAiError(d.error || `AI split failed (${r.status})`); return; }
      const newSlides = (d.slides as string[]).map((text, i) => {
        const existing = slides[i];
        return { ...(existing || makeSlide(text)), text };
      });
      setSlides(newSlides);
      setActiveIdx(0);
      setLeftTab("slides");
    } catch {
      setAiError("Could not connect to AI service");
    } finally {
      setAiSplitting(false);
    }
  };

  // ── ZIP export ───────────────────────────────────────────────────────────

  const handleExportZip = async () => {
    setExportStatus("rendering");
    setExportProgress(0);
    setExportError("");
    try {
      const { renderAllSlides } = await import("@/lib/carousel-render");
      const rendered = await renderAllSlides(slides, mediaPool,
        { aspectRatio, fontFamily, watermark, watermarkPos, showProgressDots, showSwipeCue },
        (done, total) => setExportProgress(Math.round((done / total) * 100)),
      );
      let JSZip: typeof import("jszip") | null = null;
      try { JSZip = (await import("jszip")).default; } catch { /* not installed */ }
      if (JSZip) {
        const zip = new JSZip();
        rendered.forEach(({ blob, name }) => zip.file(name, blob));
        const zipBlob = await zip.generateAsync({ type: "blob" });
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement("a");
        a.href = url; a.download = "carousel.zip"; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } else {
        for (const { blob, name } of rendered) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a"); a.href = url; a.download = name; a.click();
          await new Promise((r) => setTimeout(r, 300));
          URL.revokeObjectURL(url);
        }
      }
      setExportStatus("done");
      setTimeout(() => setExportStatus("idle"), 3000);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Export failed");
      setExportStatus("error");
    }
  };

  // ── Instagram publish ────────────────────────────────────────────────────

  const handleInstagramPublish = async () => {
    setExportStatus("rendering");
    setExportProgress(0);
    setExportError("");
    try {
      const { renderAllSlides } = await import("@/lib/carousel-render");
      const rendered = await renderAllSlides(slides, mediaPool,
        { aspectRatio, fontFamily, watermark, watermarkPos, showProgressDots, showSwipeCue },
        (done, total) => setExportProgress(Math.round((done / total) * 40)),
      );

      setExportStatus("uploading");
      const { data: { session } } = await (await import("@/lib/supabase-browser")).createClient().auth.getSession();
      const authHeaders: Record<string, string> = {};
      if (session?.access_token) authHeaders["Authorization"] = `Bearer ${session.access_token}`;

      const keys: string[] = [];
      for (let i = 0; i < rendered.length; i++) {
        const { blob } = rendered[i];
        const r = await fetch("/api/carousel/upload-slide", {
          method: "POST",
          headers: { "Content-Type": "image/jpeg", ...authHeaders },
          body: blob,
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Slide upload failed");
        keys.push(d.key);
        setExportProgress(40 + Math.round(((i + 1) / rendered.length) * 40));
      }

      setExportStatus("publishing");
      const pubR = await fetch("/api/instagram/carousel-publish", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ keys, caption }),
      });
      const pubD = await pubR.json();
      if (!pubR.ok) throw new Error(pubD.error || "Carousel publish failed");

      setExportProgress(100);
      setExportStatus("done");
      setShowPublish(false);
      setTimeout(() => setExportStatus("idle"), 4000);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Publish failed");
      setExportStatus("error");
    }
  };

  const busy = exportStatus === "rendering" || exportStatus === "uploading" || exportStatus === "publishing";

  const config: CarouselConfig = {
    slides, mediaPool, aspectRatio, fontFamily, watermark, watermarkPos,
    showProgressDots, showSwipeCue,
  };

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full overflow-hidden">

      {/* ── Main area ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* LEFT PANEL */}
        <div className="w-80 shrink-0 border-r border-[#1a1a1a] flex flex-col overflow-hidden">
          {/* Tab bar */}
          <div className="flex border-b border-[#1a1a1a] shrink-0">
            {(["slides", "media", "settings"] as LeftTab[]).map((t) => (
              <button key={t} onClick={() => setLeftTab(t)}
                className={`flex-1 py-2 text-[11px] font-semibold capitalize border-b-2 transition-colors ${leftTab === t ? "border-[#ff4444] text-white" : "border-transparent text-[#aaa] hover:text-white"}`}>
                {t === "slides" ? "📋 Slides" : t === "media" ? "🖼 Media" : "⚙ Settings"}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">

            {/* ── SLIDES TAB ── */}
            {leftTab === "slides" && (
              <>
                {/* AI Split */}
                <div className="bg-[#111] border border-[#1e1e1e] rounded-xl p-3 space-y-2">
                  <p className="text-[10px] text-[#999] font-bold uppercase tracking-wider">✨ AI Text Split</p>
                  <textarea
                    rows={4}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Paste your script, article, or long caption here…"
                    className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-lg px-2.5 py-2 text-xs text-[#ddd] placeholder-[#666] resize-none focus:outline-none focus:border-[#ff4444]"
                  />
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#999]">Slides:</span>
                    <input type="number" min={2} max={10} value={aiSlideCount}
                      onChange={(e) => setAiSlideCount(Math.max(2, Math.min(10, Number(e.target.value))))}
                      className="w-14 bg-[#0d0d0d] border border-[#2a2a2a] rounded px-2 py-1 text-xs text-white text-center focus:outline-none focus:border-[#ff4444]" />
                    <button onClick={handleAiSplit} disabled={aiSplitting || !rawText.trim()}
                      className="flex-1 py-1.5 bg-[#ff4444]/10 border border-[#ff4444]/40 hover:bg-[#ff4444]/20 disabled:opacity-40 rounded-lg text-xs text-[#ff4444] font-semibold transition-colors">
                      {aiSplitting ? "Splitting…" : "✨ AI Split"}
                    </button>
                  </div>
                  {aiError && <p className="text-[10px] text-[#ef5350]">{aiError}</p>}
                </div>

                {/* Slide list */}
                <div className="space-y-1.5">
                  {slides.map((slide, idx) => (
                    <div key={slide.id}
                      onClick={() => setActiveIdx(idx)}
                      className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${safeIdx === idx ? "border-[#ff4444] bg-[#ff4444]/5" : "border-[#1e1e1e] bg-[#111] hover:border-[#2e2e2e]"}`}>
                      <span className="text-[10px] text-[#999] mt-0.5 shrink-0 w-4">{idx + 1}</span>
                      <textarea
                        rows={2}
                        value={slide.text}
                        onChange={(e) => { e.stopPropagation(); updateSlide(slide.id, { text: e.target.value }); }}
                        onClick={(e) => { e.stopPropagation(); setActiveIdx(idx); }}
                        className="flex-1 bg-transparent text-xs text-[#ddd] resize-none focus:outline-none"
                      />
                      <div className="flex flex-col gap-1 shrink-0">
                        {idx > 0 && (
                          <button title="Move up" onClick={(e) => { e.stopPropagation(); moveSlide(idx, idx - 1); }}
                            className="text-[#777] hover:text-[#888] text-[10px]">▲</button>
                        )}
                        {idx < slides.length - 1 && (
                          <button title="Move down" onClick={(e) => { e.stopPropagation(); moveSlide(idx, idx + 1); }}
                            className="text-[#777] hover:text-[#888] text-[10px]">▼</button>
                        )}
                        <button title="Duplicate" onClick={(e) => { e.stopPropagation(); duplicateSlide(idx); }}
                          className="text-[#777] hover:text-[#aaa] text-[10px]">⧉</button>
                        {slides.length > 1 && (
                          <button title="Remove" onClick={(e) => { e.stopPropagation(); removeSlide(idx); }}
                            className="text-[#777] hover:text-[#ef5350] text-[10px]">✕</button>
                        )}
                      </div>
                    </div>
                  ))}
                  {slides.length < 10 && (
                    <button onClick={addSlide}
                      className="w-full py-2 border border-dashed border-[#2a2a2a] hover:border-[#444] rounded-lg text-xs text-[#999] hover:text-[#888] transition-colors">
                      + Add slide
                    </button>
                  )}
                </div>
              </>
            )}

            {/* ── MEDIA TAB ── */}
            {leftTab === "media" && (
              <>
                <input ref={mediaInputRef} type="file" multiple accept="image/*,video/*" className="hidden"
                  onChange={(e) => e.target.files && addMediaFiles(e.target.files)} />
                <button onClick={() => mediaInputRef.current?.click()}
                  className="w-full py-3 border border-dashed border-[#2a2a2a] hover:border-[#ff4444] rounded-xl text-xs text-[#999] hover:text-[#ff4444] transition-colors">
                  + Upload images / videos
                </button>

                {mediaPool.length === 0 && (
                  <p className="text-[11px] text-[#777] text-center py-4">No media yet. Upload images or videos to use as slide backgrounds.</p>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  {mediaPool.map((m) => {
                    const usedBy = slides.findIndex((s) => s.mediaId === m.id);
                    const src = m.type === "video" ? (m.thumbnail || "") : m.objectUrl;
                    return (
                      <div key={m.id} className="relative group aspect-square rounded-lg overflow-hidden bg-[#111] border border-[#1e1e1e] cursor-pointer"
                        onClick={() => activeSlide && updateSlide(activeSlide.id, { mediaId: m.id })}>
                        {src && <img src={src} alt="" className="w-full h-full object-cover" />}
                        {m.type === "video" && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className="text-lg">▶</span>
                          </div>
                        )}
                        {usedBy >= 0 && (
                          <div className="absolute top-1 left-1 w-4 h-4 bg-[#ff4444] rounded-full flex items-center justify-center text-[8px] text-white font-bold">
                            {usedBy + 1}
                          </div>
                        )}
                        <button
                          onClick={(e) => { e.stopPropagation(); removeMedia(m.id); }}
                          className="absolute top-1 right-1 w-4 h-4 bg-black/70 rounded-full text-[8px] text-white opacity-0 group-hover:opacity-100 transition-opacity">
                          ✕
                        </button>
                        <div className="absolute inset-0 ring-2 ring-[#ff4444] ring-inset opacity-0 group-hover:opacity-100 transition-opacity rounded-lg" />
                      </div>
                    );
                  })}
                </div>
                {mediaPool.length > 0 && (
                  <p className="text-[9px] text-[#777] text-center">Click a media item to assign it to the active slide</p>
                )}
              </>
            )}

            {/* ── SETTINGS TAB ── */}
            {leftTab === "settings" && (
              <div className="space-y-4">
                {/* Aspect ratio */}
                <div>
                  <p className="text-[10px] text-[#999] font-bold uppercase tracking-wider mb-2">Format</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["1:1", "4:5", "9:16"] as CarouselAspectRatio[]).map((ar) => (
                      <button key={ar} onClick={() => setAspectRatio(ar)}
                        className={`py-2 rounded-lg border text-xs font-semibold transition-colors ${aspectRatio === ar ? "bg-[#ff4444]/10 border-[#ff4444] text-white" : "bg-[#111] border-[#1e1e1e] text-[#aaa] hover:border-[#2e2e2e]"}`}>
                        {ar === "1:1" ? "⬜ 1:1" : ar === "4:5" ? "📱 4:5" : "📱 9:16"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Font */}
                <div>
                  <p className="text-[10px] text-[#999] font-bold uppercase tracking-wider mb-2">Font</p>
                  <select value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}
                    className="w-full bg-[#111] border border-[#1e1e1e] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff4444]">
                    <option value="Arial, sans-serif">Arial</option>
                    <option value="Georgia, serif">Georgia</option>
                    <option value="Impact, Arial Narrow, sans-serif">Impact</option>
                    <option value="'Helvetica Neue', Helvetica, Arial, sans-serif">Helvetica Neue</option>
                    <option value="'Trebuchet MS', sans-serif">Trebuchet MS</option>
                    <option value="'Times New Roman', serif">Times New Roman</option>
                  </select>
                </div>

                {/* Watermark */}
                <div>
                  <p className="text-[10px] text-[#999] font-bold uppercase tracking-wider mb-2">Watermark</p>
                  <input value={watermark} onChange={(e) => setWatermark(e.target.value)}
                    placeholder="@yourhandle"
                    className="w-full bg-[#111] border border-[#1e1e1e] rounded-lg px-3 py-2 text-xs text-white placeholder-[#666] focus:outline-none focus:border-[#ff4444] mb-2" />
                  {watermark && (
                    <div className="grid grid-cols-2 gap-1">
                      {(["top-left", "top-right", "bottom-left", "bottom-right"] as const).map((pos) => (
                        <button key={pos} onClick={() => setWatermarkPos(pos)}
                          className={`py-1.5 rounded border text-[10px] transition-colors ${watermarkPos === pos ? "border-[#ff4444] text-white bg-[#ff4444]/10" : "border-[#1e1e1e] text-[#999] hover:border-[#2e2e2e]"}`}>
                          {pos.replace("-", " ")}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Overlays & indicators */}
                <div>
                  <p className="text-[10px] text-[#999] font-bold uppercase tracking-wider mb-2">Indicators</p>
                  <div className="space-y-2">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" checked={showProgressDots} onChange={(e) => setShowProgressDots(e.target.checked)}
                        className="accent-[#ff4444]" />
                      <span className="text-xs text-[#aaa]">Progress dots</span>
                    </label>
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" checked={showSwipeCue} onChange={(e) => setShowSwipeCue(e.target.checked)}
                        className="accent-[#ff4444]" />
                      <span className="text-xs text-[#aaa]">Swipe cue on slide 1</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>

        {/* CENTER — slide editor canvas */}
        <div className="flex-1 flex flex-col overflow-hidden bg-[#0a0a0a]">
          {/* Slide navigator */}
          <div className="flex items-center justify-between px-4 py-2 border-b border-[#1a1a1a] shrink-0">
            <button onClick={() => setActiveIdx((i) => Math.max(0, i - 1))} disabled={safeIdx === 0}
              className="px-2 py-1 text-xs text-[#aaa] disabled:opacity-30 hover:text-white">◄</button>
            <span className="text-xs text-[#aaa]">Slide {safeIdx + 1} of {slides.length}</span>
            <button onClick={() => setActiveIdx((i) => Math.min(slides.length - 1, i + 1))} disabled={safeIdx === slides.length - 1}
              className="px-2 py-1 text-xs text-[#aaa] disabled:opacity-30 hover:text-white">►</button>
          </div>

          {/* Canvas */}
          <div className="flex-1 overflow-hidden flex items-center justify-center p-4">
            {activeSlide && (
              <SlideCanvas
                slide={activeSlide}
                media={activeMedia}
                aspectRatio={aspectRatio}
                fontFamily={fontFamily}
                watermark={watermark}
                watermarkPos={watermarkPos}
                slideIndex={safeIdx}
                totalSlides={slides.length}
                showProgressDots={showProgressDots}
                showSwipeCue={showSwipeCue}
              />
            )}
          </div>

          {/* Per-slide controls */}
          {activeSlide && (
            <div className="border-t border-[#1a1a1a] p-3 shrink-0 space-y-3 overflow-y-auto max-h-72">

              {/* Role presets */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#aaa] w-10 shrink-0">Role</span>
                <div className="flex gap-1">
                  {(["cover", "content", "cta"] as const).map((r) => (
                    <button key={r} onClick={() => updateSlide(activeSlide.id, applyRole(activeSlide, r))}
                      className="px-2.5 py-1 rounded border border-[#1e1e1e] text-[10px] text-[#999] hover:border-[#ff4444] hover:text-white transition-colors capitalize">
                      {r === "cta" ? "CTA" : r.charAt(0).toUpperCase() + r.slice(1)}
                    </button>
                  ))}
                </div>
                <button onClick={applyThemeToAll} title="Apply current slide's style to all slides"
                  className="ml-auto px-2.5 py-1 rounded border border-[#2a2a2a] text-[10px] text-[#aaa] hover:border-[#ff4444] hover:text-[#ff4444] transition-colors">
                  Apply theme to all
                </button>
              </div>

              {/* Text zone */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#aaa] w-10 shrink-0">Zone</span>
                <div className="flex gap-1">
                  {(["top", "center", "bottom"] as TextZone[]).map((z) => (
                    <button key={z} onClick={() => updateSlide(activeSlide.id, { textZone: z })}
                      className={`px-3 py-1.5 rounded border text-[10px] font-semibold transition-colors ${activeSlide.textZone === z ? "border-[#ff4444] bg-[#ff4444]/10 text-white" : "border-[#1e1e1e] text-[#999] hover:border-[#2e2e2e]"}`}>
                      {z.charAt(0).toUpperCase() + z.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Overlay type */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#aaa] w-10 shrink-0">Overlay</span>
                <div className="flex gap-1 flex-wrap">
                  {(["flat", "grad-bottom", "grad-top", "vignette"] as OverlayType[]).map((ot) => (
                    <button key={ot} onClick={() => updateSlide(activeSlide.id, { overlayType: ot })}
                      className={`px-2 py-1 rounded border text-[9px] transition-colors ${(activeSlide.overlayType ?? "flat") === ot ? "border-[#ff4444] bg-[#ff4444]/10 text-white" : "border-[#1e1e1e] text-[#999] hover:border-[#2e2e2e]"}`}>
                      {ot === "flat" ? "Flat" : ot === "grad-bottom" ? "↑ Grad" : ot === "grad-top" ? "↓ Grad" : "Vignette"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row: text size + overlay opacity + fit mode */}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-[#bbb] uppercase tracking-wider">Text size</span>
                  <div className="flex items-center gap-1.5">
                    <input type="range" min={28} max={160} value={activeSlide.textSize}
                      onChange={(e) => updateSlide(activeSlide.id, { textSize: Number(e.target.value) })}
                      className="flex-1 h-1 accent-[#ff4444]" />
                    <span className="text-[10px] text-[#aaa] w-6 text-right">{activeSlide.textSize}</span>
                  </div>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-[#bbb] uppercase tracking-wider">Overlay %</span>
                  <div className="flex items-center gap-1.5">
                    <input type="range" min={0} max={85} value={Math.round(activeSlide.overlayOpacity * 100)}
                      onChange={(e) => updateSlide(activeSlide.id, { overlayOpacity: Number(e.target.value) / 100 })}
                      className="flex-1 h-1 accent-[#ff4444]" />
                    <span className="text-[10px] text-[#aaa] w-6 text-right">{Math.round(activeSlide.overlayOpacity * 100)}</span>
                  </div>
                </label>
              </div>

              {/* Colors row */}
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#bbb] uppercase tracking-wider">Title</span>
                  <input type="color" value={activeSlide.textColor}
                    onChange={(e) => updateSlide(activeSlide.id, { textColor: e.target.value })}
                    className="w-7 h-6 rounded border border-[#2a2a2a] bg-transparent cursor-pointer" />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#bbb] uppercase tracking-wider">Sub</span>
                  <input type="color" value={activeSlide.subtitleColor || "#dddddd"}
                    onChange={(e) => updateSlide(activeSlide.id, { subtitleColor: e.target.value })}
                    className="w-7 h-6 rounded border border-[#2a2a2a] bg-transparent cursor-pointer" />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#bbb] uppercase tracking-wider">BG</span>
                  <input type="color" value={activeSlide.bgColor}
                    onChange={(e) => updateSlide(activeSlide.id, { bgColor: e.target.value })}
                    className="w-7 h-6 rounded border border-[#2a2a2a] bg-transparent cursor-pointer" />
                </label>
                {/* Fit mode toggle */}
                <div className="flex items-center gap-1 ml-auto">
                  <span className="text-[10px] text-[#bbb] uppercase tracking-wider">Fit</span>
                  {(["contain", "cover"] as FitMode[]).map((fm) => (
                    <button key={fm} onClick={() => updateSlide(activeSlide.id, { fitMode: fm })}
                      className={`px-2 py-1 rounded border text-[9px] transition-colors ${(activeSlide.fitMode ?? "contain") === fm ? "border-[#ff4444] bg-[#ff4444]/10 text-white" : "border-[#1e1e1e] text-[#999] hover:border-[#2e2e2e]"}`}>
                      {fm.charAt(0).toUpperCase() + fm.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              {/* BG gradient (shown when no media) */}
              {!activeMedia && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[#bbb] uppercase tracking-wider">BG grad</span>
                  <label className="flex items-center gap-1">
                    <input type="checkbox"
                      checked={!!activeSlide.bgGradient}
                      onChange={(e) => updateSlide(activeSlide.id, {
                        bgGradient: e.target.checked
                          ? { color1: activeSlide.bgColor, color2: "#000000" }
                          : undefined,
                      })}
                      className="accent-[#ff4444]" />
                    <span className="text-[9px] text-[#aaa]">On</span>
                  </label>
                  {activeSlide.bgGradient && (
                    <>
                      <input type="color" value={activeSlide.bgGradient.color1}
                        onChange={(e) => updateSlide(activeSlide.id, { bgGradient: { ...activeSlide.bgGradient!, color1: e.target.value } })}
                        className="w-7 h-6 rounded border border-[#2a2a2a] bg-transparent cursor-pointer" />
                      <span className="text-[10px] text-[#777]">→</span>
                      <input type="color" value={activeSlide.bgGradient.color2}
                        onChange={(e) => updateSlide(activeSlide.id, { bgGradient: { ...activeSlide.bgGradient!, color2: e.target.value } })}
                        className="w-7 h-6 rounded border border-[#2a2a2a] bg-transparent cursor-pointer" />
                    </>
                  )}
                </div>
              )}

              {/* Subtitle textarea */}
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[#bbb] uppercase tracking-wider flex-1">Subtitle</span>
                  <div className="flex items-center gap-1">
                    <input type="range" min={16} max={80} value={activeSlide.subtitleSize || 36}
                      onChange={(e) => updateSlide(activeSlide.id, { subtitleSize: Number(e.target.value) })}
                      className="w-20 h-1 accent-[#ff4444]" />
                    <span className="text-[9px] text-[#aaa] w-5">{activeSlide.subtitleSize || 36}</span>
                  </div>
                </div>
                <textarea rows={2} value={activeSlide.subtitle || ""}
                  onChange={(e) => updateSlide(activeSlide.id, { subtitle: e.target.value })}
                  placeholder="Optional subtitle / description…"
                  className="w-full bg-[#0d0d0d] border border-[#1e1e1e] rounded-lg px-2.5 py-1.5 text-xs text-[#ddd] placeholder-[#666] resize-none focus:outline-none focus:border-[#ff4444]"
                />
              </div>

              {/* Media */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#aaa]">Media:</span>
                {activeMedia ? (
                  <>
                    <span className="text-[10px] text-[#aaa] flex-1 truncate">{activeMedia.file.name}</span>
                    <button onClick={() => updateSlide(activeSlide.id, { mediaId: null })}
                      className="text-[10px] text-[#999] hover:text-[#ef5350]">Remove</button>
                  </>
                ) : (
                  <span className="text-[10px] text-[#777] flex-1">None — using background</span>
                )}
                <button onClick={() => setLeftTab("media")}
                  className="text-[10px] text-[#aaa] hover:text-[#ff4444]">Change ↗</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Action bar ── */}
      <div className="flex items-center gap-3 px-4 py-3 border-t border-[#1a1a1a] shrink-0">
        <span className="text-[10px] text-[#777] flex-1">{slides.length} slide{slides.length !== 1 ? "s" : ""} · {ASPECT_DIMS[aspectRatio].w}×{ASPECT_DIMS[aspectRatio].h}</span>

        {exportStatus === "done" && (
          <span className="text-xs text-[#4caf50]">✓ Done</span>
        )}
        {exportStatus === "error" && (
          <span className="text-xs text-[#ef5350]">{exportError}</span>
        )}
        {busy && (
          <span className="text-xs text-[#aaa]">
            {exportStatus === "rendering" && `Rendering… ${exportProgress}%`}
            {exportStatus === "uploading" && `Uploading… ${exportProgress}%`}
            {exportStatus === "publishing" && "Publishing…"}
          </span>
        )}

        <button onClick={() => setPreviewOpen(true)} disabled={busy}
          className="px-4 py-2 bg-[#111] border border-[#2a2a2a] hover:border-[#ff4444] disabled:opacity-40 rounded-lg text-xs text-white font-semibold transition-colors">
          Preview all
        </button>
        <button onClick={handleExportZip} disabled={busy || slides.length === 0}
          className="px-4 py-2 bg-[#111] border border-[#2a2a2a] hover:border-[#ff4444] disabled:opacity-40 rounded-lg text-xs text-white font-semibold transition-colors">
          Export ZIP
        </button>
        <button onClick={() => setShowPublish(true)} disabled={busy || slides.length < 2}
          className="px-4 py-2 bg-[#ff4444] hover:bg-[#ee3333] disabled:opacity-40 rounded-lg text-xs text-white font-bold transition-colors">
          Post to Instagram
        </button>
      </div>

      {/* ── Preview modal ── */}
      {previewOpen && (
        <PreviewModal slides={slides} mediaPool={mediaPool} config={config} onClose={() => setPreviewOpen(false)} />
      )}

      {/* ── Publish modal ── */}
      {showPublish && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111] border border-[#2a2a2a] rounded-2xl p-6 w-full max-w-md space-y-4">
            <h3 className="text-white font-bold">Post carousel to Instagram</h3>
            <p className="text-xs text-[#aaa]">{slides.length} slides · {aspectRatio}</p>
            <textarea rows={4} value={caption} onChange={(e) => setCaption(e.target.value)}
              placeholder="Write a caption (optional, max 2200 chars)…"
              maxLength={2200}
              className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-xl px-3 py-2.5 text-sm text-[#ddd] placeholder-[#666] resize-none focus:outline-none focus:border-[#ff4444]" />
            <div className="flex gap-3">
              <button onClick={() => setShowPublish(false)} disabled={busy}
                className="flex-1 py-2.5 border border-[#2a2a2a] rounded-xl text-sm text-[#888] hover:text-white transition-colors disabled:opacity-40">
                Cancel
              </button>
              <button onClick={handleInstagramPublish} disabled={busy}
                className="flex-1 py-2.5 bg-[#ff4444] hover:bg-[#ee3333] rounded-xl text-sm text-white font-bold transition-colors disabled:opacity-40">
                {busy ? "Publishing…" : "Publish Now"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Preview Modal ─────────────────────────────────────────────────────────────

function PreviewModal({
  slides, mediaPool, config, onClose,
}: {
  slides: CarouselSlide[];
  mediaPool: CarouselMedia[];
  config: CarouselConfig;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const slide = slides[idx];
  const media = slide?.mediaId ? mediaPool.find((m) => m.id === slide.mediaId) ?? null : null;

  // Peek: show partial next slide on the right
  const nextSlide = idx < slides.length - 1 ? slides[idx + 1] : null;
  const nextMedia = nextSlide?.mediaId ? mediaPool.find((m) => m.id === nextSlide.mediaId) ?? null : null;

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="flex flex-col items-center gap-4 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        {/* Slide + peek wrapper */}
        <div className="relative w-full overflow-hidden rounded-xl">
          {/* Current slide */}
          <SlideCanvas
            slide={slide}
            media={media}
            aspectRatio={config.aspectRatio}
            fontFamily={config.fontFamily}
            watermark={config.watermark}
            watermarkPos={config.watermarkPos}
            slideIndex={idx}
            totalSlides={slides.length}
            showProgressDots={config.showProgressDots}
            showSwipeCue={config.showSwipeCue}
          />
          {/* Peek indicator — 10% of next slide peeking in from right */}
          {nextSlide && (
            <div className="absolute top-0 right-0 h-full w-[9%] overflow-hidden opacity-60 pointer-events-none">
              <div className="absolute top-0 left-0 h-full" style={{ width: "calc(100% / 0.09)" }}>
                <SlideCanvas
                  slide={nextSlide}
                  media={nextMedia}
                  aspectRatio={config.aspectRatio}
                  fontFamily={config.fontFamily}
                  watermark=""
                  watermarkPos={config.watermarkPos}
                  slideIndex={idx + 1}
                  totalSlides={slides.length}
                  showProgressDots={false}
                  showSwipeCue={false}
                />
              </div>
            </div>
          )}
        </div>

        {/* Navigation */}
        <div className="flex items-center gap-4">
          <button onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 disabled:opacity-30 rounded-lg text-sm text-white">◄</button>
          <span className="text-xs text-[#888]">{idx + 1} / {slides.length}</span>
          <button onClick={() => setIdx((i) => Math.min(slides.length - 1, i + 1))} disabled={idx === slides.length - 1}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 disabled:opacity-30 rounded-lg text-sm text-white">►</button>
        </div>
        <button onClick={onClose} className="text-xs text-[#999] hover:text-[#888]">Close</button>
      </div>
    </div>
  );
}
