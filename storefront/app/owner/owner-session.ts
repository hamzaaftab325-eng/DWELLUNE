import "server-only";

import { getSupabaseOrigin } from "@/lib/supabase-origin";

export const sessionCookie = "dwellune-owner-session";
export const refreshCookie = "dwellune-owner-refresh";
export const refreshMaxAge = 24 * 60 * 60;
const jwtShape = /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/;
const requestTimeoutMs = 8000;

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

export function parseSession(value: unknown): OwnerSession | null {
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

export function supabaseOwnerRequest(path: string, payload?: object, token?: string, method: "GET"|"POST"|"PUT"|"DELETE"="POST") {
  const origin = getSupabaseOrigin();
  const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!origin || !apiKey || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(apiKey)) return null;

  const headers = new Headers({ apikey: apiKey, "Content-Type": "application/json", Accept: "application/json" });
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(new URL(path, origin), {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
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
    const result = await ownerAuthState(session.token);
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


export async function ownerAuthState(token:string|undefined):Promise<{kind:"loaded";userId:string;needsMfa:boolean}|{kind:"denied"|"unavailable"}>{
  if(!isToken(token))return {kind:"denied"};
  try{
    const r=await supabaseOwnerRequest("/rest/v1/rpc/owner_auth_state",{},token);
    if(!r)return {kind:"unavailable"};
    if(!r.ok){await r.body?.cancel();return {kind:r.status===401||r.status===403?"denied":"unavailable"};}
    const value=record(await r.json());
    if(value?.member!==true)return {kind:"denied"};
    if(typeof value.user_id!=="string"||typeof value.needs_mfa!=="boolean")return {kind:"unavailable"};
    return {kind:"loaded",userId:value.user_id,needsMfa:value.needs_mfa};
  }catch{return {kind:"unavailable"};}
}
