// （2026-12-19 21:36）独立设置窗口入口（settings.html → /src/settings.ts）。
// 应用层设置窗口与看板共用 ant-design-vue + Tailwind 基座（reset.css / board.css）。
import { createApp } from "vue";
import Antd from "ant-design-vue";
import "ant-design-vue/dist/reset.css";
import "./styles/board.css";
import { disableContextMenu } from "./lib/disableContextMenu";
import SettingsApp from "./settings/SettingsApp.vue";

// （2026-12-19 21:40）设置窗口同样屏蔽浏览器默认右键菜单
disableContextMenu();

const app = createApp(SettingsApp);
app.use(Antd);
app.mount("#app");
