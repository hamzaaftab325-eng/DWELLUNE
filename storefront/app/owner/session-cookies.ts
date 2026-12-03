import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { sessionCookie, refreshCookie, refreshMaxAge, type OwnerSession } from "./owner-session";

export function setOwnerCookies(response: NextResponse, request: NextRequest, session?: OwnerSession) {
  const url = new URL(request.url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const options = { httpOnly: true, sameSite: "strict" as const, secure: !local || url.protocol === "https:", path: "/owner" };
  response.cookies.set(sessionCookie, session?.token ?? "", { ...options, maxAge: session?.expiresIn ?? 0 });
  response.cookies.set(refreshCookie, session?.refreshToken ?? "", { ...options, maxAge: session ? refreshMaxAge : 0 });
}
