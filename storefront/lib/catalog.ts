import "server-only";

type CatalogVariant = {
  sku: string;
  name: string;
  priceMinor: number;
  currency: "PKR";
  inStock: boolean;
};

type CatalogMedia = {
  url: string;
  altText: string;
  sortOrder: number;
};

type UnsignedMedia = Omit<CatalogMedia, "url"> & { path: string };
type SupabaseConfig = { origin: string; headers: Headers };

export type CatalogProduct = {
  slug: string;
  name: string;
  description: string;
  category: { slug: string; name: string };
  seoTitle: string;
  seoDescription: string;
  specifications: Record<string, string>;
  variants: CatalogVariant[];
  media: CatalogMedia[];
};

export type CatalogResult =
  | { kind: "found"; product: CatalogProduct }
  | { kind: "invalid" | "not-found" | "unavailable" | "upstream-error" };

const catalogSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const catalogImagePath = /^[a-z0-9][a-z0-9_-]{0,79}\/[a-z0-9][a-z0-9_-]{0,119}\.(?:webp|png|jpe?g)$/;
const mediaBucket = "catalog-media";
const mediaLifetimeSeconds = 300;
const requestTimeoutMs = 5000;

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

function slugText(value: unknown): string {
  const slug = nonEmptyText(value);
  if (slug.length > 100 || !catalogSlug.test(slug)) throw new Error("Unexpected catalog slug");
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

function parseProduct(value: unknown, expectedSlug: string): Omit<CatalogProduct, "media"> & {
  media: UnsignedMedia[];
} {
  const product = object(value);
  const slug = slugText(product.slug);
  if (slug !== expectedSlug) throw new Error("Unexpected catalog product");

  const category = object(product.category);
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
      currency: "PKR",
      inStock: variant.in_stock,
    };
  });
  const media = nonEmptyArray(product.media).map((value): UnsignedMedia => {
    const image = object(value);
    const path = nonEmptyText(image.path);
    if (!catalogImagePath.test(path)) throw new Error("Unexpected catalog image path");

    return {
      path,
      altText: nonEmptyText(image.alt_text),
      sortOrder: integer(image.sort_order),
    };
  });

  return {
    slug,
    name: nonEmptyText(product.name),
    description: nonEmptyText(product.description),
    category: { slug: slugText(category.slug), name: nonEmptyText(category.name) },
    seoTitle: nonEmptyText(product.seo_title),
    seoDescription: nonEmptyText(product.seo_description),
    specifications,
    variants,
    media,
  };
}

function getSupabaseConfig(): SupabaseConfig | null {
  const baseUrl = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!baseUrl || !key || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return null;

  let endpoint: URL;
  try {
    endpoint = new URL(baseUrl);
  } catch {
    return null;
  }

  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if (
    (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && loopback))
    || endpoint.pathname !== "/"
    || endpoint.username
    || endpoint.password
    || endpoint.search
    || endpoint.hash
  ) return null;

  const headers = new Headers({
    apikey: key,
    Accept: "application/json",
    "Content-Type": "application/json",
  });
  return { origin: endpoint.origin, headers };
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

function signedMedia(value: unknown, origin: string, media: UnsignedMedia[]): CatalogMedia[] {
  if (!Array.isArray(value) || value.length !== media.length) {
    throw new Error("Unexpected catalog image signatures");
  }

  const links = new Map<string, string>();
  for (const result of value) {
    const entry = object(result);
    const path = nonEmptyText(entry.path);
    const signedPath = nonEmptyText(entry.signedURL);
    if (entry.error || !catalogImagePath.test(path) || links.has(path)) {
      throw new Error("Invalid catalog image signature");
    }

    const objectPath = `/object/sign/${mediaBucket}/${path}`;
    const url = new URL(`/storage/v1${signedPath}`, origin);
    if (
      url.origin !== origin
      || url.pathname !== `/storage/v1${objectPath}`
      || !signedPath.startsWith(`${objectPath}?`)
      || !url.searchParams.get("token")
      || url.hash
    ) throw new Error("Invalid signed catalog image URL");
    links.set(path, url.href);
  }

  return media.map(({ path, altText, sortOrder }) => {
    const url = links.get(path);
    if (!url) throw new Error("Missing catalog image signature");
    return { url, altText, sortOrder };
  });
}

export async function getCatalogProduct(slug: string): Promise<CatalogResult> {
  if (slug.length > 100 || !catalogSlug.test(slug)) return { kind: "invalid" };

  const config = getSupabaseConfig();
  if (!config) return { kind: "unavailable" };

  try {
    const signal = AbortSignal.timeout(requestTimeoutMs);
    const result = await requestJson(config, "/rest/v1/rpc/get_catalog_product", { p_slug: slug }, signal);
    if (result === null) return { kind: "not-found" };

    const { media, ...product } = parseProduct(result, slug);
    const signatures = await requestJson(config, `/storage/v1/object/sign/${mediaBucket}`, {
      paths: media.map(({ path }) => path),
      expiresIn: mediaLifetimeSeconds,
    }, signal);
    return { kind: "found", product: { ...product, media: signedMedia(signatures, config.origin, media) } };
  } catch {
    return { kind: "upstream-error" };
  }
}
