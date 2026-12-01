"use client";

import { useState } from "react";

export function ProductCardImage({ src, alt }: { src: string; alt: string }) {
  const [unavailable, setUnavailable] = useState(false);

  return (
    <div className="product-card-image">
      {unavailable ? (
        <span>Product image unavailable</span>
      ) : (
        // The catalog route serves validated, same-origin image bytes.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          width={640}
          height={640}
          loading="lazy"
          decoding="async"
          onError={() => setUnavailable(true)}
        />
      )}
    </div>
  );
}
