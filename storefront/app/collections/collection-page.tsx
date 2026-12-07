import { isCheckoutEnabled } from "@/lib/checkout-config";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/storefront/product-card";
import { StorefrontShell } from "@/components/storefront/storefront-shell-server";
import { ActionLink, Button, Container, EmptyState, Select } from "@/components/ui/ui";
import { getCatalogListing } from "@/lib/catalog";
import { categories } from "@/lib/storefront-categories";
import "./collection.css";

type CollectionCategory = (typeof categories)[number];
export type CollectionSearchParams = Record<string, string | string[] | undefined>;

type CollectionQuery = {
  sort: "newest" | "price-asc" | "price-desc";
  inStock: boolean;
  page: number;
};

const defaultQuery: CollectionQuery = { sort: "newest", inStock: false, page: 1 };
const pageLimit = 1000;

export function getCollectionCategory(slug: string) {
  return categories.find((category) => category.slug === slug);
}

function parseQuery(params: CollectionSearchParams): CollectionQuery {
  const { sort, availability, page } = params;
  const pageNumber = typeof page === "string" && /^\d{1,4}$/.test(page) ? Number(page) : 1;

  return {
    sort: sort === "price-asc" || sort === "price-desc" ? sort : "newest",
    inStock: availability === "in-stock",
    page: Math.min(pageLimit, Math.max(1, pageNumber)),
  };
}

function pathFor(category?: CollectionCategory) {
  return category ? `/collections/${category.slug}` : "/collections";
}

function queryHref(path: string, { sort, inStock, page }: CollectionQuery) {
  const params = new URLSearchParams();
  if (sort !== "newest") params.set("sort", sort);
  if (inStock) params.set("availability", "in-stock");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function collectionMetadata(params: CollectionSearchParams, category?: CollectionCategory): Metadata {
  const query = parseQuery(params);
  const filtered = query.inStock || query.sort !== "newest";
  const title = category?.name ?? "Shop all collections";
  const description = category?.description ?? "Browse Dwellune’s lighting, indoor plants and décor collections.";

  return {
    title: query.page > 1 ? `${title} – Page ${query.page}` : title,
    description,
    alternates: { canonical: queryHref(pathFor(category), filtered ? defaultQuery : query) },
    ...(filtered ? { robots: { index: false, follow: false } } : {}),
  };
}

function CollectionNavigation({ category }: { category?: CollectionCategory }) {
  return (
    <nav aria-label="Collections" className="collection-navigation">
      <ul>
        <li><Link href="/collections" aria-current={category ? undefined : "page"}>Shop all</Link></li>
        {categories.map((item) => (
          <li key={item.slug}>
            <Link href={pathFor(item)} aria-current={category?.slug === item.slug ? "page" : undefined}>
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function CollectionFilters({ path, query, total }: { path: string; query: CollectionQuery; total: number }) {
  const hasFilters = query.inStock || query.sort !== "newest";

  return (
    <div className="collection-toolbar">
      <p className="collection-count" role="status">
        {total} {total === 1 ? "product" : "products"}
      </p>
      <form aria-label="Sort and filter products" className="collection-filters" action={path} method="get">
        <Select id="collection-availability" label="Availability" name="availability" defaultValue={query.inStock ? "in-stock" : ""}>
          <option value="">Any availability</option>
          <option value="in-stock">In stock</option>
        </Select>
        <Select id="collection-sort" label="Sort by" name="sort" defaultValue={query.sort}>
          <option value="newest">Newest</option>
          <option value="price-asc">Price: low to high</option>
          <option value="price-desc">Price: high to low</option>
        </Select>
        <div className="collection-filter-actions">
          <Button variant="secondary" type="submit">Apply</Button>
          {hasFilters && <ActionLink href={path} variant="quiet">Clear filters</ActionLink>}
        </div>
      </form>
    </div>
  );
}

function CollectionPagination({ path, query, lastPage }: { path: string; query: CollectionQuery; lastPage: number }) {
  return (
    <nav aria-label="Product pages" className="collection-pagination">
      {query.page > 1 && (
        <ActionLink href={queryHref(path, { ...query, page: query.page - 1 })} variant="secondary" prefetch={false}>
          Previous page
        </ActionLink>
      )}
      <p>Page {query.page} of {lastPage}</p>
      {query.page < lastPage && (
        <ActionLink href={queryHref(path, { ...query, page: query.page + 1 })} variant="secondary" prefetch={false}>
          Next page
        </ActionLink>
      )}
    </nav>
  );
}

export async function CollectionPage({ params, category }: { params: CollectionSearchParams; category?: CollectionCategory }) {
  const query = parseQuery(params);
  const path = pathFor(category);
  const result = await getCatalogListing({ category: category?.slug, ...query });
  if (result.kind === "not-found") notFound();

  const title = category?.name ?? "Shop all collections";
  const description = category?.description ?? "Explore lighting, indoor plants and décor for Pakistani homes.";
  const lastPage = result.kind === "found" ? Math.min(pageLimit, Math.ceil(result.total / result.pageSize)) : 0;

  return (
    <StorefrontShell showCart={isCheckoutEnabled()} currentCategory={category?.slug}>
      <main id="main" tabIndex={-1} className="collection-page">
        <Container>
          <nav aria-label="Breadcrumb" className="collection-breadcrumb">
            <ol>
              <li><Link href="/">Home</Link></li>
              <li>{category ? <Link href="/collections">Collections</Link> : <span aria-current="page">Collections</span>}</li>
              {category && <li><span aria-current="page">{category.name}</span></li>}
            </ol>
          </nav>
          <header className="collection-heading">
            <h1>{title}</h1>
            <p>{description}</p>
          </header>
          <CollectionNavigation category={category} />
          {result.kind !== "found" ? (
            <EmptyState
              className="collection-state"
              title="Products couldn’t load"
              description="The catalog is temporarily unavailable. Try loading this collection again."
              action={<a className="dw-action" data-variant="primary" href={queryHref(path, query)}>Try again</a>}
            />
          ) : (
            <>
              <CollectionFilters path={path} query={query} total={result.total} />
              {result.products.length > 0 ? (
                <>
                  <h2 id="collection-products-title" className="sr-only">Products</h2>
                  <ul aria-labelledby="collection-products-title" className="collection-grid">
                    {result.products.map((product) => <li key={product.slug}><ProductCard product={product} /></li>)}
                  </ul>
                </>
              ) : (
                <EmptyState
                  className="collection-state"
                  title={query.page > 1 ? "No products on this page" : query.inStock ? "No items in stock" : "No products to show yet"}
                  description={query.page > 1 ? "Return to the first page of the collection." : query.inStock ? "Clear the availability filter to include sold-out items." : "There are no products in this selection right now."}
                  action={query.page > 1 ? <ActionLink href={queryHref(path, { ...query, page: 1 })}>First page</ActionLink> : !query.inStock && category && <ActionLink href="/collections">Browse all collections</ActionLink>}
                />
              )}
              {lastPage > 1 && query.page <= lastPage && <CollectionPagination path={path} query={query} lastPage={lastPage} />}
            </>
          )}
        </Container>
      </main>
    </StorefrontShell>
  );
}
