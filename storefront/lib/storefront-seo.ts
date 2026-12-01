import "server-only";

export const storefrontOrigin = "https://dwellune-storefront.hamzaaftab325.workers.dev";

// Keep the Workers address out of search until the storefront is ready to launch.
export function isStorefrontIndexable() {
  return false;
}

export function getStorefrontUrl(path: string) {
  return new URL(path, storefrontOrigin).href;
}
