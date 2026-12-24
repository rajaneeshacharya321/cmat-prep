import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Each database test builds a Postgres in memory. With one worker per core,
    // and other work on the PC, their 60 s setup limit has been passed and whole
    // files were skipped as failures.
    maxWorkers: "50%",
  },
});
