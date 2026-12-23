# CMAT Prep

A preparation website for the CMAT, the management entrance test in Nepal. Built with Next.js, TypeScript and Supabase.

> Status: in development. This is not an official Tribhuvan University site.

## Why this exists

Reading notes is not the same as sitting a paper. Practice helps most when it looks like the real thing and shows you where you lose marks. CMAT Prep is being built to do both.

## Features

- A sample test with a candidate card, an OMR-style answer sheet and a plain exam view
- Marking, with results by category and your weakest one pointed out
- A desk that keeps your sheets in your own browser, with a study plan, an exam-date countdown and a mistake notebook
- Optional accounts, with a page to download or delete what your account holds
- Draft study guides under `/guides`, kept out of search engines until they are reviewed
- A question format with a checker, CSV import and review sheets, so questions can be reviewed before they go live

## Install

You need Git and a current LTS release of [Node.js](https://nodejs.org/).

```
git clone https://github.com/rajaneeshacharya321/cmat-prep.git
cd cmat-prep/web
npm install
npm run dev
```

Then open <http://localhost:3000>.

Checks: `npm run lint`, `npm run typecheck`, `npm test` and `npm run content:check`.

## How to use

1. Open <http://localhost:3000/sample> for the sample test.
2. Mark your answers on the answer sheet.
3. Hand in the sheet to have it checked.
4. Read your results by category and work on the weakest one.

Accounts are off by default, so both sign-in buttons open the guest desk. To turn them on, create a [Supabase](https://supabase.com/) project, enable the Google provider if you want it, add `http://localhost:3000/auth/callback` to its redirect URLs, and put these two values in `web/.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

Use the publishable key only, never a secret or service-role key. With both values set, the sign-in page offers Google and an email link.

To keep study data with the account, run every file in [`supabase/migrations`](supabase/migrations) once, in filename order, in the Supabase SQL editor. Each student can reach only their own rows. If a table is missing or the connection fails, your sheets stay in the browser. The candidate details on the question paper are never sent anywhere.

`supabase/optional` holds a scheduled job that closes overdue attempts.

## Layout

| Folder | What it is |
|---|---|
| `web/` | the website |
| `content/` | the question record format and a few unreviewed samples. The real question bank is not in this repository. |
| `supabase/` | database migrations |

## License

[MIT](LICENSE), copyright 2026 Rajaneesh Acharya.
