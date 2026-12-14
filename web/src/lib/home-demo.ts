// Demo questions for the home page answer sheet (T-027).
//
// These are AI drafts that no human has reviewed (D-018). Review or replace
// them before launch (T-028). Their answers ship to the browser on purpose:
// this is a toy. Real tests grade on the server (D-010, T-053).

export type DemoQuestion = {
  category: string;
  prompt: string;
  options: readonly [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  note: string;
};

// Which of the two questions in each group a sheet uses (0 or 1).
export type Pattern = readonly (0 | 1)[];

export type Deal = {
  pattern: Pattern;
  questions: readonly DemoQuestion[];
};

export type SheetResult = {
  score: number;
  total: number;
  weakest: string | null;
};

// Two questions per topic. A sheet takes one question from each group.
export const demoGroups: readonly (readonly [DemoQuestion, DemoQuestion])[] = [
  [
    {
      category: "Verbal",
      prompt: "Closest in meaning to “candid”?",
      options: ["Secretive", "Frank", "Harsh", "Polite"],
      answer: 1,
      note: "Candid means open and honest.",
    },
    {
      category: "Verbal",
      prompt: "Which spelling is correct?",
      options: ["Accomodate", "Acommodate", "Accommodate", "Acomodate"],
      answer: 2,
      note: "Two c’s and two m’s.",
    },
  ],
  [
    {
      category: "Quant",
      prompt:
        "After a 20% discount a shirt costs Rs 800. What was the original price?",
      options: ["Rs 960", "Rs 1,040", "Rs 1,600", "Rs 1,000"],
      answer: 3,
      note: "800 is 80% of the price, so 800 ÷ 0.8 = 1,000.",
    },
    {
      category: "Quant",
      prompt: "A train covers 150 km in 2.5 hours. What is its average speed?",
      options: ["50 km/h", "55 km/h", "60 km/h", "75 km/h"],
      answer: 2,
      note: "150 ÷ 2.5 = 60.",
    },
  ],
  [
    {
      category: "Logic",
      prompt: "Next number: 2, 6, 12, 20, ?",
      options: ["28", "30", "32", "36"],
      answer: 1,
      note: "The gaps grow 4, 6, 8, so the next gap is 10.",
    },
    {
      category: "Logic",
      prompt: "If CAT is coded DBU, how is DOG coded?",
      options: ["EPH", "DPH", "EOH", "FPI"],
      answer: 0,
      note: "Every letter moves one step forward.",
    },
  ],
  [
    {
      category: "General awareness",
      prompt: "Which of these is Nepal’s central bank?",
      options: [
        "Nepal Bank Limited",
        "Rastriya Banijya Bank",
        "Nepal Rastra Bank",
        "Nabil Bank",
      ],
      answer: 2,
      note: "Nepal Rastra Bank issues the currency and supervises banks.",
    },
    {
      category: "General awareness",
      prompt: "Where is the SAARC Secretariat?",
      options: ["Dhaka", "Kathmandu", "New Delhi", "Colombo"],
      answer: 1,
      note: "The SAARC Secretariat is in Kathmandu.",
    },
  ],
];

export function buildDeal(pattern: Pattern): Deal {
  return {
    pattern,
    questions: demoGroups.map((group, i) => group[pattern[i] === 1 ? 1 : 0]),
  };
}

// The sheet every visitor sees first. It is fixed on purpose: a random first
// deal would differ between the server and the browser.
export const firstDeal: Deal = buildDeal(demoGroups.map((): 0 | 1 => 0));

// A new random sheet that differs from the previous one.
export function dealSheet(
  previous: Pattern | null,
  random: () => number = Math.random,
): Deal {
  const pattern = demoGroups.map((): 0 | 1 => (random() < 0.5 ? 0 : 1));
  if (previous && pattern.every((choice, i) => choice === previous[i])) {
    const i = Math.min(
      demoGroups.length - 1,
      Math.floor(random() * demoGroups.length),
    );
    pattern[i] = pattern[i] === 0 ? 1 : 0;
  }
  return buildDeal(pattern);
}

// A blank answer counts as wrong. `weakest` is the topic of the first miss.
export function gradeSheet(
  questions: readonly DemoQuestion[],
  answers: readonly (number | null)[],
): SheetResult {
  let score = 0;
  let weakest: string | null = null;
  for (const [i, question] of questions.entries()) {
    if (answers[i] === question.answer) {
      score += 1;
    } else if (weakest === null) {
      weakest = question.category;
    }
  }
  return { score, total: questions.length, weakest };
}

export function verdictFor(result: SheetResult, name: string): string {
  const who = name.trim() ? `, ${name.trim()}` : "";
  const topic = (result.weakest ?? "").toLowerCase();
  if (result.score === result.total) {
    return `Full marks${who}! That was only the warm-up.`;
  }
  if (result.score * 2 >= result.total) {
    return `Not bad${who}. Look at ${topic} next.`;
  }
  return `Rough start${who}, but now you know where to begin: ${topic}.`;
}
