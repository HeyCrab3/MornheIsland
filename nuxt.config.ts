// https://nuxt.com/docs/api/configuration/nuxt-config
import { execSync } from "child_process";
import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";

//（2026-12-13 19:05）版本号只维护一处：package.json 的 version。
// 以前 nuxt.config 里硬编码一份、package.json 没有，发版要改两处还容易忘，
// 现在在这里读出来注入 runtimeConfig.public.VERSION（页脚、/ 的 SSR 都用它）。
const pkg = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version?: string };
const APP_VERSION = pkg.version || "0.0.0";

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },
  css: [
    "/assets/styles/fonts.css",
    "/assets/styles/cui-common.scss",
    "/assets/styles/tailwind.css",
    "/assets/styles/tokens.scss",
    "/assets/styles/mfa.css",
    "/assets/styles/surface.css",
  ],
  devServer: {
    port: 6003,
  },
  runtimeConfig: {
    public: {
      COMMIT_REF:
        process.env.COMMIT_REF ||
        execSync("git rev-parse HEAD").toString().trim() ||
        "未知",
      RUNTIME: process.env.NODE_ENV || "production",
      VERSION: APP_VERSION,
      COMMIT_DATE:
        process.env.COMMIT_DATE ||
        execSync("git show -s --format=%ci").toString().trim() ||
        "未知",
    },
  },

  nitro: {
    prerender: {
      failOnError: false,
      // （2026-12-12 18:52）显式预渲染 /n：扫码发通知的新入口是 /n?t=<token>，
      // 这个地址没有任何页面链到它，不写进来的话 `nuxt generate` 不会为它产出
      // index/n/index.html，静态托管上依旧是 404 —— 也就是用户反馈的
      // 「/n 一律跳回控制台首页」。动态的 /n/<token> 预渲染不了，只能靠这条兜住。
      routes: ["/n"],
    },
  },
  elementPlus: {
    importStyle: "scss",
    defaultLocale: "zh-CN"
  },
  i18n: {
    defaultLocale: "zh-CN",
    strategy: "no_prefix",
    detectBrowserLanguage: { useCookie: true, alwaysRedirect: false },
    locales: [
      { code: "zh-CN", name: "简体中文", file: "zh-CN.json" },
      { code: "zh-TW", name: "繁體中文", file: "zh-TW.json" },
      { code: "en", name: "English", file: "en.json" },
    ],
  },
  routeRules: {
    "/spa/**": { ssr: false },
    "/callback": { ssr: false },
  },

  vite: {
    server: {
      proxy: {
        "/api": {
          target: "http://127.0.0.1:7000/",
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/api/, ""),
        },
      },
    },
    css: {
      preprocessorOptions: {
        scss: {
          additionalData: '@use "@/assets/styles/element/index.scss" as *;',
          silenceDeprecations: ["legacy-js-api", "global-builtin"],
        },
      },
    },
    plugins: [tailwindcss()],
  },
  app: {
    head: {
      title: "MornheIsland 莫宁岛 - ClassIsland / Class Widgets 2 集控平台｜电子课表集控 · 大屏看板 · 插件分发 · 终端管理 · 班级管理",
      link: [
        {
          rel: "icon",
          href: "https://coss.crabapi.cn/crabmtr/mmexport1782563887148.gif",
        },
      ],
      // @ts-ignore
      style: ["html, body, #__nuxt { height: 100%; margin: 0 }"],
    },
  },
  gtag: {
    id: "G-JCN9611G2C",
    enabled: process.env.NODE_ENV === 'production',
  },
  pwa: {
    registerType: "autoUpdate",
    manifest: {
      name: "MornheIsland · 莫宁岛",
      short_name: "MornheIsland",
      description: "ClassIsland 集控服务",
      theme_color: "#A6C2F7",
      display: "standalone",
      icons: [
        {
          src: "https://coss.crabapi.cn/crabmtr/mmexport1782563887148.gif",
          sizes: "192x192 512x512",
          type: "image/gif",
        },
      ],
    },
    workbox: {
      // 本应用是 SSR（nitro node-server），没有可以作为外壳的 index.html：
      // 绝不能让 SW 接管导航请求。
      //
      // 原来这里写的 navigateFallback: "/" 会被 vite-plugin-pwa 加进预缓存清单、
      // 并注册一条 NavigationRoute，把所有导航（含 /callback）都回退到缓存的首页。
      // 结果就是登录回调拿不到真实路由——用户点了登录却回不来。
      // 生成的 sw.js 里确实有 NavigationRoute / createHandlerBoundToURL，可复现。
      //
      // 必须显式写 undefined：vite-plugin-pwa 的默认值是 "index.html"，
      // 而它是用 Object.assign 合并的（值为 undefined 的键同样会覆盖默认值），
      // 写 null 会被 workbox 的 schema 拒掉，所以用 undefined。
      navigateFallback: undefined,
      // 同理不预缓存 html，避免旧页面被长期缓存
      globPatterns: ["**/*.{js,css,png,svg,ico,gif,woff2}"],
    },
    devOptions: {
      enabled: false,
    },
  },
  shadcn: {
    prefix: "",
    componentDir: "./components/ui",
  },
  modules: [
    "@pinia/nuxt",
    "@element-plus/nuxt",
    "@nuxtjs/i18n",
    "@nuxt/content",
    "nuxt-gtag",
    "@vite-pwa/nuxt",
    "nuxt-echarts",
    "@nuxt/content",
    "shadcn-nuxt",
  ],
});
