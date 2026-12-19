// （2026-12-19 05:05）桌面端 Vite 配置：双入口（看板主窗口 index.html + 独立设置窗口 settings.html）。
// （2026-12-19 18:20）接入 Tailwind v4（@tailwindcss/vite）；构建时注入 git 提交号 / 提交日期（看板左上角版本信息）。
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { execSync } from "node:child_process";
import { fileURLToPath, URL } from "node:url";

function gitInfo(): { sha: string; date: string } {
  try {
    const cwd = fileURLToPath(new URL(".", import.meta.url));
    const sha = execSync("git rev-parse --short HEAD", { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    const date = execSync("git log -1 --format=%cs", { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    return { sha: sha || "dev", date: date || "" };
  } catch {
    return { sha: "dev", date: "" };
  }
}

const GIT = gitInfo();

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // Tauri CLI 自己负责清屏
  clearScreen: false,
  base: "./",
  define: {
    __APP_COMMIT__: JSON.stringify(GIT.sha),
    __APP_COMMIT_DATE__: JSON.stringify(GIT.date),
  },
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
  },
  build: {
    target: "es2021",
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        settings: fileURLToPath(new URL("./settings.html", import.meta.url)),
      },
    },
  },
});
