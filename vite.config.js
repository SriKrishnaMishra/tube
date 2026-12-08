import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";

const BUILD_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const BUILD_TIME = Date.now();

const RELEASE_ANNOUNCEMENT = {
  id: `rel-2.6.0-${BUILD_ID}`,
  version: "2.6.0",
  title: "DevTube v2.6: Live Up-Next, Topic Engine & Verified Catalog",
  message:
    "All 453 videos verified with real creators, live YouTube Up-Next syncing in-portal, multi-stage topic recommendations, and APK update alerts.",
  pushedAt: BUILD_TIME,
};

function devtubeVersionPlugin() {
  const versionPayload = JSON.stringify(
    {
      buildId: BUILD_ID,
      liveSig: BUILD_ID,
      buildTime: BUILD_TIME,
      announcement: RELEASE_ANNOUNCEMENT,
    },
    null,
    2
  );

  return {
    name: "devtube-version-manifest",
    configureServer() {
      try {
        const publicDir = path.resolve(process.cwd(), "public");
        if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });
        fs.writeFileSync(path.join(publicDir, "version.json"), versionPayload, "utf-8");
      } catch (e) {
        console.warn("[devtube-version-manifest] Could not write public/version.json:", e);
      }
    },
    closeBundle() {
      try {
        const distDir = path.resolve(process.cwd(), "dist");
        if (fs.existsSync(distDir)) {
          fs.writeFileSync(path.join(distDir, "version.json"), versionPayload, "utf-8");
        }
        const publicDir = path.resolve(process.cwd(), "public");
        if (fs.existsSync(publicDir)) {
          fs.writeFileSync(path.join(publicDir, "version.json"), versionPayload, "utf-8");
        }
      } catch (e) {
        console.warn("[devtube-version-manifest] Could not write dist/version.json:", e);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devtubeVersionPlugin()],
  define: {
    __APP_BUILD_ID__: JSON.stringify(BUILD_ID),
    __APP_BUILD_TIME__: JSON.stringify(BUILD_TIME),
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
    allowedHosts: true,
    watch: {
      ignored: ["**/*.exe", "**/*.bat", "**/cloudflared*", "**/.cloudflare*", "**/data/**"],
    },
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  build: {
    target: "esnext",
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/scheduler/")
          ) {
            return "vendor-react";
          }
          if (id.includes("node_modules/recharts") || id.includes("node_modules/d3-")) {
            return "vendor-charts";
          }
          if (id.includes("node_modules/framer-motion")) {
            return "vendor-motion";
          }
          if (id.includes("node_modules/lucide-react")) {
            return "vendor-icons";
          }
        },
      },
    },
  },
});
