import "server-only";

import { getSupabaseOrigin } from "@/lib/supabase-origin";

export const sessionCookie = "dwellune-owner-session";
const sessionMaxAge = 900;
const jwtShape = /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/;
const requestTimeoutMs = 8000;

type OwnerOrder = {
  reference: string;
  createdAt: string;
  orderStatus: string;
  paymentStatus: string;
  totalMinor: number;
  recipientName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string | null;
};

type OwnerOrders = { kind: "loaded"; orders: OwnerOrder[] } | { kind: "denied" | "unavailable" };
type SignIn = { kind: "signed-in"; token: string; expiresIn: number } | { kind: "denied" | "unavailable" };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function isToken(value: unknown): value is string {
  return typeof value === "string" && value.length <= 3500 && jwtShape.test(value);
}

function supabaseOwnerRequest(path: string, payload?: object, token?: string) {
  const origin = getSupabaseOrigin();
  const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!origin || !apiKey || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(apiKey)) return null;

  const headers = new Headers({ apikey: apiKey, "Content-Type": "application/json", Accept: "application/json" });
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(new URL(path, origin), {
    method: "POST",
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
}

function ownerOrder(value: unknown): OwnerOrder | null {
  const order = record(value);
  if (!order || typeof order.reference !== "string" || !/^DL-[0-9A-F]{16}$/.test(order.reference)
    || typeof order.created_at !== "string" || Number.isNaN(Date.parse(order.created_at))
    || typeof order.order_status !== "string" || typeof order.payment_status !== "string"
    || typeof order.total_minor !== "number" || !Number.isSafeInteger(order.total_minor) || order.total_minor <= 0
    || typeof order.recipient_name !== "string" || typeof order.phone !== "string"
    || typeof order.address_line !== "string" || typeof order.city_name !== "string"
    || (order.postal_code !== null && typeof order.postal_code !== "string")) return null;

  return {
    reference: order.reference,
    createdAt: order.created_at,
    orderStatus: order.order_status,
    paymentStatus: order.payment_status,
    totalMinor: order.total_minor,
    recipientName: order.recipient_name,
    phone: order.phone,
    address: order.address_line,
    city: order.city_name,
    postalCode: order.postal_code,
  };
}

export async function getOwnerOrders(token: string | undefined): Promise<OwnerOrders> {
  if (!isToken(token)) return { kind: "denied" };

  try {
    const response = await supabaseOwnerRequest("/rest/v1/rpc/list_owner_orders", {}, token);
    if (!response) return { kind: "unavailable" };
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel();
      return { kind: "denied" };
    }
    if (!response.ok) {
      await response.body?.cancel();
      return { kind: "unavailable" };
    }

    const result: unknown = await response.json();
    if (!Array.isArray(result) || result.length > 20) return { kind: "unavailable" };

    const orders: OwnerOrder[] = [];
    for (const row of result) {
      const order = ownerOrder(row);
      if (!order) return { kind: "unavailable" };
      orders.push(order);
    }
    return { kind: "loaded", orders };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function signInOwner(email: string, password: string): Promise<SignIn> {
  try {
    const response = await supabaseOwnerRequest("/auth/v1/token?grant_type=password", { email, password });
    if (!response) return { kind: "unavailable" };
    if (!response.ok) {
      await response.body?.cancel();
      return { kind: [400, 401, 403].includes(response.status) ? "denied" : "unavailable" };
    }

    const session = record(await response.json());
    const token = session?.access_token;
    const expiresIn = session?.expires_in;
    if (!isToken(token) || typeof expiresIn !== "number" || !Number.isSafeInteger(expiresIn) || expiresIn < 1) {
      return { kind: "unavailable" };
    }

    const result = await getOwnerOrders(token);
    if (result.kind !== "loaded") {
      await signOutOwner(token);
      return { kind: result.kind };
    }

    return { kind: "signed-in", token, expiresIn: Math.min(expiresIn, sessionMaxAge) };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function signOutOwner(token: string | undefined) {
  if (!isToken(token)) return;

  try {
    const response = await supabaseOwnerRequest("/auth/v1/logout?scope=local", undefined, token);
    await response?.body?.cancel();
  } catch {
    // Clear the app cookie even when the provider cannot be reached.
  }
}
