import { useMemo } from "react";
import CoverDesigner from "@/components/CoverDesigner";
import { useStore } from "@/lib/store";

export default function CoverTool({ userId }: { userId: string }) {
  const videoUrl = useStore(s => s.sourceObjectURL);
  const clip = useStore(s => s.clip);
  const aspectRatio = useStore(s => s.aspectRatio);
  const fillMode = useStore(s => s.fillMode);
  const cropZoom = useStore(s => s.cropZoom);
  const design = useStore(s => s.coverDesign);
  const setDesign = useStore(s => s.setCoverDesign);
  const framing = useMemo(() => ({ aspectRatio, fillMode, cropZoom }), [aspectRatio, fillMode, cropZoom]);

  if (!videoUrl) return <p className="text-xs text-[#aaa]">Load a video to design its cover.</p>;
  return <div className="space-y-2">
    <p className="text-[10px] text-[#999] font-bold uppercase tracking-wider">Instagram cover</p>
    <CoverDesigner videoUrl={videoUrl} start={clip.inPoint} length={clip.outPoint - clip.inPoint} framing={framing} design={design} onDesign={setDesign} userId={userId}/>
    <p className="text-[10px] text-[#aaa]">Saved with the clip when you click Save to Scheduling Workspace. Text boxes you added to the video also appear on the cover.</p>
  </div>;
}
