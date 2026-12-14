// The pencil, the red pen and where something sits on a sheet. Shared by the
// home page and the test screens (T-117, D-032).

// Where an element sits inside the sheet, ignoring tilt and scale.
export function placeIn(element: HTMLElement, sheet: HTMLElement) {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = element;
  while (node && node !== sheet) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

export function Pencil() {
  return (
    <svg viewBox="0 0 26 220">
      <rect x="3" y="0" width="20" height="28" rx="6" fill="#F4A6B7" />
      <rect x="3" y="24" width="20" height="12" fill="#B9B9B9" />
      <rect x="3" y="36" width="20" height="138" fill="#FFD23F" />
      <path d="M3 174h20l-10 46z" fill="#E8C9A0" />
      <path d="M10 207h6l-3 13z" fill="#25231F" />
    </svg>
  );
}

export function RedPen() {
  return (
    <svg viewBox="0 0 22 200">
      <rect x="3" y="0" width="16" height="34" rx="7" fill="#8F1414" />
      <rect x="3" y="28" width="16" height="140" fill="#D62222" />
      <rect x="15" y="8" width="4" height="50" rx="2" fill="#EDE8DD" />
      <rect x="3" y="134" width="16" height="34" fill="#8F1414" />
      <path d="M3 168h16l-6 24h-4z" fill="#D9D4C9" />
      <path d="M9 192h4l-2 8z" fill="#C81E1E" />
    </svg>
  );
}
