import { isCheckoutEnabled } from "@/lib/checkout-config";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { CollectionCard } from "@/components/commerce/collection-card";
import { ProductCard } from "@/components/storefront/product-card";
import { StorefrontShell } from "@/components/storefront/storefront-shell-server";
import { ActionLink, Container } from "@/components/ui/ui";
import { getCatalogListing } from "@/lib/catalog";
import { categories } from "@/lib/storefront-categories";
import "./home.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { url: "/", images: ["/editorial/home-hero.webp"] },
};

const moods = [
  { name: "Calm", caption: "Thoughtful accents", href: "/collections/decor", image: "/editorial/decor.webp" },
  { name: "Warm", caption: "Soft pools of light", href: "/collections/lighting", image: "/editorial/lighting.webp" },
  { name: "Natural", caption: "A touch of greenery", href: "/collections/indoor-plants", image: "/editorial/indoor-plants.webp" },
  { name: "Curated", caption: "Bring it all together", href: "/collections", image: "/editorial/home-mood.webp" },
] as const;

export default async function Home() {
  const catalog = await getCatalogListing();
  const featured = catalog.kind === "found" ? catalog.products.slice(0, 4) : [];

  return (
    <StorefrontShell showCart={isCheckoutEnabled()}>
      <main id="main" tabIndex={-1} className="store-home">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero-image">
            {/* Editorial concept photography is separate from the live catalogue. */}
            <Image unoptimized src="/editorial/home-hero.webp" width={650} height={280} alt="" fetchPriority="high" />
          </div>
          <Container className="home-hero-frame">
            <div className="home-hero-copy">
              <p className="home-eyebrow">The home décor destination</p>
              <h1 id="home-title">Style Your Home <em>Beautifully.</em></h1>
              <p className="home-tagline">The Details That Make a Home.</p>
              <p>Curated lighting, indoor plants and décor for a home that feels like you.</p>
              <div className="home-hero-actions">
                <ActionLink href="/collections">Shop the Collection <span aria-hidden="true">→</span></ActionLink>
                <Link className="home-story-link" href="#curated">Explore the edit <span aria-hidden="true">↘</span></Link>
              </div>
            </div>
          </Container>
          <svg className="home-hero-wave" viewBox="0 0 1440 78" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d="M0 66C180 3 263 7 414 30S698 67 870 37 1231 2 1440 48V78H0Z" fill="currentColor"/>
          </svg>
        </section>

        <section id="explore" className="home-section home-collections" aria-labelledby="explore-title">
          <Container>
            <div className="home-section-heading home-category-heading">
              <div><p className="home-eyebrow">Find your next detail</p><h2 id="explore-title">Shop by collection</h2></div>
              <Link className="home-text-link" href="/collections">View all collections <span aria-hidden="true">→</span></Link>
            </div>
            <ul className="home-category-grid">
              {categories.map(({ slug, name, image }) => (
                <li key={slug}><CollectionCard slug={slug} name={name} image={image}/></li>
              ))}
            </ul>
          </Container>
        </section>

        <section id="curated" className="home-curated" aria-labelledby="curated-title">
          <Container className="home-curated-frame">
            <div className="home-editorial-copy">
              <p className="home-eyebrow">Curated spaces</p>
              <h2 id="curated-title">Elevated Spaces <em>for Every Home.</em></h2>
              <p>Thoughtfully chosen details that blend comfort, character and timeless design. Discover the pieces that make everyday spaces feel extraordinary.</p>
              <ActionLink href="/collections">Explore the Collection <span aria-hidden="true">→</span></ActionLink>
            </div>
            <div className="home-curated-image">
              <Image unoptimized src="/editorial/home-curated.webp" width={596} height={219} alt="Interior styling inspiration with a curved sofa, a tree and warm architectural arches" loading="lazy" decoding="async"/>
            </div>
          </Container>
        </section>

        <section className="home-section home-featured" aria-labelledby="featured-title">
          <Container>
            <div className="home-section-heading">
              <div><p className="home-eyebrow">Featured products</p><h2 id="featured-title">Our Handpicked Favourites</h2></div>
              <Link className="home-text-link" href="/collections">View all products <span aria-hidden="true">→</span></Link>
            </div>
            {featured.length > 0 ? (
              <ul className="home-product-grid" data-count={featured.length}>
                {featured.map((product) => (
                  <li key={product.slug}><ProductCard product={product} /></li>
                ))}
              </ul>
            ) : (
              <div className="home-catalog-state">
                <p>{catalog.kind === "found" ? "Our collection is taking shape." : "The featured collection is temporarily unavailable."}</p>
                <ActionLink href="/collections" variant="secondary">Browse collections <span aria-hidden="true">→</span></ActionLink>
              </div>
            )}
          </Container>
        </section>

        <section className="home-mood" aria-labelledby="mood-title">
          <Container className="home-mood-frame">
            <div className="home-mood-image">
              <Image unoptimized src="/editorial/home-mood.webp" width={510} height={189} alt="Interior inspiration with soft seating, a sculptural lamp and seasonal branches" loading="lazy" decoding="async"/>
            </div>
            <div className="home-mood-copy">
              <p className="home-eyebrow">Get inspired</p>
              <h2 id="mood-title">Find Your <em>Home Mood.</em></h2>
              <p>Explore lighting, greenery and sculptural accents to create a space that feels uniquely yours.</p>
              <ul className="home-mood-grid">
                {moods.map(({ name, caption, href, image }) => (
                  <li key={name}><Link href={href} className="home-mood-link">
                    <span className="home-mood-thumb"><Image unoptimized src={image} alt="" width={160} height={160} loading="lazy" decoding="async"/></span>
                    <span>{name}</span><span className="home-mood-caption">{caption}</span>
                  </Link></li>
                ))}
              </ul>
            </div>
          </Container>
        </section>

        <section className="home-confidence" aria-label="Shopping with Dwellune">
          <Container>
            <ul className="home-confidence-grid">
              <li><span className="home-confidence-icon" aria-hidden="true">01</span><div><strong>Thoughtfully curated</strong><p>Lighting, plants & décor</p></div></li>
              <li><span className="home-confidence-icon" aria-hidden="true">02</span><div><strong>Clear pricing</strong><p>All prices in PKR</p></div></li>
              <li><span className="home-confidence-icon" aria-hidden="true">03</span><div><strong>Made for your space</strong><p>Explore the collection</p></div></li>
            </ul>
          </Container>
        </section>
      </main>
    </StorefrontShell>
  );
}
