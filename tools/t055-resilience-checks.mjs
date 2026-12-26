// T-055: network-drop/resume and two-tab attempt checks with a fake API.
// With the CMAT dev server running: node tools/t055-resilience-checks.mjs
// No live Supabase data or real question content is used.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = process.env.BASE ?? "http://localhost:3100";
const port = 9388;
const profile = join(tmpdir(), "cmat-t055-resilience");
// Chrome from the run before can hold the folder for a moment.
rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 });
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
let version;
for (let i = 0; i < 50 && (!target || !version); i++) {
  await sleep(200);
  try {
    const list = await (
      await fetch("http://127.0.0.1:" + port + "/json/list")
    ).json();
    target = list.find((item) => item.type === "page");
    version = await (
      await fetch("http://127.0.0.1:" + port + "/json/version")
    ).json();
  } catch {}
}
if (!target || !version?.webSocketDebuggerUrl) {
  console.log("FAIL Chrome did not start");
  browser.kill();
  process.exit(1);
}

// The app only keeps the question position for real (UUID) attempt ids.
const attempt = "00000000-0000-4000-8000-000000000055";
const answers = new Map();
const revisions = [0, 0];
let status = "in_progress";
let down = false;
// The question the attempt is on (T-521), kept like the real server does.
let cursor = 0;
let cursorRevision = 0;
const view = () => {
  const now = Date.now();
  const questions = [0, 1].map((position) => {
    const saved = answers.get(position);
    const question = {
      position,
      section: position === 0 ? "Verbal Ability" : "Quantitative Ability",
      stem: "Resilience question " + (position + 1),
      options: ["A", "B", "C", "D"],
      chosen: saved?.chosen ?? null,
      flagged: saved?.flagged ?? false,
      seq: saved?.seq ?? 0,
      revision: revisions[position],
    };
    if (status !== "in_progress") {
      question.questionId = "QA-RES-" + (position + 1);
      question.correct = 0;
      question.explanation = {
        answer_line: "A",
        method: ["Synthetic fixture."],
      };
    }
    return question;
  });
  const correct = [...answers.values()].filter(
    (answer) => answer.chosen === 0,
  ).length;
  const wrong = [...answers.values()].filter(
    (answer) => answer.chosen !== null && answer.chosen !== 0,
  ).length;
  const blank = 2 - correct - wrong;
  return {
    id: attempt,
    test: "t055-demo",
    title: "Resilience demo",
    status,
    startedAt: new Date(now - 20_000).toISOString(),
    endsAt: new Date(now + 600_000).toISOString(),
    serverNow: new Date(now).toISOString(),
    timingTracked: false,
    currentPosition: cursor,
    positionRevision: cursorRevision,
    questions,
    result:
      status === "in_progress"
        ? null
        : {
            score: correct,
            correct,
            wrong,
            blank,
            sections: {
              "Verbal Ability": {
                total: 1,
                correct: questions[0].chosen === 0 ? 1 : 0,
                wrong:
                  questions[0].chosen != null && questions[0].chosen !== 0
                    ? 1
                    : 0,
                blank: questions[0].chosen == null ? 1 : 0,
              },
              "Quantitative Ability": {
                total: 1,
                correct: questions[1].chosen === 0 ? 1 : 0,
                wrong:
                  questions[1].chosen != null && questions[1].chosen !== 0
                    ? 1
                    : 0,
                blank: questions[1].chosen == null ? 1 : 0,
              },
            },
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
            slug: "t055-demo",
            title: "Resilience demo",
            durationMinutes: 10,
            marksPerCorrect: 1,
            marksLostPerWrong: 0,
            questionCount: 2,
            attempts: 0,
            inProgress: false,
          },
        ],
      },
    ];
  if (path === "/api/attempts" && method === "POST") return [200, view()];
  if (path === "/api/attempts/" + attempt && method === "GET")
    return [200, view()];
  if (path === "/api/attempts/" + attempt + "/answers" && method === "POST") {
    if (down) return [502, { error: "server_error" }];
    const accepted = [];
    for (const change of body?.answers ?? []) {
      if (
        !Number.isInteger(change.position) ||
        change.position < 0 ||
        change.position > 1
      )
        continue;
      answers.set(change.position, change);
      revisions[change.position] += 1;
      accepted.push({
        position: change.position,
        seq: change.seq,
        operationId: change.operationId,
        revision: revisions[change.position],
      });
    }
    return [200, { saved: true, status, accepted, conflicts: [] }];
  }
  if (path === "/api/attempts/" + attempt + "/position" && method === "POST") {
    if (down) return [502, { error: "server_error" }];
    cursor = body.position;
    cursorRevision += 1;
    return [200, view()];
  }
  if (path === "/api/attempts/" + attempt + "/submit" && method === "POST") {
    status = "submitted";
    return [200, view()];
  }
  if (path === "/api/bookmarks" && method === "GET")
    return [200, { items: [], next: null }];
  return [404, { error: "not_found" }];
}

function connect(socket) {
  let id = 0;
  const waiting = new Map();
  const send = (method, params = {}, sessionId) =>
    new Promise((done) => {
      const next = ++id;
      waiting.set(next, done);
      const message = { id: next, method, params };
      if (sessionId) message.sessionId = sessionId;
      socket.send(JSON.stringify(message));
    });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
      return;
    }
    if (message.method !== "Fetch.requestPaused") return;
    const { requestId, request } = message.params;
    let body = null;
    try {
      body = request.postData ? JSON.parse(request.postData) : null;
    } catch {}
    const [responseCode, json] = reply(request.url, request.method, body);
    void send(
      "Fetch.fulfillRequest",
      {
        requestId,
        responseCode,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(JSON.stringify(json)).toString("base64"),
      },
      message.sessionId,
    );
  });
  return send;
}

const pageSocket = new WebSocket(target.webSocketDebuggerUrl);
const browserSocket = new WebSocket(version.webSocketDebuggerUrl);
await Promise.all([
  new Promise((done) => pageSocket.addEventListener("open", done)),
  new Promise((done) => browserSocket.addEventListener("open", done)),
]);
const pageSend = connect(pageSocket);
const browserSend = connect(browserSocket);

await pageSend("Page.enable");
await pageSend("Fetch.enable", { patterns: [{ urlPattern: base + "/api/*" }] });
await pageSend("Emulation.setDeviceMetricsOverride", {
  width: 360,
  height: 740,
  deviceScaleFactor: 1,
  mobile: true,
});
const runPage = async (expression) =>
  (
    await pageSend("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
  ).result?.result?.value;
const untilPage = async (expression, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    if (await runPage(expression)) return true;
  }
  return false;
};
const clickPage = (text) =>
  runPage(
    '[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === ' +
      JSON.stringify(text) +
      ")?.click()",
  );

let secondSession;
const runSecond = async (expression) =>
  (
    await browserSend(
      "Runtime.evaluate",
      {
        expression,
        returnByValue: true,
        awaitPromise: true,
      },
      secondSession,
    )
  ).result?.result?.value;
const untilSecond = async (expression, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    if (await runSecond(expression)) return true;
  }
  return false;
};
const clickSecond = (text) =>
  runSecond(
    '[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === ' +
      JSON.stringify(text) +
      ")?.click()",
  );

// Each tab keeps its own queue: cmat-unsent:cmat-queue:<attempt>:<tab id>.
const holds = `Object.keys(localStorage).filter((k) => k.startsWith("cmat-unsent:") && k.includes("${attempt}")).flatMap((k) => JSON.parse(localStorage.getItem(k) ?? "[]")).some((c) => c.position === 1 && c.chosen === 2)`;
let failed = 0;
const check = (name, ok) => {
  console.log((ok ? "PASS " : "FAIL ") + name);
  if (!ok) failed++;
};

await pageSend("Page.navigate", { url: base + "/tests" });
check(
  "the resilience test appears",
  await untilPage(
    'document.querySelector("main")?.innerText.includes("Resilience demo")',
  ),
);
await clickPage("Start");
check(
  "the first tab opens the attempt",
  await untilPage(
    'location.pathname === "/tests/' + attempt + '" && document.querySelector("main legend")?.textContent.includes("Resilience question 1")',
  ),
);
await runPage(
  'document.querySelectorAll("main input[type=radio]")[0]?.click()',
);
await sleep(4_000);
check("the first tab saves its answer", answers.get(0)?.chosen === 0);

// Create a genuine second top-level tab in the same Chrome browser context.
const created = await browserSend("Target.createTarget", {
  url: "about:blank",
});
const attached = await browserSend("Target.attachToTarget", {
  targetId: created.result.targetId,
  flatten: true,
});
secondSession = attached.result.sessionId;
await browserSend("Page.enable", {}, secondSession);
await browserSend(
  "Fetch.enable",
  { patterns: [{ urlPattern: base + "/api/*" }] },
  secondSession,
);
await browserSend(
  "Emulation.setDeviceMetricsOverride",
  { width: 360, height: 740, deviceScaleFactor: 1, mobile: true },
  secondSession,
);
await browserSend(
  "Page.navigate",
  { url: base + "/tests/" + attempt },
  secondSession,
);
check(
  "the second tab resumes the server answer",
  await untilSecond(
    'location.pathname === "/tests/' + attempt + '" && document.querySelectorAll("main input[type=radio]")[0]?.checked === true',
  ),
);

await runSecond(
  'document.querySelectorAll("main input[type=radio]")[1]?.click()',
);
await sleep(4_000);
check("the second tab saves a changed answer", answers.get(0)?.chosen === 1);
check(
  "the first tab receives the second tab update",
  await untilPage(
    'document.querySelectorAll("main input[type=radio]")[1]?.checked === true',
    15_000,
  ),
);

// Lose the answer endpoint while both tabs remain open.
down = true;
await runPage(
  'document.querySelectorAll("main .xm-palette button")[1]?.click()',
);
await runPage(
  'document.querySelectorAll("main input[type=radio]")[2]?.click()',
);
check(
  "the first tab reports a failed save",
  await untilPage(
    'document.querySelector("main")?.innerText.includes("Not saved yet")',
    15_000,
  ),
);
check(
  "the unsent answer is stored locally",
  await runPage(
    holds,
  ),
);
await sleep(2_000);
check(
  "the idle second tab does not erase the unsent answer",
  await runSecond(
    holds,
  ),
);

await pageSend("Page.reload");
const restored = await untilPage(
  'location.pathname === "/tests/' + attempt + '" && document.querySelectorAll("main input[type=radio]")[2]?.checked === true',
  20_000,
);
check("a reload restores the unsent answer", restored);
if (!restored)
  console.log(
    await runPage(
      'JSON.stringify({ path: location.pathname, legend: document.querySelector("main legend")?.textContent, checked: [...document.querySelectorAll("main input[type=radio]")].map((r) => r.checked), stored: Object.entries(localStorage).filter(([k]) => k.startsWith("cmat-")), text: document.querySelector("main")?.innerText.slice(0, 400) })',
    ),
    "server cursor",
    cursor,
  );
down = false;
// The retry delay doubles after each failure, up to 30 s.
for (let i = 0; i < 160 && answers.get(1)?.chosen !== 2; i++) await sleep(250);
check(
  "the queued answer reaches the server after reconnect",
  answers.get(1)?.chosen === 2,
);
check(
  "the first tab returns to saved state",
  await untilPage(
    'document.querySelector("main")?.innerText.includes("Saved")',
    15_000,
  ),
);

pageSocket.close();
browserSocket.close();
browser.kill();
process.exit(failed ? 1 : 0);
