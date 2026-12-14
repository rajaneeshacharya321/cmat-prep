// Whether the animations play, for every page (D-028). It lived in the home
// page; the test screens share it now (T-117, D-032).

export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// The show is on by default, also on devices that ask for less motion (D-028,
// for the preview: revisit before launch). Those visitors get a switch, and
// the choice is remembered.
const PLAY_KEY = "cmat-play-animations";
const playWatchers = new Set<() => void>();
let playChoice: boolean | null = null;

export function watchMotion(notify: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

export function watchPlay(notify: () => void) {
  function onStorage() {
    playChoice = null;
    notify();
  }
  playWatchers.add(notify);
  window.addEventListener("storage", onStorage);
  return () => {
    playWatchers.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

export function readPlay(): boolean {
  if (playChoice === null) {
    try {
      playChoice = window.localStorage.getItem(PLAY_KEY) !== "no";
    } catch {
      playChoice = true;
    }
  }
  return playChoice;
}

export function savePlay(on: boolean) {
  playChoice = on;
  try {
    window.localStorage.setItem(PLAY_KEY, on ? "yes" : "no");
  } catch {
    // Storage is blocked: the choice lasts until the tab closes.
  }
  playWatchers.forEach((notify) => notify());
}

export function scrollBehavior(): ScrollBehavior {
  return reducedMotion() && !readPlay() ? "auto" : "smooth";
}
