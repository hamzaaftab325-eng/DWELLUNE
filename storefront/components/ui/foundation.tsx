"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Button, Field } from "./ui";
import { Dialog } from "./overlay";
import { formatPkr } from "@/lib/price";
import "./foundation.css";

export function Surface({ children, className = "", ...props }: ComponentProps<"div">) {
  return <div {...props} className={`ds-surface ${className}`}>{children}</div>;
}

export function Layout({ width = "standard", className = "", ...props }: ComponentProps<"div"> & { width?: "narrow" | "standard" | "wide" | "bleed" }) {
  return <div {...props} className={`ds-layout ${className}`} data-width={width} />;
}

export function Grid({ className = "", ...props }: ComponentProps<"div">) {
  return <div {...props} className={`ds-grid ${className}`} />;
}

export function SearchField({ label, id, ...props }: ComponentProps<"input"> & { label: string; id: string }) {
  return <Field id={id} label={label}><input {...props} id={id} className="dw-control ds-control" type="search" /></Field>;
}

export function TextArea({ label, id, error, hint, ...props }: ComponentProps<"textarea"> & { label: string; id: string; error?: string; hint?: string }) {
  const description = [error && id + "-error", hint && id + "-hint"].filter(Boolean).join(" ") || undefined;
  return <Field id={id} label={label} error={error} hint={hint} required={props.required}>
    <textarea {...props} id={id} className="dw-control ds-control" aria-invalid={error ? true : undefined} aria-describedby={description} />
  </Field>;
}

export function Choice({ children, ...props }: ComponentProps<"input"> & { children: ReactNode; type: "checkbox" | "radio" }) {
  return <label className="ds-choice"><input {...props} /><span>{children}</span></label>;
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <button type="button" className="ds-switch" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}><span className="ds-switch-track" aria-hidden="true"><span /></span>{label}</button>;
}

export function Price({ minor, previous }: { minor: number; previous?: number }) {
  return <span className="ds-price"><strong>{formatPkr(minor)}</strong>{previous !== undefined && previous > minor && <del><span className="ds-sr-only">Previous price </span>{formatPkr(previous)}</del>}</span>;
}

export function Stock({ available }: { available: boolean }) {
  return <span className="ds-stock" data-available={available}><span aria-hidden="true" />{available ? "In stock" : "Sold out"}</span>;
}

export function Quantity({ value, max, onChange }: { value: number; max: number; onChange: (value: number) => void }) {
  return <div className="ds-quantity" role="group" aria-label="Quantity"><Button variant="secondary" aria-label="Decrease quantity" disabled={value <= 1} onClick={() => onChange(value - 1)}>−</Button><output aria-live="polite">{value}</output><Button variant="secondary" aria-label="Increase quantity" disabled={value >= max} onClick={() => onChange(value + 1)}>+</Button></div>;
}

export type GalleryMedia = { src: string; alt: string; width: number; height: number };

function GalleryImage({ media, onError }: { media: GalleryMedia; onError: () => void }) {
  // The image dimensions reserve space; the containing frame owns layout sizing.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={media.src} alt={media.alt} width={media.width} height={media.height} onError={onError} />;
}

export function ProductGallery({ images, label = "Product gallery" }: { images: readonly GalleryMedia[]; label?: string }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const id = useId();
  const selected = images[Math.min(index, Math.max(0, images.length - 1))];
  const error = (src: string) => setFailed(previous => new Set([...previous, src]));
  const usable = selected && !failed.has(selected.src);
  return <section className="ds-gallery" aria-label={label}>
    <div className="ds-gallery-frame" id={id}>
      {usable ? <GalleryImage media={selected} onError={() => error(selected.src)} /> : <p role="status">Image unavailable</p>}
    </div>
    {images.length > 1 && <div className="ds-thumbnails" role="group" aria-label="Choose product image">
      {images.map((media, i) => <button key={media.src} type="button" aria-label={`View image ${i + 1}: ${media.alt}`} aria-pressed={selected === media} aria-controls={id} onClick={() => setIndex(i)}>
        {failed.has(media.src) ? <span>Unavailable</span> : <GalleryImage media={{ ...media, alt: "" }} onError={() => error(media.src)} />}
      </button>)}
    </div>}
    <p className="ds-caption" aria-live="polite">{selected ? `Image ${Math.min(index + 1, images.length)} of ${images.length}` : "No images"}</p>
    {usable && <Dialog title="Full-size image" triggerLabel="View larger image" triggerVariant="quiet"><div className="ds-gallery-frame"><GalleryImage media={selected} onError={() => error(selected.src)} /></div></Dialog>}
  </section>;
}

export function OrderSummary({ subtotal, delivery, discount = 0 }: { subtotal: number; delivery: number; discount?: number }) {
  return <dl className="ds-summary"><div><dt>Subtotal</dt><dd>{formatPkr(subtotal)}</dd></div><div><dt>Delivery</dt><dd>{formatPkr(delivery)}</dd></div>{discount > 0 && <div><dt>Discount</dt><dd>−{formatPkr(discount)}</dd></div>}<div className="ds-summary-total"><dt>Total</dt><dd>{formatPkr(subtotal + delivery - discount)}</dd></div></dl>;
}

export function Action({ size = "standard", destructive = false, className = "", ...props }: ComponentProps<typeof Button> & { size?: "compact" | "standard" | "large"; destructive?: boolean }) {
  return <Button {...props} data-size={size} data-destructive={destructive || undefined} className={`ds-action ${className}`} />;
}

export function ProductTile({ media, title, minor, previous, available, label, onSelect }: { media: GalleryMedia; title: string; minor: number; previous?: number; available: boolean; label?: string; onSelect: () => void }) {
  const [failedSource, setFailedSource] = useState("");
  const failed = failedSource === media.src;
  return <article className="ds-product-tile">
    <div className="ds-product-media">{failed ? <p>Image unavailable</p> : <GalleryImage media={media} onError={()=>setFailedSource(media.src)}/>}</div>
    <div className="ds-product-copy">{label&&<span className="ds-caption">{label}</span>}<h3>{title}</h3><Price minor={minor} previous={previous}/><Stock available={available}/><Action variant="secondary" onClick={onSelect}>View {title}</Action></div>
  </article>;
}

export function Progress({ label, value, max }: { label: string; value: number; max: number }) {
  const id=useId();
  return <div className="ds-progress"><label htmlFor={id}>{label}</label><progress id={id} value={value} max={max}/><span className="ds-caption">{value} of {max}</span></div>;
}

export function Pagination({ page, count, onChange }: { page: number; count: number; onChange: (page: number)=>void }) {
  return <nav className="ds-pagination" aria-label="Sample pagination"><Action variant="secondary" disabled={page<=1} onClick={()=>onChange(page-1)}>Previous</Action><span role="status">Page {page} of {count}</span><Action variant="secondary" disabled={page>=count} onClick={()=>onChange(page+1)}>Next</Action></nav>;
}
