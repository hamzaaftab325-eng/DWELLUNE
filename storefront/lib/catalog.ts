import "server-only";
import { getSupabaseOrigin } from "./supabase-origin";
import { parseMediaDelivery, deliverCloudinaryImage } from "./cloudinary-media";

type CatalogVariant = {
  sku: string;
  name: string;
  priceMinor: number;
  compareAtMinor?: number;
  currency: "PKR";
  inStock: boolean;
};

export type CatalogMedia = {
  url: string;
  altText: string;
  sortOrder: number;
};

type UnsignedMedia = Omit<CatalogMedia, "url"> & { path: string; provider: "supabase" | "cloudinary" };
type SupabaseConfig = { origin: string; headers: Headers };
type CatalogCategory = { slug: string; name: string };

export type CatalogProduct = {
  slug: string;
  name: string;
  description: string;
  category: CatalogCategory;
  seoTitle: string;
  seoDescription: string;
  specifications: Record<string, string>;
  variants: CatalogVariant[];
  media: CatalogMedia[];
};

export type CatalogResult =
  | { kind: "found"; product: CatalogProduct }
  | { kind: "invalid" | "not-found" | "unavailable" | "upstream-error" };

export type CatalogProductSummary = {
  hasPriceRange: boolean;
  slug: string;
  name: string;
  category: CatalogCategory;
  priceMinor: number;
  currency: "PKR";
  inStock: boolean;
  media: CatalogMedia;
};

export type CatalogSort = "newest" | "price-asc" | "price-desc";

export type CatalogListingOptions = {
  category?: string;
  inStock?: boolean;
  page?: number;
  sort?: CatalogSort;
};

export type CatalogListingResult =
  | {
    kind: "found";
    category: CatalogCategory | null;
    products: CatalogProductSummary[];
    total: number;
    page: number;
    pageSize: number;
  }
  | { kind: "not-found" | "unavailable" | "upstream-error" };

const catalogSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const catalogImagePath = /^[a-z0-9][a-z0-9_-]{0,79}\/[a-z0-9][a-z0-9_-]{0,119}\.(?:webp|png|jpe?g)$/;
const mediaBucket = "catalog-media";
const mediaLifetimeSeconds = 300;
const mediaSizeLimit = 8 * 1024 * 1024;
const listingPageSize = 12;
const listingMaxPage = 1000;
const sitemapBatchSize = 500;
const sitemapMaxProducts = 49_000;
const requestTimeoutMs = 5000;
const mediaTypes = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Unexpected Supabase response");
  }
  return value as Record<string, unknown>;
}

function nonEmptyText(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error("Unexpected catalog text");
  }
  return value;
}

function isCatalogSlug(value: string): boolean {
  return value.length <= 100 && catalogSlug.test(value);
}

function slugText(value: unknown): string {
  const slug = nonEmptyText(value);
  if (!isCatalogSlug(slug)) throw new Error("Unexpected catalog slug");
  return slug;
}

function integer(value: unknown, min = 0): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min) {
    throw new Error("Unexpected catalog number");
  }
  return value;
}

function nonEmptyArray(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error("Unexpected catalog list");
  return value;
}

function parseCategory(value: unknown): CatalogCategory {
  const category = object(value);
  return { slug: slugText(category.slug), name: nonEmptyText(category.name) };
}

function parseMediaPath(value: unknown): string {
  const path = nonEmptyText(value);
  if (!catalogImagePath.test(path)) throw new Error("Unexpected catalog image path");
  return path;
}

function parseMedia(value: unknown): UnsignedMedia {
  const image = object(value);
  return {
    path: parseMediaPath(image.path),
    provider: image.provider === "cloudinary" ? "cloudinary" : "supabase",
    altText: nonEmptyText(image.alt_text),
    sortOrder: integer(image.sort_order),
  };
}

function stableMediaUrl(path: string): string {
  return `/catalog-media/${path}`;
}

function stableMedia({ path, altText, sortOrder }: UnsignedMedia): CatalogMedia {
  return { altText, sortOrder, url: stableMediaUrl(path) };
}

function parseProduct(value: unknown, expectedSlug: string): Omit<CatalogProduct, "media"> & {
  media: UnsignedMedia[];
} {
  const product = object(value);
  const slug = slugText(product.slug);
  if (slug !== expectedSlug) throw new Error("Unexpected catalog product");

  const specifications = Object.fromEntries(
    Object.entries(object(product.specifications))
      .map(([label, detail]) => {
        if (typeof detail !== "string") throw new Error("Unexpected catalog specification");
        return [label, detail] as const;
      })
      .filter(([label, detail]) => label.trim() && detail.trim()),
  );
  const variants = nonEmptyArray(product.variants).map((value): CatalogVariant => {
    const variant = object(value);
    if (variant.currency !== "PKR" || typeof variant.in_stock !== "boolean") {
      throw new Error("Unexpected catalog variant");
    }

    return {
      sku: nonEmptyText(variant.sku),
      name: nonEmptyText(variant.name),
      priceMinor: integer(variant.price_minor, 1),
      compareAtMinor: typeof variant.compare_at_minor === "number" && Number.isSafeInteger(variant.compare_at_minor) && variant.compare_at_minor > integer(variant.price_minor, 1) ? variant.compare_at_minor : undefined,
      currency: "PKR",
      inStock: variant.in_stock,
    };
  });
  const media = nonEmptyArray(product.media).map(parseMedia);

  return {
    slug,
    name: nonEmptyText(product.name),
    description: nonEmptyText(product.description),
    category: parseCategory(product.category),
    seoTitle: nonEmptyText(product.seo_title),
    seoDescription: nonEmptyText(product.seo_description),
    specifications,
    variants,
    media,
  };
}

function getSupabaseConfig(): SupabaseConfig | null {
  const origin = getSupabaseOrigin();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!origin || !key || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return null;

  const headers = new Headers({
    apikey: key,
    Accept: "application/json",
    "Content-Type": "application/json",
  });
  return { origin, headers };
}

async function requestJson(
  config: SupabaseConfig,
  path: string,
  body: object,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(new URL(path, config.origin), {
    method: "POST",
    headers: config.headers,
    body: JSON.stringify(body),
    signal,
    cache: "no-store",
    // Workers exposes redirects as responses in manual mode. Reject them below.
    redirect: "manual",
  });
  if (!response.ok) {
    if (response.body) void response.body.cancel().catch(() => undefined);
    throw new Error("Supabase request failed");
  }
  return response.json();
}

function verifiedSignedUrl(value: unknown, origin: string, path: string): URL {
  const signedPath = nonEmptyText(value);
  const objectPath = `/object/sign/${mediaBucket}/${path}`;
  const url = new URL(`/storage/v1${signedPath}`, origin);
  if (
    url.origin !== origin
    || url.pathname !== `/storage/v1${objectPath}`
    || !signedPath.startsWith(`${objectPath}?`)
    || !url.searchParams.get("token")
    || url.hash
  ) throw new Error("Invalid signed catalog image URL");
  return url;
}

function signedMedia(value: unknown, origin: string, media: UnsignedMedia[]): CatalogMedia[] {
  if (!Array.isArray(value) || value.length !== media.length) {
    throw new Error("Unexpected catalog image signatures");
  }

  const links = new Map<string, string>();
  for (const result of value) {
    const entry = object(result);
    const path = parseMediaPath(entry.path);
    if (entry.error || links.has(path)) {
      throw new Error("Invalid catalog image signature");
    }

    links.set(path, verifiedSignedUrl(entry.signedURL, origin, path).href);
  }

  return media.map(({ path, altText, sortOrder }) => {
    const url = links.get(path);
    if (!url) throw new Error("Missing catalog image signature");
    return { url, altText, sortOrder };
  });
}

async function loadCatalogProduct(slug: string, mediaFormat: "signed" | "stable"): Promise<CatalogResult> {
  if (!isCatalogSlug(slug)) return { kind: "invalid" };

  const config = getSupabaseConfig();
  if (!config) return { kind: "unavailable" };

  try {
    const signal = AbortSignal.timeout(requestTimeoutMs);
    const result = await requestJson(config, "/rest/v1/rpc/get_catalog_product", { p_slug: slug }, signal);
    if (result === null) return { kind: "not-found" };

    const { media, ...product } = parseProduct(result, slug);
    if (mediaFormat === "stable") {
      const category = product.category.slug === "table-lamps"
        ? { slug: "lighting", name: "Lighting" }
        : product.category;
      return { kind: "found", product: { ...product, category, media: media.map(stableMedia) } };
    }

    const legacy = media.filter(image => image.provider === "supabase");
    const signed = legacy.length ? signedMedia(await requestJson(config, `/storage/v1/object/sign/${mediaBucket}`, {
      paths: legacy.map(({path})=>path),
      expiresIn: mediaLifetimeSeconds,
    },signal), config.origin, legacy) : [];
    const legacyLinks = new Map(legacy.map((image,index)=>[image.path,signed[index]]));
    return { kind:"found", product:{ ...product, media:media.map(image=>legacyLinks.get(image.path)??stableMedia(image)) } };
  } catch {
    return { kind: "upstream-error" };
  }
}

export function getCatalogProduct(slug: string): Promise<CatalogResult> {
  return loadCatalogProduct(slug, "signed");
}

export function getCatalogPageProduct(slug: string): Promise<CatalogResult> {
  return loadCatalogProduct(slug, "stable");
}

function parseProductSummary(value: unknown): CatalogProductSummary {
  const product = object(value);
  if (typeof product.in_stock !== "boolean" || typeof product.has_price_range !== "boolean") {
    throw new Error("Unexpected catalog summary");
  }

  return {
    slug: slugText(product.slug),
    name: nonEmptyText(product.name),
    category: parseCategory(product.category),
    priceMinor: integer(product.price_minor, 1),
    hasPriceRange: product.has_price_range,
    currency: "PKR",
    inStock: product.in_stock,
    media: stableMedia(parseMedia(product.media)),
  };
}

export async function getCatalogListing({
  category,
  inStock = false,
  page = 1,
  sort = "newest",
}: CatalogListingOptions = {}): Promise<CatalogListingResult> {
  if (category !== undefined && !isCatalogSlug(category)) return { kind: "not-found" };
  if (!Number.isInteger(page) || page < 1 || page > listingMaxPage) return { kind: "not-found" };

  const config = getSupabaseConfig();
  if (!config) return { kind: "unavailable" };

  try {
    const data = await requestJson(config, "/rest/v1/rpc/list_catalog_products", {
      p_category_slug: category ?? null,
      p_sort: sort,
      p_in_stock: inStock,
      p_page: page,
    }, AbortSignal.timeout(requestTimeoutMs));

    if (data === null && category !== undefined) return { kind: "not-found" };

    const listing = object(data);
    const categorySummary = listing.category === null ? null : parseCategory(listing.category);
    if (categorySummary?.slug !== category) throw new Error("Unexpected listing category");
    const total = integer(listing.total);
    const expectedCount = Math.max(0, Math.min(listingPageSize, total - (page - 1) * listingPageSize));
    if (!Array.isArray(listing.products) || listing.products.length !== expectedCount) {
      throw new Error("Unexpected listing count");
    }

    return {
      kind: "found",
      category: categorySummary,
      products: listing.products.map(parseProductSummary),
      total,
      page,
      pageSize: listingPageSize,
    };
  } catch {
    return { kind: "upstream-error" };
  }
}

export async function getCatalogSitemapProducts(): Promise<{slug: string; imageUrl: string}[] | null> {
  const config = getSupabaseConfig();
  if (!config) return null;

  try {
    const signal = AbortSignal.timeout(requestTimeoutMs);
    const products: {slug: string; imageUrl: string}[] = [];
    let after = "";
    while (products.length < sitemapMaxProducts) {
      const data = await requestJson(config, "/rest/v1/rpc/list_catalog_sitemap_products", {
        p_after_slug: after,
      }, signal);

      if (!Array.isArray(data) || data.length > sitemapBatchSize) {
        throw new Error("Unexpected sitemap batch");
      }

      for (const item of data) {
        const product = object(item);
        const slug = slugText(product.slug);
        if (slug <= after) throw new Error("Unexpected sitemap order");
        products.push({ slug, imageUrl: stableMediaUrl(parseMediaPath(product.image_path)) });
        after = slug;
      }

      if (data.length < sitemapBatchSize) break;
    }
    return products;
  } catch {
    return null;
  }
}

const imageCacheControl = "no-store";

function imageError(status: number): Response {
  return new Response(null, { status, headers: { "Cache-Control": imageCacheControl } });
}

function imageRequestFailed(response: Response): Response {
  if (response.body) void response.body.cancel().catch(() => undefined);
  const missing = [400, 403, 404].includes(response.status);
  return imageError(missing ? 404 : 502);
}

export async function getCatalogImage(folder: string, filename: string): Promise<Response> {
  const path = `${folder}/${filename}`;
  if (!catalogImagePath.test(path)) return imageError(404);

  const config = getSupabaseConfig();
  if (!config) return imageError(503);

  try {
    // Resolve the provider through guest RLS; never disclose a signed Cloudinary URL.
    const signal = AbortSignal.timeout(requestTimeoutMs);
    const delivery = parseMediaDelivery(await requestJson(config,"/rest/v1/rpc/get_catalog_media_delivery",{p_path:path,p_proxy_token:process.env.DWELLUNE_MEDIA_PROXY_TOKEN??null},signal),path);
    if (!delivery) return imageError(404);
    if (delivery.provider === "cloudinary") return deliverCloudinaryImage(delivery);
    const signed = await fetch(new URL(`/storage/v1/object/sign/${mediaBucket}/${path}`, config.origin), {
      method: "POST",
      headers: config.headers,
      body: JSON.stringify({ expiresIn: mediaLifetimeSeconds }),
      signal,
      cache: "no-store",
      redirect: "manual",
    });
    if (!signed.ok) return imageRequestFailed(signed);

    const signedUrl = verifiedSignedUrl(object(await signed.json()).signedURL, config.origin, path);
    const extension = filename.split(".").at(-1) as keyof typeof mediaTypes;
    const type = mediaTypes[extension];
    const image = await fetch(signedUrl, {
      headers: { Accept: type },
      signal,
      cache: "no-store",
      redirect: "manual",
    });

    if (!image.ok) return imageRequestFailed(image);
    const length = image.headers.get("Content-Length");
    if (
      image.status !== 200
      || !image.body
      || image.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== type
      || (length !== null && (!/^\d{1,8}$/.test(length) || Number(length) < 1 || Number(length) > mediaSizeLimit))
    ) {
      if (image.body) void image.body.cancel().catch(() => undefined);
      return imageError(502);
    }

    return new Response(image.body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": imageCacheControl,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return imageError(502);
  }
}
