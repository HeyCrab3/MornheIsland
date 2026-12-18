// （2026-12-19 05:56）独立设置窗口入口（settings.html → /src/settings.ts）。
import { createApp } from "vue";
import SettingsApp from "./settings/SettingsApp.vue";

createApp(SettingsApp).mount("#app");
