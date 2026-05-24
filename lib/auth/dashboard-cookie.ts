import { cookies } from "next/headers";
import { computeDashboardToken } from "@/lib/auth/dashboard-token";

export async function isDashboardAuthenticated(): Promise<boolean> {
  const password = process.env.DASHBOARD_PASSWORD;
  const secret = process.env.DASHBOARD_SESSION_SECRET;
  if (!password || !secret) return false;
  const expected = await computeDashboardToken(password, secret);
  const cookieStore = await cookies();
  const cookie = cookieStore.get("pg_auth")?.value;
  return Boolean(cookie && cookie === expected);
}
