# content/

Question records in the shared schema (docs/CONTENT.md section 2). The schema is
web/src/lib/question-schema.ts. Check the files from web/ with
`npm run content:check`: it reads every .json file under content/.

- samples/ holds five records that show the format. They are AI drafts that no
  human has reviewed, so they are not for publication (D-018).
- The real question bank never goes into the public repo (D-019, D-010). Keep
  working files in content/drafts/ or content/bank/: git ignores both, and the
  same check still reads them.
- templates/import-template.csv is the spreadsheet template (see below).

## Write questions in a spreadsheet

Run these from web/.

1. `npm run content:import -- --template my-questions.csv` writes the template
   (the column names and four example rows) to a new file. It never replaces a
   file that exists.
2. Fill it in with one row per question and save it as "CSV (comma delimited)".
   The first row holds the column names. An empty optional cell means absent.
3. You write the ids. `npm run content:stats` prints the next free ones.
4. `npm run content:import -- my-questions.csv --dry-run` checks everything and
   writes nothing. Without `--dry-run` it writes one file per question (or per
   passage set) to content/drafts/<id>.json. `--into bank` writes to
   content/bank/ instead, and `--content <folder>` points at another content
   folder.

It is all or nothing: one problem and no file is written. Each problem names its
row and column, for example `row 4, column why_not_b: explain why option B is
wrong`. Every record goes through the same schema as `content:check`, and ids
and repeated questions are checked against everything already in content/. When
files were written, the importer then runs the same check over all of content/.

### Columns

| Column                                  | What to write                                                                                       |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `id`                                    | Required. QA-0001 style, never reused. The next free one comes from `content:stats`.                |
| `set_id`                                | Passage sets only: QS-0001 style. Rows with the same set_id are one set (2 to 8 questions).         |
| `type`                                  | Empty for single choice, `numeric` for a number answer. Leave it empty on a row with a set_id.      |
| `section`                               | Required: verbal, quantitative, logical or general-awareness.                                       |
| `topic`, `subtopic`                     | Topic is required. Subtopic is optional.                                                            |
| `difficulty`, `target_time_sec`         | Required whole numbers: difficulty 1 to 5, time in seconds (10 to 600).                             |
| `stem`                                  | Required: the question.                                                                             |
| `option_a` to `option_d`                | Single choice and passage rows: all four.                                                           |
| `answer`                                | Required: A to D, or the number on a numeric row (no commas, units or "%").                         |
| `tolerance`, `unit`                     | Numeric rows only. Tolerance is required there, unit is optional.                                   |
| `answer_line`                           | Required: the one-line answer.                                                                      |
| `method`                                | Required: 1 to 5 steps, one step per line inside the cell.                                          |
| `why_not_a` to `why_not_d`              | Choice rows: one for each wrong option, none for the right one.                                     |
| `shortcut`, `trap`, `concept_link`      | Optional.                                                                                           |
| `passage`                               | Passage sets only: the passage, written once.                                                       |
| `language`                              | `en` or `ne`. Empty means en.                                                                       |
| `source_kind`, `source_note`            | original, adapted, licensed or past-paper (empty means original). Any other kind needs a note.      |
| `status`                                | Empty means draft. expert_reviewed and published need a reviewer and a date (D-018).                |
| `author`                                | Required.                                                                                           |
| `reviewer`, `reviewed_on`               | A name and a date as YYYY-MM-DD. Empty when nobody has reviewed it.                                 |
| `valid_until`, `source_url`             | Dates as YYYY-MM-DD and a full web address. General awareness needs both.                           |

For a passage set, section, topic, subtopic, language, source, status, author,
reviewer, reviewed_on, valid_until, source_url and passage are read once, from
the first row that has a value. Leave them empty in the later rows: a different
value in a later row is a problem.

## Count what is there

`npm run content:stats` (add `-- --json` for JSON, or `-- <folder>` for another
folder) counts the questions in content/: by status and section, by topic,
difficulty, type, source and language, how many a named human has checked, the
records past their valid_until date, and the next free ids. A record that fails
the schema is left out of the counts, so run `content:check` as well.
