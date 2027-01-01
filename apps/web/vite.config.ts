import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { fileURLToPath } from "node:url";
import { canonicalLocalUrl } from "./src/devOrigin.js";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const webOrigin =
    loadEnv(mode, root, "").WEB_ORIGIN ?? "http://localhost:5173";
  return {
    ...(["cloudflare-guest", "cloudflare-connected"].includes(mode) && {
      define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify("") },
      build: { outDir: "dist/" + mode, emptyOutDir: true },
    }),
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "canonical-local-origin",
        apply: "serve",
        configureServer(server) {
          server.middlewares.use((request, response, next) => {
            if (
              request.method !== "GET" ||
              !request.headers.accept?.includes("text/html")
            )
              return next();
            const destination = canonicalLocalUrl(
              request.headers.host,
              request.url ?? "/",
              webOrigin,
            );
            if (!destination) return next();
            response.writeHead(302, {
              Location: destination,
              "Cache-Control": "no-store",
            });
            response.end();
          });
        },
      },
    ],
    envDir: "../../",
    server: { port: 5173, strictPort: true },
    test: {
      environment: "jsdom",
      exclude: ["**/node_modules/**", "**/dist/**", "**/coverage/**"],
    },
  };
});
