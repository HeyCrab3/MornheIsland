// （2026-12-19 18:05）看板本地独立配置：不绑定集控也能配置显示内容 / 外观 / 天气 / 独立课表 / 扫码通知通道。
// 存放在 local-settings.json 的 `localBoard` 字段（local_settings_get / local_settings_set），不依赖任何账号或集控绑定。
import type { LocalSettings } from "../bridge";

export interface LocalTimetableItem {
  subject: string;
  start: string;
  end: string;
}

export interface LocalBoardDisplay {
  clock: boolean;
  seconds: boolean;
  date: boolean;
  subject: boolean;
  weather: boolean;
  timetable: boolean;
  quote: boolean;
  version: boolean;
  notice: boolean;
}

// （2026-12-19 20:55）看板控件：可拖动位置、可增删（含「自定义 HTML」沙盒控件）。
// 坐标 x/y 是控件中心相对看板宽高的百分比（0–100）。
export type BoardWidgetType =
  | "clock"
  | "date"
  | "lesson"
  | "weather"
  | "timetable"
  | "notice"
  | "quote"
  | "version"
  | "class"
  | "html"
  | "countdown"
  | "countup"
  | "stopwatch"
  | "calc";

/** 倒计时事件：target 为本地时间 "YYYY-MM-DDTHH:MM"（不含时区，按本机时区解释） */
export interface CountdownItem {
  id: string;
  name: string;
  target: string;
}

export interface BoardWidget {
  id: string;
  type: BoardWidgetType;
  x: number;
  y: number;
  /** 仅 html：在 sandbox iframe 里渲染的源码 */
  html?: string;
  /** 仅 html：宽 / 高（em） */
  w?: number;
  h?: number;
  /** （2026-12-25 20:55）倒计时 / 正计时 / 秒表 的专属数据 */
  data?: {
    title?: string;
    items?: CountdownItem[];
    since?: string;
    startedAt?: number;
    elapsedMs?: number;
  };
}

export const BOARD_WIDGET_TYPES: BoardWidgetType[] = [
  "clock",
  "date",
  "lesson",
  "weather",
  "timetable",
  "notice",
  "quote",
  "version",
  "class",
  "countdown",
  "countup",
  "stopwatch",
  "calc",
  "html",
];
const WIDGET_TYPE_SET = new Set<string>(BOARD_WIDGET_TYPES);

/** 默认控件布局（与设计稿一致：左天气、中时钟/日期/课时、右课表岛、左下公告、底部一言） */
export function defaultWidgets(): BoardWidget[] {
  return [
    // （2026-12-19 20:46）控件改为居中定位后，边缘控件的位置要留出自身宽度，1280 宽窗口也不被裁切
    { id: "w-version", type: "version", x: 13.5, y: 5.2 },
    { id: "w-class", type: "class", x: 50, y: 5.6 },
    { id: "w-clock", type: "clock", x: 50, y: 34 },
    { id: "w-date", type: "date", x: 50, y: 43.6 },
    { id: "w-lesson", type: "lesson", x: 50, y: 57 },
    { id: "w-weather", type: "weather", x: 7.5, y: 36.6 },
    { id: "w-timetable", type: "timetable", x: 87, y: 33 },
    { id: "w-notice", type: "notice", x: 19, y: 78 },
    { id: "w-quote", type: "quote", x: 50, y: 86.5 },
  ];
}

export const DEFAULT_HTML_WIDGET = [
  '<div style="font:600 22px/1.5 system-ui,sans-serif;text-align:center;color:#e8590c">',
  "  ✦ 自定义 HTML 控件 ✦",
  "</div>",
  '<div style="margin-top:6px;font:14px/1.5 system-ui,sans-serif;text-align:center;opacity:.65">',
  "  在「定制看板 → 控件」里编辑这段代码",
  "</div>",
].join("\n");

export interface LocalBoardAppearance {
  /** "" = 跟随集控（未绑定时 light）；"light" | "dark" 为手动指定 */
  theme: "" | "light" | "dark";
  /** "" = 跟随集控（未绑定/集控未设背景时纯色）；"plain" | "bing" | "image" */
  bg: "" | "plain" | "bing" | "image";
  bgUrl: string;
  bgCredit: string;
  /** （2026-12-25 20:58）本机界面缩放百分比；0 = 跟随集控（未绑定时按 100） */
  scale: number;
}

export interface LocalBoardConfig {
  /** 独立模式（未绑定集控）时显示的班级名称 / 班级代号 */
  className: string;
  classCode: string;
  display: LocalBoardDisplay;
  appearance: LocalBoardAppearance;
  weather: { location: string; locationName: string };
  /** 独立课表：key 为 JS getDay()（0 = 周日 … 6 = 周六） */
  timetable: Record<string, LocalTimetableItem[]>;
  /** 扫码通知通道 key（随机生成，随本机保存） */
  notifyKey: string;
  /** 独立模式的公告文本（Markdown，可空） */
  notice: string;
  /** （2026-12-25 21:00）是否用本机公告覆盖集控公告：false = 绑定时跟随集控（未锁定时），true = 用本机 notice */
  noticeCustom: boolean;
  /** 控件布局（位置 / 增删 / 自定义 HTML） */
  widgets: BoardWidget[];
}

export const DEFAULT_LOCAL_BOARD: LocalBoardConfig = {
  className: "",
  classCode: "",
  display: {
    clock: true,
    seconds: true,
    date: true,
    subject: true,
    weather: true,
    timetable: true,
    quote: true,
    version: true,
    notice: true,
  },
  appearance: { theme: "", bg: "", bgUrl: "", bgCredit: "", scale: 0 },
  weather: { location: "", locationName: "" },
  timetable: {},
  notifyKey: "",
  // （2026-12-19 20:22）独立模式的示例公告（用户可在「定制看板 → 内容」里改）
  notice: "## 公告\n\n在**定制看板**里写点什么吧～\n\n- 支持 Markdown\n- 内容只保存在本机",
  noticeCustom: false,
  widgets: defaultWidgets(),
};

/** 编辑器里的星期顺序：周一 … 周日（key 为 JS getDay） */
export const WEEK_ORDER: { key: string; label: { zh: string; tw: string; en: string } }[] = [
  { key: "1", label: { zh: "周一", tw: "週一", en: "Mon" } },
  { key: "2", label: { zh: "周二", tw: "週二", en: "Tue" } },
  { key: "3", label: { zh: "周三", tw: "週三", en: "Wed" } },
  { key: "4", label: { zh: "周四", tw: "週四", en: "Thu" } },
  { key: "5", label: { zh: "周五", tw: "週五", en: "Fri" } },
  { key: "6", label: { zh: "周六", tw: "週六", en: "Sat" } },
  { key: "0", label: { zh: "周日", tw: "週日", en: "Sun" } },
];

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 把 "8:05" / "08:05" 规范成 "08:05"；不合法返回 "" */
export function normTime(v: unknown): string {
  const s = String(v ?? "").trim();
  const m = TIME_RE.exec(s);
  if (!m) return "";
  return `${pad2(Number(m[1]))}:${m[2]}`;
}

export function toMin(hhmm: string): number {
  const m = TIME_RE.exec(String(hhmm || ""));
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** 任取（可能来自旧版本 / 手动编辑过的 JSON）→ 稳定完整的 LocalBoardConfig */
export function normalizeLocalBoard(raw: unknown): LocalBoardConfig {
  const r: any = raw && typeof raw === "object" ? raw : {};
  const d = r.display && typeof r.display === "object" ? r.display : {};
  const a = r.appearance && typeof r.appearance === "object" ? r.appearance : {};
  const w = r.weather && typeof r.weather === "object" ? r.weather : {};
  const display: LocalBoardDisplay = {
    clock: d.clock !== false,
    seconds: d.seconds !== false,
    date: d.date !== false,
    subject: d.subject !== false,
    weather: d.weather !== false,
    timetable: d.timetable !== false,
    quote: d.quote !== false,
    version: d.version !== false,
    notice: d.notice !== false,
  };
  const appearance: LocalBoardAppearance = {
    theme: a.theme === "light" || a.theme === "dark" ? a.theme : "",
    bg: a.bg === "plain" || a.bg === "bing" || a.bg === "image" ? a.bg : "",
    bgUrl: typeof a.bgUrl === "string" ? a.bgUrl.slice(0, 2048) : "",
    bgCredit: typeof a.bgCredit === "string" ? a.bgCredit.slice(0, 200) : "",
    // （2026-12-25 21:00）本机缩放：0 = 跟随集控；否则 60–200
    scale: Number.isFinite(Number(a.scale)) && Number(a.scale) > 0 ? Math.min(200, Math.max(60, Math.round(Number(a.scale)))) : 0,
  };
  const timetable: Record<string, LocalTimetableItem[]> = {};
  if (r.timetable && typeof r.timetable === "object") {
    for (const key of Object.keys(r.timetable)) {
      if (!/^[0-6]$/.test(key)) continue;
      const rows = Array.isArray(r.timetable[key]) ? r.timetable[key] : [];
      const out: LocalTimetableItem[] = [];
      for (const row of rows.slice(0, 40)) {
        if (!row || typeof row !== "object") continue;
        out.push({
          subject: String(row.subject ?? "").slice(0, 40),
          start: String(row.start ?? "").slice(0, 8),
          end: String(row.end ?? "").slice(0, 8),
        });
      }
      timetable[key] = out;
    }
  }
  // （2026-12-19 20:55）控件布局：旧配置没有 widgets 字段 → 用默认布局；用户清空（[]）则保持为空
  let widgets: BoardWidget[] = defaultWidgets();
  if (Array.isArray(r.widgets)) {
    const seen = new Set<string>();
    const out: BoardWidget[] = [];
    for (const raw of r.widgets.slice(0, 40)) {
      if (!raw || typeof raw !== "object") continue;
      const type = String((raw as any).type ?? "");
      if (!WIDGET_TYPE_SET.has(type)) continue;
      let id = typeof (raw as any).id === "string" && (raw as any).id ? String((raw as any).id).slice(0, 40) : `w-${type}-${out.length}`;
      while (seen.has(id)) id = `${id}-${out.length}`;
      seen.add(id);
      const nx = Number((raw as any).x);
      const ny = Number((raw as any).y);
      const w: BoardWidget = {
        id,
        type: type as BoardWidgetType,
        x: Math.round(Math.min(100, Math.max(0, Number.isFinite(nx) ? nx : 50)) * 10) / 10,
        y: Math.round(Math.min(100, Math.max(0, Number.isFinite(ny) ? ny : 50)) * 10) / 10,
      };
      if (type === "html") {
        w.html = typeof (raw as any).html === "string" ? String((raw as any).html).slice(0, 20000) : "";
        const ww = Number((raw as any).w);
        const hh = Number((raw as any).h);
        w.w = Math.min(90, Math.max(4, Number.isFinite(ww) ? ww : 28));
        w.h = Math.min(60, Math.max(3, Number.isFinite(hh) ? hh : 14));
      }
      // （2026-12-25 21:02）倒计时 / 正计时 / 秒表：保留各自的数据并做基本清洗
      if (type === "countdown") {
        const dd = (raw as any).data && typeof (raw as any).data === "object" ? (raw as any).data : {};
        const list = Array.isArray(dd.items) ? dd.items.slice(0, 12) : [];
        const items: CountdownItem[] = [];
        for (let i = 0; i < list.length; i++) {
          const it = list[i] || {};
          const target = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(it.target ?? "")) ? String(it.target) : "";
          if (!target && !String(it.name ?? "").trim()) continue;
          items.push({
            id: String(it.id ?? "").slice(0, 40) || `cd-${i}`,
            name: String(it.name ?? "").slice(0, 30),
            target,
          });
        }
        w.data = { title: String(dd.title ?? "").slice(0, 30), items };
      } else if (type === "countup") {
        const dd = (raw as any).data && typeof (raw as any).data === "object" ? (raw as any).data : {};
        const since = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(dd.since ?? "")) ? String(dd.since) : "";
        w.data = { title: String(dd.title ?? "").slice(0, 30), since };
      } else if (type === "stopwatch") {
        const dd = (raw as any).data && typeof (raw as any).data === "object" ? (raw as any).data : {};
        w.data = {
          title: String(dd.title ?? "").slice(0, 30),
          startedAt: Math.max(0, Number(dd.startedAt) || 0),
          elapsedMs: Math.max(0, Number(dd.elapsedMs) || 0),
        };
      }
      out.push(w);
    }
    widgets = out;
  }
  return {
    className: typeof r.className === "string" ? r.className.slice(0, 40) : "",
    classCode: typeof r.classCode === "string" ? r.classCode.slice(0, 40) : "",
    display,
    appearance,
    weather: {
      location: typeof w.location === "string" ? w.location.slice(0, 20) : "",
      locationName: typeof w.locationName === "string" ? w.locationName.slice(0, 40) : "",
    },
    timetable,
    notifyKey: typeof r.notifyKey === "string" ? r.notifyKey : "",
    notice: typeof r.notice === "string" ? r.notice.slice(0, 2000) : "",
    // （2026-12-25 21:03）旧配置没有该字段 → false（跟随集控）；只有用户主动改过本机公告才为 true
    noticeCustom: r.noticeCustom === true,
    widgets,
  };
}

/** 从 LocalSettings 里取 localBoard（缺省返回默认值） */
export function getLocalBoard(ls: LocalSettings | null | undefined): LocalBoardConfig {
  return normalizeLocalBoard((ls as any)?.localBoard);
}

const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** 随机生成扫码通知通道 key：20 位，无易混淆字符 */
export function genNotifyKey(): string {
  const bytes = new Uint8Array(20);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  return out;
}

export interface LocalBoardDay {
  weekDays: number[];
  weekDiv: number;
  entries: { start: string; end: string; type: string; name: string; subject: string }[];
}

/**
 * 把本地课表（按星期）转换成与集控下发一致的 BoardData 结构，便于复用 board-core 的 todayEntries / currentEntry 等。
 * 只保留合法条目（科目非空、时间合法、start < end）；没有任何有效条目时返回 null。
 */
export function localTimetableToBoard(tt: Record<string, LocalTimetableItem[]> | null | undefined): { days: LocalBoardDay[] } | null {
  const days: LocalBoardDay[] = [];
  if (!tt) return null;
  for (const key of Object.keys(tt)) {
    const dow = Number(key);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6) continue;
    const entries: LocalBoardDay["entries"] = [];
    for (const row of tt[key] || []) {
      const subject = String(row.subject || "").trim();
      const start = normTime(row.start);
      const end = normTime(row.end);
      if (!subject || !start || !end || toMin(start) >= toMin(end)) continue;
      entries.push({ start, end, type: "class", name: subject, subject });
    }
    if (!entries.length) continue;
    entries.sort((a, b) => a.start.localeCompare(b.start));
    days.push({ weekDays: [dow], weekDiv: 0, entries });
  }
  return days.length ? { days } : null;
}

/** 默认课表行（新增一行时用）：按已有最后一节的结束时间顺延 45 分钟 */
export function nextTimetableRow(rows: LocalTimetableItem[]): LocalTimetableItem {
  let start = 8 * 60;
  let end = 8 * 60 + 45;
  if (rows.length) {
    const last = rows[rows.length - 1];
    const e = toMin(last.end);
    if (e > 0) {
      const s = Math.min(23 * 60 + 15, e + 10);
      start = s;
      end = Math.min(23 * 60 + 59, s + 45);
    }
  }
  return { subject: "", start: `${pad2(Math.floor(start / 60))}:${pad2(start % 60)}`, end: `${pad2(Math.floor(end / 60))}:${pad2(end % 60)}` };
}

/** 星期几的中文/繁体/英文写法（date 的 getDay()） */
export function weekdayName(dow: number, lang: "zh-CN" | "zh-TW" | "en"): string {
  // （2026-12-19 18:43）日期行按设计稿写成「星期五」这种全称；今日课表岛头部也复用这个值。
  const zh = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  const tw = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  const en = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const i = ((dow % 7) + 7) % 7;
  return lang === "en" ? en[i] : lang === "zh-TW" ? tw[i] : zh[i];
}

// ───────────── 倒计时 / 正计时 / 秒表（2026-12-25 21:05） ─────────────

/** 解析本地时间 "YYYY-MM-DDTHH:MM" → epoch ms；非法返回 NaN */
export function parseLocalDateTime(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(s || ""));
  if (!m) return NaN;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0).getTime();
}

export interface DurationParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
}

/** 把一段时长（毫秒）拆成 天 / 时 / 分 / 秒；负数按 0 处理 */
export function splitDuration(ms: number): DurationParts {
  const total = Math.max(0, Math.floor(Number.isFinite(ms) ? ms : 0));
  const seconds = Math.floor(total / 1000) % 60;
  const minutes = Math.floor(total / 60000) % 60;
  const hours = Math.floor(total / 3600000) % 24;
  const days = Math.floor(total / 86400000);
  return { days, hours, minutes, seconds, totalMs: total };
}

/** 秒表当前已走毫秒：elapsedMs + (startedAt ? now - startedAt : 0) */
export function stopwatchElapsed(data: { startedAt?: number; elapsedMs?: number } | undefined, nowMs: number): number {
  const base = Math.max(0, Number(data?.elapsedMs) || 0);
  const st = Math.max(0, Number(data?.startedAt) || 0);
  return base + (st > 0 ? Math.max(0, nowMs - st) : 0);
}

/** 补零 */
export function two(n: number, width = 2): string {
  return String(Math.max(0, Math.floor(n))).padStart(width, "0");
}
