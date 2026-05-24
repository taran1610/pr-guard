import { Suspense } from "react";
import { LoginClient } from "./login-client";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-6 text-sm text-slate-600">
          Loading…
        </main>
      }
    >
      <LoginClient />
    </Suspense>
  );
}
