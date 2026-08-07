import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Workers source: it targets workerd, and its types come from tsconfig.json beside it.
    "scripts/workers/**",
    // Generated output and agent worktrees; both are git-ignored.
    "dist/**",
    ".claude/worktrees/**",
    // Addon files that scripts/compile-plugin.mjs generates from each src folder.
    "nextpress/plugins/**/*.mjs",
    "nextpress/themes/**/*.mjs",
  ]),
  {
    // A leading underscore marks a value that is dropped on purpose.
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
    },
  },
  {
    // Shared form files reach the browser, the server and the DB schema, so they stay free of both layers.
    files: ["nextpress/forms/shared/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/forms/client/**", "**/forms/server/**", "../client/**", "../server/**"],
              message: "A shared form file must not import a client or server form file.",
            },
          ],
        },
      ],
    },
  },
  {
    // Client form files run in the browser: server code would reach the bundle.
    files: ["nextpress/forms/client/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/forms/server/**", "../server/**", "../../server/**"],
              message: "A client form file must not import a server form file.",
            },
          ],
        },
      ],
    },
  },
  {
    // The host calls an addon's default export as a component, whatever its name.
    files: ["nextpress/plugins/*/src/**", "nextpress/themes/*/src/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
]);

export default eslintConfig;
