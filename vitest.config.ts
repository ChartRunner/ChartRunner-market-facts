import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Next resolves "server-only" at build time; under vitest it points at Next's no-op module.
const serverOnly = createRequire(import.meta.url).resolve("next/dist/compiled/server-only/empty");

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)), "server-only": serverOnly } },
  test: { include: ["src/**/__tests__/**/*.test.ts", "lib/**/__tests__/**/*.test.ts"], exclude: ["node_modules/**"] },
});
