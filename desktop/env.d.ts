// （2026-12-19 05:05）Vite 客户端类型 + .vue 模块声明（给 vue-tsc / IDE 用）
/// <reference types="vite/client" />

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}
