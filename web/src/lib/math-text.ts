import katex from "katex";

export type MathSegment =
  | { kind: "text"; value: string }
  | { kind: "math"; value: string; display: boolean; html: string };

const DELIMITED_MATH = /\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)/g;
const MAX_EXPRESSION_LENGTH = 2_000;
const MAX_INPUT_LENGTH = 20_000;

function renderExpression(value: string, display: boolean): string | null {
  if (!value.trim() || value.length > MAX_EXPRESSION_LENGTH) return null;
  try {
    return katex.renderToString(value, {
      displayMode: display,
      output: "htmlAndMathml",
      throwOnError: true,
      trust: false,
      maxExpand: 1_000,
      maxSize: 10,
      strict: "warn",
    });
  } catch {
    return null;
  }
}

/** Parse explicit KaTeX delimiters; all surrounding text stays plain React text. */
export function mathSegments(input: string): MathSegment[] {
  const source = input.slice(0, MAX_INPUT_LENGTH);
  const segments: MathSegment[] = [];
  let cursor = 0;

  for (const match of source.matchAll(DELIMITED_MATH)) {
    const index = match.index ?? 0;
    const raw = match[0];
    const display = raw.startsWith("\\[");
    const value = match[1] ?? match[2] ?? "";
    if (index > cursor) {
      segments.push({ kind: "text", value: source.slice(cursor, index) });
    }
    const html = renderExpression(value, display);
    segments.push(
      html === null
        ? { kind: "text", value: raw }
        : { kind: "math", value, display, html },
    );
    cursor = index + raw.length;
  }

  if (cursor < source.length) {
    segments.push({ kind: "text", value: source.slice(cursor) });
  }
  if (source.length < input.length) {
    segments.push({ kind: "text", value: input.slice(MAX_INPUT_LENGTH) });
  }
  return segments.length ? segments : [{ kind: "text", value: input }];
}
