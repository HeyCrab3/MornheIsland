// （2026-12-19 05:20）浏览器预览用 mock：`npm run dev` 后访问 #pair / #board / #blocked 可看三种界面。
// 仅在非 Tauri 环境生效；Tauri 打包产物绝不加载本文件（动态 import 只在 isTauri=false 时执行）。
import { BridgeError, type BootstrapInfo, type CacheKind, type LocalSettings } from "./bridge";
import { makeEnvelope } from "@mornheisland/board-core";

const SAMPLE_CONFIG = {
  termStart: "2026-09-01",
  showClock: true,
  showSubject: true,
  showWeather: true,
  showNotice: true,
  showSeconds: false,
  showHints: true,
  warningSpeed: 4,
  theme: "dark",
  textShadow: "auto",
  scale: 100,
  bgType: "gradient",
  bgValue: "linear-gradient(135deg, #0f2027 0%, #203a43 45%, #2c5364 100%)",
  weatherLocation: "101090101",
  weatherLocationName: "石家庄",
  notice: "同学们好！今天下午第三节课后为社团活动，请按时到指定场地集合。",
  layout: { clock: { x: 50, y: 24 }, subject: { x: 50, y: 58 }, weather: { x: 16, y: 24 }, notice: { x: 82, y: 30 } },
  presentation: { sound: false, volume: 0.7, speak: false },
};

function dayTemplate() {
  const raw: [string, string, string, string | null][] = [
    ["07:00", "07:50", "早读", null],
    ["07:50", "08:00", "课间", null],
    ["08:00", "08:45", "语文", "语文"],
    ["08:45", "08:55", "课间", null],
    ["08:55", "09:40", "数学", "数学"],
    ["09:40", "10:10", "大课间", null],
    ["10:10", "10:55", "英语", "英语"],
    ["10:55", "11:05", "课间", null],
    ["11:05", "11:50", "物理", "物理"],
    ["11:50", "13:30", "午休", null],
    ["13:30", "14:15", "化学", "化学"],
    ["14:15", "14:25", "课间", null],
    ["14:25", "15:10", "生物", "生物"],
    ["15:10", "15:30", "课间", null],
    ["15:30", "16:15", "历史", "历史"],
    ["16:15", "16:25", "课间", null],
    ["16:25", "17:10", "社团", null],
    ["17:10", "18:30", "晚饭", null],
    ["18:30", "20:05", "晚自习", null],
    ["20:05", "20:15", "课间", null],
    ["20:15", "21:30", "晚自习", null],
  ];
  return raw.map(([start, end, name, subject]) => ({
    name,
    type: subject ? "class" : (start === "07:00" ? "class" : "break"),
    start,
    end,
    subject,
    teacher: null,
  }));
}

const SAMPLE_SCHEDULE = {
  identity: "demo",
  className: "高一(3)班",
  orgName: "示例中学",
  weekCountDivTotal: 2,
  days: Array.from({ length: 7 }, () => ({ weekDays: [0, 1, 2, 3, 4, 5, 6], weekDiv: 0, entries: dayTemplate() })),
  warnings: [],
  updatedAt: new Date().toISOString(),
};

const SAMPLE_WEATHER = {
  now: { temp: "4", text: "晴", icon: "100", windDir: "西北风", windScale: "2" },
  today: { textDay: "晴", tempMin: "-2", tempMax: "7" },
  warnings: [{ title: "大风蓝色预警", text: "预计未来 24 小时内有 5 到 6 级偏北风，阵风 7 级，请注意防范。" }],
};

const today = new Date();
const pad = (n: number) => String(n).padStart(2, "0");
const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
const SAMPLE_EXAMS = {
  entries: [{ date: todayStr, subject: "物理", start: "10:10", end: "11:50" }],
};

const STORAGE_KEY = "mi-board-mock-v1";

interface MockData {
  hasToken: boolean;
  state: any | null;
  settings: LocalSettings;
  caches: Partial<Record<CacheKind, string>>;
}

function mode(): "pair" | "board" | "blocked" {
  const h = typeof location !== "undefined" ? location.hash.replace(/^#/, "") : "";
  if (h.startsWith("blocked")) return "blocked";
  if (h.startsWith("board")) return "board";
  return "pair";
}

function freshData(): MockData {
  return { hasToken: false, state: null, settings: { language: undefined }, caches: {} };
}

function load(): MockData {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as MockData;
  } catch {}
  const d = freshData();
  const m = mode();
  if (m === "board" || m === "blocked") {
    d.hasToken = true;
    d.state = {
      device: { boardDeviceId: "bd_demo_123", classId: "6aa9324f03913728375ebddb", className: "高一(3)班", orgName: "示例中学", name: "示例教室后黑板" },
      known: { classId: "6aa9324f03913728375ebddb", scheduleVersion: "demo", examsVersion: "demo" },
      appliedConfigRevision: 3,
      weather: { location: "101090101", fetchedAt: new Date().toISOString() },
    };
    d.caches.config = JSON.stringify(makeEnvelope("config", SAMPLE_CONFIG, { revision: 3 }));
    d.caches.schedule = JSON.stringify(makeEnvelope("schedule", SAMPLE_SCHEDULE, { revision: "demo" }));
    d.caches.exams = JSON.stringify(makeEnvelope("exams", SAMPLE_EXAMS, { revision: "demo" }));
    d.caches.weather = JSON.stringify(makeEnvelope("weather", SAMPLE_WEATHER, {}));
  }
  save(d);
  return d;
}

function save(d: MockData) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(d));
  } catch {}
}

export async function mockInvoke<T = any>(name: string, args?: Record<string, any>): Promise<T> {
  const d = load();
  const m = mode();
  const ok = <X>(v: X) => v as unknown as T;
  switch (name) {
    case "bootstrap": {
      const caches: any = {};
      for (const k of ["config", "schedule", "exams", "weather"] as CacheKind[]) {
        caches[k] = d.caches[k] ? { content: d.caches[k], fromBackup: false } : null;
      }
      const info: BootstrapInfo = {
        appVersion: "0.0.1",
        dataDir: "（浏览器预览无数据目录）",
        apiBase: "https://mornheisland.heycrab.xyz/api",
        hasToken: d.hasToken,
        state: d.state,
        caches,
        localSettings: d.settings,
        platform: "browser",
      };
      return ok(info);
    }
    case "pair_device": {
      if (m === "blocked") throw new BridgeError(403, "device_disabled", "管理员在控制台停用了这台看板。");
      if (!String(args?.code || "").replace("-", "")) throw new BridgeError(400, "pairing_invalid", "请输入配对码");
      d.hasToken = true;
      d.state = {
        device: { boardDeviceId: "bd_demo_123", classId: "6aa9324f03913728375ebddb", className: "高一(3)班", orgName: "示例中学", name: args?.name || "莫宁岛看板" },
        known: {},
        appliedConfigRevision: 0,
      };
      save(d);
      return ok({
        protocolVersion: 1,
        serverTime: new Date().toISOString(),
        pollIntervalSeconds: 10,
        device: { boardDeviceId: "bd_demo_123", name: d.state.device.name, classId: d.state.device.classId, className: "高一(3)班", orgName: "示例中学", onlineSince: new Date().toISOString() },
        config: { revision: 3, updatedAt: new Date().toISOString(), hash: "demo", values: SAMPLE_CONFIG, lockedKeys: [], sources: {} },
        schedule: { version: "demo", updatedAt: new Date().toISOString(), data: SAMPLE_SCHEDULE },
        exams: { version: "demo", updatedAt: new Date().toISOString(), entries: SAMPLE_EXAMS.entries },
        notifications: [],
        commands: [],
        boardDeviceId: "bd_demo_123",
        deviceToken: "mock-token",
        class: { id: "6aa9324f03913728375ebddb", name: "高一(3)班", orgName: "示例中学" },
      });
    }
    case "save_device_token":
      d.hasToken = true;
      save(d);
      return ok(undefined);
    case "clear_device_token":
      d.hasToken = false;
      d.state = null;
      save(d);
      return ok(undefined);
    case "unpair":
      d.hasToken = false;
      d.state = null;
      d.caches = {};
      save(d);
      return ok(undefined);
    case "save_state":
      d.state = args?.state ?? null;
      save(d);
      return ok(undefined);
    case "write_cache": {
      const kind = String(args?.kind || "");
      if (["config", "schedule", "exams", "weather"].includes(kind)) d.caches[kind as CacheKind] = String(args?.content || "");
      save(d);
      return ok(undefined);
    }
    case "clear_caches":
      for (const k of (args?.kinds || []) as CacheKind[]) delete d.caches[k];
      save(d);
      return ok(undefined);
    case "local_settings_get":
      return ok(d.settings);
    case "local_settings_set":
      d.settings = args?.settings || {};
      save(d);
      return ok(d.settings);
    case "fetch_weather": {
      if (m === "blocked") throw new BridgeError(500, "internal_error", "示例错误");
      return ok(SAMPLE_WEATHER);
    }
    case "read_logs":
      return ok([
        `[${new Date().toISOString()}] info 应用启动 version=0.0.1 dir=（浏览器预览）`,
        `[${new Date().toISOString()}] info 这是浏览器预览的示例日志`,
      ]);
    case "log_event":
      return ok(undefined);
    case "saveState":
      return ok(undefined);
    case "app_info":
      return ok({ version: "0.0.1", dataDir: "（浏览器预览）", apiBase: "https://mornheisland.heycrab.xyz/api" });
    case "autostart_get":
      return ok(false);
    case "autostart_set":
      return ok(!!args?.on);
    case "list_monitors":
      return ok([
        { index: 0, name: "DISPLAY1", width: 1920, height: 1080, scale_factor: 1, is_primary: true, x: 0, y: 0 },
        { index: 1, name: "DISPLAY2", width: 2560, height: 1440, scale_factor: 1.25, is_primary: false, x: 1920, y: 0 },
      ]);
    case "set_fullscreen":
    case "move_to_monitor":
    case "open_settings":
    case "close_settings":
    case "close_main":
    case "show_main":
    case "reload_main":
    case "quit_app":
    case "cache_asset":
      if (name === "cache_asset") return ok({ path: "", hash: "demo", content_type: "image/jpeg", size: 0 });
      return ok(undefined);
    case "cleanup_assets":
      return ok(0);
    case "sync_board": {
      if (m === "blocked") throw new BridgeError(403, "device_disabled", "管理员在控制台停用了这台看板。");
      const state = d.state || {};
      const known = args?.payload?.known || {};
      const payload: any = {
        protocolVersion: 1,
        serverTime: new Date().toISOString(),
        pollIntervalSeconds: 10,
        device: { boardDeviceId: "bd_demo_123", name: state.device?.name || "莫宁岛看板", classId: "6aa9324f03913728375ebddb", className: "高一(3)班", orgName: "示例中学", onlineSince: new Date().toISOString() },
        config: { revision: 3, updatedAt: new Date().toISOString(), hash: "demo", values: SAMPLE_CONFIG, lockedKeys: [], sources: {} },
        notifications: [],
        commands: [],
      };
      if (known.scheduleVersion !== "demo") payload.schedule = { version: "demo", updatedAt: new Date().toISOString(), data: SAMPLE_SCHEDULE };
      if (known.examsVersion !== "demo") payload.exams = { version: "demo", updatedAt: new Date().toISOString(), entries: SAMPLE_EXAMS.entries };
      return ok(payload);
    }
    default:
      throw new BridgeError(404, "unknown_command", `mock 未实现命令 ${name}`);
  }
}
