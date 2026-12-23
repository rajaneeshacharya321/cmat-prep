import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  describeTest,
  nepalToday,
  planSeed,
  seedSql,
} from "../src/lib/test-seed";
import {
  isFolder,
  readContentFiles,
  readTestDefinitions,
} from "./content-files";

/**
 * npm run content:seed [-- --dry-run] [--out seed.sql] [--dev-publish] [--content folder]
 *
 * Reads the test files in content/tests/ and the question records next to them,
 * checks them, and writes one SQL script that puts the tests, their questions
 * and the answer keys into the database. Without --out the SQL goes to the
 * screen (messages go to stderr). --dry-run only checks and says what it would
 * seed. The script is run by the user in the Supabase SQL editor or with psql;
 * no key or password is used here.
 */

const USAGE = `usage: npm run content:seed -- [--dry-run] [--out seed.sql] [--dev-publish] [--content folder]`;

function fail(message: string): never {
  console.error(`content:seed: ${message}`);
  process.exit(1);
}

type Options = {
  dryRun: boolean;
  devPublish: boolean;
  out?: string;
  content: string;
};

function readOptions(args: string[]): Options {
  const options: Options = {
    dryRun: false,
    devPublish: false,
    content: join(process.cwd(), "..", "content"),
  };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    const value = () => {
      const next = args[i + 1];
      if (next === undefined || next.startsWith("--")) {
        fail(`${arg} needs a value\n${USAGE}`);
      }
      i += 1;
      return next;
    };
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--dev-publish") options.devPublish = true;
    else if (arg === "--out") options.out = resolve(value());
    else if (arg === "--content") options.content = resolve(value());
    else fail(`unknown argument ${arg}\n${USAGE}`);
  }
  return options;
}

const options = readOptions(process.argv.slice(2));
if (!isFolder(options.content)) {
  fail(`content folder not found: ${options.content}`);
}

const plan = planSeed(
  readTestDefinitions(options.content),
  readContentFiles(options.content),
  {
    devPublish: options.devPublish,
    today: nepalToday(),
  },
);
if (!plan.ok) {
  for (const problem of plan.problems) {
    console.error(`FAIL ${problem.path}: ${problem.message}`);
  }
  fail(`${plan.problems.length} problems, nothing was made`);
}

for (const test of plan.tests) console.error(`  ${describeTest(test)}`);
for (const note of plan.notes) console.error(`  note: ${note}`);

if (options.dryRun) {
  console.error(
    `content:seed (dry run): ${plan.tests.length} tests would be seeded`,
  );
  process.exit(0);
}

const sql = plan.tests.map(seedSql).join("\n");
if (options.out === undefined) {
  process.stdout.write(sql);
} else {
  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, sql, "utf8");
  console.error(
    `content:seed: wrote ${plan.tests.length} tests to ${options.out}`,
  );
}
