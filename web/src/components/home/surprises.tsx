import { useEffect, useRef, useState, type CSSProperties } from "react";

import { playSound, type Sound } from "@/lib/sound";
import type { SurpriseId } from "@/lib/surprises";

import { PlaneArt } from "./paper-plane";
import "./surprises.css";

type Cues = readonly (readonly [number, Sound])[];

// Sounds in step with an animation; dropped if the surprise is replaced.
function useCues(cues: Cues) {
  useEffect(() => {
    const ids = cues.map(([ms, sound]) =>
      window.setTimeout(() => playSound(sound), ms),
    );
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [cues]);
}

const PAWS = 14;
const CAT_CUES: Cues = [
  ...Array.from({ length: 7 }, (_, i) => [i * 440, "pat"] as const),
  [3900, "meow"],
];

function Cat() {
  useCues(CAT_CUES);
  return (
    <div aria-hidden="true">
      {Array.from({ length: PAWS }, (_, i) => {
        const along = i / (PAWS - 1);
        const left = i % 2;
        return (
          <svg
            key={i}
            className="fx-paw"
            viewBox="0 0 40 40"
            style={{
              left: `${6 + along * 80 + left * 2}vw`,
              top: `${84 - along * 66 + left * 5}vh`,
              animationDelay: `${i * 220}ms`,
            }}
          >
            <ellipse cx="20" cy="27" rx="10" ry="9" />
            <circle cx="7" cy="17" r="4.5" />
            <circle cx="15" cy="9" r="4.5" />
            <circle cx="26" cy="9" r="4.5" />
            <circle cx="34" cy="17" r="4.5" />
          </svg>
        );
      })}
      <svg className="fx-peek" viewBox="0 0 160 112">
        <path
          d="M28 112C22 70 30 46 36 38L34 6l30 22q16-5 32 0l30-22-2 32c6 8 14 32 8 74Z"
          fill="#1d1b18"
          stroke="#fffdf7"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <g className="fx-eyes">
          <ellipse cx="58" cy="60" rx="11" ry="13" fill="#ffd84a" />
          <ellipse cx="102" cy="60" rx="11" ry="13" fill="#ffd84a" />
          <ellipse cx="59" cy="61" rx="3" ry="10" fill="#1d1b18" />
          <ellipse cx="101" cy="61" rx="3" ry="10" fill="#1d1b18" />
        </g>
        <path d="M74 77h12l-6 7Z" fill="#f4a6b7" />
        <path
          d="M80 84q-4 8-11 4M80 84q4 8 11 4M62 80 30 74M62 86 32 92M98 80l32-6M98 86l30 6"
          fill="none"
          stroke="#fffdf7"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <ellipse cx="48" cy="110" rx="16" ry="9" fill="#fffdf7" />
        <ellipse cx="112" cy="110" rx="16" ry="9" fill="#fffdf7" />
      </svg>
    </div>
  );
}

// Things only the torch can find.
const FINDS = [
  { text: "you found me ★", left: "7vw", top: "34vh" },
  { text: "studying by torchlight: respect.", left: "66vw", top: "66vh" },
  { text: "the cat did it.", left: "10vw", top: "80vh" },
];

function Blackout() {
  const dark = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);

  useEffect(() => {
    function aim(event: PointerEvent) {
      dark.current?.style.setProperty("--tx", `${event.clientX}px`);
      dark.current?.style.setProperty("--ty", `${event.clientY}px`);
    }
    window.addEventListener("pointermove", aim);
    window.addEventListener("pointerdown", aim);
    playSound("dark");
    const back = window.setTimeout(() => playSound("chime"), 8000);
    const end = window.setTimeout(() => setOver(true), 8600);
    return () => {
      window.removeEventListener("pointermove", aim);
      window.removeEventListener("pointerdown", aim);
      window.clearTimeout(back);
      window.clearTimeout(end);
    };
  }, []);

  if (over) return null;
  return (
    <div aria-hidden="true">
      {FINDS.map(({ text, left, top }) => (
        <p key={text} className="fx-find" style={{ left, top }}>
          {text}
        </p>
      ))}
      <div className="fx-dark" ref={dark}>
        <p>Load shedding!</p>
      </div>
    </div>
  );
}

const CHIYA_CUES: Cues = [[720, "clink"]];

function Chiya() {
  useCues(CHIYA_CUES);
  return (
    <div className="fx-chiya" aria-hidden="true">
      <svg className="fx-ring" viewBox="0 0 90 90">
        <circle cx="45" cy="45" r="33" strokeWidth="5" />
        <circle cx="47" cy="43" r="35" strokeWidth="1.5" />
        <circle cx="80" cy="66" r="3" className="drop" />
      </svg>
      <svg className="fx-glass" viewBox="0 0 90 90">
        <circle cx="45" cy="45" r="36" fill="rgb(255 255 255 / 55%)" />
        <circle cx="45" cy="45" r="29" fill="#b8763a" />
        <circle cx="45" cy="45" r="29" fill="none" stroke="#e7c393" />
        <path
          d="M22 33a27 27 0 0 1 20-17"
          fill="none"
          stroke="#fff"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <g className="fx-steam" fill="none" stroke="#fffdf7" strokeWidth="3">
          <path d="M36 52q-8-9 0-18t0-18" />
          <path d="M52 56q-8-9 0-18t0-18" />
        </g>
      </svg>
    </div>
  );
}

const FORMATION = [
  [0, 0],
  [-90, -52],
  [-90, 52],
  [-180, -104],
  [-180, 104],
];
const SQUADRON_CUES: Cues = [
  [0, "throw"],
  [450, "throw"],
  [900, "throw"],
];

function Squadron() {
  useCues(SQUADRON_CUES);
  return (
    <div className="fx-squadron" aria-hidden="true">
      {FORMATION.map(([x, y]) => (
        <span key={`${x} ${y}`} style={{ left: x, top: y }}>
          <PlaneArt />
        </span>
      ))}
      <b>you’ve got this ★</b>
    </div>
  );
}

// Where the stars land, in percent of the sheet.
const STARS = [
  [9, 4],
  [68, 2],
  [90, 17],
  [2, 33],
  [55, 24],
  [86, 47],
  [6, 62],
  [78, 72],
  [36, 90],
];
const STAR_CUES: Cues = STARS.map((_, i) => [120 + i * 140, "pop"] as const);

function Stars() {
  useCues(STAR_CUES);
  return (
    <div aria-hidden="true">
      {STARS.map(([x, y], i) => (
        <svg
          key={`${x} ${y}`}
          className="fx-star"
          viewBox="0 0 48 48"
          style={
            {
              left: `${x}%`,
              top: `${y}%`,
              "--in": `${i * 140}ms`,
              "--tilt": `${((i * 47) % 40) - 20}deg`,
            } as CSSProperties
          }
        >
          <path d="m24 3 6 14 15 1-12 10 4 15-13-8-13 8 4-15L3 18l15-1Z" />
        </svg>
      ))}
    </div>
  );
}

export function Surprise({ id }: { id: SurpriseId }) {
  if (id === "cat") return <Cat />;
  if (id === "dark") return <Blackout />;
  if (id === "chiya") return <Chiya />;
  if (id === "squadron") return <Squadron />;
  return <Stars />;
}
