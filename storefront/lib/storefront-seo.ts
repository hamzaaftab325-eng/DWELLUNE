import "server-only";

function resolveStorefrontOrigin() {
  const configured = process.env.DWELLUNE_SITE_URL?.trim();
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      throw new Error("DWELLUNE_SITE_URL must be an HTTPS origin");
    }
    return url.origin;
  }
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (host && /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z0-9]+$/i.test(host)) {
    return new URL(`https://${host}`).origin;
  }
  if (process.env.VERCEL_ENV === "production") throw new Error("Configure the production storefront origin");
  return "http://localhost:3000";
}

export const storefrontOrigin = resolveStorefrontOrigin();

export function isStorefrontIndexable() {
  return process.env.VERCEL_ENV === "production" && process.env.DWELLUNE_INDEXING_ENABLED === "true";
}

export function getStorefrontUrl(path: string) {
  return new URL(path, storefrontOrigin).href;
}
