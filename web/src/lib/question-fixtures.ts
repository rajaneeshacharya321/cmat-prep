/**
 * Sound example records for tests. Every function returns a fresh copy, so a
 * test may change it, and break it to show that the schema catches it.
 */

const base = {
  language: "en",
  source: { kind: "original" },
  status: "draft",
  author: "Test author",
  reviewer: null,
  reviewed_on: null,
};

const CHOICE = {
  ...base,
  id: "QA-9001",
  type: "single_choice",
  section: "quantitative",
  topic: "percentages-profit-loss",
  difficulty: 2,
  target_time_sec: 60,
  stem: "A trader buys an item for 200 and sells it for 250. What is the profit percentage?",
  options: [
    { key: "A", text: "20%" },
    { key: "B", text: "25%" },
    { key: "C", text: "50%" },
    { key: "D", text: "80%" },
  ],
  answer: "B",
  explanation: {
    answer_line: "The profit is 25%.",
    method: ["Profit = 250 - 200 = 50.", "50 / 200 x 100 = 25%."],
    why_not: {
      A: "Divides the profit by the selling price instead of the cost price.",
      C: "50 is the profit amount, not the percentage.",
      D: "80% is the cost as a share of the selling price.",
    },
  },
};

const NUMERIC = {
  ...base,
  id: "QA-9002",
  type: "numeric",
  section: "quantitative",
  topic: "time-and-work",
  difficulty: 2,
  target_time_sec: 75,
  stem: "One tap fills a tank in 6 hours and another in 3 hours. How many hours do both take together?",
  answer: 2,
  tolerance: 0.01,
  unit: "hours",
  explanation: {
    answer_line: "Both taps take 2 hours.",
    method: ["1/6 + 1/3 = 1/2 of the tank per hour.", "1 / (1/2) = 2 hours."],
  },
};

function passageQuestion(id: string, stem: string, answer: "A" | "B") {
  const reason = "The passage does not say this.";
  return {
    id,
    difficulty: 2,
    target_time_sec: 45,
    stem,
    options: [
      { key: "A", text: `${stem} Option one.` },
      { key: "B", text: `${stem} Option two.` },
      { key: "C", text: `${stem} Option three.` },
      { key: "D", text: `${stem} Option four.` },
    ],
    answer,
    explanation: {
      answer_line: `The answer is ${answer}.`,
      method: ["Find the sentence in the passage.", "Match it to the option."],
      why_not: { [answer === "A" ? "B" : "A"]: reason, C: reason, D: reason },
    },
  };
}

const PASSAGE_SET = {
  ...base,
  id: "QS-9001",
  type: "passage_set",
  section: "verbal",
  topic: "reading-comprehension",
  passage:
    "Hill towns depend on one road. A landslide that blocks it makes goods scarce within days.",
  questions: [
    passageQuestion("QA-9003", "Why do goods become scarce?", "A"),
    passageQuestion("QA-9004", "What does the road carry?", "B"),
  ],
};

function copy(value: unknown) {
  return JSON.parse(JSON.stringify(value));
}

export const goodChoice = () => copy(CHOICE);
export const goodNumeric = () => copy(NUMERIC);
export const goodPassageSet = () => copy(PASSAGE_SET);
