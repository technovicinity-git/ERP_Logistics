import { NextResponse, type NextRequest } from "next/server";

/**
 * RBAC-020: proxy.ts performs ONLY optimistic redirects and header handling.
 * It never makes authorization decisions — every Server Component, Server
 * Action, Route Handler and DRF ViewSet re-verifies the session itself.
 * Edge ingress (WAF/Nginx) must also strip x-middleware-subrequest
 * (CVE-2025-29927 class); we defensively reject it here too.
 */

const PUBLIC_PREFIXES = ["/login", "/track", "/rescue", "/manifest.webmanifest", "/sw.js", "/offline"];

export function proxy(request: NextRequest) {
  if (request.headers.has("x-middleware-subrequest")) {
    return new NextResponse("Bad Request", { status: 400 });
  }

  const { pathname } = request.nextUrl;
  const hasSession = request.cookies.has("nx_session");

  if (pathname === "/") {
    return NextResponse.redirect(new URL(hasSession ? "/dashboard" : "/login", request.url));
  }

  const isPublic = PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (!isPublic && !hasSession) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|api/).*)"],
};
