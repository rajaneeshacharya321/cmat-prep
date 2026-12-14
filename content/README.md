# content/

Question records in the shared schema (docs/CONTENT.md section 2). The schema is
web/src/lib/question-schema.ts. Check the files from web/ with
`npm run content:check`: it reads every .json file under content/.

- samples/ holds five records that show the format. They are AI drafts that no
  human has reviewed, so they are not for publication (D-018).
- The real question bank never goes into the public repo (D-019, D-010). Keep
  working files in content/drafts/ or content/bank/: git ignores both, and the
  same check still reads them.
