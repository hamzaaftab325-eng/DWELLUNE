import type { MetadataRoute } from "next";
import { getCatalogSitemapProducts } from "@/lib/catalog";
import { categories } from "@/lib/storefront-categories";
import { getStorefrontUrl } from "@/lib/storefront-seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await getCatalogSitemapProducts();
  const collections = categories.map(({ slug }) => ({ url: getStorefrontUrl(`/collections/${slug}`) }));

  return [
    { url: getStorefrontUrl("/") },
    { url: getStorefrontUrl("/collections") },
    ...collections,
    ...(products ?? []).map(({ slug, imageUrl }) => ({
      url: getStorefrontUrl(`/products/${slug}`),
      images: [getStorefrontUrl(imageUrl)],
    })),
  ];
}
