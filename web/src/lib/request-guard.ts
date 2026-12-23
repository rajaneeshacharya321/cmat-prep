// Checks on a request before a write route does any work.

// True when a browser says the request comes from another site. Session cookies
// are SameSite=Lax, which still sends them from a sibling subdomain, and a
// text/plain POST needs no preflight, so write routes check this themselves.
// Sec-Fetch-Site is set by the browser and no page can change it. Older
// browsers send only Origin, compared with the host the request was sent to.
// A request with neither is not from a web page (a script, a test): it carries
// no cookies it did not bring itself.
export function isCrossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    new URL(request.url).host;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true; // "null" (a sandboxed frame) or nonsense
  }
}

// The body as text, or null once it passes maxBytes. A chunked body declares no
// length, so it is counted as it arrives and dropped at the cap instead of
// being read into memory whole.
export async function readCapped(
  request: Request,
  maxBytes: number,
): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}
