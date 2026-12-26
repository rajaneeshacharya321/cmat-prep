"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { AttemptClient } from "@/lib/attempt-client";
import type { AttemptQuestion, AttemptView } from "@/lib/attempt-run";
import {
  acknowledgeClientQueue,
  browserQueueStore,
  claimTabClientId,
  listClientQueues,
  mergeIndependentQueues,
  migrateLegacyQueue,
  writeClientQueue,
  type ClientQueue,
} from "@/lib/client-queues";
import {
  takeAttemptPrefetch,
  withAttemptPrefetch,
  type AttemptPrefetchHolder,
} from "@/lib/attempt-prefetch";
import { addQuestionSeconds } from "@/lib/question-time";
import { timedFetch } from "@/lib/timed-fetch";
import {
  browserPositionStore,
  readAttemptPosition,
  removeAttemptPosition,
  writeAttemptPosition,
} from "@/lib/attempt-position-store";
import { codeOf, formatClock, parseTyped } from "@/lib/exam-screen";
import { rovingGroup } from "@/lib/roving";
import { Problem } from "./problem";
import "./exam.css";

const MathText = dynamic(() =>
  import("@/components/content/math-text").then((module) => module.MathText),
);

const AttemptReview = dynamic(
  () => import("./attempt-review").then((module) => module.AttemptReview),
  { loading: () => <p role="status">Loading your review…</p> },
);

// Start the heavier client modules as soon as the route chunk evaluates. They
// remain split from the first-load bundle, but can download during hydration.
const attemptModules = Promise.all([
  import("@/lib/attempt-client"),
  import("@/lib/attempt-offline-snapshot"),
]);

function QuestionText({ text }: { text: string }) {
  return text.includes("\\(") || text.includes("\\[") ? (
    <MathText text={text} />
  ) : (
    <span className="whitespace-pre-wrap">{text}</span>
  );
}

const LETTERS = ["A", "B", "C", "D"];

function subscribeToPath(listener: () => void) {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}

const getPathname = () => window.location.pathname;
const getServerPathname = () => "";

type Screen = {
  view: AttemptView;
  questions: AttemptQuestion[];
  conflicts: AttemptClient["conflicts"];
  unsaved: number;
  left: number;
};

type ActiveQuestionTime = {
  position: number | null;
  seconds: number;
  startedAt: number | null;
  visible: boolean;
};

export function ExamRunner() {
  // useParams() suspends this dynamic route during static-shell hydration.
  // useSyncExternalStore keeps the server snapshot generic, then reads the
  // opaque attempt UUID from the URL after hydration without suspending.
  const pathname = useSyncExternalStore(
    subscribeToPath,
    getPathname,
    getServerPathname,
  );
  const match = /^\/tests\/([^/]+)\/?$/.exec(pathname);
  const id = match?.[1] ?? "";
  const client = useRef<AttemptClient | null>(null);
  const clientId = useRef<string | null>(null);
  const releaseTabIdentity = useRef<(() => void) | null>(null);
  const recoveredQueues = useRef(new Set<string>());
  const busy = useRef(false);
  const kept = useRef("[]");
  const activeTime = useRef<ActiveQuestionTime>({
    position: null,
    seconds: 0,
    startedAt: null,
    visible: false,
  });
  const [screen, setScreen] = useState<Screen | null>(null);
  const [recoveryQueues, setRecoveryQueues] = useState<ClientQueue[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [round, setRound] = useState(0);

  const show = useCallback(() => {
    const current = client.current;
    const tabId = clientId.current;
    if (!current) return;
    const view = current.view;
    if (!view) return;
    // Each tab persists only its own queue. A closed/expired attempt never
    // clears another tab's unsent work.
    const open = view.status === "in_progress";
    const changes = open ? current.changes : [];
    const text = JSON.stringify(changes);
    if (open && tabId && text !== kept.current) {
      writeClientQueue(browserQueueStore(), view.id, tabId, changes);
      kept.current = text;
    }
    if (tabId && open && !current.positionPending) {
      writeAttemptPosition(
        browserPositionStore(),
        view.id,
        tabId,
        view.currentPosition,
        false,
      );
    } else if (tabId && !open) {
      removeAttemptPosition(browserPositionStore(), view.id, tabId);
      void import("@/lib/attempt-offline-snapshot").then(
        ({ clearAttemptSnapshot }) =>
          clearAttemptSnapshot(browserQueueStore(), view.id, tabId),
      );
    }
    const remoteIndex = current.questions.findIndex(
      (question) => question.position === view.currentPosition,
    );
    if (remoteIndex >= 0) {
      setAt((previous) => (previous === remoteIndex ? previous : remoteIndex));
    }
    setScreen({
      view,
      questions: current.questions,
      conflicts: current.conflicts,
      unsaved: current.unsaved,
      left: current.secondsLeft(),
    });
  }, []);

  useEffect(() => {
    const onStorage = () => {
      const tabId = clientId.current;
      if (!tabId) return;
      setRecoveryQueues(
        listClientQueues(browserQueueStore(), id).filter(
          (queue) =>
            queue.client !== tabId &&
            queue.changes.length > 0 &&
            !recoveredQueues.current.has(queue.client),
        ),
      );
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [id]);

  const recordTime = useCallback((now = Date.now(), force = false) => {
    const clock = activeTime.current;
    if (clock.position === null || clock.startedAt === null) return;
    if (!clock.visible && !force) return;
    const current = client.current;
    if (current?.view?.status !== "in_progress" || !current.view.timingTracked)
      return;
    const question = current.questions.find(
      (item) => item.position === clock.position,
    );
    if (!question) return;
    clock.seconds = addQuestionSeconds(clock.seconds, clock.startedAt, now);
    clock.startedAt = now;
    current.answer(
      question.position,
      question.chosen,
      question.flagged,
      question.kind === "numeric" ? (question.number ?? null) : undefined,
      clock.seconds,
    );
  }, []);

  useEffect(() => {
    if (!id) return;
    let live = true;
    // Loaded here: it brings the validation library with it (T-171).
    const load = attemptModules.then(
      async ([
        { AttemptError, createAttemptClient },
        { restoreOfflineAttempt, writeAttemptSnapshot },
      ]) => {
        const identity = await claimTabClientId(id);
        try {
          const store = browserQueueStore();
          const restored = migrateLegacyQueue(store, id, identity.clientId);
          const savedPosition = readAttemptPosition(
            browserPositionStore(),
            id,
            identity.clientId,
          );
          const otherQueues = listClientQueues(store, id).filter(
            (queue) =>
              queue.client !== identity.clientId && queue.changes.length > 0,
          );
          const merged = mergeIndependentQueues(restored, otherQueues);
          const prefetch = takeAttemptPrefetch(
            window as Window & AttemptPrefetchHolder,
          );
          const next = createAttemptClient({
            fetch: withAttemptPrefetch(id, prefetch, timedFetch),
            seqFloor: () => Date.now(),
            clientId: identity.clientId,
            onView: (view) =>
              writeAttemptSnapshot(store, id, identity.clientId, view),
          });
          try {
            await next.resume(id);
          } catch (error) {
            if (!(error instanceof AttemptError) || error.code !== "network") {
              throw error;
            }
            const offline = restoreOfflineAttempt(
              store,
              id,
              identity.clientId,
              restored,
            );
            if (!offline) throw error;
            next.restoreOffline(offline);
          }
          next.restore(merged.changes);
          return {
            next,
            identity,
            recoveries: merged.recoveries,
            mergedClients: merged.mergedClients,
            savedPosition,
          };
        } catch (error) {
          identity.release();
          throw error;
        }
      },
    );
    load.then(
      ({ next, identity, recoveries, mergedClients, savedPosition }) => {
        if (!live) {
          next.dispose();
          identity.release();
          return;
        }
        client.current = next;
        clientId.current = identity.clientId;
        // Lets a reload without a network start this screen again.
        void navigator.serviceWorker?.ready.then((registration) =>
          registration.active?.postMessage({
            type: "keep-attempt",
            path: window.location.pathname,
            files: performance
              .getEntriesByType("resource")
              .map((entry) => new URL(entry.name).pathname)
              .filter((name) => name.startsWith("/_next/static/")),
          }),
        );
        releaseTabIdentity.current = identity.release;
        recoveredQueues.current = new Set(mergedClients);
        setRecoveryQueues(recoveries);
        kept.current = "[]";
        if (
          savedPosition?.pending &&
          next.view?.status === "in_progress" &&
          next.questions.some(
            (question) => question.position === savedPosition.position,
          )
        ) {
          void next.setPosition(savedPosition.position).then(show).catch(show);
        }
        show();
      },
      (error: unknown) => {
        if (live) setFailed(codeOf(error));
      },
    );
    return () => {
      live = false;
      client.current?.dispose();
      releaseTabIdentity.current?.();
      releaseTabIdentity.current = null;
      clientId.current = null;
    };
  }, [id, round, show]);

  const save = useCallback(async () => {
    const current = client.current;
    const tabId = clientId.current;
    if (current?.view?.status !== "in_progress" || !current.unsaved) return;
    try {
      // Only acknowledge operations from this tab's queue. Other clients'
      // same-question edits remain independently recoverable.
      const sent = current.changes;
      if (!(await current.flush())) {
        await current.refresh();
      } else if (sent.length > 0 && current.view && tabId) {
        const remaining = current.changes;
        const accepted = sent.filter(
          (change) =>
            !remaining.some((item) =>
              change.operationId && item.operationId
                ? change.operationId === item.operationId
                : change.position === item.position && change.seq === item.seq,
            ),
        );
        const store = browserQueueStore();
        acknowledgeClientQueue(store, current.view.id, tabId, accepted);
        for (const sourceClient of recoveredQueues.current) {
          acknowledgeClientQueue(
            store,
            current.view.id,
            sourceClient,
            accepted,
          );
        }
        writeClientQueue(store, current.view.id, tabId, remaining);
        kept.current = JSON.stringify(remaining);
        setRecoveryQueues(
          listClientQueues(store, current.view.id).filter(
            (queue) =>
              queue.client !== tabId &&
              queue.changes.length > 0 &&
              !recoveredQueues.current.has(queue.client),
          ),
        );
      }
      setSaveFailed(null);
    } catch (error) {
      setSaveFailed(codeOf(error));
    }
    show();
  }, [show]);

  const recoverQueue = useCallback(
    (queue: ClientQueue) => {
      const current = client.current;
      if (!current || current.unsaved > 0 || current.conflicts.length > 0)
        return;
      current.restore(queue.changes);
      recoveredQueues.current.add(queue.client);
      setTyped((all) => {
        const next = { ...all };
        for (const change of queue.changes) delete next[change.position];
        return next;
      });
      setRecoveryQueues((all) =>
        all.filter((item) => item.client !== queue.client),
      );
      show();
    },
    [show],
  );

  const submit = useCallback(async () => {
    const current = client.current;
    if (!current || busy.current) return;
    recordTime();
    busy.current = true;
    setSending(true);
    try {
      const sent = current.changes;
      await current.submit();
      if (current.view?.status === "submitted" && current.unsaved === 0) {
        const tabId = clientId.current;
        if (tabId) {
          const store = browserQueueStore();
          acknowledgeClientQueue(store, current.view.id, tabId, sent);
          for (const sourceClient of recoveredQueues.current) {
            acknowledgeClientQueue(store, current.view.id, sourceClient, sent);
          }
          writeClientQueue(store, current.view.id, tabId, []);
          kept.current = "[]";
        }
      }
      setSaveFailed(null);
      setAsking(false);
    } catch (error) {
      setSaveFailed(codeOf(error));
    }
    busy.current = false;
    setSending(false);
    show();
  }, [recordTime, show]);

  const open = screen?.view.status === "in_progress";

  // The server cursor is shared by every client. show() reconciles the local
  // index whenever the authenticated poll or a local action refreshes the view.
  function navigateTo(index: number) {
    const target = Math.max(0, Math.min(index, questions.length - 1));
    const question = questions[target];
    if (!question) return;
    setAt(target);
    const current = client.current;
    const tabId = clientId.current;
    if (!current || !tabId) return;
    writeAttemptPosition(
      browserPositionStore(),
      id,
      tabId,
      question.position,
      true,
    );
    const saving = current.setPosition(question.position);
    show();
    void saving.then(show).catch((error: unknown) => {
      setSaveFailed(codeOf(error));
      show();
    });
  }

  // Switch the active-question clock when Previous/Next or the palette changes.
  // The previous question is flushed before the next one starts accumulating.
  useEffect(() => {
    if (!open || !screen?.view.timingTracked) {
      activeTime.current = {
        position: null,
        seconds: 0,
        startedAt: null,
        visible: document.visibilityState === "visible",
      };
      return;
    }
    const question = screen?.questions[at];
    if (!question || activeTime.current.position === question.position) return;
    recordTime();
    const latest = client.current?.questions.find(
      (item) => item.position === question.position,
    );
    const visible = document.visibilityState === "visible";
    activeTime.current = {
      position: question.position,
      seconds: latest?.secondsSpent ?? question.secondsSpent ?? 0,
      startedAt: visible ? Date.now() : null,
      visible,
    };
    show();
    void save();
  }, [
    at,
    open,
    recordTime,
    save,
    screen?.questions,
    screen?.view.timingTracked,
    show,
  ]);

  // The clock, a save every few seconds, and the bell.
  useEffect(() => {
    if (!open) return;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      // Time alone is recorded every 15 s; each record is a write and a stored row.
      // Answers are still sent by the 3 s save below.
      if (ticks % 15 === 0) recordTime();
      show();
      if (client.current?.secondsLeft() === 0) {
        if (ticks % 5 === 1) void submit();
      } else if (ticks % 3 === 0) {
        void save();
      }
    }, 1000);
    const hidden = () => {
      if (document.visibilityState === "hidden") {
        recordTime(Date.now(), true);
        activeTime.current.visible = false;
        activeTime.current.startedAt = null;
        show();
        void save();
      } else {
        activeTime.current.visible = true;
        activeTime.current.startedAt = Date.now();
      }
    };
    const leaving = (event: BeforeUnloadEvent) => {
      recordTime();
      show();
      if (client.current?.unsaved) event.preventDefault();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leaving);
    window.addEventListener("online", save);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", leaving);
      window.removeEventListener("online", save);
      // Leaving by a link inside the site: send what waits.
      recordTime();
      show();
      void save();
    };
  }, [open, recordTime, save, submit, show]);

  if (failed) {
    return (
      <>
        <h1>Your test</h1>
        <Problem
          code={failed}
          onRetry={() => {
            setFailed(null);
            setRound((n) => n + 1);
          }}
        />
      </>
    );
  }
  if (!screen) {
    return (
      <>
        <h1>Your test</h1>
        <p role="status">Loading your test…</p>
      </>
    );
  }
  const { view, questions, unsaved, left } = screen;
  if (view.status !== "in_progress") {
    return (
      <>
        <h1>{view.title}</h1>
        <AttemptReview view={view} />
      </>
    );
  }

  const q = questions[Math.min(at, questions.length - 1)];
  if (!q) return <h1>This test has nothing in it.</h1>;
  const answered = (item: AttemptQuestion) =>
    item.kind === "numeric" ? item.number != null : item.chosen != null;
  const done = questions.filter(answered).length;

  function set(
    chosen: number | null,
    flagged: boolean,
    number?: number | null,
  ) {
    client.current?.answer(q.position, chosen, flagged, number);
    show();
  }

  return (
    <>
      <h1>{view.title}</h1>
      <div className="xm-row">
        <span className="xm-clock" role="timer" aria-label="Time left">
          {formatClock(left)}
        </span>
        <span>
          {done} of {questions.length} answered
        </span>
        <span role="status">
          {saveFailed
            ? "Not saved yet. Keep this page open."
            : unsaved
              ? "Saving…"
              : "Saved"}
        </span>
      </div>
      {saveFailed ? <Problem code={saveFailed} onRetry={save} /> : null}
      {recoveryQueues.length > 0 ? (
        <section
          className="xm-card"
          aria-label="Unsent answers from other tabs"
        >
          <h2>Unsent answers from another tab</h2>
          <p>
            These queues are kept separate so simultaneous edits are not
            silently merged. Recover one queue at a time after saving or
            resolving this tab’s current unsent answers.
          </p>
          {recoveryQueues.map((queue) => (
            <div key={queue.client}>
              <p>
                {queue.changes.length} unsent answer
                {queue.changes.length === 1 ? "" : "s"} saved by another tab.
              </p>
              <button
                type="button"
                disabled={screen.unsaved > 0 || screen.conflicts.length > 0}
                onClick={() => recoverQueue(queue)}
              >
                Recover this queue
              </button>
            </div>
          ))}
        </section>
      ) : null}
      {screen.conflicts.length > 0 ? (
        <section className="xm-card" aria-label="Answer conflicts">
          <h2>Answers changed on another device</h2>
          <p>Choose which answer to keep before submitting.</p>
          {screen.conflicts.map((conflict) => (
            <div key={conflict.position}>
              <p>
                Question {conflict.position + 1}: synced answer{" "}
                {conflict.number ??
                  (conflict.chosen === null
                    ? "blank"
                    : LETTERS[conflict.chosen])}
                {conflict.flagged ? " (flagged)" : ""}
              </p>
              <button
                type="button"
                onClick={() => {
                  client.current?.useServerAnswer(conflict.position);
                  setTyped((all) => {
                    const next = { ...all };
                    delete next[conflict.position];
                    return next;
                  });
                  setSaveFailed(null);
                  show();
                }}
              >
                Keep synced answer
              </button>{" "}
              <button
                type="button"
                onClick={() => {
                  if (client.current?.reapplyLocalAnswer(conflict.position)) {
                    setSaveFailed(null);
                    show();
                    void save();
                  }
                }}
              >
                Use this device’s answer
              </button>
            </div>
          ))}
        </section>
      ) : null}

      {/* Previous and Next change the question in place: say which one. */}
      <p className="sr-only" role="status">
        Question {at + 1} of {questions.length}
      </p>
      <fieldset key={q.position}>
        <legend className="xm-stem">
          {at + 1}. <QuestionText text={q.stem} />
        </legend>
        <p>{q.section}</p>
        {q.kind === "numeric" ? (
          <p>
            <input
              className="xm-number"
              inputMode="decimal"
              aria-label={q.unit ? `Your answer in ${q.unit}` : "Your answer"}
              value={typed[q.position] ?? q.number ?? ""}
              onChange={(event) => {
                const text = event.target.value;
                setTyped((all) => ({ ...all, [q.position]: text }));
                const value = parseTyped(text);
                // What is not a number must not leave an earlier part of it
                // saved: "45x" is no answer, not 45.
                set(null, q.flagged, value ?? null);
              }}
            />{" "}
            {q.unit}
            {parseTyped(typed[q.position] ?? "") === undefined ? (
              <span role="alert"> Not a number yet, so not saved.</span>
            ) : null}
          </p>
        ) : (
          q.options.map((option, i) => (
            <label className="xm-option" key={i}>
              <input
                type="radio"
                name={`q${q.position}`}
                checked={q.chosen === i}
                onChange={() => set(i, q.flagged)}
              />
              <span>
                {LETTERS[i]}. <QuestionText text={option} />
              </span>
            </label>
          ))
        )}
      </fieldset>

      <div className="xm-row">
        <button
          type="button"
          disabled={at === 0}
          onClick={() => navigateTo(at - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          disabled={at >= questions.length - 1}
          onClick={() => navigateTo(at + 1)}
        >
          Next
        </button>
        <button
          type="button"
          aria-pressed={q.flagged}
          onClick={() =>
            set(
              q.chosen,
              !q.flagged,
              q.kind === "numeric" ? (q.number ?? null) : undefined,
            )
          }
        >
          {q.flagged ? "Marked for later" : "Mark for later"}
        </button>
        <button
          type="button"
          disabled={!answered(q)}
          onClick={() => {
            setTyped((all) => ({ ...all, [q.position]: "" }));
            set(null, q.flagged, q.kind === "numeric" ? null : undefined);
          }}
        >
          Clear answer
        </button>
      </div>

      <nav
        className="xm-row xm-palette"
        aria-label="All questions"
        {...rovingGroup}
      >
        {questions.map((item, i) => (
          <button
            type="button"
            key={item.position}
            data-answered={answered(item)}
            data-flagged={item.flagged}
            aria-current={i === at ? "step" : undefined}
            tabIndex={i === at ? 0 : -1}
            aria-label={`Question ${i + 1}, ${answered(item) ? "answered" : "not answered"}${item.flagged ? ", marked for later" : ""}`}
            onClick={() => navigateTo(i)}
          >
            {i + 1}
          </button>
        ))}
      </nav>

      <div className="xm-row">
        {asking ? (
          <>
            <span role="status">
              Submit now? {questions.length - done} not answered.
            </span>
            <button type="button" disabled={sending} onClick={submit}>
              {sending ? "Submitting…" : "Yes, submit"}
            </button>
            <button type="button" onClick={() => setAsking(false)}>
              Keep working
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setAsking(true)}>
            Submit test
          </button>
        )}
      </div>
    </>
  );
}
