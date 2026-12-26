// T-052: 100-question mock-screen smoke test against a fake API.
// With the CMAT dev server running: node tools/t052-mock-checks.mjs
// Synthetic UI data only; this is not an official paper or publishable content.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = process.env.BASE ?? "http://localhost:3100";
const port = 9375;
const profile = join(tmpdir(), "cmat-t052-mock-checks");
const axeSource = readFileSync(
  new URL("../web/node_modules/axe-core/axe.min.js", import.meta.url),
  "utf8",
);
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const browser = spawn(
  join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe"),
  [
    "--headless=new",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profile,
    "about:blank",
  ],
  { stdio: "ignore" },
);
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try {
    const list = await (
      await fetch("http://127.0.0.1:" + port + "/json/list")
    ).json();
    target = list.find((item) => item.type === "page");
  } catch {}
}
if (!target) {
  console.log("FAIL Chrome did not start");
  browser.kill();
  process.exit(1);
}

const sectionNames = [
  "Verbal Ability",
  "Quantitative Ability",
  "Logical Reasoning",
  "General Awareness",
];
const answers = new Map();
const revisions = Array(100).fill(0);
let status = "in_progress";
const questionFor = (position) => {
  const section = sectionNames[Math.floor(position / 25)];
  const saved = answers.get(position);
  const question = {
    position,
    section,
    stem: "Synthetic question " + (position + 1),
    options: ["Correct", "Distractor A", "Distractor B", "Distractor C"],
    chosen: saved?.chosen ?? null,
    flagged: saved?.flagged ?? false,
    seq: saved?.seq ?? 0,
    revision: revisions[position],
  };
  if (status !== "in_progress") {
    question.questionId = "QA-DEMO-" + String(position + 1).padStart(3, "0");
    question.correct = 0;
    question.explanation = {
      answer_line: "Option A is the synthetic key.",
      method: ["This fixture exists only to test the screen."],
    };
  }
  return question;
};
const view = () => {
  const questions = Array.from({ length: 100 }, (_, position) =>
    questionFor(position),
  );
  const correct = [...answers.values()].filter(
    (answer) => answer.chosen === 0,
  ).length;
  const wrong = [...answers.values()].filter(
    (answer) => answer.chosen !== null && answer.chosen !== 0,
  ).length;
  const blank = 100 - correct - wrong;
  const sections = Object.fromEntries(
    sectionNames.map((name, index) => {
      const items = questions.slice(index * 25, index * 25 + 25);
      const right = items.filter((q) => q.chosen === 0).length;
      const incorrect = items.filter(
        (q) => q.chosen !== null && q.chosen !== 0,
      ).length;
      return [
        name,
        {
          total: 25,
          correct: right,
          wrong: incorrect,
          blank: 25 - right - incorrect,
        },
      ];
    }),
  );
  const now = Date.now();
  return {
    id: "t052-demo",
    test: "t052-demo",
    title: "100-question practice mock (synthetic)",
    status,
    startedAt: new Date(now - 60_000).toISOString(),
    endsAt: new Date(now + 30 * 60_000).toISOString(),
    serverNow: new Date(now).toISOString(),
    timingTracked: false,
    questions,
    result:
      status === "in_progress"
        ? null
        : {
            score: correct,
            correct,
            wrong,
            blank,
            sections,
            submittedAt: new Date(now).toISOString(),
            marksPerCorrect: 1,
            marksLostPerWrong: 0,
          },
  };
};

function reply(url, method, body) {
  const path = new URL(url).pathname;
  if (path === "/api/tests" && method === "GET")
    return [
      200,
      {
        items: [
          {
            slug: "t052-demo",
            title: "100-question practice mock (synthetic)",
            durationMinutes: 90,
            marksPerCorrect: 1,
            marksLostPerWrong: 0,
            questionCount: 100,
            attempts: 0,
            inProgress: false,
          },
        ],
      },
    ];
  if (path === "/api/attempts" && method === "POST") return [200, view()];
  if (path === "/api/attempts/t052-demo" && method === "GET")
    return [200, view()];
  if (path === "/api/attempts/t052-demo/answers" && method === "POST") {
    const accepted = [];
    for (const change of body?.answers ?? []) {
      if (
        !Number.isInteger(change.position) ||
        change.position < 0 ||
        change.position >= 100
      )
        continue;
      answers.set(change.position, change);
      revisions[change.position] += 1;
      accepted.push({
        position: change.position,
        seq: change.seq,
        revision: revisions[change.position],
      });
    }
    return [200, { saved: true, status, accepted, conflicts: [] }];
  }
  if (path === "/api/attempts/t052-demo/submit" && method === "POST") {
    status = "submitted";
    return [200, view()];
  }
  if (path === "/api/bookmarks" && method === "GET")
    return [200, { items: [], next: null }];
  return [404, { error: "not_found" }];
}

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((done) => socket.addEventListener("open", done));
let id = 0;
const waiting = new Map();
const send = (method, params = {}) =>
  new Promise((done) => {
    waiting.set(++id, done);
    socket.send(JSON.stringify({ id, method, params }));
  });
socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    waiting.get(message.id)?.(message);
    return;
  }
  if (message.method !== "Fetch.requestPaused") return;
  const { requestId, request } = message.params;
  let body = null;
  try {
    body = request.postData ? JSON.parse(request.postData) : null;
  } catch {}
  const [responseCode, json] = reply(request.url, request.method, body);
  void send("Fetch.fulfillRequest", {
    requestId,
    responseCode,
    responseHeaders: [{ name: "Content-Type", value: "application/json" }],
    body: Buffer.from(JSON.stringify(json)).toString("base64"),
  });
});

await send("Page.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: base + "/api/*" }] });
await send("Emulation.setDeviceMetricsOverride", {
  width: 360,
  height: 740,
  deviceScaleFactor: 1,
  mobile: true,
});
const run = async (expression) =>
  (
    await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
  ).result?.result?.value;
const until = async (expression, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    if (await run(expression)) return true;
  }
  return false;
};
const click = (text) =>
  run(
    '[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === ' +
      JSON.stringify(text) +
      ")?.click()",
  );
const fits = () =>
  run("document.documentElement.scrollWidth <= window.innerWidth");
const axeViolations = async () => {
  const result = await run(
    "axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, count: v.nodes.length })))",
  );
  return Array.isArray(result)
    ? result
    : [{ id: "axe-did-not-run", impact: "unknown", count: 1 }];
};
const tabWalk = async () => {
  await run("document.activeElement?.blur(); window.__t052FocusSeen = [];");
  const problems = [];
  let stops = 0;
  for (let i = 0; i < 400; i++) {
    await send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Tab",
      code: "Tab",
      windowsVirtualKeyCode: 9,
    });
    await send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "Tab",
      code: "Tab",
      windowsVirtualKeyCode: 9,
    });
    const state = await run(`(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el.tagName === "NEXTJS-PORTAL") return null;
      if (window.__t052FocusSeen.includes(el)) return { done: true };
      window.__t052FocusSeen.push(el);
      const r = el.getBoundingClientRect();
      return {
        visible: r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1,
        focusVisible: el.matches(":focus-visible"),
        name: (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 36),
      };
    })()`);
    if (!state) break;
    if (state.done) break;
    stops++;
    if (!state.visible) problems.push("offscreen: " + state.name);
    if (!state.focusVisible) problems.push("no focus-visible: " + state.name);
  }
  return { stops, problems };
};
let failed = 0;
const check = (name, ok) => {
  console.log((ok ? "PASS " : "FAIL ") + name);
  if (!ok) failed++;
};

await send("Page.navigate", { url: base + "/tests" });
check(
  "the 100-question mock appears in the test list",
  await until(
    'document.querySelector("main")?.innerText.includes("100-question practice mock")',
  ),
);
check("the test list fits 360px", await fits());
await click("Start");
check(
  "the attempt opens on question 1",
  await until(
    'location.pathname === "/tests/t052-demo" && document.querySelector("main legend")?.textContent.includes("Synthetic question 1")',
  ),
);
check(
  "all 100 palette buttons render",
  (await run('document.querySelectorAll("main .xm-palette button").length')) ===
    100,
);
check(
  "question 1 belongs to the first reported section",
  (await run('document.querySelector("main fieldset p")?.textContent')) ===
    "Verbal Ability",
);
check("the 100-question palette fits 360px", await fits());
await run(axeSource + ";0");
const attemptViolations = await axeViolations();
check(
  "the active 100-question screen has no WCAG A/AA axe violations",
  attemptViolations.length === 0,
);
if (attemptViolations.length)
  console.log("ATTEMPT AXE " + JSON.stringify(attemptViolations));

await click("Mark for later");
check(
  "mark for later is exposed as a pressed state",
  await run(
    'document.querySelector("main button[aria-pressed=true]")?.textContent.includes("Marked for later")',
  ),
);
check(
  "the palette marks question 1",
  await run(
    'document.querySelector("main .xm-palette button[data-flagged=true]")?.textContent.trim() === "1"',
  ),
);

await run('document.querySelector("main .xm-palette button")?.focus()');
await send("Input.dispatchKeyEvent", {
  type: "keyDown",
  key: "ArrowRight",
  code: "ArrowRight",
  windowsVirtualKeyCode: 39,
});
await send("Input.dispatchKeyEvent", {
  type: "keyUp",
  key: "ArrowRight",
  code: "ArrowRight",
  windowsVirtualKeyCode: 39,
});
check(
  "ArrowRight moves focus to question 2",
  await run('document.activeElement?.textContent.trim() === "2"'),
);
await send("Input.dispatchKeyEvent", {
  type: "rawKeyDown",
  key: "Enter",
  code: "Enter",
  windowsVirtualKeyCode: 13,
});
await send("Input.dispatchKeyEvent", {
  type: "char",
  key: "Enter",
  text: "\r",
  unmodifiedText: "\r",
  windowsVirtualKeyCode: 13,
});
await send("Input.dispatchKeyEvent", {
  type: "keyUp",
  key: "Enter",
  code: "Enter",
  windowsVirtualKeyCode: 13,
});
check(
  "Enter opens question 2 from the keyboard-focused palette",
  await until(
    'document.querySelector("main legend")?.textContent.includes("Synthetic question 2")',
  ),
);

await run('document.querySelectorAll("main .xm-palette button")[99]?.click()');
check(
  "the palette reaches question 100",
  await until(
    'document.querySelector("main legend")?.textContent.includes("Synthetic question 100")',
    10_000,
  ),
);
check(
  "question 100 belongs to the fourth reported section",
  (await run('document.querySelector("main fieldset p")?.textContent')) ===
    "General Awareness",
);
await run('document.querySelectorAll("main input[type=radio]")[0]?.click()');
const clicked = Date.now();
for (let i = 0; i < 60 && answers.get(99)?.chosen !== 0; i++) await sleep(250);
console.log(`answer 100 sent after ${Date.now() - clicked} ms`);
check(
  "the last answer is accepted by the fake server",
  answers.get(99)?.chosen === 0,
);

await click("Submit test");
check(
  "submit asks for confirmation",
  await until(
    'document.querySelector("main")?.innerText.includes("Submit now?")',
  ),
);
await click("Yes, submit");
check(
  "the submitted result is shown",
  await until('document.querySelector("main")?.innerText.includes("Score: 1")'),
);
check(
  "review renders all 100 questions",
  (await run('document.querySelectorAll("main ol > li.xm-card").length')) ===
    100,
);
check("the full review fits 360px", await fits());
check(
  "the review shows all four reported sections",
  (await run(
    'document.querySelectorAll("main ul[aria-label] > li").length',
  )) === 4,
);
const reviewViolations = await axeViolations();
check(
  "the submitted 100-question review has no WCAG A/AA axe violations",
  reviewViolations.length === 0,
);
if (reviewViolations.length)
  console.log("REVIEW AXE " + JSON.stringify(reviewViolations));
const reviewFocus = await tabWalk();
check(
  "the submitted review has a visible, in-viewport Tab focus walk",
  reviewFocus.stops > 0 && reviewFocus.problems.length === 0,
);
if (reviewFocus.problems.length)
  console.log(
    "REVIEW FOCUS " + JSON.stringify(reviewFocus.problems.slice(0, 12)),
  );

socket.close();
browser.kill();
process.exit(failed ? 1 : 0);
