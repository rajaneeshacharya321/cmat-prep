import type { ContentFile, ContentProblem } from "./content-check";
import { planSeed, type SeedTest } from "./test-seed";

// Checks content/tests/*.json the way content:seed will read them, so a bad
// definition fails in content:check, before any SQL is made (BACKEND.md box 16).
// The rules themselves live in planSeed; this adds the one thing it does not:
// every problem says how to fix it.

export type DefinitionReport = {
  /** How many definition files were read. */
  definitions: number;
  tests: SeedTest[];
  problems: ContentProblem[];
  /** Not failures: the seed copes, but a person should know. */
  warnings: string[];
};

const FIXES: [RegExp, string][] = [
  [/not valid JSON/, "open the file and fix the commas, quotes or brackets"],
  [
    /^slug\b.*already used/,
    "give each test its own slug (lower-case words joined by hyphens)",
  ],
  [/^slug:/, "edit the slug in this file to match that pattern"],
  [
    /no valid record has this id/,
    "correct the id, or fix the question record it points to (npm run content:check)",
  ],
  [
    /the id is used more than once/,
    "make the question ids unique across content/ before using them in a test",
  ],
  [/is listed twice/, "list each question once"],
  [/is retired/, "remove it from the test, or give it a replacement question"],
  [
    /Unrecognized key/,
    "remove the extra key or fix its spelling (allowed: slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published, questions)",
  ],
  [/after expanding passage sets/, "split the test into two smaller tests"],
  [/null character/, "remove the invisible character from the question text"],
  [
    /cannot store|not a finite number|unit longer/,
    "use a smaller number or a shorter unit in the question record",
  ],
  [/Invalid input|Required|expected/i, "set the field to the right type"],
];

function withFix(problem: ContentProblem): ContentProblem {
  const hit = FIXES.find(([pattern]) => pattern.test(problem.message));
  return hit
    ? { path: problem.path, message: `${problem.message}. Fix: ${hit[1]}` }
    : {
        path: problem.path,
        message: `${problem.message}. Fix: read the message, then see docs/CONTENT.md`,
      };
}

export function checkTestDefinitions(
  definitionFiles: ContentFile[],
  contentFiles: ContentFile[],
  today: string,
): DefinitionReport {
  // A content folder may hold no tests yet: that is not a problem.
  if (definitionFiles.length === 0) {
    return { definitions: 0, tests: [], problems: [], warnings: [] };
  }
  const plan = planSeed(definitionFiles, contentFiles, { today });
  if (!plan.ok) {
    return {
      definitions: definitionFiles.length,
      tests: [],
      problems: plan.problems.map(withFix),
      warnings: [],
    };
  }
  return {
    definitions: definitionFiles.length,
    tests: plan.tests,
    problems: [],
    warnings: plan.notes,
  };
}
