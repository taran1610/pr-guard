import { NextResponse } from "next/server";
import { computeDashboardToken } from "@/lib/auth/dashboard-token";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const password = process.env.DASHBOARD_PASSWORD;
  const secret = process.env.DASHBOARD_SESSION_SECRET;
  if (!password || !secret) {
    return NextResponse.json({ error: "auth not configured" }, { status: 503 });
  }

  let body: { password?: string };
  try {
    body = (await request.json()) as { password?: string };
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  if (body.password !== password) {
    return NextResponse.json({ error: "invalid password" }, { status: 401 });
  }

  const token = await computeDashboardToken(password, secret);
  const res = NextResponse.json({ ok: true });
  res.cookies.set("pg_auth", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
