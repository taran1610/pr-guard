import { NextResponse, type NextRequest } from "next/server";
import { computeDashboardToken } from "@/lib/auth/dashboard-token";

export async function middleware(request: NextRequest) {
  if (!request.nextUrl.pathname.startsWith("/dashboard")) {
    return NextResponse.next();
  }

  const password = process.env.DASHBOARD_PASSWORD;
  const secret = process.env.DASHBOARD_SESSION_SECRET;

  if (!password || !secret) {
    return NextResponse.json(
      {
        error:
          "Dashboard auth is not configured. Set DASHBOARD_PASSWORD and DASHBOARD_SESSION_SECRET.",
      },
      { status: 503 },
    );
  }

  const expected = await computeDashboardToken(password, secret);
  const cookie = request.cookies.get("pg_auth")?.value;
  if (cookie !== expected) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(login);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
