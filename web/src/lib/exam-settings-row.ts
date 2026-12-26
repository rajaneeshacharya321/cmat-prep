import {
  type ExamSection,
  type MockFormat,
  validateMockFormat,
} from "./exam-settings";

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function readSections(value: unknown): ExamSection[] | null {
  if (!Array.isArray(value)) return null;
  const sections: ExamSection[] = [];
  for (const item of value) {
    if (!isRow(item)) return null;
    const id = item.id;
    const name = item.name;
    const questions = finiteNumber(item.questions);
    if (
      typeof id !== "string" ||
      !id.trim() ||
      typeof name !== "string" ||
      !name.trim() ||
      questions === null ||
      !Number.isInteger(questions) ||
      questions <= 0
    ) {
      return null;
    }
    sections.push({ id, name, questions });
  }
  return sections;
}

/**
 * Map the snake_case JSON returned by get_exam_settings() to the app's
 * camelCase format. Invalid, unexpected or non-CMAT rows return null so the
 * caller can safely use the documented provisional fallback.
 */
export function mapExamSettingsRow(value: unknown): MockFormat | null {
  if (!isRow(value) || value.exam !== "cmat") return null;

  const status = value.status;
  if (status !== "verified" && status !== "reported") return null;

  const label = value.label;
  const checkedOn = value.checked_on;
  const sources = value.sources;
  const sections = readSections(value.sections);
  const durationMinutes = finiteNumber(value.duration_minutes);
  const marksPerCorrect = finiteNumber(value.marks_per_correct);
  const marksLostPerWrong = finiteNumber(value.marks_lost_per_wrong);

  if (
    (label !== null && typeof label !== "string") ||
    typeof checkedOn !== "string" ||
    !Array.isArray(sources) ||
    !sources.every(
      (source) => typeof source === "string" && source.trim().length > 0,
    ) ||
    sections === null ||
    durationMinutes === null ||
    marksPerCorrect === null ||
    marksLostPerWrong === null
  ) {
    return null;
  }

  const format: MockFormat = {
    status,
    label,
    checkedOn,
    sources,
    durationMinutes,
    sections,
    marksPerCorrect,
    marksLostPerWrong,
  };
  return validateMockFormat(format).length === 0 ? format : null;
}
