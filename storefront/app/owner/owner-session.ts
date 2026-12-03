import "server-only";

import { getSupabaseOrigin } from "@/lib/supabase-origin";

export const sessionCookie = "dwellune-owner-session";
export const refreshCookie = "dwellune-owner-refresh";
export const refreshMaxAge = 24 * 60 * 60;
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
export type OwnerSession = { kind: "signed-in"; token: string; refreshToken: string; expiresIn: number };
type SignIn = OwnerSession | { kind: "denied" | "unavailable" };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function isToken(value: unknown): value is string {
  return typeof value === "string" && value.length <= 3500 && jwtShape.test(value);
}

function isRefreshToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{8,1024}$/.test(value);
}

// The JWT payload is used only to decide when to renew, never to authorize access.
export function accessSecondsRemaining(token: string | undefined): number {
  if (!isToken(token)) return 0;
  try {
    const payload = record(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")));
    const expiry = payload?.exp;
    return typeof expiry === "number" && Number.isSafeInteger(expiry) ? Math.max(0, expiry - Math.floor(Date.now() / 1000)) : 0;
  } catch { return 0; }
}

function parseSession(value: unknown): OwnerSession | null {
  const session = record(value);
  const token = session?.access_token, refreshToken = session?.refresh_token, expiresIn = session?.expires_in;
  if (!isToken(token) || !isRefreshToken(refreshToken) || typeof expiresIn !== "number" || !Number.isSafeInteger(expiresIn) || expiresIn < 1) return null;
  const remaining = Math.min(expiresIn, accessSecondsRemaining(token), 3600);
  return remaining > 0 ? { kind: "signed-in", token, refreshToken, expiresIn: remaining } : null;
}

export async function refreshOwner(refreshToken: string | undefined): Promise<SignIn> {
  if (!isRefreshToken(refreshToken)) return { kind: "denied" };
  try {
    const response = await supabaseOwnerRequest("/auth/v1/token?grant_type=refresh_token", { refresh_token: refreshToken });
    if (!response) return { kind: "unavailable" };
    if (!response.ok) {
      await response.body?.cancel();
      return { kind: [400, 401, 403].includes(response.status) ? "denied" : "unavailable" };
    }
    // Every owner RPC still verifies membership. Do not discard a rotated token
    // if a later database request fails transiently.
    return parseSession(await response.json()) ?? { kind: "unavailable" };
  } catch { return { kind: "unavailable" }; }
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

    const session = parseSession(await response.json());
    if (!session) return { kind: "unavailable" };
    const result = await getOwnerOrders(session.token);
    if (result.kind !== "loaded") {
      await signOutOwner(session.token);
      return { kind: result.kind };
    }
    return session;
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
