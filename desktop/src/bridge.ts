// （2026-12-19 05:12）Tauri 命令桥：统一错误形态 + 浏览器预览用的 mock 回退。
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import type { Lang } from "./i18n";

/** 是否运行在 Tauri WebView 里（浏览器里跑 `npm run dev` 时走 mock） */
export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type CacheKind = "config" | "schedule" | "exams" | "weather";

export interface BootCache {
  content: string;
  fromBackup: boolean;
}

export interface LocalSettings {
  language?: Lang;
  hideStatusDot?: boolean;
  /** 开发用：覆盖默认 API 地址（留空 = 内置默认/环境变量） */
  apiBaseUrl?: string;
  /** 上次选择的显示器下标（仅展示记忆，真正切换在 Rust 侧 move_to_monitor） */
  monitorIndex?: number;
  // （2026-12-19 18:40）独立模式（不绑定集控）的看板本地配置；结构见 lib/localBoard.ts
  localBoard?: any;
  /** 生成扫码通知链接用的控制台地址（留空 = 跟随 API 地址的 origin） */
  consoleBaseUrl?: string;
  // （2026-12-25 20:30）应用层设置：通知提示音 / 屏保守护 / 自动更新
  /** 通知提示音开关（默认开） */
  notifySound?: boolean;
  /** 通知提示音音量 0–100（默认 80） */
  notifyVolume?: number;
  /** 屏保守护：拦截希沃管家屏保与系统屏保（默认开） */
  screensaverGuard?: boolean;
  /** 启动时自动检查更新（默认开） */
  autoUpdate?: boolean;
  /** 快捷键集（Launchpad 捷径），结构见 lib/shortcuts.ts */
  shortcuts?: any;
}

export interface BootstrapInfo {
  appVersion: string;
  dataDir: string;
  apiBase: string;
  hasToken: boolean;
  state: any | null;
  caches: Record<CacheKind, BootCache | null>;
  localSettings: LocalSettings;
  platform: string;
}

export interface DeviceInfo {
  boardDeviceId: string;
  classId: string;
  className: string;
  orgName?: string;
  name: string;
  /** 班级代号（2026-12-19 新版看板顶栏显示「班级名称 | 班级代号」） */
  classCode?: string;
}

/** 服务端/网络错误统一形态：status=0 表示网络或未知错误 */
export class BridgeError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, msg: string) {
    super(msg || code);
    this.name = "BridgeError";
    this.status = status;
    this.code = code;
  }
}

export function toBridgeError(e: unknown): BridgeError {
  if (e instanceof BridgeError) return e;
  if (e && typeof e === "object") {
    const o = e as any;
    if ("status" in o || "error" in o || "msg" in o) {
      return new BridgeError(Number(o.status) || 0, String(o.error || ""), String(o.msg || o.message || ""));
    }
    if (typeof o.message === "string") return new BridgeError(0, "unknown", o.message);
  }
  return new BridgeError(0, "unknown", String(e ?? "unknown error"));
}

export async function cmd<T = any>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri) return tauriInvoke<T>(name, args);
  const m = await import("./mock");
  return m.mockInvoke<T>(name, args);
}

/** 把本地缓存路径转成 WebView 可加载的 URL（仅 Tauri 下有意义） */
export async function assetUrl(path: string): Promise<string> {
  if (!isTauri) return path;
  const { convertFileSrc } = await import("@tauri-apps/api/core");
  return convertFileSrc(path);
}

/** 监听跨窗口事件（设置窗口保存后通知看板窗口）；mock 下为 no-op */
export async function onSettingsChanged(cb: (settings: LocalSettings) => void): Promise<() => void> {
  if (!isTauri) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen<LocalSettings>("mi-board:settings-changed", (ev) => cb(ev.payload || {}));
  return un;
}

export async function emitSettingsChanged(settings: LocalSettings): Promise<void> {
  if (!isTauri) return;
  const { emit } = await import("@tauri-apps/api/event");
  await emit("mi-board:settings-changed", settings);
}
