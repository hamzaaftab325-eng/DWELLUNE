"use client";

import { useState } from "react";
import { Button } from "@/components/ui/ui";
import { AddToCart } from "@/components/commerce/cart-add";
import type { CatalogProduct } from "@/lib/catalog";
import { formatPkr } from "@/lib/price";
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
  const price = formatPkr(selectedVariant.priceMinor);

  return (
    <div className={styles.options}>
      <div className={styles.priceRow}><p className={styles.price}>{price}</p>{selectedVariant.compareAtMinor!==undefined&&<p className={styles.comparePrice}><span className="sr-only">Reference price </span><del>{formatPkr(selectedVariant.compareAtMinor)}</del></p>}</div>

      {variants.length > 1 && (
        <fieldset className={styles.variants}>
          <legend>Options</legend>
          <div className={styles.variantChoices}>
            {variants.map((variant) => (
              <label key={variant.sku} className={styles.variant}>
                <input
                  type="radio"
                  name="product-variant"
                  value={variant.sku}
                  checked={variant.sku === selectedVariant.sku}
                  onChange={() => setSelectedSku(variant.sku)}
                />
                <span>
                  {variant.name}
                  {!variant.inStock && <span className={styles.variantUnavailable}> (sold out)</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {variants.length === 1 && <p className={styles.singleVariant}>{selectedVariant.name}</p>}

      <p className={styles.stock} role="status" aria-atomic="true">
        <span className="sr-only">{price}</span>
        <strong data-in-stock={selectedVariant.inStock}>
          {selectedVariant.inStock ? "In stock" : "Sold out"}
        </strong>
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
          // The same-origin catalog media route streams vetted image bytes without Next's optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={active.url}
            src={active.url}
            alt={active.altText}
            width={900}
            height={900}
            fetchPriority={selectedIndex === 0 ? "high" : undefined}
            onError={() => markUnavailable(active.url)}
          />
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
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.url}
                    alt=""
                    width={72}
                    height={72}
                    loading="lazy"
                    decoding="async"
                    onError={() => setThumbnailUnavailable(current => current.includes(item.url) ? current : [...current, item.url])}
                  />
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
