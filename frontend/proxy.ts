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

  // Customer portal: its own cookie; staff sessions are never accepted here.
  if (pathname === "/customer" || pathname.startsWith("/customer/")) {
    const authPage = ["/customer/login", "/customer/signup"].includes(pathname);
    if (!authPage && !request.cookies.has("nx_customer")) {
      const url = new URL("/customer/login", request.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  const hasSession = request.cookies.has("nx_session");

  // "/" is the public order-tracking home page.
  if (pathname === "/") return NextResponse.next();

  const isPublic = PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (!isPublic && !hasSession) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Skip static assets (anything with a file extension, plus /images and /icons) and API routes.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|images/|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|webmanifest|txt|xml)$).*)"],
};
