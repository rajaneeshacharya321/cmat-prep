import { setAttemptPosition } from "@/lib/attempts-api";
import { guardWrite, withStudent } from "@/lib/attempts-route";
import { createLimiter } from "@/lib/rate-limit";

const positionGuard = {
  limiter: createLimiter(300, 60_000),
  maxBytes: 1024,
};

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
  );
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const guarded = await guardWrite(
    request,
    `${clientIp(request)}:${id}`,
    positionGuard,
  );
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => setAttemptPosition(supabase, id, guarded.body),
    request,
  );
}
