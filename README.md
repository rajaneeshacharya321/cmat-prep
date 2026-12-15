# CMAT Prep

A preparation website for the CMAT, the management entrance test in Nepal. Built with Next.js, TypeScript and Supabase.

> Status: in development. This is not an official Tribhuvan University site.

## Why this exists

Reading notes is not the same as sitting a paper. Practice helps most when it looks like the real thing and shows you where you lose marks. CMAT Prep is being built to do both.

## Features

- A sample test with a candidate card and an OMR-style answer sheet
- Marking, with results by category and your weakest one pointed out
- A guest desk that keeps your sheets in your own browser
- A question format with a checker, so questions can be reviewed before they go live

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

To keep sheets with the account, run [`supabase/migrations/20261215000000_sheets.sql`](supabase/migrations/20261215000000_sheets.sql) once in the Supabase SQL editor. It makes a `sheets` table where each person can read, add and delete only their own rows. Signed in, the site pulls your saved sheets into this browser, sends it the ones it lacks, and does the same after every sheet you hand in. If the table is missing or the connection fails, your sheets stay in the browser and nothing is lost.

Run [`supabase/migrations/20261215000100_profiles.sql`](supabase/migrations/20261215000100_profiles.sql) too if you want the exam date you typed to follow the account. When the browser and the account disagree, the newer change wins. The candidate details on the question paper are never sent anywhere.

## Layout

| Folder | What it is |
|---|---|
| `web/` | the website |
| `content/` | the question record format and a few unreviewed samples. The real question bank is not in this repository. |

## License

[MIT](LICENSE), copyright 2026 Rajaneesh Acharya.
