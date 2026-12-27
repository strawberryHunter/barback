/** The Node side of Barback: the command line and the MCP server, bundled so neither needs TypeScript to run. */
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    ssr: true,
    target: "node20",
    outDir: "bin",
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      input: { barback: "src/node/cli.ts", "barback-mcp": "src/node/mcp.ts" },
      external: [/^node:/, /^@modelcontextprotocol\/sdk/, /^zod/],
      output: { format: "es", entryFileNames: "[name].mjs", chunkFileNames: "[name].mjs", banner: "#!/usr/bin/env node" },
    },
  },
});
