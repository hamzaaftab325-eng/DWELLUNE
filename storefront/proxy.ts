import { NextRequest, NextResponse } from "next/server";
import { accessSecondsRemaining, refreshCookie, refreshOwner, sessionCookie } from "./app/owner/owner-session";
import { setOwnerCookies } from "./app/owner/session-cookies";
import { isSameOriginPost } from "./lib/request-origin";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

function privateResponse(request?: NextRequest) {
  const response = request ? NextResponse.next({ request: { headers: new Headers(request.headers) } }) : NextResponse.next();
  for (const [key, value] of Object.entries(privateHeaders)) response.headers.set(key, value);
  return response;
}

export async function proxy(request: NextRequest) {
  // Login and logout manage their own cookies; never refresh a rejected write.
  if (request.nextUrl.pathname === "/owner/session" ||
      (request.method !== "GET" && request.method !== "HEAD" && !isSameOriginPost(request))) return privateResponse();

  const refreshToken = request.cookies.get(refreshCookie)?.value;
  const remaining = accessSecondsRemaining(request.cookies.get(sessionCookie)?.value);
  if (!refreshToken || remaining > 90) return privateResponse();

  const session = await refreshOwner(refreshToken);
  if (session.kind === "unavailable") {
    // Do not destroy a valid refresh token because of a temporary Auth outage.
    if (remaining > 0) return privateResponse();
    return new NextResponse("Session renewal is temporarily unavailable. Refresh this page to retry.", {
      status: 503, headers: { ...privateHeaders, "Retry-After": "5", "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (session.kind === "signed-in") {
    // Update downstream request cookies AND browser response cookies. Server
    // components, image routes and mutations see the fresh token immediately.
    request.cookies.set(sessionCookie, session.token);
    request.cookies.set(refreshCookie, session.refreshToken);
  } else {
    request.cookies.delete(sessionCookie);
    request.cookies.delete(refreshCookie);
  }
  const response = privateResponse(request);
  setOwnerCookies(response, request, session.kind === "signed-in" ? session : undefined);
  return response;
}
export const config = { matcher: ["/owner/:path*"] };
