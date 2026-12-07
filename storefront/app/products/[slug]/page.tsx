import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell-server";
import { ActionLink, Container } from "@/components/ui/ui";
import { getCatalogPageProduct, type CatalogProduct } from "@/lib/catalog";
import { isCheckoutEnabled } from "@/lib/checkout-config";
import { publicSettings } from "@/lib/public-settings";
import { getStorefrontCategory } from "@/lib/storefront-categories";
import { getStorefrontUrl, isStorefrontIndexable } from "@/lib/storefront-seo";
import { ProductGallery, ProductOptions } from "./product-controls";
import styles from "./product.module.css";

type ProductPageProps = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

const loadProduct = cache(getCatalogPageProduct);

function productPath(slug: string) {
  return `/products/${slug}`;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadProduct(slug);

  if (result.kind !== "found") {
    const missing = result.kind === "not-found" || result.kind === "invalid";
    return {
      title: missing ? "Product not found" : "Product temporarily unavailable",
      robots: { index: false, follow: false },
    };
  }

  const { product } = result;
  const canonical = getStorefrontUrl(productPath(product.slug));
  const firstImage = product.media[0];
  const image = firstImage ? getStorefrontUrl(firstImage.url) : undefined;
  const canIndex = isStorefrontIndexable() && Boolean(canonical && image);
  return {
    title: product.seoTitle,
    description: product.seoDescription,
    alternates: canonical ? { canonical } : undefined,
    robots: { index: canIndex, follow: canIndex },
    openGraph: {
      title: product.seoTitle,
      description: product.seoDescription,
      type: "website",
      url: canonical,
      images: image && firstImage ? [{ url: image, alt: firstImage.altText }] : undefined,
    },
  };
}

function ProductStructuredData({ product }: { product: CatalogProduct }) {
  const url = getStorefrontUrl(productPath(product.slug));
  const images = product.media
    .map((item) => getStorefrontUrl(item.url))
    .filter((image) => image !== undefined);

  if (!url || !images.length) return null;

  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    image: images,
    sku: product.variants.length === 1 ? product.variants[0].sku : undefined,
    offers: product.variants.map((variant) => ({
      "@type": "Offer",
      sku: variant.sku,
      name: variant.name,
      price: (variant.priceMinor / 100).toFixed(2),
      priceCurrency: variant.currency,
      availability: variant.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url,
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const result = await loadProduct(slug);
  if (result.kind === "invalid" || result.kind === "not-found") notFound();
  if (result.kind !== "found") throw new Error("Product catalog temporarily unavailable");

  const { product } = result;
  const category = getStorefrontCategory(product.category.slug);
  const collectionPath = category ? `/collections/${category.slug}` : "/collections";
  const collectionName = category?.name ?? "Collections";
  const specifications = Object.entries(product.specifications);

  return (
    <StorefrontShell showCart={isCheckoutEnabled()}>
      <main id="main" tabIndex={-1} className={styles.page}>
        <Container>
          <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
            <ol>
              <li><Link href="/">Home</Link></li>
              <li><Link href={collectionPath}>{collectionName}</Link></li>
              <li><span aria-current="page">{product.name}</span></li>
            </ol>
          </nav>

          <article className={styles.product}>
            <header className={styles.heading}>
              <h1>{product.name}</h1>
            </header>

            <div className={styles.gallery}>
              <ProductGallery key={product.slug} name={product.name} media={product.media} />
            </div>

            <div className={styles.summary}>
              <ProductOptions key={product.slug} variants={product.variants} orderingEnabled={isCheckoutEnabled()&&(await publicSettings())?.ordering_allowed===true} />
              <p className={styles.description}>{product.description}</p>
              {specifications.length > 0 && (
                <section className={styles.specifications} aria-labelledby="product-specifications">
                  <h2 id="product-specifications">Specifications</h2>
                  <dl>
                    {specifications.map(([label, detail]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{detail}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
              <ActionLink href={collectionPath} variant="quiet" className={styles.collectionLink}>
                Browse {collectionName.toLowerCase()}
              </ActionLink>
            </div>
          </article>
        </Container>
      </main>
      <ProductStructuredData product={product} />
    </StorefrontShell>
  );
}
