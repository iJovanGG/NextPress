import { defineConfig } from "vitest/config";

// Two suites. `unit` runs in-process against pure functions and mocks -- no
// database, no dev server -- which is what keeps `npm test` usable as a tight
// loop. `db` runs the queries against a real Postgres, where a filter can be
// proved by the records it returns rather than by inspecting Drizzle's internals.
//
// Node by default. A test of client-side logic opts into a DOM per file with
// `// @vitest-environment jsdom`, which costs nothing for the rest.
export default defineConfig({
  resolve: {
    // Resolves the NextPress/* alias from tsconfig, so a test imports exactly
    // what the application does.
    tsconfigPaths: true,
  },
  test: {
    projects: [
      {
        resolve: { tsconfigPaths: true },
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
          setupFiles: ["./tests/setup/browserStubs.ts", "./tests/setup/pageContentCache.ts"],
        },
      },
      {
        resolve: { tsconfigPaths: true },
        test: {
          name: "db",
          environment: "node",
          include: ["db-tests/**/*.test.ts"],
          globalSetup: ["./db-tests/setup.ts"],
          setupFiles: ["./db-tests/testDatabaseUrl.setup.ts", "./db-tests/requestHeaders.setup.ts"],
          // One database, so two files truncating between tests would race.
          fileParallelism: false,
        },
      },
    ],
  },
});
