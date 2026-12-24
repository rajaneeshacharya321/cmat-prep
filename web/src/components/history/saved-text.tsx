import { parseExplanation } from "@/lib/exam-screen";
import type { SavedQuestion } from "@/lib/saved-questions-api";

const LETTERS = ["A", "B", "C", "D"];

export function SavedText({ question }: { question: SavedQuestion }) {
  const why = parseExplanation(question.explanation);
  const answer =
    question.kind === "numeric"
      ? `${question.correctNumber ?? "not available"} ${question.unit ?? ""}`
      : question.correct === null
        ? "not available"
        : LETTERS[question.correct];
  return (
    <>
      <p className="xm-stem">{question.stem}</p>
      {question.options.length ? (
        <ul>
          {question.options.map((option, i) => (
            <li key={i}>
              {LETTERS[i]}. {option}
            </li>
          ))}
        </ul>
      ) : null}
      <details>
        <summary>Show the answer</summary>
        <p>Correct: {answer}</p>
        {why ? (
          <>
            <p>{why.answer_line}</p>
            <ul>
              {why.method.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ul>
          </>
        ) : null}
      </details>
    </>
  );
}
