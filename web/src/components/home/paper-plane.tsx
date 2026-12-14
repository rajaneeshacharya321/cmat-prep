import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  crumpleAmount,
  crumpleShape,
  fly,
  gone,
  launch,
  shouldThrow,
  tossArc,
  type Flight,
  type Point,
  type Pointer,
} from "@/lib/plane";
import { playSound } from "@/lib/sound";

import "./paper-plane.css";

// Notes passed in class: jokes and study habits only, never exam facts (D-023).
const NOTES = [
  "psst… it’s not always C.",
  "Pass it on: you’ve got this.",
  "Eat something first. The sheet can tell.",
  "You caught a plane. Question 1 is easier.",
  "Your pencil believes in you.",
  "Drink some water. Signed, the back bench.",
];

type Side = -1 | 1;
type State =
  | { is: "flying"; from: Point | null }
  | { is: "note"; at: Point; keyboard: boolean }
  | { is: "tossed"; from: Point; side: Side }
  | { is: "gone" };

export function PaperPlane({ still }: { still: boolean }) {
  const [state, setState] = useState<State>({ is: "flying", from: null });
  const [caught, setCaught] = useState(0);
  // Stable, so a re-render of the page does not restart the throw.
  const binned = useCallback(() => setState({ is: "gone" }), []);

  if (still || state.is === "gone") return null;

  if (state.is === "flying") {
    return (
      <Flyer
        from={state.from}
        onCatch={(at, keyboard) => {
          playSound("catch");
          setCaught(caught + 1);
          setState({ is: "note", at, keyboard });
        }}
      />
    );
  }

  if (state.is === "note") {
    return (
      <Note
        text={NOTES[(caught - 1) % NOTES.length]}
        at={state.at}
        keyboard={state.keyboard}
        onFold={(from) => {
          playSound("deal");
          setState({ is: "flying", from });
        }}
        onToss={(from, side) => {
          playSound("throw");
          setState({ is: "tossed", from, side });
        }}
      />
    );
  }

  return <Toss from={state.from} side={state.side} onDone={binned} />;
}

type Trace = { x: number; y: number; t: number };
type Grip = {
  dx: number;
  dy: number;
  start: Point;
  moved: boolean;
  trace: Trace[];
};

function draw(
  plane: Flight | null,
  button: HTMLElement | null,
  art: HTMLElement | null,
) {
  if (!button || !art) return;
  button.style.visibility = plane ? "visible" : "hidden";
  if (!plane) return;
  const facing = plane.vx < -20 ? -1 : plane.vx > 20 ? 1 : plane.dir;
  const pitch = (Math.atan2(plane.vy, Math.abs(plane.vx) + 80) * 180) / Math.PI;
  button.style.transform = `translate3d(${plane.x - 46}px, ${plane.y - 32}px, 0) rotate(${-facing * plane.spin}deg)`;
  art.style.transform = `scaleX(${facing}) rotate(${pitch + 20}deg)`;
}

// The pencil-dot trail behind it.
function leaveDot(trail: HTMLElement | null, plane: Flight) {
  if (!trail) return;
  const dot = document.createElement("i");
  dot.className = "planedot";
  dot.style.left = `${plane.x - Math.sign(plane.vx) * 38}px`;
  dot.style.top = `${plane.y + 4}px`;
  trail.appendChild(dot);
  dot.animate(
    [
      { opacity: 0.7, scale: 1 },
      { opacity: 0, scale: 0.3 },
    ],
    { duration: 900 },
  ).onfinish = () => dot.remove();
}

function Flyer({
  from,
  onCatch,
}: {
  from: Point | null;
  onCatch: (at: Point, keyboard: boolean) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const art = useRef<HTMLSpanElement>(null);
  const trail = useRef<HTMLDivElement>(null);
  const flight = useRef<Flight | null>(null);
  const grip = useRef<Grip | null>(null);

  useEffect(() => {
    const view = () => ({
      width: window.innerWidth,
      height: window.innerHeight,
    });
    let wait = 2.5; // seconds until it next sets off
    let dir: Side = 1;
    let pointer: (Pointer & { t: number }) | null = null;
    let last = performance.now();
    let sinceDot = 0;
    let frame = 0;

    // Folded back into a plane: it takes off from where the note was.
    if (from) {
      flight.current = { ...launch(view(), 1), ...from, vy: -240 };
    }

    function onMove(event: PointerEvent) {
      const t = performance.now();
      const gap = pointer ? Math.max(8, t - pointer.t) / 1000 : 1;
      pointer = {
        x: event.clientX,
        y: event.clientY,
        vx: pointer ? (event.clientX - pointer.x) / gap : 0,
        vy: pointer ? (event.clientY - pointer.y) / gap : 0,
        t,
      };
    }

    function tick(now: number) {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      let plane = flight.current;
      if (!plane) {
        wait -= dt;
        if (wait <= 0) {
          plane = launch(view(), dir);
          dir = dir === 1 ? -1 : 1;
        }
      } else if (button.current?.matches(":focus-visible")) {
        // Reached by keyboard: hold still where it can be seen.
        const y = view().height * 0.24;
        plane = { ...plane, x: 70, y, vx: 0, vy: 0, spin: 0, dir: 1 };
      } else if (!grip.current) {
        const resting =
          pointer && now - pointer.t > 120
            ? { ...pointer, vx: 0, vy: 0 }
            : pointer;
        plane = fly(plane, dt, view(), resting);
        sinceDot += dt;
        if (sinceDot > 0.09 && Math.abs(plane.vx) > 60) {
          sinceDot = 0;
          leaveDot(trail.current, plane);
        }
        if (gone(plane, view())) {
          plane = null;
          wait = 20 + Math.random() * 20;
        }
      }
      flight.current = plane;
      draw(plane, button.current, art.current);
      frame = requestAnimationFrame(tick);
    }

    window.addEventListener("pointermove", onMove);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, [from]);

  function down(event: ReactPointerEvent<HTMLButtonElement>) {
    const plane = flight.current;
    if (!plane || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = {
      dx: plane.x - event.clientX,
      dy: plane.y - event.clientY,
      start: { x: event.clientX, y: event.clientY },
      moved: false,
      trace: [],
    };
  }

  function move(event: ReactPointerEvent) {
    const held = grip.current;
    const plane = flight.current;
    if (!held || !plane) return;
    const { clientX: x, clientY: y, timeStamp: t } = event;
    if (Math.hypot(x - held.start.x, y - held.start.y) > 8) held.moved = true;
    held.trace = [...held.trace.slice(-4), { x, y, t }];
    if (!held.moved) return;
    const toX = x + held.dx;
    flight.current = {
      ...plane,
      x: toX,
      y: y + held.dy,
      vx: (toX - plane.x) * 30,
      vy: (y + held.dy - plane.y) * 30,
      spin: 0,
    };
  }

  function up(event: ReactPointerEvent) {
    const held = grip.current;
    const plane = flight.current;
    grip.current = null;
    if (!held || !plane) return;
    if (!held.moved) {
      onCatch({ x: event.clientX, y: event.clientY }, false);
      return;
    }
    // Thrown: it keeps the speed of the hand.
    const first = held.trace[0];
    const secs = Math.max(0.03, (event.timeStamp - first.t) / 1000);
    const vx = (event.clientX - first.x) / secs;
    const vy = (event.clientY - first.y) / secs;
    const speed = Math.hypot(vx, vy);
    const cap = speed > 1400 ? 1400 / speed : 1;
    playSound("throw");
    flight.current = {
      ...plane,
      vx: vx * cap,
      vy: vy * cap,
      dir: vx < 0 ? -1 : 1,
      spin: speed > 700 ? 360 : 0,
      interest: 0,
      patience: 0,
    };
  }

  return (
    <>
      <div className="planetrail" ref={trail} aria-hidden="true" />
      <button
        ref={button}
        type="button"
        className="plane"
        aria-label="Catch the paper plane"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          grip.current = null;
        }}
        onClick={(event) => {
          // Mouse and touch are handled above; this is Enter or Space.
          const plane = flight.current;
          if (event.detail === 0 && plane) onCatch(plane, true);
        }}
      >
        <span ref={art}>
          <PlaneArt />
        </span>
      </button>
    </>
  );
}

export function PlaneArt() {
  return (
    <svg viewBox="0 0 64 40" aria-hidden="true">
      <path d="M2 18 62 2 44 36 30 26Z" fill="#fffdf7" />
      <path d="M30 26 62 2 24 30 22 38Z" fill="#d3c9ae" />
      <path d="M2 18 62 2 24 30Z" fill="#efe7d3" />
    </svg>
  );
}

const between = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

function Note({
  text,
  at,
  keyboard,
  onFold,
  onToss,
}: {
  text: string;
  at: Point;
  keyboard: boolean;
  onFold: (from: Point) => void;
  onToss: (from: Point, side: Side) => void;
}) {
  const note = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const grip = useRef<{ start: Point; trace: Trace[]; creases: number } | null>(
    null,
  );
  const [side, setSide] = useState<Side | 0>(0);
  // It opens where it was caught, with room to drag it either way.
  const [place] = useState(() => ({
    left: between(at.x - 140, 12, window.innerWidth - 292),
    top: between(at.y - 40, 80, window.innerHeight - 260),
  }));
  const home = { x: place.left + 140, y: place.top + 60 };

  useEffect(() => {
    if (keyboard) first.current?.focus();
  }, [keyboard]);

  function shape(dx: number, dy: number) {
    const sheet = note.current;
    const inner = paper.current;
    if (!sheet || !inner) return 0;
    const amount = crumpleAmount(dx);
    sheet.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * 0.12}deg) scale(${1 - amount * 0.6})`;
    sheet.style.setProperty("--crumple", String(amount));
    inner.style.clipPath = amount > 0.02 ? crumpleShape(amount) : "";
    return amount;
  }

  function down(event: ReactPointerEvent<HTMLDivElement>) {
    const onButton = (event.target as Element).closest("button");
    if (onButton || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.remove("back");
    grip.current = {
      start: { x: event.clientX, y: event.clientY },
      trace: [],
      creases: 0,
    };
  }

  function move(event: ReactPointerEvent) {
    const held = grip.current;
    if (!held) return;
    const { clientX: x, clientY: y, timeStamp: t } = event;
    held.trace = [...held.trace.slice(-4), { x, y, t }];
    const dx = x - held.start.x;
    const amount = shape(dx, y - held.start.y);
    const creases =
      amount > 0.8 ? 3 : amount > 0.45 ? 2 : amount > 0.15 ? 1 : 0;
    if (creases > held.creases) playSound("crumple");
    held.creases = creases;
    setSide(dx < -24 ? -1 : dx > 24 ? 1 : 0);
  }

  function up(event: ReactPointerEvent) {
    const held = grip.current;
    grip.current = null;
    if (!held) return;
    const { clientX: x, clientY: y } = event;
    const dx = x - held.start.x;
    if (Math.hypot(dx, y - held.start.y) < 8) {
      onFold(home);
      return;
    }
    const since = held.trace[0];
    const secs = since ? Math.max(0.03, (event.timeStamp - since.t) / 1000) : 1;
    const vx = since ? (x - since.x) / secs : 0;
    if (shouldThrow({ dx, vx, x }, window.innerWidth)) {
      onToss({ x, y }, dx < 0 ? -1 : 1);
      return;
    }
    putBack();
  }

  // Not far enough: it smooths out again.
  function putBack() {
    grip.current = null;
    note.current?.classList.add("back");
    shape(0, 0);
    setSide(0);
  }

  return (
    <>
      <div
        ref={note}
        className="planenote"
        role="dialog"
        aria-label="Note from the paper plane"
        style={place}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={putBack}
        onKeyDown={(event) => {
          if (event.key === "Escape") onFold(home);
        }}
      >
        <div className="slip" ref={paper}>
          <p>{text}</p>
          <small>
            Had enough of me? Drag this note off to one side and throw it away.
          </small>
          <div className="choices">
            <button ref={first} type="button" onClick={() => onFold(home)}>
              let it fly
            </button>
            <button
              type="button"
              onClick={() => {
                playSound("crumple");
                onToss(home, 1);
              }}
            >
              bin it
            </button>
          </div>
        </div>
      </div>
      {side !== 0 ? <Bin side={side} /> : null}
    </>
  );
}

function Toss({
  from,
  side,
  onDone,
}: {
  from: Point;
  side: Side;
  onDone: () => void;
}) {
  const ball = useRef<HTMLSpanElement>(null);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    const element = ball.current;
    if (!element) return;
    const to = {
      x: side === -1 ? 58 : window.innerWidth - 58,
      y: window.innerHeight - 76,
    };
    const throwIt = element.animate(
      tossArc(from, to).map((frame) => ({
        transform: `translate(${frame.x - 28}px, ${frame.y - 28}px) rotate(${frame.turn}deg)`,
        offset: frame.offset,
      })),
      { duration: 820, fill: "forwards" },
    );
    let timer = 0;
    throwIt.onfinish = () => {
      playSound("bin");
      setLanded(true);
      timer = window.setTimeout(onDone, 2800);
    };
    return () => {
      throwIt.cancel();
      window.clearTimeout(timer);
    };
  }, [from, side, onDone]);

  return (
    <>
      <span
        ref={ball}
        className={landed ? "ball in" : "ball"}
        aria-hidden="true"
      >
        <svg viewBox="0 0 48 48">
          <path
            d="M10 8 22 3 34 7 44 17 41 30 45 36 32 45 20 42 9 43 4 30 9 22 3 15Z"
            fill="#fffdf7"
            stroke="#a99e84"
            strokeWidth="1.5"
          />
          <path
            d="M10 8 20 18 34 7M20 18 9 22M20 18 30 28 41 30M30 28 20 42M30 28 44 17M32 45 30 28"
            fill="none"
            stroke="#c9bfa6"
            strokeWidth="1.5"
          />
        </svg>
      </span>
      <Bin side={side} hit={landed} />
      <p className={side === -1 ? "binsay left" : "binsay right"} role="status">
        {landed ? "Nice shot. No more planes this visit." : ""}
      </p>
    </>
  );
}

function Bin({ side, hit = false }: { side: Side; hit?: boolean }) {
  return (
    <svg
      className={`bin ${side === -1 ? "left" : "right"}${hit ? " hit" : ""}`}
      viewBox="0 0 84 96"
      aria-hidden="true"
    >
      <path d="M10 18h64L66 92H18Z" fill="#3a3733" />
      <path
        d="M14 30 62 90M28 22 68 70M70 30 22 90M56 22 16 70M44 22 70 52M40 22 14 52"
        stroke="#8d877c"
        strokeWidth="2"
      />
      <ellipse cx="42" cy="18" rx="34" ry="9" fill="#1d1b18" />
      <ellipse
        cx="42"
        cy="18"
        rx="34"
        ry="9"
        fill="none"
        stroke="#b5ae9f"
        strokeWidth="4"
      />
      <path d="M18 92h48" stroke="#b5ae9f" strokeWidth="4" />
    </svg>
  );
}
