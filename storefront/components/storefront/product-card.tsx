import Link from "next/link";
import type { CatalogProductSummary } from "@/lib/catalog";
import { formatPkr } from "@/lib/price";
import { ProductCardImage } from "./product-card-image";
import "./product-card.css";

export function ProductCard({ product }: { product: CatalogProductSummary }) {
  return (
    <article className="product-card">
      <Link href={`/products/${product.slug}`} className="product-card-link" prefetch={false}>
        <ProductCardImage key={product.media.url} src={product.media.url} alt={product.media.altText} />
        <h3 className="product-card-title">{product.name}</h3>
        <p className="product-card-price">{product.hasPriceRange && "From "}{formatPkr(product.priceMinor)}</p>
        <p className="product-card-availability">{product.inStock ? "In stock" : "Sold out"}</p>
      </Link>
    </article>
  );
}
