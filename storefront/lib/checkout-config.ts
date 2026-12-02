import "server-only";

export function isCheckoutEnabled() {
  return process.env.DWELLUNE_CHECKOUT_ENABLED === "true";
}
