type Asked = {
  category: string;
  prompt: string;
  options: readonly string[];
  answer: number;
  note: string;
};

// One question answered on the desk: pick an option, see the right one and why.
export function Question({
  question,
  picked,
  onPick,
}: {
  question: Asked;
  picked: number | null;
  onPick: (option: number) => void;
}) {
  const mark = (i: number) => {
    if (picked === null) return undefined;
    if (i === question.answer) return "right";
    return i === picked ? "wrong" : undefined;
  };
  return (
    <>
      <p>
        <small>{question.category}</small>
        <strong>{question.prompt}</strong>
      </p>
      <div role="group" aria-label="Options">
        {question.options.map((option, i) => (
          <button
            key={option}
            type="button"
            aria-disabled={picked !== null}
            data-mark={mark(i)}
            onClick={() => picked === null && onPick(i)}
          >
            {option}
          </button>
        ))}
      </div>
      <p role="status">
        {picked !== null &&
          `${picked === question.answer ? "Right." : `Not quite. The answer is ${question.options[question.answer]}.`} ${question.note}`}
      </p>
    </>
  );
}
