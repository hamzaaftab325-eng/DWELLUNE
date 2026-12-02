import type { MetadataRoute } from "next";
import { getStorefrontUrl, isStorefrontIndexable } from "@/lib/storefront-seo";

export default function robots(): MetadataRoute.Robots {
  const rules = { userAgent: "*", allow: "/", disallow: ["/api/", "/ui-preview", "/owner"] };

  return {
    rules,
    ...(isStorefrontIndexable() ? { sitemap: getStorefrontUrl("/sitemap.xml") } : {}),
  };
}
