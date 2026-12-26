// Offline shell (T-206, T-054). Plain script, no build step. It keeps the public
// practice pages usable without a network. It never stores anything from /api,
// /auth or another site, so no signed-in data is kept here: the pages it caches
// are the same empty shells for every visitor, filled in by the browser.
// Change VERSION to throw away everything an older worker stored.
const VERSION = "v1";
const PAGES = `cmat-pages-${VERSION}`;
const FILES = `cmat-files-${VERSION}`;
const OFFLINE = "/offline.html";
// Only these pages are kept. A new page is left out until it is added here.
// The guides and the privacy page are public text, kept once they are visited.
const KEPT = ["/", "/dashboard", "/sample", "/sample/resume", "/privacy"];
const GUIDE = /^\/guides(\/[a-z0-9-]+)?$/;
const isKept = (path) => KEPT.includes(path) || GUIDE.test(path);
const ATTEMPT = /^\/tests\/[a-z0-9-]+$/;
const isGenericAttemptShell = async (response) => {
  if (!keepable(response)) return false;
  if (!(response.headers?.get("content-type") ?? "").includes("text/html"))
    return false;
  const html = await response.clone().text();
  return (
    html.includes("Loading your test") &&
    html.includes("<title>Your test |") &&
    !/(?:attemptId|answerKey|correctNumber|userId|email)/i.test(html)
  );
};
const SAVED_AT_INSTALL = ["/sample", "/sample/resume", "/dashboard"];
const MAX_FILES = 150;

const keepable = (response) =>
  response.ok && response.type === "basic" && !response.redirected;

// The scripts, styles and fonts that a page or style sheet names.
function namedIn(text, from) {
  const found = new Set(text.match(/\/_next\/static\/[^"'\\\s)<>]+/g) ?? []);
  if (from.endsWith(".css")) {
    for (const [, path] of text.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      const url = new URL(path, new URL(from, self.location.origin));
      if (url.origin === self.location.origin) found.add(url.pathname);
    }
  }
  return found;
}

// Font faces are declared in shared CSS, but most are not used by a given
// page or glyph set. Let the browser request the needed face; file() then
// caches that exact request for later offline use.
const isFont = (path) => /\.(?:woff2?|ttf|otf)(?:$|\?)/i.test(path);

async function saveFiles(text, from) {
  const files = await caches.open(FILES);
  await Promise.allSettled(
    [...namedIn(text, from)]
      .filter((path) => !isFont(path))
      .map(async (path) => {
        if (await files.match(path)) return;
        const response = await fetch(path);
        if (!keepable(response)) return;
        await files.put(path, response.clone());
        if (path.endsWith(".css")) await saveFiles(await response.text(), path);
      }),
  );
}

async function savePage(path, response) {
  const pages = await caches.open(PAGES);
  await pages.put(path, response.clone());
  await saveFiles(await response.text(), path);
}

// Over the limit, the oldest files go, but never one that a saved page needs:
// a page saved before a new release still names the old files.
async function trim(files) {
  const keys = await files.keys();
  if (keys.length <= MAX_FILES) return;
  const pathOf = (key) =>
    new URL(key.url ?? key, self.location.origin).pathname;
  const pages = await caches.open(PAGES);
  const needed = new Set();
  for (const key of await pages.keys()) {
    const path = pathOf(key);
    const saved = await pages.match(path, { ignoreVary: true });
    if (saved) for (const n of namedIn(await saved.text(), path)) needed.add(n);
  }
  for (const path of [...needed].filter((n) => n.endsWith(".css"))) {
    const sheet = await files.match(path, { ignoreVary: true });
    if (sheet) for (const n of namedIn(await sheet.text(), path)) needed.add(n);
  }
  const spare = keys.filter((key) => !needed.has(pathOf(key)));
  for (const key of spare.slice(0, keys.length - MAX_FILES))
    await files.delete(key);
}

async function install() {
  const pages = await caches.open(PAGES);
  await pages.add(OFFLINE);
  await Promise.allSettled(
    SAVED_AT_INSTALL.map(async (path) => {
      const response = await fetch(path);
      if (keepable(response)) await savePage(path, response);
    }),
  );
  await self.skipWaiting();
}

async function activate() {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((n) => n.startsWith("cmat-") && n !== PAGES && n !== FILES)
      .map((n) => caches.delete(n)),
  );
  await self.clients.claim();
}

// Next starts a test page by fetching its data (__NEXT_CLIENT_RESUME in the
// shell) and does nothing until that answers, so offline it must be saved too.
// Like the shell it is the same for every attempt and holds nothing private.
const RESUME =
  /__NEXT_CLIENT_RESUME=fetch\(location\.pathname\+'\?(_rsc=[\w-]+)'/;
const RESUME_HEADERS = {
  rsc: "1",
  "next-router-prefetch": "1",
  "next-router-segment-prefetch": "/_full",
};
const resumeKey = (path) => `${path}?resume`;
const isResume = (request, path) =>
  ATTEMPT.test(path) &&
  request.headers?.get("next-router-segment-prefetch") === "/_full";

async function saveResume(path, response) {
  if (!keepable(response)) return;
  if (
    !(response.headers?.get("content-type") ?? "").includes("text/x-component")
  )
    return;
  const data = await response.clone().text();
  // Field names only: the page's own markup has words like "entry-email".
  if (/"(?:attemptId|answerKey|correctNumber|userId|email)"\s*:/i.test(data))
    return;
  const pages = await caches.open(PAGES);
  await pages.put(resumeKey(path), response);
}

async function resume(event, path) {
  try {
    const response = await fetch(event.request);
    event.waitUntil(saveResume(path, response.clone()));
    return response;
  } catch {
    const pages = await caches.open(PAGES);
    const saved = await pages.match(resumeKey(path), { ignoreVary: true });
    return saved ?? Response.error();
  }
}

// A test opened by a link inside the site never loads as a document, so the
// test screen asks for its two files to be kept.
async function keepAttempt(path, loaded = []) {
  if (!ATTEMPT.test(path)) return;
  // Scripts the screen loaded on demand are not named in its shell.
  const files = await caches.open(FILES);
  await Promise.allSettled(
    loaded
      .filter((name) => String(name).startsWith("/_next/static/"))
      .map(async (name) => {
        if (await files.match(name, { ignoreVary: true })) return;
        const response = await fetch(name);
        if (keepable(response)) await files.put(name, response);
      }),
  );
  const shell = await fetch(path);
  if (!(await isGenericAttemptShell(shell))) return;
  const query = (await shell.clone().text()).match(RESUME)?.[1];
  await savePage(path, shell);
  if (query)
    await saveResume(
      path,
      await fetch(`${path}?${query}`, { headers: RESUME_HEADERS }),
    );
}

// The network first, so a new release shows at once; the copy only without it.
async function page(event, path) {
  try {
    const response = await fetch(event.request);
    const genericAttempt =
      ATTEMPT.test(path) && (await isGenericAttemptShell(response));
    if ((isKept(path) || genericAttempt) && keepable(response))
      event.waitUntil(savePage(path, response.clone()));
    return response;
  } catch {
    const pages = await caches.open(PAGES);
    const saved =
      isKept(path) || ATTEMPT.test(path)
        ? await pages.match(path, { ignoreVary: true })
        : undefined;
    return saved ?? (await pages.match(OFFLINE)) ?? Response.error();
  }
}

// Built files have their content in their name, so a saved copy is never stale.
async function file(event) {
  const files = await caches.open(FILES);
  const saved = await files.match(event.request, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(event.request);
  if (keepable(response)) {
    const copy = response.clone();
    event.waitUntil(
      (async () => {
        await files.put(event.request, copy);
        await trim(files);
      })(),
    );
  }
  return response;
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (/^\/(api|auth)(\/|$)/.test(url.pathname)) return;
  if (request.mode === "navigate") event.respondWith(page(event, url.pathname));
  else if (isResume(request, url.pathname))
    event.respondWith(resume(event, url.pathname));
  else if (url.pathname.startsWith("/_next/static/"))
    event.respondWith(file(event));
});
self.addEventListener("message", (event) => {
  if (event.data?.type !== "keep-attempt") return;
  const { path, files } = event.data;
  event.waitUntil(
    keepAttempt(String(path), Array.isArray(files) ? files : []).catch(
      () => {},
    ),
  );
});
