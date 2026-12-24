// Basic security headers for every response (T-033, backend box 13).
// Deliberately NOT here: a script-src / style-src Content-Security-Policy. It
// could break the site's inline styles and the Google sign-in button, so it is
// a later step that needs its own testing. Only rules that limit nothing the
// site does are set.
export type Header = { key: string; value: string };

export const securityHeaders: Header[] = [
  // Stops a browser guessing a file type from its content.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites see only our origin, never a path (attempt ids are in paths).
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Nobody may frame the site: clickjacking. Both forms, for old browsers.
  { key: "X-Frame-Options", value: "DENY" },
  // Once reached over https, the browser asks by https for two years, so the
  // session cannot be caught on a later plain request. Browsers ignore this
  // header over http (local testing). Subdomains are left out: the domain is
  // not chosen yet, and others on it may not have https.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  // No plugins, and injected markup cannot move where relative links point.
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
  // The site uses none of these; switching them off costs nothing.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];
