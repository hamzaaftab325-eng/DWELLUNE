import { isCheckoutEnabled } from "@/lib/checkout-config";
import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/storefront/product-card";
import { StorefrontShell } from "@/components/storefront/storefront-shell-server";
import { ActionLink, Container } from "@/components/ui/ui";
import { getCatalogListing } from "@/lib/catalog";
import { categories } from "@/lib/storefront-categories";
import "./home.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { url: "/", images: ["/editorial/dwellune-living-room.webp"] },
};

export default async function Home() {
  const catalog = await getCatalogListing();
  const featured = catalog.kind === "found" ? catalog.products.slice(0, 4) : [];

  return (
    <StorefrontShell showCart={isCheckoutEnabled()}>
      <main id="main" tabIndex={-1} className="store-home">
        <section className="home-hero" aria-labelledby="home-title">
          <picture className="home-hero-image">
            <source media="(width < 46rem)" srcSet="/editorial/dwellune-living-room-small.webp" />
            <img
              src="/editorial/dwellune-living-room.webp"
              width={1440}
              height={810}
              alt="A table lamp, leafy plant and glazed bowl in a sunlit living room"
              fetchPriority="high"
            />
          </picture>
          <Container className="home-hero-frame">
            <div className="home-hero-copy">
              <h1 id="home-title">The Details That Make a Home</h1>
              <p>Lighting, indoor plants and décor for Pakistani homes.</p>
              <ActionLink href="/collections">Shop all collections <span aria-hidden="true">→</span></ActionLink>
            </div>
          </Container>
        </section>

        <div className="home-category-bar">
          <Container>
            <nav aria-label="Browse collections">
              <ul>
                {categories.map(({ slug, name }) => (
                  <li key={slug}>
                    <Link href={`/collections/${slug}`}>{name} <span aria-hidden="true">→</span></Link>
                  </li>
                ))}
              </ul>
            </nav>
          </Container>
        </div>

        {featured.length > 0 && (
          <section className="home-section home-featured" aria-labelledby="featured-title">
            <Container>
              <div className="home-section-heading">
                <h2 id="featured-title">From the collection</h2>
                <Link className="home-text-link" href="/collections">View all products <span aria-hidden="true">→</span></Link>
              </div>
              <ul className="home-product-grid">
                {featured.map((product) => (
                  <li key={product.slug}><ProductCard product={product} /></li>
                ))}
              </ul>
            </Container>
          </section>
        )}

        <section id="explore" className="home-section home-collections" aria-labelledby="explore-title">
          <Container>
            <div className="home-section-heading">
              <h2 id="explore-title">Shop by category</h2>
            </div>
            <ul className="home-category-grid">
              {categories.map(({ slug, name, image }) => (
                <li key={slug}>
                  <Link className="home-category-link" href={`/collections/${slug}`}>
                    <div className="home-category-image">
                      {/* Caption text identifies this category link. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image} alt="" width={640} height={640} loading="lazy" decoding="async" />
                    </div>
                    <span className="home-category-caption">{name} <span aria-hidden="true">→</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </Container>
        </section>

      </main>
    </StorefrontShell>
  );
}
