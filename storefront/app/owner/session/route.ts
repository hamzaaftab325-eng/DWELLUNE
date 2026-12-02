import { NextRequest, NextResponse } from "next/server";
import { isSameOriginPost } from "@/lib/request-origin";
import { sessionCookie, signInOwner, signOutOwner } from "../owner-session";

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

function ownerRedirect(request: NextRequest, notice?: "denied" | "unavailable", token = "", maxAge = 0) {
  const location = notice ? `/owner?notice=${notice}` : "/owner";
  const response = new NextResponse(null, { status: 303, headers: { ...privateHeaders, Location: location } });
  const url = new URL(request.url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  response.cookies.set(sessionCookie, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: !local || url.protocol === "https:",
    path: "/owner",
    maxAge,
  });
  return response;
}

export async function POST(request: NextRequest) {
  if (!isSameOriginPost(request)) {
    return new Response(null, { status: 403, headers: privateHeaders });
  }

  const params = await readForm(request);
  const action = params?.get("action");
  if (action === "sign-out") {
    await signOutOwner(request.cookies.get(sessionCookie)?.value);
    return ownerRedirect(request);
  }

  const email = params?.get("email")?.trim();
  const password = params?.get("password");
  if (action !== "sign-in" || !email || email.length > 254 || !password || password.length > 256) {
    return ownerRedirect(request, "denied");
  }

  const session = await signInOwner(email, password);
  if (session.kind !== "signed-in") return ownerRedirect(request, session.kind);
  return ownerRedirect(request, undefined, session.token, session.expiresIn);
}
