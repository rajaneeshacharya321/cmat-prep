// WCAG 2.2 contrast for the colour forms used in our CSS: hex and oklch.

export type Rgb = { r: number; g: number; b: number; a: number };

const toLinear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Returns linear-light sRGB channels (0 to 1) and alpha. */
export function parseColor(value: string): Rgb {
  const text = value.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
  if (hex) {
    const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
    const [r, g, b] = [0, 2, 4].map((i) =>
      toLinear(parseInt(full.slice(i, i + 2), 16) / 255),
    );
    return { r, g, b, a: 1 };
  }

  const ok =
    /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+)%)?\s*\)$/.exec(
      text,
    );
  if (ok) {
    const [L, C, H] = [ok[1], ok[2], ok[3]].map(Number);
    const x = C * Math.cos((H * Math.PI) / 180);
    const y = C * Math.sin((H * Math.PI) / 180);
    const l = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3;
    const m = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3;
    const s = (L - 0.0894841775 * x - 1.291485548 * y) ** 3;
    return {
      r: clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      g: clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      b: clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
      a: ok[4] === undefined ? 1 : Number(ok[4]) / 100,
    };
  }

  throw new Error(`Unsupported colour: ${value}`);
}

const luminance = (c: Rgb) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** Contrast ratio of an opaque text colour on an opaque background. */
export function contrast(text: string, background: string): number {
  const a = parseColor(text);
  const b = parseColor(background);
  if (a.a < 1 || b.a < 1) throw new Error("Only opaque colours are supported");
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

/** Custom properties of the first rule whose selector line is exactly `selector`. */
export function readTokens(
  css: string,
  selector: string,
): Record<string, string> {
  const lines = css.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `${selector} {`);
  if (start < 0) throw new Error(`No rule for ${selector}`);
  const tokens: Record<string, string> = {};
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "}") break;
    const found = /^\s*(--[\w-]+):\s*([^;]+);/.exec(line);
    if (found) tokens[found[1]] = found[2].trim();
  }
  return tokens;
}
