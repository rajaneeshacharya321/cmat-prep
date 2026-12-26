"use client";

import "katex/dist/katex.min.css";
import { mathSegments } from "@/lib/math-text";

export function MathText({ text }: { text: string }) {
  return (
    <>
      {mathSegments(text).map((segment, index) =>
        segment.kind === "text" ? (
          <span key={index} className="whitespace-pre-wrap">
            {segment.value}
          </span>
        ) : segment.display ? (
          <div
            key={index}
            className="my-2 overflow-x-auto text-center"
            dangerouslySetInnerHTML={{ __html: segment.html }}
          />
        ) : (
          <span
            key={index}
            className="inline-block max-w-full align-middle"
            dangerouslySetInnerHTML={{ __html: segment.html }}
          />
        ),
      )}
    </>
  );
}
