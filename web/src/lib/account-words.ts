// Shared by the /account page and the API. Kept apart from account-data.ts so
// that the page does not pull the validation library into the browser (T-171).

// The words a student must send to delete. A stray POST, a prefetch or a script
// that forgot the body cannot erase an account's data by accident.
export const DELETE_CONFIRMATION = "delete my data";

// Closing the account removes the sign-in too, so it has its own words.
export const CLOSE_CONFIRMATION = "close my account";

export const EXPORT_FILENAME = "cmat-my-data.json";
