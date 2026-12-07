import { NextRequest, NextResponse } from "next/server";
import { isSameOriginPost } from "@/lib/request-origin";
import { sessionCookie, refreshCookie, accessSecondsRemaining, refreshOwner, signInOwner, signOutOwner, type OwnerSession } from "../owner-session";
import { setOwnerCookies } from "../session-cookies";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

async function readForm(request: Request): Promise<URLSearchParams | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()
    !== "application/x-www-form-urlencoded" || !request.body) return null;
  const limit = 4096;
  if (Number(request.headers.get("content-length")) > limit) return null;

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return new URLSearchParams(body + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function ownerRedirect(request: NextRequest, notice?: "denied" | "unavailable", session?: OwnerSession) {
  const location = notice ? `/owner?notice=${notice}` : "/owner";
  const response = new NextResponse(null, { status: 303, headers: { ...privateHeaders, Location: location } });
  setOwnerCookies(response, request, session);
  return response;
}

export async function POST(request: NextRequest) {
  if (!isSameOriginPost(request)) {
    return new Response(null, { status: 403, headers: privateHeaders });
  }

  const params = await readForm(request);
  const action = params?.get("action");
  if (action === "sign-out") {
    let token = request.cookies.get(sessionCookie)?.value;
    if (accessSecondsRemaining(token) === 0) {
      const refreshed = await refreshOwner(request.cookies.get(refreshCookie)?.value);
      if (refreshed.kind === "signed-in") token = refreshed.token;
    }
    await signOutOwner(token);
    const response=ownerRedirect(request);response.cookies.set("dwellune-recovery-proof","",{path:"/owner",maxAge:0});return response;
  }

  const email = params?.get("email")?.trim();
  const password = params?.get("password");
  if (action !== "sign-in" || !email || email.length > 254 || !password || password.length > 256) {
    return ownerRedirect(request, "denied");
  }

  const session = await signInOwner(email, password);
  if (session.kind !== "signed-in") return ownerRedirect(request, session.kind);
  return ownerRedirect(request, undefined, session);
}
