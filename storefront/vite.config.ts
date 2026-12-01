import { fileURLToPath } from "node:url";
import { defineConfig, searchForWorkspaceRoot } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  server: {
    fs: {
      allow: [
        searchForWorkspaceRoot(fileURLToPath(new URL("./", import.meta.url))),
        fileURLToPath(new URL("../tokens.css", import.meta.url)),
      ],
    },
  },
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
