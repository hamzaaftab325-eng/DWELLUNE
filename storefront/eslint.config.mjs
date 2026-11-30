import { defineConfig, globalIgnores } from "eslint/config";
import javascript from "@eslint/js";
import next from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import typescript from "typescript-eslint";

export default defineConfig([
  javascript.configs.recommended,
  typescript.configs.recommended,
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"],
    extends: [next.configs["core-web-vitals"], reactHooks.configs.flat.recommended],
  },
  globalIgnores([".cloudflare/**", ".next/**", ".vinext/**", "dist/**", "next-env.d.ts"]),
]);
