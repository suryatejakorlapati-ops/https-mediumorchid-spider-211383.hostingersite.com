import { useEffect, useState } from "react";
import { apiAsset } from "../lib/api";

export default function ProductImageRotator({ images = [], image, alt = "Product", className = "" }) {
  const sources = images.length ? images : image ? [image] : [];
  const sourceCount = sources.length;
  const signature = sources.map(source => `${source.length}:${source.slice(0, 48)}:${source.slice(-48)}`).join("|");
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    if (sourceCount < 2) return undefined;
    const timer = window.setInterval(() => setIndex(current => (current + 1) % sourceCount), 5000);
    return () => window.clearInterval(timer);
  }, [signature, sourceCount]);
  if (!sources.length) return null;
  return <div className="relative h-full w-full">
    <img key={sources[index]} src={apiAsset(sources[index])} alt={alt} loading="lazy" decoding="async" className={className}/>
    {sources.length > 1 && <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1.5" aria-label={`Photo ${index + 1} of ${sources.length}`}>
      {sources.map((_, dotIndex) => <button key={dotIndex} type="button" aria-label={`Show photo ${dotIndex + 1}`} aria-current={index === dotIndex ? "true" : undefined} onClick={() => setIndex(dotIndex)} className={`size-2 rounded-full border border-white shadow transition ${index === dotIndex ? "bg-white" : "bg-white/50 hover:bg-white/80"}`} />)}
    </div>}
  </div>;
}
