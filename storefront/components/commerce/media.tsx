"use client";

import { useState, type ComponentProps } from "react";
import "./media.css";

type Props = Pick<ComponentProps<"img">, "src" | "alt" | "width" | "height" | "loading" | "fetchPriority"> & { className?: string; fit?: "contain" | "cover"; fallback?: string; animateSelection?: boolean; onError?: () => void };

/** The caller supplies the established frame dimensions; reserve them throughout loading and failure. */
export function CommerceImage({ src, alt, width, height, loading, fetchPriority, className = "", fit = "contain", fallback = "Product image unavailable", animateSelection = false, onError }: Props) {
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  return <span className={`commerce-media ${className}`} data-state={state} data-fit={fit} data-motion={animateSelection ? "selection" : undefined}>
    {state === "error" ? <span className="commerce-media-fallback">{fallback}</span> : <>
      <span className="commerce-media-placeholder" aria-hidden="true"/>
      {/* Catalog and editorial media are validated same-origin bytes. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={width} height={height} loading={loading} fetchPriority={fetchPriority} decoding="async" ref={image=>{if(image?.complete && image.currentSrc) { if(image.naturalWidth>0) setState("loaded"); else {setState("error");onError?.();} }}} onLoad={()=>setState("loaded")} onError={()=>{setState("error");onError?.();}}/>
    </>}
  </span>;
}
