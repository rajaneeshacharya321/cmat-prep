// Which changes are worth a round with the account. The watchers also pass on
// the browser's "storage" event, which another tab raises for any key: each
// answer ticked on the sample test there would sync everything here.
import { SHEETS_KEY } from "./desk";
import { EXAM_DATE_AT_KEY, EXAM_DATE_KEY } from "./exam-date";
import { MISTAKES_DONE_KEY, MISTAKES_KEY } from "./mistake-notebook";
import { STUDY_PROFILE_KEY } from "./study-profile";

const SYNCED_KEYS: readonly string[] = [
  SHEETS_KEY,
  EXAM_DATE_KEY,
  EXAM_DATE_AT_KEY,
  MISTAKES_KEY,
  MISTAKES_DONE_KEY,
  STUDY_PROFILE_KEY,
];

// Events from this page and "online" carry no key and always count. A null key
// is the whole storage being cleared.
export function needsSync(event?: object): boolean {
  if (!event || !("key" in event)) return true;
  const { key } = event;
  return key === null || (typeof key === "string" && SYNCED_KEYS.includes(key));
}
