"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { signInHref } from "@/lib/after-sign-in";
import { errorMessage, isRetryableProblem } from "@/lib/exam-screen";

export function Problem({
  code,
  onRetry,
}: {
  code: string;
  onRetry?: () => void;
}) {
  const path = usePathname();
  return (
    <div className="xm-card" role="alert">
      <p>{errorMessage(code)}</p>
      <div className="xm-row">
        {code === "not_signed_in" ? (
          <Link href={signInHref(path)}>Sign in</Link>
        ) : null}
        {code === "accounts_off" ? (
          <Link href="/sample" prefetch={false}>
            Try the sample test
          </Link>
        ) : null}
        {onRetry && isRetryableProblem(code) ? (
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}
