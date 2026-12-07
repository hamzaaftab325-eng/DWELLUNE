import "server-only";
import { isCheckoutEnabled } from "./checkout-config";
import { publicSettings } from "./public-settings";
import {
  isCartSku,
  MAX_CART_ITEMS,
  MAX_CART_QUANTITY,
  type CheckoutCartItem,
  type CheckoutCity,
  type CheckoutError,
  type CheckoutOrder,
  type CheckoutQuote,
} from "./checkout-contract";
import { getSupabaseOrigin } from "./supabase-origin";
import { isSameOriginPost } from "./request-origin";

const maxBodyBytes = 8192;
const requestTimeoutMs = 8000;
const citySlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown, minimum: number, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length >= minimum && normalized.length <= maximum ? normalized : null;
}

function amount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function citySlug(value: unknown): value is string {
  return typeof value === "string" && value.length <= 100 && citySlugPattern.test(value);
}

function cartItems(input: unknown): CheckoutCartItem[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_CART_ITEMS) return null;

  const seen = new Set<string>();
  const items: CheckoutCartItem[] = [];
  for (const value of input) {
    const item = record(value);
    if (!item || !isCartSku(item.sku) || !amount(item.quantity) || item.quantity < 1
      || item.quantity > MAX_CART_QUANTITY || seen.has(item.sku)) return null;
    seen.add(item.sku);
    items.push({ sku: item.sku, quantity: item.quantity });
  }
  return items;
}

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function response<T>(body: T, status = 200) {
  return Response.json(body, { status, headers: responseHeaders });
}

const errors = {
  VALIDATION: { status: 400, message: "Check your cart and delivery details, then try again." },
  ITEM_UNAVAILABLE: { status: 409, message: "An item in your cart is no longer available." },
  OUT_OF_STOCK: { status: 409, message: "Some quantities are no longer in stock. Update your cart to continue." },
  DELIVERY_UNAVAILABLE: { status: 422, message: "Delivery isn’t available for that city yet." },
  TOTAL_CHANGED: { status: 409, message: "Your order total changed. Review the updated total before ordering." },
  REQUEST_CONFLICT: { status: 409, message: "This order attempt has changed. Review it before starting a new one." },
  CHECKOUT_DISABLED: { status: 503, message: "Ordering isn’t open yet." },
  SERVICE_UNAVAILABLE: { status: 503, message: "Checkout is temporarily unavailable. Please try again." },
  PROMOTION_UNAVAILABLE: { status: 422, message: "This discount is unavailable for your cart or delivery details. Remove it or try another code." },
  METHOD_ORIGIN: { status: 403, message: "Open checkout on Dwellune and try again." },
} satisfies Record<CheckoutError["code"], { status: number; message: string }>;

function error(code: CheckoutError["code"]) {
  const { message, status } = errors[code];
  return response({ code, message }, status);
}

async function readBody(request: Request) {
  if (!isSameOriginPost(request)) return error("METHOD_ORIGIN");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
    || !request.body) return error("VALIDATION");

  const declaredLength = request.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > maxBodyBytes) return error("VALIDATION");

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBodyBytes) {
        void reader.cancel().catch(() => undefined);
        return error("VALIDATION");
      }
      body += decoder.decode(value, { stream: true });
    }
    return record(JSON.parse(body + decoder.decode())) ?? error("VALIDATION");
  } catch {
    return error("VALIDATION");
  } finally {
    reader.releaseLock();
  }
}

const providerErrors: Readonly<Record<string, CheckoutError["code"]>> = {
  "22023": "VALIDATION",
  DW001: "ITEM_UNAVAILABLE",
  DW002: "OUT_OF_STOCK",
  DW003: "DELIVERY_UNAVAILABLE",
  DW004: "TOTAL_CHANGED",
  DW005: "REQUEST_CONFLICT",
  DW006: "PROMOTION_UNAVAILABLE",
  DW007: "CHECKOUT_DISABLED",
};

async function supabaseRequest(path: string, key: string, payload?: object) {
  const origin = getSupabaseOrigin();
  if (!origin || !key) return error("SERVICE_UNAVAILABLE");

  try {
    const upstream = await fetch(new URL(path, origin), {
      method: payload === undefined ? "GET" : "POST",
      headers: { apikey: key, "Content-Type": "application/json", Accept: "application/json" },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(requestTimeoutMs),
    });

    const body: unknown = await upstream.json();
    if (upstream.ok) return body;
    const code = record(body)?.code;
    return error(typeof code === "string" && Object.hasOwn(providerErrors, code)
      ? providerErrors[code]
      : "SERVICE_UNAVAILABLE");
  } catch {
    return error("SERVICE_UNAVAILABLE");
  }
}

function secretKey() {
  const key = process.env.SUPABASE_SECRET_KEY?.trim() ?? "";
  return /^sb_secret_[a-zA-Z0-9_-]+$/.test(key) ? key : "";
}

function promotionCode(value:unknown):string|null {
  if(value===undefined||value===null||value==="")return "";
  if(typeof value!=="string")return null;
  const code=value.trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)?code:null;
}
function quotePhone(value:unknown):string|null {
  return typeof value==="string"&&/^\+92[1-9]\d{9}$/.test(value)?value:null;
}

function parseQuote(body: unknown, requestedItems: CheckoutCartItem[], withCity: boolean): CheckoutQuote | null {
  const data = record(body);
  if (!data || data.currency !== "PKR" || !amount(data.subtotal_minor)
    || !Array.isArray(data.items) || data.items.length !== requestedItems.length
    || !amount(data.merchandise_discount_minor)||data.merchandise_discount_minor>=data.subtotal_minor
    || !amount(data.shipping_discount_minor)
    || (data.inclusive_tax_minor!==null&&(!amount(data.inclusive_tax_minor)||data.inclusive_tax_minor>data.subtotal_minor-data.merchandise_discount_minor))
    || (data.promotion_label!==null&&(typeof data.promotion_label!=="string"||!data.promotion_label.trim()||data.promotion_label.length>100))
    || ((data.merchandise_discount_minor+data.shipping_discount_minor>0)!==(data.promotion_label!==null))
    || typeof data.quote_token!=="string"||! /^(?:[a-f0-9]{64})$/.test(data.quote_token)) return null;
  if (withCity) {
    if (!amount(data.delivery_minor) || !amount(data.total_minor)
      || data.subtotal_minor - data.merchandise_discount_minor + data.delivery_minor !== data.total_minor) return null;
  } else if (data.delivery_minor !== null || data.total_minor !== null) return null;

  const quantities = new Map(requestedItems.map((item) => [item.sku, item.quantity]));
  const items: CheckoutQuote["items"] = [];
  let subtotal = 0, discounts = 0;
  for (const value of data.items) {
    const item = record(value);
    if (!item || !isCartSku(item.sku) || !amount(item.quantity) || item.quantity !== quantities.get(item.sku)
      || !amount(item.unit_price_minor) || item.unit_price_minor === 0 || !amount(item.line_total_minor)
      || item.quantity * item.unit_price_minor !== item.line_total_minor
      || !amount(item.discount_minor)||item.discount_minor>item.line_total_minor-item.quantity
      || typeof item.product_slug !== "string" || !citySlug(item.product_slug)
      || typeof item.product_name !== "string" || typeof item.variant_name !== "string") return null;

    quantities.delete(item.sku);
    subtotal += item.line_total_minor;
    discounts += item.discount_minor;
    items.push({
      sku: item.sku,
      productSlug: item.product_slug,
      productName: item.product_name,
      variantName: item.variant_name,
      quantity: item.quantity,
      unitPriceMinor: item.unit_price_minor,
      lineTotalMinor: item.line_total_minor,
      discountMinor:item.discount_minor,
    });
  }

  if (subtotal !== data.subtotal_minor||discounts!==data.merchandise_discount_minor) return null;
  return {
    currency: "PKR",
    items,
    subtotalMinor: data.subtotal_minor,
    inclusiveTaxMinor: amount(data.inclusive_tax_minor)?data.inclusive_tax_minor:null,
    merchandiseDiscountMinor:data.merchandise_discount_minor,shippingDiscountMinor:data.shipping_discount_minor,promotionLabel:data.promotion_label,quoteToken:data.quote_token,
    deliveryMinor: withCity && amount(data.delivery_minor) ? data.delivery_minor : null,
    totalMinor: withCity && amount(data.total_minor) ? data.total_minor : null,
  };
}

export async function listDeliveryCities() {
  if (!isCheckoutEnabled() || (await publicSettings())?.ordering_allowed!==true) return error("CHECKOUT_DISABLED");
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return error("SERVICE_UNAVAILABLE");

  const result = await supabaseRequest(
    "/rest/v1/delivery_rules?select=city_slug,city_name&is_active=eq.true&order=city_name.asc",
    key,
  );
  if (result instanceof Response) return result;
  if (!Array.isArray(result)) return error("SERVICE_UNAVAILABLE");

  const cities: CheckoutCity[] = [];
  for (const value of result) {
    const city = record(value);
    if (!city || !citySlug(city.city_slug) || typeof city.city_name !== "string" || !city.city_name.trim()) {
      return error("SERVICE_UNAVAILABLE");
    }
    cities.push({ slug: city.city_slug, name: city.city_name });
  }
  return response({ cities });
}

export async function quoteCheckout(request: Request) {
  if (!isCheckoutEnabled()) return error("CHECKOUT_DISABLED");
  const body = await readBody(request);
  if (body instanceof Response) return body;

  const items = cartItems(body.items);
  const city = body.citySlug ?? null;
  const code=promotionCode(body.code),phone=quotePhone(body.phone);
  if (!items || (city !== null && !citySlug(city))||code===null||(body.phone!=null&&phone===null)) return error("VALIDATION");

  const result = await supabaseRequest("/rest/v1/rpc/quote_promoted_checkout", secretKey(), {
    p_items: items, p_city_slug: city, p_code:code,p_phone:phone,
  });
  if (result instanceof Response) return result;

  const quote = parseQuote(result, items, city !== null);
  return quote ? response(quote) : error("SERVICE_UNAVAILABLE");
}

export async function placeCodOrder(request: Request) {
  if (!isCheckoutEnabled()) return error("CHECKOUT_DISABLED");
  const body = await readBody(request);
  if (body instanceof Response) return body;

  const items = cartItems(body.items);
  const name = text(body.recipientName, 2, 120);
  const address = text(body.address, 5, 300);
  const phone = text(body.phone, 10, 30);
  const code=promotionCode(body.code);
  const email=body.email===undefined||body.email===""?null:text(body.email,3,254);
  if(body.email!==undefined&&body.email!==""&&(!email||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email)))return error("VALIDATION");
  const hasPostal = body.postalCode !== undefined && body.postalCode !== "";
  const postal = hasPostal ? text(body.postalCode, 5, 5) : null;
  if (!items || !name || !address || !phone || !citySlug(body.citySlug)
    || (hasPostal && (!postal || !/^\d{5}$/.test(postal)))
    || typeof body.requestId !== "string" || !uuidV4.test(body.requestId)
    || !amount(body.expectedTotalMinor) || body.expectedTotalMinor === 0||code===null||typeof body.quoteToken!=="string"||! /^[a-f0-9]{64}$/.test(body.quoteToken)) return error("VALIDATION");

  const result = await supabaseRequest("/rest/v1/rpc/place_settings_cod_order", secretKey(), {
    p_items: items,
    p_city_slug: body.citySlug,
    p_recipient_name: name,
    p_phone: phone,
    p_address: address,
    p_postal_code: postal,
    p_request_id: body.requestId,
    p_expected_total_minor: body.expectedTotalMinor,
    p_code:code,p_quote_token:body.quoteToken,p_email:email,
  });
  if (result instanceof Response) return result;

  const order = record(result);
  if (!order || order.currency !== "PKR" || !amount(order.total_minor)
    || order.total_minor !== body.expectedTotalMinor
    || typeof order.order_reference !== "string" || !order.order_reference.trim()) {
    return error("SERVICE_UNAVAILABLE");
  }

  const confirmation: CheckoutOrder = { reference: order.order_reference, totalMinor: order.total_minor, currency: "PKR" };
  return response(confirmation, 201);
}
