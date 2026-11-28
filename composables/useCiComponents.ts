/**
 * ClassIsland 内置主界面组件（GUID → 名称）。
 *
 * 来源：client 源码里各 `[ComponentInfo("GUID", "名称", "图标", "描述")]`。
 * 插件提供的组件不在这个表里 —— 它们的 GUID 只能从插件包里读出来，
 * 所以编辑器对「未知 GUID」一律显示成 `未知组件` + 短 GUID，并允许编辑它的 Settings。
 */
export const BUILTIN_COMPONENTS: Record<string, { name: string; desc?: string }> = {
  "1db2017d-e374-4bc6-9d57-0b4adf03a6b8": { name: "课程表", desc: "显示当前的课程表信息" },
  "2d849ece-9f21-4c78-9434-415cfc283294": { name: "堆叠容器", desc: "子组件堆叠显示" },
  "70fcd5ea-3fae-4e06-aca2-4f4df47f9acd": { name: "滚动容器", desc: "子组件滚动切换" },
  "7c645d35-8151-48ba-b4ac-15017460d994": { name: "倒计时", desc: "倒计时显示" },
  "7e19a113-d281-4f33-970a-834a0b78b5ad": { name: "轮播容器", desc: "子组件轮播" },
  "9e1af71d-8f77-4b21-a342-448787104dd9": { name: "时钟", desc: "显示当前时间" },
  "ab0f26d5-9df6-4575-b844-73b04d0907c1": { name: "分割线", desc: "视觉分隔" },
  "c911d762-107f-40c6-84cc-0146ab3c86b1": { name: "分组容器", desc: "子组件分组" },
  "ca495086-e297-4beb-9603-c5c1c1a8551e": { name: "天气简报", desc: "显示天气预报" },
  "df3f8295-21f6-482e-bada-fa0e5f14bb66": { name: "日期", desc: "显示今天的日期和星期" },
  "ee8f66bd-c423-4e7c-ab46-aa9976b00e08": { name: "文本", desc: "自定义文本" },
};

export function componentName(id: string): string {
  const key = String(id || "").toLowerCase();
  return BUILTIN_COMPONENTS[key]?.name || "未知组件";
}

export function componentDesc(id: string): string {
  const key = String(id || "").toLowerCase();
  return BUILTIN_COMPONENTS[key]?.desc || "";
}

export function shortGuid(id: string): string {
  const s = String(id || "");
  return s.length > 8 ? s.slice(0, 8) : s;
}

export function isBuiltin(id: string): boolean {
  return !!BUILTIN_COMPONENTS[String(id || "").toLowerCase()];
}
