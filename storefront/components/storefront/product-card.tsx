import Link from "next/link";
import type { CatalogProductSummary } from "@/lib/catalog";
import { Price, Stock } from "@/components/commerce/presentation";
import { ProductCardImage } from "./product-card-image";
import "./product-card.css";

export function ProductCard({ product }: { product: CatalogProductSummary }) {
  return (
    <article className="product-card">
      <Link href={`/products/${product.slug}`} className="product-card-link" prefetch={false}>
        <ProductCardImage key={product.media.url} src={product.media.url} alt={product.media.altText} />
        <h3 className="product-card-title">{product.name}</h3>
        <Price className="product-card-price" minor={product.priceMinor} from={product.hasPriceRange}/>
        <Stock className="product-card-availability" available={product.inStock}/>
      </Link>
    </article>
  );
}
