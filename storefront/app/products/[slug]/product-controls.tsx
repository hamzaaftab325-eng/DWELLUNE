"use client";

import { useState } from "react";
import { Button } from "@/components/ui/ui";
import { AddToCart } from "@/components/commerce/cart-add";
import type { CatalogProduct } from "@/lib/catalog";
import { Money, Price, Stock } from "@/components/commerce/presentation";
import { VariantSelector } from "@/components/commerce/controls";
import { CommerceImage } from "@/components/commerce/media";
import styles from "./product.module.css";

type ProductVariant = CatalogProduct["variants"][number];
type ProductMedia = CatalogProduct["media"];

export function ProductOptions({ variants, orderingEnabled }: { variants: ProductVariant[]; orderingEnabled: boolean }) {
  const [selectedSku, setSelectedSku] = useState(() => {
    const inStock = variants.filter((variant) => variant.inStock);
    const options = inStock.length > 0 ? inStock : variants;
    return options.reduce((lowest, variant) => variant.priceMinor < lowest.priceMinor ? variant : lowest).sku;
  });
  const selectedVariant = variants.find((variant) => variant.sku === selectedSku) ?? variants[0];

  return (
    <div className={styles.options}>
      <Price className={styles.priceRow} currentClassName={styles.price} previousClassName={styles.comparePrice} minor={selectedVariant.priceMinor} previous={selectedVariant.compareAtMinor}/>
      {variants.length > 1 && <VariantSelector variants={variants} value={selectedVariant.sku} onChange={setSelectedSku} classes={{fieldset:styles.variants,choices:styles.variantChoices,option:styles.variant,unavailable:styles.variantUnavailable}}/>}

      {variants.length === 1 && <p className={styles.singleVariant}>{selectedVariant.name}</p>}

      <p className={styles.stock} role="status" aria-atomic="true">
        <span className="sr-only"><Money minor={selectedVariant.priceMinor}/></span>
        <Stock available={selectedVariant.inStock}/>
        <span>SKU {selectedVariant.sku}</span>
      </p>
      {orderingEnabled && <AddToCart key={selectedVariant.sku} sku={selectedVariant.sku} disabled={!selectedVariant.inStock} />}
    </div>
  );
}

export function ProductGallery({ name, media }: { name: string; media: ProductMedia }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [thumbnailUnavailable, setThumbnailUnavailable] = useState<string[]>([]);
  const active = media[selectedIndex] ?? media[0];
  const imageAvailable = active && !unavailable.includes(active.url);

  function markUnavailable(url: string) {
    setUnavailable((current) => current.includes(url) ? current : [...current, url]);
  }

  return (
    <section className={styles.galleryContent} aria-label={`Images of ${name}`}>
      <div className={styles.mainImage}>
        {imageAvailable ? (
          <CommerceImage key={active.url} className="commerce-media-fill" src={active.url} alt={active.altText} width={900} height={900} fetchPriority={selectedIndex === 0 ? "high" : undefined} animateSelection={selectedIndex !== 0} onError={()=>markUnavailable(active.url)}/>
        ) : (
          <div className={styles.mediaFallback}><p>Product image unavailable</p>{active && <Button variant="secondary" onClick={() => { setUnavailable(current => current.filter(url => url !== active.url)); setThumbnailUnavailable(current => current.filter(url => url !== active.url)); }}>Retry image</Button>}</div>
        )}
      </div>

      {media.length > 1 && (
        <ul className={styles.thumbnails} aria-label="Choose a product photo">
          {media.map((item, index) => (
            <li key={item.url}>
              <button
                className={styles.thumbnail}
                type="button"
                aria-label={`Show photo ${index + 1}: ${item.altText}`}
                aria-pressed={index === selectedIndex}
                onClick={() => setSelectedIndex(index)}
              >
                {thumbnailUnavailable.includes(item.url) ? (
                  <span>{index + 1}</span>
                ) : (
                  <CommerceImage className="commerce-media-fill" src={item.url} alt="" width={72} height={72} fit="cover" loading="lazy" fallback={String(index+1)} onError={()=>setThumbnailUnavailable(current => current.includes(item.url) ? current : [...current,item.url])}/>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="sr-only" role="status" aria-atomic="true">
        {active && (imageAvailable ? `Photo ${selectedIndex + 1} of ${media.length}` : "Product image unavailable")}
      </p>

      {imageAvailable && (
        <a className={styles.fullImage} href={active.url} target="_blank" rel="noopener noreferrer">
          View full-size image (new tab)
        </a>
      )}
    </section>
  );
}
