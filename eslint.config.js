import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  {
    files: ["**/*.{js,jsx}"],
    // Catch typos and leftovers that would only fail at runtime.
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["error", { ignoreRestSiblings: true }],
      "react/jsx-no-undef": "error",
      "react/jsx-uses-vars": "error",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
  ]),
]);

export default eslintConfig;
