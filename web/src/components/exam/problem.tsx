import Link from "next/link";
import { errorMessage } from "@/lib/exam-screen";

export function Problem({
  code,
  onRetry,
}: {
  code: string;
  onRetry?: () => void;
}) {
  return (
    <div className="xm-card" role="alert">
      <p>{errorMessage(code)}</p>
      <div className="xm-row">
        {code === "not_signed_in" ? <Link href="/sign-in">Sign in</Link> : null}
        {code === "accounts_off" ? (
          <Link href="/sample">Try the sample test</Link>
        ) : null}
        {onRetry && code !== "accounts_off" ? (
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}
