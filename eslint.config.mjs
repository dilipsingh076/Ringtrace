import { FlatCompat } from "@eslint/eslintrc";
import tseslint from "typescript-eslint";

/**
 * Flat config — the format ESLint 9 requires. `next lint` is deprecated in
 * Next 15, so lint runs through the ESLint CLI directly (`npm run lint`).
 *
 * `eslint-config-next` is still shipped as an eslintrc-style config, hence
 * FlatCompat to bridge it.
 */
const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

export default tseslint.config(
  {
    ignores: [".next/**", "node_modules/**", "next-env.d.ts", "docs/**"],
  },

  ...compat.extends("next/core-web-vitals"),
  ...tseslint.configs.recommended,

  {
    rules: {
      // Unused code is a review finding, not a warning to scroll past. Allow the
      // `_`-prefix convention for genuinely-unused route handler params.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "all", caughtErrorsIgnorePattern: "^_" },
      ],
      // `any` erases the type safety this project relies on at the database
      // boundary, where driver values arrive untyped.
      "@typescript-eslint/no-explicit-any": "error",
      "eqeqeq": ["error", "always", { null: "ignore" }],
      "no-console": ["error", { allow: ["error", "warn"] }],
      "prefer-const": "error",
    },
  },

  {
    // The seed and verification scripts are CLIs — their entire output contract
    // is stdout, so `console.log` is the point rather than a leftover.
    files: ["scripts/**/*.ts"],
    rules: { "no-console": "off" },
  },
);
