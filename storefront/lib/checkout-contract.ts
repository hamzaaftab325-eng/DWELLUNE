export const MAX_CART_ITEMS = 30;
export const MAX_CART_QUANTITY = 20;

export function isCartSku(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(value);
}

export type CheckoutCartItem = { sku: string; quantity: number };
export type CartItem = CheckoutCartItem;

export type CheckoutQuoteItem = CheckoutCartItem & {
  productSlug: string;
  productName: string;
  variantName: string;
  unitPriceMinor: number;
  lineTotalMinor: number;
  discountMinor: number;
};

export type CheckoutQuote = {
  currency: "PKR";
  items: CheckoutQuoteItem[];
  subtotalMinor: number;
  inclusiveTaxMinor: number | null;
  merchandiseDiscountMinor: number;
  shippingDiscountMinor: number;
  promotionLabel: string | null;
  quoteToken: string;
  deliveryMinor: number | null;
  totalMinor: number | null;
};

export type CheckoutCity = { slug: string; name: string };

export type CheckoutOrder = {
  reference: string;
  totalMinor: number;
  currency: "PKR";
};

export type CheckoutError = {
  code: "VALIDATION" | "ITEM_UNAVAILABLE" | "OUT_OF_STOCK" | "DELIVERY_UNAVAILABLE"
    | "TOTAL_CHANGED" | "REQUEST_CONFLICT" | "CHECKOUT_DISABLED" | "SERVICE_UNAVAILABLE"
    | "METHOD_ORIGIN" | "PROMOTION_UNAVAILABLE";
  message: string;
};
