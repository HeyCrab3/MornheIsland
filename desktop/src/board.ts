// （2026-12-19 19:46）看板窗口入口：ant-design-vue 全局注册 + Tailwind / 看板全局样式。
import { createApp } from "vue";
import Antd from "ant-design-vue";
import "ant-design-vue/dist/reset.css";
import "./styles/board.css";
import { disableContextMenu } from "./lib/disableContextMenu";
import BoardApp from "./BoardApp.vue";

// （2026-12-19 21:40）看板窗口不显示浏览器默认右键菜单
disableContextMenu();

const app = createApp(BoardApp);
app.use(Antd);
app.mount("#app");
