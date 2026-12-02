import "server-only";

const workerOrigin = "https://dwellune-storefront.hamzaaftab325.workers.dev";

function resolveStorefrontOrigin() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (host && /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z0-9]+$/i.test(host)) {
    return new URL(`https://${host}`).origin;
  }
  return workerOrigin;
}

export const storefrontOrigin = resolveStorefrontOrigin();

// Keep storefront deployments out of search until the catalog is ready to launch.
export function isStorefrontIndexable() {
  return false;
}

export function getStorefrontUrl(path: string) {
  return new URL(path, storefrontOrigin).href;
}
