<!-- （2026-12-19 20:10）看板新版界面：antdv + Tailwind；未绑定集控也能独立使用（本地课表/公告/天气），
     扫码通知（需登录莫宁岛后发送）、定制看板抽屉、上拉捷径、通知全屏展示；保留集控绑定 / 同步 / 缓存 / 离线。 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { Modal, message, theme as antdThemeApi } from "ant-design-vue";
import {
  BorderOutlined,
  AppstoreOutlined,
  AppstoreAddOutlined,
  CalendarOutlined,
  CheckOutlined,
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  DragOutlined,
  EditOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  HighlightOutlined,
  LoadingOutlined,
  MessageOutlined,
  MinusOutlined,
  PlusOutlined,
  SwitcherOutlined,
  ReloadOutlined,
  ScanOutlined,
  SearchOutlined,
  SettingOutlined,
  SkinOutlined,
  UpOutlined,
  UploadOutlined,
  RightOutlined,
  CaretRightOutlined,
} from "@ant-design/icons-vue";
import logoUrl from "./assets/logo.png";
import {
  currentEntry,
  currentMainText,
  currentWeek,
  effectiveEntries,
  entryKind,
  entryProgress,
  examsForDay,
  makeEnvelope,
  nextEntry,
  nextMainText,
  pad2,
  parseEnvelope,
  remainingMinutes,
  todayEntries,
  toMin as bToMin,
  validateConfigPayload,
  validateExamsPayload,
  validateSchedulePayload,
  validateWeatherPayload,
  weatherEmoji,
  ymd,
  type BoardCacheKind,
} from "@mornheisland/board-core";
import {
  assetUrl,
  cmd,
  emitSettingsChanged,
  isTauri,
  onSettingsChanged,
  toBridgeError,
  type BootstrapInfo,
  type BridgeError,
  type DeviceInfo,
  type LocalSettings,
} from "./bridge";
import { createT, detectLang, normalizeLang, type Lang } from "./i18n";
import { renderMarkdownLite } from "./lib/markdownLite";
import Blackboard from "./components/Blackboard.vue";
import TimerDialog from "./components/TimerDialog.vue";
import ShortcutWheel from "./components/ShortcutWheel.vue";
import { Timer as TimerIcon } from "lucide-vue-next";
import AnnotationLayer from "./components/AnnotationLayer.vue";
import { playNotifySound, stopNotifySound } from "./lib/notifySound";
import { calcPress, calcToggleSign, newCalcState, type CalcState } from "./lib/calc";
import { csesToLocalTimetable } from "./lib/cses";
import { makeBt } from "./lib/boardText";
import {
  DEFAULT_HTML_WIDGET,
  WEEK_ORDER,
  defaultWidgets,
  genNotifyKey,
  getLocalBoard,
  localTimetableToBoard,
  nextTimetableRow,
  normTime,
  parseLocalDateTime,
  splitDuration,
  stopwatchElapsed,
  toMin as lToMin,
  two,
  weekdayName,
  type BoardWidget,
  type BoardWidgetType,
  type DurationParts,
  type LocalBoardConfig,
  type LocalTimetableItem,
} from "./lib/localBoard";
import {
  defaultShortcuts,
  guessName,
  newShortcutId,
  normalizeShortcuts,
  sanitizeIcon,
  tileGlyph,
  tileHue,
  type BoardShortcut,
  type ShortcutApp,
  type ShortcutKind,
} from "./lib/shortcuts";

// ───────────── 语言 / 文案 ─────────────
const lang = ref<Lang>(detectLang());
const t = computed(() => createT(lang.value));
const bt = makeBt(() => lang.value);

// ───────────── 基础状态 ─────────────
const phase = ref<"booting" | "board" | "blocked">("booting");
const boot = ref<BootstrapInfo | null>(null);
const appVersion = ref("0.1.0");
const buildCommit = typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "dev";
const buildDate = typeof __APP_COMMIT_DATE__ === "string" ? __APP_COMMIT_DATE__ : "";
const localSettings = ref<LocalSettings>({});
const consoleUrlDraft = ref("");
const lb = ref<LocalBoardConfig>(getLocalBoard({}));
const now = ref(new Date());
const booted = ref(false);

const hasToken = ref(false);
const deviceInfo = ref<DeviceInfo | null>(null);
const isBound = computed(() => hasToken.value && !!deviceInfo.value);
const installationId = ref("");
const isFullscreen = ref(false);

// （2026-12-25 22:25）自定义标题栏：窗口已去掉系统装饰，这里拖动 / 最小化 / 最大化 / 隐藏到托盘
const tbMaximized = ref(false);
async function tbMinimize(): Promise<void> {
  try {
    await cmd("window_minimize");
  } catch (e) {
    logEvent("warn", `window_minimize 失败: ${String(e)}`);
  }
}
async function tbToggleMax(): Promise<void> {
  try {
    tbMaximized.value = await cmd<boolean>("window_toggle_maximize");
  } catch (e) {
    logEvent("warn", `window_toggle_maximize 失败: ${String(e)}`);
  }
}
async function tbHideToTray(): Promise<void> {
  try {
    await cmd("window_hide_main");
  } catch (e) {
    logEvent("warn", `window_hide_main 失败: ${String(e)}`);
  }
}
function tbDragStart(e: MouseEvent): void {
  if (e.button !== 0) return;
  void cmd("window_start_drag").catch(() => undefined);
}

// ───────────── 集控数据（仅绑定后） ─────────────
const cfgRaw = ref<Record<string, any> | null>(null);
// （2026-12-25 20:45）集控下发的「锁定键」集合：只有这些键才强制取集控值；其余键允许本机覆盖。
const cfgLockedKeys = ref<string[]>([]);
const lockedSet = computed<Set<string>>(() => new Set(Array.isArray(cfgLockedKeys.value) ? cfgLockedKeys.value : []));
function isLocked(key: string): boolean {
  return lockedSet.value.has(key);
}
const schedData = ref<any | null>(null);
const schedError = ref<string | null>(null);
const exams = ref<any[]>([]);
const weather = ref<any | null>(null);
const quote = ref<{ text: string; from: string } | null>(null);
const bing = ref<{ url: string; copyright: string } | null>(null);
const weatherFetchedAt = ref<string | null>(null);
const known = { classId: "", scheduleVersion: "", examsVersion: "" };
const appliedConfigRevision = ref<number | null>(null);
let appliedConfigHash = "";
let wallpaperKey = "";
const wallpaperUrl = ref("");
let weatherFetchedLoc = "";
let bingDate = "";
let lastDay = "";

const syncState = ref<"idle" | "ok" | "offline" | "blocked">("idle");
const blockedReason = ref<"" | "revoked" | "disabled" | "class_missing" | "update">("");
const lastError = ref("");
let failures = 0;
let pollSeconds = 10;
let stopped = true;
let syncing = false;
let syncTimer: number | undefined;

const apiBase = computed(() => boot.value?.apiBase || "https://mornheisland.heycrab.xyz/api");
const origin = computed(() => apiBase.value.replace(/\/api\/?$/, ""));

const DEFAULT_CFG: Record<string, any> = {
  theme: "light",
  showSeconds: true,
  showClock: true,
  showDate: true,
  showSubject: true,
  showWeather: true,
  showNotice: true,
  showTimetable: true,
  showQuote: true,
  showVersion: true,
  bgType: "gradient",
  bgValue: "",
  bgCredit: "",
  notice: "",
  weatherLocation: "",
  termStart: null,
  scale: 100,
};
const c = computed<Record<string, any>>(() => ({ ...DEFAULT_CFG, ...(cfgRaw.value || {}) }));

// （2026-12-19 21:00）控件列表：布局与增删是「定制看板」的本机 UI 配置（lb.widgets）。
// 绑定集控时，集控下发的 show* 开关仍然生效（作为额外过滤），但位置/自定义 HTML 始终由本机决定。
const widgetList = computed<BoardWidget[]>(() => (Array.isArray(lb.value.widgets) ? lb.value.widgets : defaultWidgets()));
const consoleAllows = computed<Record<string, boolean>>(() => {
  const cv = c.value;
  return {
    clock: cv.showClock !== false,
    date: cv.showDate !== false,
    lesson: cv.showSubject !== false,
    weather: cv.showWeather !== false,
    timetable: cv.showTimetable !== false,
    notice: cv.showNotice !== false,
    quote: cv.showQuote !== false,
    version: cv.showVersion !== false,
    class: true,
    html: true,
  };
});
const shownWidgets = computed<BoardWidget[]>(() => {
  const list = widgetList.value;
  if (!isBound.value) return list;
  // （2026-12-25 21:08）只有「被集控锁定的 show* 键」才强制生效；未锁定的开关不覆盖本机控件列表。
  const lockKey: Record<string, string> = {
    clock: "showClock",
    date: "showDate",
    lesson: "showSubject",
    weather: "showWeather",
    timetable: "showTimetable",
    notice: "showNotice",
    quote: "showQuote",
    version: "showVersion",
  };
  return list.filter((w) => {
    const k = lockKey[w.type];
    if (!k || !isLocked(k)) return true;
    return consoleAllows.value[w.type] !== false;
  });
});
const shownTypes = computed(() => new Set(shownWidgets.value.map((w) => w.type)));
// 显示开关：时钟秒数沿用原来的约定；其余 q 值主要用于少量文案判断
const disp = computed(() => {
  const b = isBound.value;
  const cv = c.value;
  const lv = lb.value.display;
  return {
    clock: shownTypes.value.has("clock"),
    // （2026-12-25 21:09）秒数：只有 showSeconds 被锁定时才跟随集控，否则用本机设置
    seconds: b && isLocked("showSeconds") ? cv.showSeconds !== false : lv.seconds,
    date: shownTypes.value.has("date"),
    subject: shownTypes.value.has("lesson"),
    weather: shownTypes.value.has("weather"),
    timetable: shownTypes.value.has("timetable"),
    quote: shownTypes.value.has("quote"),
    version: shownTypes.value.has("version"),
    notice: shownTypes.value.has("notice"),
  };
});

// 主题：（2026-12-25 21:10）锁 theme → 强制集控；否则本机显式选择优先，其次绑定用集控、独立按时间自动
const consoleTheme = computed<"light" | "dark">(() => (String(c.value.theme || "light") === "dark" ? "dark" : "light"));
const effTheme = computed<"light" | "dark">(() => {
  if (isBound.value && isLocked("theme")) return consoleTheme.value;
  const loc = String(lb.value.appearance.theme || "");
  if (loc === "light" || loc === "dark") return loc;
  if (isBound.value) return consoleTheme.value;
  const h = now.value.getHours();
  return h >= 18 || h < 6 ? "dark" : "light";
});
const antdTheme = computed(() => ({
  algorithm: effTheme.value === "dark" ? antdThemeApi.darkAlgorithm : antdThemeApi.defaultAlgorithm,
  //（2026-12-26 19:10）zIndexPopupBase 抬高：小黑板/批注抽屉 z-index 2600，antd 浮层默认 1030 会被压在下面
  token: { colorPrimary: "#e8590c", borderRadius: 12, fontFamily: "var(--font-ui)", zIndexPopupBase: 3000 },
}));

// 背景：（2026-12-25 21:10）锁 bgType → 集控；否则本机显式选择优先，未选时绑定跟随集控
const consoleBgKind = computed<"plain" | "bing" | "image">(() => {
  const b = String(c.value.bgType || "");
  if (b === "bing") return "bing";
  if (b === "image") return "image";
  return "plain";
});
const bgKind = computed<"plain" | "bing" | "image">(() => {
  if (isBound.value && isLocked("bgType")) return consoleBgKind.value;
  const a = lb.value.appearance;
  if (a.bg === "bing") return "bing";
  if (a.bg === "image") return a.bgUrl.trim() ? "image" : "plain";
  if (a.bg === "plain") return "plain";
  if (isBound.value) return consoleBgKind.value;
  return "plain";
});
const bgUrlRaw = computed(() => {
  const a = lb.value.appearance;
  // 绑定时：被锁 bgType 或本机未显式选背景 → 集控地址；否则本机地址
  const useConsole = isBound.value && (isLocked("bgType") || a.bg === "");
  if (useConsole) {
    const v = String(c.value.bgValue || "").trim();
    if (!v) return "";
    return /^https?:\/\//i.test(v) ? v : `${origin.value}${v.startsWith("/") ? "" : "/"}${v}`;
  }
  return a.bgUrl.trim();
});
const onImage = computed(() => bgKind.value !== "plain" && !!wallpaperUrl.value);

const bgStyle = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {};
  if (onImage.value) {
    out.backgroundImage = `url("${wallpaperUrl.value}")`;
    out.backgroundSize = "cover";
    out.backgroundPosition = "center";
    out.backgroundRepeat = "no-repeat";
    out.backgroundColor = effTheme.value === "dark" ? "#141517" : "#f6f3ec";
  } else {
    out.background = effTheme.value === "dark" ? "#141517" : "#f6f3ec";
  }
  return out;
});

const rootStyle = computed(() => {
  // （2026-12-25 21:12）缩放：集控锁定 scale 才强制用集控值；否则本机设了就用本机，未设时绑定跟随集控 / 独立 100
  const localScale = Number(lb.value.appearance.scale) || 0;
  const consoleScale = Number(c.value.scale) || 100;
  const eff = isBound.value ? (isLocked("scale") || localScale <= 0 ? consoleScale : localScale) : localScale > 0 ? localScale : 100;
  const scale = Math.min(2, Math.max(0.6, eff / 100));
  // （2026-12-19 18:55）1em 从 1vmin 提到 1.5vmin：原来小字在 1080p 上只有 ~10px，比为设计稿偏小一半；
  // 字号翻大后时钟/日期等「已经够大」的元素在下面单独调小，保持整体比例。
  return { fontSize: `${(1.5 * scale).toFixed(3)}vmin` };
});

const creditLine = computed(() => {
  if (bgKind.value === "bing") return bing.value?.copyright || "";
  if (bgKind.value === "image") {
    const a = lb.value.appearance;
    const useConsole = isBound.value && (isLocked("bgType") || a.bg === "");
    return useConsole ? String(c.value.bgCredit || "").trim() : a.bgCredit.trim();
  }
  return "";
});

// ───────────── 时间 ─────────────
const hhmm = computed(() => `${pad2(now.value.getHours())}:${pad2(now.value.getMinutes())}`);
const hm = computed(() => `${pad2(now.value.getHours())}:${pad2(now.value.getMinutes())}`);
const ss = computed(() => pad2(now.value.getSeconds()));
const weekdayLabel = computed(() => weekdayName(now.value.getDay(), lang.value));
const dateLine = computed(() => {
  const d = now.value;
  if (lang.value === "en") {
    try {
      return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", weekday: "long" }).format(d);
    } catch {}
  }
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdayLabel.value}`;
});

// ───────────── 课表（绑定=集控 / 独立=本地；集控还没下发课表时回退本地） ─────────────
const week = computed(() => currentWeek(c.value.termStart, now.value));
const localDays = computed(() => localTimetableToBoard(lb.value.timetable));
const stdEntries = computed(() => {
  if (isBound.value && schedData.value) {
    // （2026-12-26 17:40）当日调课（换课）：集控下发的 schedule 里带 overrides（ci_class_swaps）；
    // 今天命中就用这份「当日课表」整份代替标准课表，没命中再走标准课表。
    const ov = (schedData.value as any)?.overrides;
    if (Array.isArray(ov)) {
      const today = ymd(now.value);
      const hit = ov.find((o: any) => o && o.date === today);
      if (hit && Array.isArray(hit.entries)) return hit.entries;
    }
    return todayEntries(schedData.value, now.value.getDay(), week.value);
  }
  return localDays.value ? todayEntries(localDays.value, now.value.getDay(), null) : [];
});
const examEntries = computed(() => (isBound.value ? examsForDay(exams.value, ymd(now.value), t.value("desktop.board.exam")) : []));
const entries = computed(() => effectiveEntries(stdEntries.value, examEntries.value));
const current = computed(() => currentEntry(entries.value, hhmm.value));
const next = computed(() => nextEntry(entries.value, hhmm.value));
const hasSchedule = computed(() => (isBound.value && !!schedData.value ? true : localDays.value !== null));

const labelsCur = computed(() => ({
  exam: t.value("desktop.board.exam"),
  classPeriod: t.value("desktop.board.classPeriod"),
  break: t.value("desktop.board.break"),
  activity: t.value("desktop.board.activity"),
  rest: t.value("desktop.board.rest"),
}));
const labelsNext = computed(() => ({
  exam: t.value("desktop.board.exam"),
  classPeriod: t.value("desktop.board.classPeriod"),
  break: t.value("desktop.board.break"),
  nextClass: t.value("desktop.board.nextClass"),
}));
const currentText = computed(() => currentMainText(current.value, labelsCur.value));
const nextText = computed(() => nextMainText(next.value, labelsNext.value));
const progressPct = computed(() => Math.round(entryProgress(current.value, hhmm.value) * 1000) / 10);
const remainMin = computed(() => remainingMinutes(current.value, hhmm.value, now.value.getSeconds()));
const kind = computed(() => entryKind(current.value));
const kindLabel = computed(() => {
  const k = kind.value;
  if (k === "exam") return bt("exam");
  if (k === "class") return bt("inClass");
  if (k === "break") return bt("break");
  if (k === "activity") return bt("activity");
  return bt("rest");
});

const ttRows = computed(() => {
  const cur = current.value;
  const nx = next.value;
  const nowMin = now.value.getHours() * 60 + now.value.getMinutes();
  return entries.value.map((e: any) => {
    const k = entryKind(e);
    let label: string;
    if (k === "exam") label = e.subject || e.name || bt("exam");
    else if (k === "class") label = e.subject || e.name || bt("ttNoSubject");
    else label = e.name || (k === "break" ? bt("break") : k === "activity" ? bt("activity") : bt("rest"));
    const state = e === cur ? "now" : e === nx ? "next" : bToMin(e.end) <= nowMin ? "past" : "upcoming";
    return { start: e.start, end: e.end, label, state };
  });
});

// ───────────── 文案：顶部 / 底部 ─────────────
const deviceIdText = computed(() => {
  const id = deviceInfo.value?.boardDeviceId;
  if (id) return id;
  return installationId.value ? `local-${installationId.value.slice(0, 8)}` : "—";
});
const classLine = computed(() => {
  if (isBound.value) {
    const d = deviceInfo.value!;
    const name = d.className || bt("pendingClass");
    return d.classCode ? `${name} | ${d.classCode}` : name;
  }
  const name = lb.value.className.trim() || bt("pendingClass");
  const code = lb.value.classCode.trim();
  return code ? `${name} | ${code}` : name;
});
const bindName = computed(() => {
  const d = deviceInfo.value;
  if (!d) return "";
  return d.className ? `${d.className}${d.name ? " · " + d.name : ""}` : d.name || "—";
});
const stateLine = computed(() => {
  if (!isBound.value) return bt("unbound");
  if (syncState.value === "offline") return t.value("desktop.board.offline");
  return week.value != null ? bt("boundWeek", { n: week.value }) : bt("bound");
});
const stateDot = computed(() => {
  if (!isBound.value) return "off";
  return syncState.value === "ok" ? "on" : "warn";
});

// （2026-12-25 21:14）公告：锁 notice → 集控；否则本机主动改过（noticeCustom）用本机，未改过则绑定跟随集控 / 独立用本机
const noticeText = computed(() => {
  if (!isBound.value) return String(lb.value.notice || "");
  if (isLocked("notice")) return String(c.value.notice || "");
  if (lb.value.noticeCustom) return String(lb.value.notice || "");
  return String(c.value.notice || "");
});
const noticeHtml = computed(() => renderMarkdownLite(noticeText.value));
const quoteText = computed(() => quote.value?.text || "");
const quoteFrom = computed(() => quote.value?.from || "");

// ───────────── 天气 ─────────────
const wxNow = computed<any>(() => weather.value?.now || null);
const wxToday = computed<any>(() => weather.value?.today || null);
const wxEmoji = computed(() => (wxNow.value?.icon != null ? weatherEmoji(wxNow.value.icon) : "🌡"));
const consoleWxLoc = computed(() => String(c.value.weatherLocation || "").trim());
// （2026-12-25 21:16）天气城市：锁 weatherLocation → 集控；否则本机填了就用本机，没填跟随集控
const wxUsingLocal = computed(() => {
  const local = lb.value.weather.location.trim();
  return !!local && (!isBound.value || !isLocked("weatherLocation"));
});
const wxLoc = computed(() => {
  const local = lb.value.weather.location.trim();
  if (wxUsingLocal.value) return local;
  if (isBound.value) return consoleWxLoc.value || local;
  return local;
});
// （2026-12-19 18:58）直辖市/地级市常见 name="北京"、adm1="北京市"、adm2="北京市"：去掉「省/市/区/县」后缀后
// 是同一个地方就不重复拼一遍（「北京 · 北京市」→「北京」）。
function tidyPlace(s: string): string {
  const raw = String(s || "").trim();
  const parts = raw.split(/\s*·\s*/);
  if (parts.length === 2) {
    const strip = (x: string) => x.replace(/(特别行政区|自治区|自治州|省|市|区|县)$/u, "");
    if (strip(parts[1]) === strip(parts[0])) return parts[0];
  }
  return raw;
}
const wxLocName = computed(() => {
  const loc = wxLoc.value;
  if (isBound.value && !wxUsingLocal.value && consoleWxLoc.value) {
    return tidyPlace(lb.value.weather.location === loc ? lb.value.weather.locationName || loc : consoleWxLoc.value);
  }
  return tidyPlace(lb.value.weather.locationName || loc || "");
});
const wxQuery = ref("");
const wxResults = ref<any[]>([]);
const wxSearching = ref(false);
const wxSearchErr = ref("");

// ───────────── 日志 ─────────────
function logEvent(level: "info" | "warn" | "error", msg: string): void {
  void cmd("log_event", { level, message: msg }).catch(() => {});
}

// ───────────── 本地看板配置（自动保存） ─────────────
let lastSavedLbJson = "";
let saveTimer: number | undefined;

function lbJson(): string {
  return JSON.stringify(lb.value);
}

async function saveLocalBoard(): Promise<void> {
  try {
    const next: LocalSettings = { ...localSettings.value, localBoard: JSON.parse(lbJson()) };
    localSettings.value = next;
    lastSavedLbJson = lbJson();
    await cmd("local_settings_set", { settings: next });
    await emitSettingsChanged(next);
  } catch (e) {
    logEvent("warn", `本地看板配置保存失败：${toBridgeError(e).message}`);
    message.error(bt("saveFailed", { msg: toBridgeError(e).message }));
  }
}

watch(
  lb,
  () => {
    if (!booted.value) return;
    if (lbJson() === lastSavedLbJson) return;
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = undefined;
      void saveLocalBoard();
    }, 450);
  },
  { deep: true },
);

// ───────────── 缓存信封 / 状态持久化 ─────────────
async function writeEnvelope(
  kind: BoardCacheKind,
  payload: unknown,
  meta: { revision?: number | string | null; serverUpdatedAt?: string | null; hash?: string | null } = {},
): Promise<void> {
  try {
    const env = makeEnvelope(kind, payload, meta);
    await cmd("write_cache", { kind, content: JSON.stringify(env) });
  } catch (e) {
    logEvent("warn", `缓存写入失败 ${kind}: ${toBridgeError(e).message}`);
  }
}

let statePersistTimer: number | undefined;
function persistStateDebounced(): void {
  if (statePersistTimer !== undefined) clearTimeout(statePersistTimer);
  statePersistTimer = window.setTimeout(() => {
    statePersistTimer = undefined;
    void persistState();
  }, 400);
}

async function persistState(): Promise<void> {
  if (!isBound.value) return;
  const st: Record<string, unknown> = {
    installationId: installationId.value,
    device: deviceInfo.value,
    known: { classId: known.classId, scheduleVersion: known.scheduleVersion, examsVersion: known.examsVersion },
    appliedConfigRevision: appliedConfigRevision.value,
    lastSyncAt: new Date().toISOString(),
    weather: weatherFetchedLoc ? { location: weatherFetchedLoc, fetchedAt: weatherFetchedAt.value } : null,
    wallpaper: wallpaperKey || null,
  };
  try {
    await cmd("save_state", { state: st });
  } catch {}
}

// ───────────── 壁纸 / 必应 / 天气 / 一言 ─────────────
async function ensureWallpaper(): Promise<void> {
  const k = bgKind.value;
  if (k === "plain") {
    wallpaperUrl.value = "";
    wallpaperKey = "";
    return;
  }
  const raw = k === "bing" ? bing.value?.url || "" : bgUrlRaw.value;
  if (!raw) {
    wallpaperUrl.value = "";
    wallpaperKey = "";
    return;
  }
  if (raw === wallpaperKey && wallpaperUrl.value) return;
  try {
    const r = await cmd<{ path: string }>("cache_asset", { url: raw });
    if (r && r.path) {
      wallpaperUrl.value = await assetUrl(r.path);
      wallpaperKey = raw;
    }
  } catch (e) {
    logEvent("warn", `壁纸缓存失败：${toBridgeError(e).message}`);
    wallpaperUrl.value = /^https?:\/\//i.test(raw) ? raw : "";
  }
}

async function loadBing(force = false): Promise<void> {
  const today = ymd(now.value);
  if (!force && bing.value && bingDate === today) return;
  try {
    const r = await cmd<any>("bing_daily");
    if (r && r.url) {
      bing.value = { url: String(r.url), copyright: String(r.copyright || "") };
      bingDate = today;
    }
  } catch (e) {
    logEvent("warn", `必应每日一图获取失败：${toBridgeError(e).message}`);
  }
}

async function loadWeather(force = false): Promise<void> {
  const loc = wxLoc.value;
  if (!loc || !disp.value.weather) return;
  if (loc !== weatherFetchedLoc) force = true;
  const last = weatherFetchedAt.value ? Date.parse(weatherFetchedAt.value) : 0;
  if (!force && weather.value && weatherFetchedLoc === loc && Date.now() - last < 10 * 60 * 1000) return;
  try {
    const w = await cmd<any>("fetch_weather", { location: loc });
    if (validateWeatherPayload(w) !== null) throw new Error("invalid weather payload");
    weather.value = w;
    weatherFetchedLoc = loc;
    weatherFetchedAt.value = new Date().toISOString();
    await writeEnvelope("weather", w, {});
    weatherFetchedLoc = loc;
    if (isBound.value) await persistState();
  } catch (e) {
    logEvent("warn", `天气获取失败：${toBridgeError(e).message}`);
  }
}

async function refreshQuote(): Promise<void> {
  try {
    const q = await cmd<any>("fetch_quote");
    if (q && q.text) quote.value = { text: String(q.text), from: String(q.from || q.who || "") };
  } catch (e) {
    logEvent("warn", `一言获取失败：${toBridgeError(e).message}`);
  }
}

async function searchWeather(): Promise<void> {
  const q = wxQuery.value.trim();
  if (!q || wxSearching.value) return;
  wxSearching.value = true;
  wxSearchErr.value = "";
  wxResults.value = [];
  try {
    const r = await cmd<any>("weather_lookup", { q });
    const list = Array.isArray(r?.results) ? r.results : Array.isArray(r) ? r : [];
    wxResults.value = list;
    if (!list.length) wxSearchErr.value = bt("wxNoResult");
  } catch {
    wxSearchErr.value = bt("wxSearchFailed");
  } finally {
    wxSearching.value = false;
  }
}

function pickWeather(r: any): void {
  const name = String(r.name || "");
  const strip = (s: string) => String(s || "").replace(/(特别行政区|自治区|自治州|省|市|区|县)$/u, "");
  const cands = [r.adm2, r.adm1].filter((s) => s && s !== name);
  const sub = cands.find((s) => strip(s) !== strip(name)) || "";
  lb.value.weather.location = String(r.id || "");
  lb.value.weather.locationName = sub ? `${name} · ${sub}` : name;
  wxResults.value = [];
  wxQuery.value = "";
}

function clearLocalWx(): void {
  lb.value.weather.location = "";
  lb.value.weather.locationName = "";
  wxResults.value = [];
}

async function refreshAux(): Promise<void> {
  if (bgKind.value === "bing") {
    await loadBing(true);
    await ensureWallpaper();
  }
  await loadWeather(true);
  await refreshQuote();
  void ensureNotifyChannel(true);
}

// ───────────── 同步 ─────────────
function backoffMs(fails: number): number {
  const exp = Math.min(fails - 1, 6);
  const base = Math.min(300000, 5000 * Math.pow(2, Math.max(0, exp)));
  return Math.round(base * (0.8 + Math.random() * 0.4));
}

function buildRuntime(): Record<string, unknown> {
  const scr: any = typeof window !== "undefined" ? window.screen : {};
  const out: Record<string, unknown> = {
    appVersion: appVersion.value,
    platform: "windows",
    webviewVersion: String(navigator.userAgent || "").slice(0, 64),
    osVersion: String(navigator.platform || "").slice(0, 64) || undefined,
  };
  const w = Number(scr?.width ?? 0);
  const h = Number(scr?.height ?? 0);
  const sf = Number(window.devicePixelRatio || 1);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 && sf > 0 && sf <= 16) {
    out.screen = { width: Math.round(w), height: Math.round(h), scaleFactor: sf };
  }
  if (lastError.value) out.lastError = lastError.value.slice(0, 500);
  return out;
}

function enterBlocked(reason: "revoked" | "disabled" | "class_missing" | "update", msg: string): void {
  stopSync();
  syncState.value = "blocked";
  blockedReason.value = reason;
  lastError.value = msg || "";
  phase.value = "blocked";
  logEvent("warn", `同步被阻止：${reason} ${msg}`);
}

async function applySync(p: any): Promise<void> {
  if (!p || typeof p !== "object") throw { status: 0, error: "bad_response", msg: "同步响应格式错误" };
  if (p.protocolVersion !== 1) throw { status: 426, error: "protocol_unsupported", msg: "客户端协议版本不受支持，请更新客户端" };

  if (p.device && typeof p.device === "object") {
    const d = p.device;
    deviceInfo.value = {
      boardDeviceId: String(d.boardDeviceId || deviceInfo.value?.boardDeviceId || ""),
      classId: String(d.classId || ""),
      className: String(d.className || ""),
      orgName: String(d.orgName || ""),
      name: String(d.name || deviceInfo.value?.name || ""),
      classCode: String(d.classCode || deviceInfo.value?.classCode || ""),
    };
    if (d.classId) known.classId = String(d.classId);
  }
  if (typeof p.pollIntervalSeconds === "number" && p.pollIntervalSeconds > 0) {
    pollSeconds = Math.min(120, Math.max(4, Math.round(p.pollIntervalSeconds)));
  }

  let cfgApplied = false;
  // （2026-12-25 20:45）锁定键（学校层 lockedKeys）：每次同步都更新，解绑 / 换班后清空
  if (p.config && typeof p.config === "object") {
    cfgLockedKeys.value = Array.isArray(p.config.lockedKeys) ? p.config.lockedKeys.map((x: any) => String(x)) : [];
  }
  if (p.config && p.config.values) {
    const err = validateConfigPayload(p.config.values);
    if (err) {
      logEvent("warn", `配置包校验失败，已忽略：${err}`);
    } else {
      const hash = String(p.config.hash || "");
      if (!cfgRaw.value || hash !== appliedConfigHash) {
        cfgRaw.value = p.config.values as Record<string, any>;
        appliedConfigHash = hash;
        cfgApplied = true;
      }
      if (typeof p.config.revision === "number") appliedConfigRevision.value = p.config.revision;
      if (cfgApplied) {
        await writeEnvelope("config", p.config.values, {
          revision: typeof p.config.revision === "number" ? p.config.revision : null,
          serverUpdatedAt: p.config.updatedAt ?? null,
          hash: hash || null,
        });
      }
    }
  }

  if (p.schedule === null) {
    if (p.scheduleError) {
      schedData.value = null;
      schedError.value = String(p.scheduleError);
      known.scheduleVersion = "";
    }
  } else if (p.schedule && p.schedule.data) {
    const err = validateSchedulePayload(p.schedule.data);
    if (err) {
      logEvent("warn", `课表包校验失败，已忽略：${err}`);
    } else {
      schedData.value = p.schedule.data;
      schedError.value = null;
      known.scheduleVersion = String(p.schedule.version || "");
      await writeEnvelope("schedule", p.schedule.data, {
        revision: p.schedule.version ?? null,
        serverUpdatedAt: p.schedule.updatedAt ?? null,
      });
    }
  }

  if (p.exams && Array.isArray(p.exams.entries)) {
    const payload = { entries: p.exams.entries };
    const err = validateExamsPayload(payload);
    if (!err) {
      exams.value = p.exams.entries;
      known.examsVersion = String(p.exams.version || "");
      await writeEnvelope("exams", payload, {
        revision: p.exams.version ?? null,
        serverUpdatedAt: p.exams.updatedAt ?? null,
      });
    } else {
      logEvent("warn", `考试包校验失败，已忽略：${err}`);
    }
  }

  await ensureWallpaper();
  if (cfgApplied || !weather.value) await loadWeather(cfgApplied);
}

function stopSync(): void {
  stopped = true;
  if (syncTimer !== undefined) {
    clearTimeout(syncTimer);
    syncTimer = undefined;
  }
}

function scheduleNext(ms: number): void {
  if (stopped) return;
  if (syncTimer !== undefined) clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    void doSync();
  }, Math.max(1000, ms));
}

async function doSync(): Promise<void> {
  if (stopped || syncing) return;
  syncing = true;
  try {
    const payload: Record<string, unknown> = {
      protocolVersion: 1,
      known: {
        classId: known.classId || undefined,
        scheduleVersion: known.scheduleVersion || undefined,
        examsVersion: known.examsVersion || undefined,
      },
      appliedConfigRevision: appliedConfigRevision.value ?? undefined,
      runtime: buildRuntime(),
      acks: [],
      commandAcks: [],
    };
    const p = await cmd<any>("sync_board", { payload });
    failures = 0;
    syncState.value = "ok";
    lastError.value = "";
    await applySync(p);
    await persistState();
    scheduleNext(pollSeconds * 1000);
  } catch (e) {
    const be = toBridgeError(e);
    if (be.status === 401 || be.code === "device_revoked" || be.code === "device_invalid_token" || be.code === "device_token_required") {
      enterBlocked("revoked", be.message);
    } else if (be.status === 403 || be.code === "device_disabled") {
      enterBlocked("disabled", be.message);
    } else if (be.status === 409 || be.code === "class_missing") {
      enterBlocked("class_missing", be.message);
    } else if (be.status === 426 || be.code === "protocol_unsupported") {
      enterBlocked("update", be.message);
    } else {
      failures += 1;
      syncState.value = "offline";
      lastError.value = be.message || be.code || "network error";
      logEvent("warn", `sync 失败（第 ${failures} 次）：${be.status} ${be.code} ${be.message}`);
      scheduleNext(backoffMs(failures));
    }
  } finally {
    syncing = false;
  }
}

function startSync(): void {
  stopSync();
  stopped = false;
  failures = 0;
  void doSync();
}

function restartSync(): void {
  stopSync();
  stopped = false;
  failures = 0;
  void doSync();
}

// ───────────── 绑定 / 解绑 ─────────────
const pairOpen = ref(false);
const pairCode = ref("");
const pairName = ref("");
const pairError = ref("");
const pairing = ref(false);

function formatCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return s.length > 4 ? `${s.slice(0, 4)}-${s.slice(4)}` : s;
}

function onPairCodeInput(e: Event): void {
  const el = e.target as HTMLInputElement;
  pairCode.value = formatCode(el.value);
  if (el.value !== pairCode.value) el.value = pairCode.value;
}

function pairErrorText(e: BridgeError): string {
  const code = e.code || "";
  if (e.status === 429 || code === "too_many_attempts") return t.value("desktop.pair.errRate");
  if (e.status === 409 || code === "installation_already_paired") return t.value("desktop.pair.errConflict");
  if (code === "protocol_unsupported" || e.status === 426) return t.value("desktop.pair.errProtocol");
  if (code === "class_missing") return t.value("desktop.pair.errClass");
  if (e.status === 401 || e.status === 403 || e.status === 404) return t.value("desktop.pair.errServerOld");
  if (e.message) return e.message;
  if (code === "pairing_invalid" || code === "invalid_device_name") return t.value("desktop.pair.errInvalid");
  if (e.status === 0) return t.value("desktop.pair.errNet");
  return t.value("desktop.pair.errUnknown");
}

function openPair(): void {
  pairError.value = "";
  pairCode.value = "";
  if (!pairName.value) pairName.value = "";
  pairOpen.value = true;
}

async function submitPair(): Promise<void> {
  if (pairing.value) return;
  pairError.value = "";
  const code = formatCode(pairCode.value);
  if (code.replace("-", "").length !== 8) {
    pairError.value = t.value("desktop.pair.errEmpty");
    return;
  }
  const name = (pairName.value.trim() || t.value("desktop.pair.nameDefault")).slice(0, 40);
  if (!name) {
    pairError.value = t.value("desktop.pair.errName");
    return;
  }
  pairing.value = true;
  try {
    const r = await cmd<any>("pair_device", { code, name, installation: installationId.value });
    if (!r || !r.deviceToken) throw { status: 0, error: "bad_response", msg: "" };
    await cmd("save_device_token", { token: r.deviceToken });
    hasToken.value = true;
    cfgRaw.value = null;
    schedData.value = null;
    exams.value = [];
    weather.value = null;
    appliedConfigHash = "";
    try {
      await applySync(r);
    } catch (e) {
      logEvent("warn", `首包应用失败：${toBridgeError(e).message}`);
    }
    phase.value = "board";
    syncState.value = "ok";
    pairOpen.value = false;
    await persistState();
    startSync();
    void ensureNotifyChannel(true);
    logEvent("info", `配对成功：class=${r?.class?.name || r?.device?.className || ""} device=${r?.boardDeviceId || ""}`);
    message.success(bt("pairSuccess"));
  } catch (e) {
    const be = toBridgeError(e);
    if (be.code === "bad_response") pairError.value = t.value("desktop.pair.errUnknown");
    else pairError.value = pairErrorText(be);
  } finally {
    pairing.value = false;
  }
}

const blockedTitle = computed(() => {
  const r = blockedReason.value;
  if (r === "revoked") return t.value("desktop.blocked.revoked");
  if (r === "disabled") return t.value("desktop.blocked.disabled");
  if (r === "class_missing") return t.value("desktop.blocked.classMissing");
  return t.value("desktop.blocked.updateRequired");
});
const blockedHint = computed(() => {
  const r = blockedReason.value;
  if (r === "revoked") return t.value("desktop.blocked.revokedHint");
  if (r === "disabled") return t.value("desktop.blocked.disabledHint");
  if (r === "class_missing") return t.value("desktop.blocked.classMissingHint");
  return t.value("desktop.blocked.updateRequiredHint");
});

function resetLocalSession(): void {
  deviceInfo.value = null;
  cfgRaw.value = null;
  cfgLockedKeys.value = [];
  schedData.value = null;
  schedError.value = null;
  exams.value = [];
  weather.value = null;
  weatherFetchedAt.value = null;
  weatherFetchedLoc = "";
  known.classId = "";
  known.scheduleVersion = "";
  known.examsVersion = "";
  appliedConfigRevision.value = null;
  appliedConfigHash = "";
  wallpaperUrl.value = "";
  wallpaperKey = "";
  lastError.value = "";
}

async function doUnbind(): Promise<void> {
  stopSync();
  try {
    await cmd("unpair");
  } catch {}
  resetLocalSession();
  hasToken.value = false;
  syncState.value = "idle";
  blockedReason.value = "";
  phase.value = "board";
  void ensureNotifyChannel(true);
  await refreshQuote();
  await ensureWallpaper();
  await loadWeather(true);
  message.success(bt("unbindDone"));
}

function confirmUnbind(): void {
  askConfirm(bt("unbindNow"), bt("unbindConfirm"), () => {
    void doUnbind();
  });
}

function leaveBlocked(): void {
  void doUnbind();
}

function retryBlocked(): void {
  syncState.value = "idle";
  lastError.value = "";
  phase.value = "board";
  restartSync();
}

// ───────────── 通知（扫码通知） ─────────────
const notifyOnline = ref(false);
// （2026-12-19 20:20）管理二级密码：看板端设置 / 修改 / 清除，老师扫码后凭密码或绑定账号发送。
const notifyPinSet = ref(false);
const pinEditing = ref(false);
const pinCurrent = ref("");
const pinNew = ref("");
const pinSaving = ref(false);
const pinMsg = ref("");
const notifyChannelErr = ref("");
const notifyCursor = ref("");
const notifyQueue = ref<any[]>([]);
const activeNotify = ref<any | null>(null);
const notifyRemain = ref(0);
const notifyProgress = ref(100);
let notifyKeyActive = "";
let notifyPolling = false;
let notifyDeadline = 0;
let notifyTotal = 10;
let notifyTimer: number | undefined;
let notifyHeartbeat: number | undefined;
let nextNotifyTimer: number | undefined;

const consoleBase = computed(() => {
  const raw = String(localSettings.value.consoleBaseUrl || "").trim().replace(/\/+$/, "");
  if (raw) return raw;
  // （2026-12-19 18:46）本地联调：看板 API 指向 127.0.0.1:7000（后端 dev 端口）时，控制台默认在 6003，
  // 否则二维码会拼成打不开的 7000/bn。线上 / 自定义服务器仍跟随 API 地址。
  try {
    const u = new URL(origin.value);
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname) && u.port === "7000") return `${u.protocol}//${u.hostname}:6003`;
  } catch {
    /* 非法 URL：原样返回 */
  }
  return origin.value;
});
const notifyUrl = computed(() => {
  const k = lb.value.notifyKey;
  return k ? `${consoleBase.value}/bn?k=${encodeURIComponent(k)}` : "";
});

function channelProfile(): Record<string, unknown> {
  const d = deviceInfo.value;
  const known = (d || {}) as Record<string, any>;
  return {
    key: lb.value.notifyKey,
    name: (isBound.value && d?.name) || "莫宁岛看板",
    className: isBound.value ? d?.className || "" : lb.value.className.trim(),
    classCode: isBound.value ? d?.classCode || "" : lb.value.classCode.trim(),
    bound: isBound.value,
    // （2026-12-19 20:20）上报所绑定的班级 id：后端据此判断「当前集控绑定的莫宁岛账号」能否直发通知。
    classId: isBound.value ? String(known.classId || "") : "",
  };
}

async function ensureNotifyChannel(force = false): Promise<void> {
  const key = lb.value.notifyKey;
  if (!key) return;
  if (!force && notifyKeyActive === key && notifyOnline.value) return;
  try {
    const r = await cmd<any>("board_notify_channel", { body: channelProfile() });
    if (r && typeof r === "object") notifyPinSet.value = !!(r as any).data?.pinSet;
    notifyOnline.value = true;
    notifyChannelErr.value = "";
    notifyKeyActive = key;
  } catch (e) {
    notifyOnline.value = false;
    notifyChannelErr.value = toBridgeError(e).message || "network";
  }
}

async function pollNotify(): Promise<void> {
  const key = lb.value.notifyKey;
  if (!key || notifyPolling) return;
  notifyPolling = true;
  try {
    const r = await cmd<any>("board_notify_poll", { key, after: notifyCursor.value });
    if (r && typeof r.cursor === "string") notifyCursor.value = r.cursor;
    if (r && Array.isArray(r.items) && r.items.length) {
      for (const it of r.items) notifyQueue.value.push(it);
      if (!activeNotify.value) showNextNotification();
    }
  } catch {
    /* 静默：下一轮再试 */
  } finally {
    notifyPolling = false;
  }
}

function showNextNotification(): void {
  if (activeNotify.value) return;
  const n = notifyQueue.value.shift();
  if (!n) return;
  activeNotify.value = n;
  notifyTotal = Math.min(120, Math.max(3, Number(n.duration) || 10));
  notifyDeadline = Date.now() + notifyTotal * 1000;
  notifyRemain.value = notifyTotal;
  notifyProgress.value = 100;
  logEvent("info", `看板通知展示 id=${n.id} urgent=${!!n.urgent} pinned=${!!n.pinned} dur=${notifyTotal}`);
  // （2026-12-25 20:31）通知提示音：紧急用急促双音、普通用上行音阶；可在「应用设置 → 通用」里关闭或调音量
  const ls: any = localSettings.value || {};
  if (ls.notifySound !== false) {
    const vol = Number(ls.notifyVolume);
    playNotifySound(!!n.urgent, Number.isFinite(vol) ? Math.min(1, Math.max(0, vol / 100)) : 0.8, (m) =>
      logEvent("warn", `提示音播放被拒: ${m}`),
    );
  }
}

function tickNotify(): void {
  const n = activeNotify.value;
  if (!n) return;
  if (n.pinned) {
    notifyRemain.value = 0;
    notifyProgress.value = 100;
    return;
  }
  const remain = Math.max(0, Math.ceil((notifyDeadline - Date.now()) / 1000));
  notifyRemain.value = remain;
  notifyProgress.value = Math.max(0, Math.min(100, (remain / notifyTotal) * 100));
  if (Date.now() >= notifyDeadline) closeNotify();
}

function closeNotify(): void {
  if (!activeNotify.value) return;
  activeNotify.value = null;
  // （2026-12-25 20:32）关闭通知时停止提示音（置顶通知可能被提前关闭）
  stopNotifySound();
  if (nextNotifyTimer !== undefined) clearTimeout(nextNotifyTimer);
  if (notifyQueue.value.length) {
    nextNotifyTimer = window.setTimeout(() => {
      nextNotifyTimer = undefined;
      showNextNotification();
    }, 420);
  }
}

function startNotifyLoop(): void {
  stopNotifyLoop();
  void ensureNotifyChannel(true);
  notifyTimer = window.setInterval(() => {
    if (phase.value === "board") void pollNotify();
  }, 3000);
  notifyHeartbeat = window.setInterval(() => {
    if (phase.value === "board") void ensureNotifyChannel(true);
  }, 20000);
}

function stopNotifyLoop(): void {
  if (notifyTimer !== undefined) clearInterval(notifyTimer);
  if (notifyHeartbeat !== undefined) clearInterval(notifyHeartbeat);
  if (nextNotifyTimer !== undefined) clearTimeout(nextNotifyTimer);
  notifyTimer = undefined;
  notifyHeartbeat = undefined;
  nextNotifyTimer = undefined;
}

const ntOpen = ref(false);

function openNotify(): void {
  ntOpen.value = true;
  void ensureNotifyChannel(true);
  void pollNotify();
}

function onNotifyRefresh(): void {
  notifyChannelErr.value = "";
  notifyKeyActive = "";
  void ensureNotifyChannel(true);
  void pollNotify();
}

async function copyNotifyLink(): Promise<void> {
  const url = notifyUrl.value;
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    } catch {}
  }
  message.success(bt("copied"));
}

function askConfirm(title: string, content: string, onOk: () => void): void {
  Modal.confirm({
    title,
    content,
    okText: bt("ok"),
    cancelText: bt("cancel"),
    centered: true,
    onOk: () => {
      onOk();
    },
  });
}

function confirmResetNotify(): void {
  askConfirm(bt("notifyReset"), bt("notifyResetConfirm"), () => {
    lb.value.notifyKey = genNotifyKey();
    notifyCursor.value = "";
    notifyQueue.value = [];
  });
}

function onNotifyKeyChanged(k: string): void {
  if (!booted.value) return;
  if (k === notifyKeyActive) return;
  notifyKeyActive = "";
  notifyCursor.value = "";
  notifyOnline.value = false;
  notifyPinSet.value = false;
  pinEditing.value = false;
  pinMsg.value = "";
  notifyChannelErr.value = "";
  if (k) void ensureNotifyChannel(true);
}

// （2026-12-19 20:24）管理二级密码：看板端设置 / 修改 / 清除（老师扫码后凭它发送通知）。
function openPinEdit(): void {
  pinEditing.value = true;
  pinCurrent.value = "";
  pinNew.value = "";
  pinMsg.value = "";
}

function cancelPinEdit(): void {
  pinEditing.value = false;
  pinCurrent.value = "";
  pinNew.value = "";
  pinMsg.value = "";
}

async function saveNotifyPin(clear = false): Promise<void> {
  if (pinSaving.value) return;
  pinMsg.value = "";
  const key = lb.value.notifyKey;
  if (!key) return;
  const newPin = clear ? "" : pinNew.value.trim();
  if (!clear && !/^[A-Za-z0-9]{4,12}$/.test(newPin)) {
    pinMsg.value = bt("pinRule");
    return;
  }
  pinSaving.value = true;
  try {
    const body: Record<string, unknown> = { key, newPin };
    if (notifyPinSet.value) body.currentPin = pinCurrent.value.trim();
    const r = await cmd<any>("board_notify_pin", { body });
    notifyPinSet.value = !!(r && r.data && r.data.pinSet);
    message.success(notifyPinSet.value ? bt("pinSaved") : bt("pinCleared"));
    pinEditing.value = false;
    pinCurrent.value = "";
    pinNew.value = "";
  } catch (e) {
    pinMsg.value = toBridgeError(e).message || bt("pinSaveFail");
  } finally {
    pinSaving.value = false;
  }
}

// ───────────── 定制看板抽屉 ─────────────
const czOpen = ref(false);
const czTab = ref("widgets");
type CzTab = "widgets" | "look" | "content" | "timetable" | "weather";
function openCustomize(tab?: CzTab): void {
  if (tab) czTab.value = tab;
  czOpen.value = true;
}

// ───────────── 控件布局：拖动改位置 / 增删控件 / 自定义 HTML（2026-12-19 21:00） ─────────────
const WIDGET_LABEL_KEY: Record<BoardWidgetType, string> = {
  clock: "wClock",
  date: "wDate",
  lesson: "wLesson",
  weather: "wWeather",
  timetable: "wTimetable",
  notice: "wNotice",
  quote: "wQuote",
  version: "wVersion",
  class: "wClass",
  html: "wHtml",
  // （2026-12-25 21:30）倒计时 / 正计时 / 秒表
  countdown: "wCountdown",
  countup: "wCountup",
  stopwatch: "wStopwatch",
  // （2026-12-25 23:15）计算器
  calc: "wCalc",
};
const WIDGET_PRESET: Record<BoardWidgetType, { x: number; y: number }> = {
  clock: { x: 50, y: 34 },
  date: { x: 50, y: 43.6 },
  lesson: { x: 50, y: 57 },
  weather: { x: 6.2, y: 36.6 },
  timetable: { x: 89, y: 33 },
  notice: { x: 14.8, y: 78 },
  quote: { x: 50, y: 86.5 },
  version: { x: 8.5, y: 5.2 },
  class: { x: 50, y: 5.6 },
  html: { x: 50, y: 50 },
  countdown: { x: 28, y: 30 },
  countup: { x: 28, y: 30 },
  stopwatch: { x: 72, y: 30 },
  calc: { x: 76, y: 70 },
};
const BOARD_WIDGET_TYPES_UI: BoardWidgetType[] = [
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

function widgetLabel(type: BoardWidgetType): string {
  return bt(WIDGET_LABEL_KEY[type] || type);
}
const addableTypes = computed<BoardWidgetType[]>(() => {
  const have = new Set(lb.value.widgets.map((w) => w.type));
  return BOARD_WIDGET_TYPES_UI.filter((t) => t === "html" || !have.has(t));
});
function addWidget(type: BoardWidgetType): void {
  const same = lb.value.widgets.filter((w) => w.type === type).length;
  const p = WIDGET_PRESET[type] || { x: 50, y: 50 };
  const id = `w-${type}-${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const w: BoardWidget = {
    id,
    type,
    x: Math.round(Math.min(96, Math.max(4, p.x + same * 6)) * 10) / 10,
    y: Math.round(Math.min(96, Math.max(4, p.y + same * 6)) * 10) / 10,
  };
  if (type === "html") {
    w.html = DEFAULT_HTML_WIDGET;
    w.w = 28;
    w.h = 14;
  }
  // （2026-12-25 21:35）倒计时 / 正计时 / 秒表的初始数据
  if (type === "countdown") {
    w.data = { title: "", items: [{ id: `cd-${Date.now().toString(36)}`, name: "", target: defaultCountdownTarget() }] };
  } else if (type === "countup") {
    w.data = { title: "", since: "" };
  } else if (type === "stopwatch") {
    w.data = { title: "", startedAt: 0, elapsedMs: 0 };
  }
  lb.value.widgets.push(w);
  message.success(bt("wAdded", { name: widgetLabel(type) }));
}
function removeWidget(w: BoardWidget): void {
  lb.value.widgets = lb.value.widgets.filter((x) => x.id !== w.id);
}
function resetWidgets(): void {
  askConfirm(bt("wReset"), bt("wResetConfirm"), () => {
    lb.value.widgets = defaultWidgets();
  });
}

// （2026-12-25 21:36）倒计时 / 正计时 / 秒表：数据挂在 widget.data 上，随 localBoard 自动保存
function ensureWd(w: BoardWidget): NonNullable<BoardWidget["data"]> {
  if (!w.data || typeof w.data !== "object") w.data = {};
  return w.data;
}
function defaultCountdownTarget(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T08:00`;
}
function fmtDuration(p: DurationParts): string {
  const hms = `${two(p.hours)}:${two(p.minutes)}:${two(p.seconds)}`;
  return p.days > 0 ? `${p.days}${bt("unitDay")} ${hms}` : hms;
}
/** 倒计时行的展示数据（依赖 now，每秒刷新） */
function countdownRows(w: BoardWidget): { id: string; name: string; unset: boolean; passed: boolean; text: string }[] {
  const items = Array.isArray(w.data?.items) ? w.data!.items! : [];
  const nowMs = now.value.getTime();
  return items.map((it) => {
    const name = (it.name || "").trim() || bt("cdNamePh");
    const t = parseLocalDateTime(it.target || "");
    if (!Number.isFinite(t)) return { id: it.id, name, unset: true, passed: false, text: "" };
    const diff = t - nowMs;
    if (diff <= 0) return { id: it.id, name, unset: false, passed: true, text: bt("cdOver") };
    return { id: it.id, name, unset: false, passed: false, text: fmtDuration(splitDuration(diff)) };
  });
}
function countupInfo(w: BoardWidget): { unset: boolean; text: string } {
  const since = parseLocalDateTime(w.data?.since || "");
  if (!Number.isFinite(since)) return { unset: true, text: "" };
  return { unset: false, text: fmtDuration(splitDuration(now.value.getTime() - since)) };
}
function stopwatchText(w: BoardWidget): string {
  const p = splitDuration(stopwatchElapsed(w.data, now.value.getTime()));
  return `${two(p.hours)}:${two(p.minutes)}:${two(p.seconds)}`;
}
function toggleStopwatch(w: BoardWidget): void {
  const d = ensureWd(w);
  if (Number(d.startedAt) > 0) {
    d.elapsedMs = stopwatchElapsed(d, Date.now());
    d.startedAt = 0;
  } else {
    d.startedAt = Date.now();
  }
  void saveLocalBoard();
}
function resetStopwatch(w: BoardWidget): void {
  const d = ensureWd(w);
  d.startedAt = 0;
  d.elapsedMs = 0;
  void saveLocalBoard();
}
function addCountdownItem(w: BoardWidget): void {
  const d = ensureWd(w);
  if (!Array.isArray(d.items)) d.items = [];
  if (d.items.length >= 12) return;
  d.items.push({ id: `cd-${Date.now().toString(36)}${Math.floor(Math.random() * 100)}`, name: "", target: defaultCountdownTarget() });
}
function removeCountdownItem(w: BoardWidget, idx: number): void {
  const d = ensureWd(w);
  if (Array.isArray(d.items)) d.items.splice(idx, 1);
}

// （2026-12-25 23:15）计算器小组件：每块计算器各自一份内存状态（不写盘，重开看板清零）
const calcStates = reactive<Record<string, CalcState>>({});
function calcOf(w: BoardWidget): CalcState {
  if (!calcStates[w.id]) calcStates[w.id] = newCalcState();
  return calcStates[w.id];
}
function calcKeypress(w: BoardWidget, key: string): void {
  if (layoutEditing.value) return;
  calcStates[w.id] = calcPress(calcOf(w), key);
}
function calcSign(w: BoardWidget): void {
  if (layoutEditing.value) return;
  calcStates[w.id] = calcToggleSign(calcOf(w));
}
function calcErrText(err?: string): string {
  return err === "div0" ? bt("calcDiv0") : bt("calcSyntax");
}
// 计算器按键布局（4 列 × 6 行，最后一行「=」跨 3 列）
const CALC_KEYS: { k: string; cls: string }[] = [
  { k: "ac", cls: "calc-key--fn" },
  { k: "del", cls: "calc-key--fn" },
  { k: "(", cls: "calc-key--fn" },
  { k: ")", cls: "calc-key--fn" },
  { k: "7", cls: "" },
  { k: "8", cls: "" },
  { k: "9", cls: "" },
  { k: "÷", cls: "calc-key--op" },
  { k: "4", cls: "" },
  { k: "5", cls: "" },
  { k: "6", cls: "" },
  { k: "×", cls: "calc-key--op" },
  { k: "1", cls: "" },
  { k: "2", cls: "" },
  { k: "3", cls: "" },
  { k: "−", cls: "calc-key--op" },
  { k: "±", cls: "calc-key--fn" },
  { k: "0", cls: "" },
  { k: ".", cls: "" },
  { k: "+", cls: "calc-key--op" },
  { k: "%", cls: "calc-key--fn" },
  { k: "=", cls: "calc-key--eq" },
];
function calcKeyLabel(k: string): string {
  if (k === "ac") return "AC";
  if (k === "del") return "⌫";
  if (k === "±") return "±";
  return k;
}

// 布局编辑模式：在「定制看板 → 控件」点「调整位置」后进入；看板上的控件可直接拖动
const boardEl = ref<HTMLElement | null>(null);
const layoutEditing = ref(false);
const dragId = ref<string | null>(null);
let editSnapshot: string | null = null;
let dragStart = { x: 0, y: 0, wx: 0, wy: 0, pw: 1, ph: 1, hw: 0, hh: 0 };

function startLayoutEdit(): void {
  editSnapshot = JSON.stringify(lb.value.widgets.map((w) => ({ id: w.id, x: w.x, y: w.y })));
  dragId.value = null;
  czOpen.value = false;
  layoutEditing.value = true;
  message.info(bt("layEditHint"));
}
function finishLayoutEdit(save: boolean): void {
  if (!save && editSnapshot) {
    try {
      const prev = JSON.parse(editSnapshot) as { id: string; x: number; y: number }[];
      const map = new Map(prev.map((p) => [p.id, p]));
      for (const w of lb.value.widgets) {
        const p = map.get(w.id);
        if (p) {
          w.x = p.x;
          w.y = p.y;
        }
      }
    } catch {}
  }
  editSnapshot = null;
  dragId.value = null;
  layoutEditing.value = false;
  if (save) {
    void saveLocalBoard();
    message.success(bt("laySaved"));
  } else {
    message.info(bt("layCanceled"));
  }
}
function onWidgetPointerDown(e: PointerEvent, w: BoardWidget): void {
  if (!layoutEditing.value || e.button !== 0) return;
  const el = boardEl.value;
  if (!el) return;
  e.preventDefault();
  const r = el.getBoundingClientRect();
  // （2026-12-19 20:44）按控件自身尺寸限制拖动范围，避免把控件整块拖出屏幕。
  const wr = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const hw = Math.min(50, ((wr.width / 2) / Math.max(1, r.width)) * 100);
  const hh = Math.min(50, ((wr.height / 2) / Math.max(1, r.height)) * 100);
  dragStart = { x: e.clientX, y: e.clientY, wx: w.x, wy: w.y, pw: Math.max(1, r.width), ph: Math.max(1, r.height), hw, hh };
  dragId.value = w.id;
  try {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  } catch {}
}
function onWidgetPointerMove(e: PointerEvent, w: BoardWidget): void {
  if (!layoutEditing.value || dragId.value !== w.id) return;
  e.preventDefault();
  const nx = dragStart.wx + ((e.clientX - dragStart.x) / dragStart.pw) * 100;
  const ny = dragStart.wy + ((e.clientY - dragStart.y) / dragStart.ph) * 100;
  const loX = Math.min(50, dragStart.hw);
  const loY = Math.min(50, dragStart.hh);
  w.x = Math.round(Math.min(100 - loX, Math.max(loX, nx)) * 10) / 10;
  w.y = Math.round(Math.min(100 - loY, Math.max(loY, ny)) * 10) / 10;
}
function onWidgetPointerUp(e: PointerEvent, w: BoardWidget): void {
  if (dragId.value !== w.id) return;
  dragId.value = null;
  try {
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  } catch {}
}

// （2026-12-25 21:50）绑定后选项语义：「自动 / 纯色」在绑定时代表「跟随集控」；且除锁定键外均可改
const themeOptions = computed(() => [
  { label: isBound.value ? bt("themeFollowConsole") : bt("themeAuto"), value: "auto" },
  { label: bt("themeLight"), value: "light" },
  { label: bt("themeDark"), value: "dark" },
]);
const bgOptions = computed(() => {
  const list: { label: string; value: string }[] = [];
  if (isBound.value) list.push({ label: bt("bgFollowConsole"), value: "follow" });
  list.push(
    { label: bt("bgPlain"), value: "plain" },
    { label: bt("bgBing"), value: "bing" },
    { label: bt("bgImage"), value: "image" },
  );
  return list;
});
const themeChoice = computed({
  get: (): string => lb.value.appearance.theme || "auto",
  set: (v: any) => {
    lb.value.appearance.theme = v === "light" || v === "dark" ? v : "";
  },
});
const bgChoice = computed({
  get: (): string => {
    const b = lb.value.appearance.bg;
    if (b === "bing" || b === "image") return b;
    // 绑定时 "" 表示跟随集控（用 "follow" 选项展示）；本机显式选纯色用 "plain"
    if (!b && isBound.value) return "follow";
    return "plain";
  },
  set: (v: any) => {
    lb.value.appearance.bg = v === "bing" || v === "image" ? v : v === "plain" ? "plain" : "";
  },
});
// 公告：本机改过 → noticeCustom；绑定且未锁时可以「恢复跟随集控」
const noticeModel = computed({
  get: (): string => {
    if (!isBound.value) return lb.value.notice;
    if (isLocked("notice")) return String(c.value.notice || "");
    return lb.value.noticeCustom ? lb.value.notice : String(c.value.notice || "");
  },
  set: (v: string) => {
    lb.value.notice = String(v ?? "").slice(0, 2000);
    lb.value.noticeCustom = true;
  },
});
function followConsoleNotice(): void {
  lb.value.noticeCustom = false;
}
// 界面缩放（本机覆盖）：0 = 跟随集控
const scaleLocked = computed(() => isBound.value && isLocked("scale"));
const scaleVal = computed<number>({
  get: () => {
    const loc = Number(lb.value.appearance.scale) || 0;
    if (loc > 0) return loc;
    if (isBound.value) return Math.round(Number(c.value.scale) || 100);
    return 100;
  },
  set: (v: any) => {
    lb.value.appearance.scale = Math.min(200, Math.max(60, Math.round(Number(v) || 100)));
  },
});
function followConsoleScale(): void {
  lb.value.appearance.scale = 0;
}

// 本地课表编辑
const ttDay = ref(String(new Date().getDay()));
const ttRowsOfDay = computed<LocalTimetableItem[]>(() => lb.value.timetable[ttDay.value] || []);

function isTtRowValid(r: LocalTimetableItem): boolean {
  const s = normTime(r.start);
  const e = normTime(r.end);
  if (!s || !e) return false;
  return lToMin(e) > lToMin(s);
}
const ttBadCount = computed(() => ttRowsOfDay.value.filter((r) => !isTtRowValid(r)).length);

function dayLabel(d: { label: { zh: string; tw: string; en: string } }): string {
  const k = lang.value === "zh-TW" ? "tw" : lang.value === "en" ? "en" : "zh";
  return d.label[k];
}

function addTtRow(): void {
  const k = ttDay.value;
  if (!lb.value.timetable[k]) lb.value.timetable[k] = [];
  const rows = lb.value.timetable[k];
  rows.push(nextTimetableRow(rows));
}

function removeTtRow(i: number): void {
  const rows = lb.value.timetable[ttDay.value];
  if (rows) rows.splice(i, 1);
}

function clearTtDay(): void {
  if (!ttRowsOfDay.value.length) return;
  askConfirm(bt("ttClear"), bt("ttClearConfirm"), () => {
    lb.value.timetable[ttDay.value] = [];
  });
}

function copyTtToWeekdays(): void {
  const src = ttRowsOfDay.value.map((r) => ({ subject: r.subject, start: r.start, end: r.end }));
  if (!src.length) return;
  for (const k of ["1", "2", "3", "4", "5"]) {
    lb.value.timetable[k] = src.map((r) => ({ ...r }));
  }
  message.success(bt("ttCopied"));
}

// （2026-12-25 23:45）本地课表：从 CSES（ClassIsland 课程表编辑器）YAML 导入，整体替换本机课表
const csesOpen = ref(false);
const csesText = ref("");
const csesFileName = ref("");
function openCses(): void {
  csesText.value = "";
  csesFileName.value = "";
  csesOpen.value = true;
}
function onCsesFile(e: Event): void {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  csesFileName.value = f.name;
  const rd = new FileReader();
  rd.onload = () => {
    csesText.value = String(rd.result || "");
  };
  rd.readAsText(f);
}
function applyCses(): void {
  const r = csesToLocalTimetable(csesText.value);
  if (!r.ok) {
    message.error(r.error === "empty" ? bt("csesEmpty") : r.error === "nodata" ? bt("csesNoData") : bt("csesErr"));
    return;
  }
  lb.value.timetable = (r.timetable || {}) as LocalBoardConfig["timetable"];
  csesOpen.value = false;
  ttDay.value = String(new Date().getDay());
  message.success(bt("csesOk", { n: r.count || 0, days: Object.keys(r.timetable || {}).length }));
  if (r.skipped) message.info(bt("csesSkipped", { n: r.skipped }));
}

// 控制台地址
async function saveConsoleUrl(): Promise<void> {
  const v = consoleUrlDraft.value.trim().replace(/\/+$/, "");
  if (v && !/^https?:\/\//i.test(v)) {
    message.warning(bt("consoleUrlInvalid"));
    return;
  }
  const next: LocalSettings = { ...localSettings.value, consoleBaseUrl: v };
  localSettings.value = next;
  try {
    await cmd("local_settings_set", { settings: next });
    await emitSettingsChanged(next);
  } catch (e) {
    message.error(bt("saveFailed", { msg: toBridgeError(e).message }));
  }
}

// ───────────── 捷径 / 全屏 / 设置窗口 ─────────────
const scOpen = ref(false);

// （2026-12-27 17:45）捷径面板进出场动画 + 屏幕上拉手势。
// 以前是 v-if 直接挂载：没有任何过渡；而且底部提示写着「上拉打开捷径」，实际只能点 / 按 ? / 滚轮上滚。
// 现在：
//   · 面板 = scAlive 控制挂载（关闭动画播完才卸载）+ scOpen 控制 .is-open（CSS transition 播放入场/退场）；
//   · 从屏幕底部热区（.pull-zone，或底部的「上拉打开捷径」提示）按住往上拖，面板跟手；松手过阈值就展开，不够就弹回。
const SC_PULL_MAX = 150; // 拖动跟手的最大位移（px）；到顶 = 完全展开
const SC_PULL_OPEN = 64; // 松手时拉过这个位移就算打开
const SC_ANIM_MS = 320; // 关闭动画时长（与 CSS 里的 transition 对齐）
const scAlive = ref(false); // 面板是否还在 DOM 里
const scPulling = ref(false); // 正在上拉手势中（面板跟手）
const scPullDy = ref(0); // 当前拖动了多少 px（向上为正）
let scPullId = -1; // 当前手势的 pointerId
let scPullStartY = 0;
let scPullStartX = 0;
let scPullDragged = false; // 这次指针交互发生过有效上拉（用于屏蔽松手后的 click）
let scAliveTimer = 0;
let scOpenRaf = 0;

const scPullP = computed(() => Math.min(1, Math.max(0, scPullDy.value / SC_PULL_MAX)));

// 只有看板空闲（没有其它浮层 / 弹窗 / 编辑态 / 通知）时才允许上拉
function scCanPull(): boolean {
  return (
    phase.value === "board" &&
    !scOpen.value &&
    !scPulling.value &&
    !wheelOpen.value &&
    !timerOpen.value &&
    !bbOpen.value &&
    !anOpen.value &&
    !layoutEditing.value &&
    !activeNotify.value &&
    !czOpen.value &&
    !feedbackOpen.value &&
    !pairOpen.value &&
    !ntOpen.value &&
    !pickOpen.value
  );
}

// 打开：先以「收起」态挂进 DOM，下一帧再加 is-open，CSS transition 才会播放入场动画
function openShortcuts(): void {
  if (scOpen.value) return;
  window.clearTimeout(scAliveTimer);
  cancelAnimationFrame(scOpenRaf);
  if (scAlive.value) {
    // 关闭动画还没播完又打开了：直接切回展开
    scOpenRaf = requestAnimationFrame(() => {
      scOpen.value = true;
    });
    return;
  }
  scAlive.value = true;
  scOpenRaf = requestAnimationFrame(() => {
    scOpenRaf = requestAnimationFrame(() => {
      scOpen.value = true;
    });
  });
}

// 关闭：先播退场动画，播完再卸载
function closeShortcuts(): void {
  window.clearTimeout(scAliveTimer);
  cancelAnimationFrame(scOpenRaf);
  scOpenRaf = 0;
  if (!scOpen.value) return;
  scOpen.value = false;
  scAliveTimer = window.setTimeout(() => {
    if (!scOpen.value && !scPulling.value) scAlive.value = false;
  }, SC_ANIM_MS);
}

function onPullDown(e: PointerEvent): void {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  scPullDragged = false;
  if (!scCanPull()) return;
  scPullId = e.pointerId;
  scPullStartX = e.clientX;
  scPullStartY = e.clientY;
  scPullDy.value = 0;
  try {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  } catch {
    /* 某些环境不支持 pointer capture，忽略即可（热区本身在屏幕底部） */
  }
}

function onPullMove(e: PointerEvent): void {
  if (e.pointerId !== scPullId) return;
  const dy = scPullStartY - e.clientY;
  const dx = Math.abs(e.clientX - scPullStartX);
  if (!scPulling.value) {
    if (dy > 8 && dy > dx) {
      // 确认是「往上拉」而不是点按 / 横滑
      scPulling.value = true;
      scPullDragged = true;
      window.clearTimeout(scAliveTimer);
      cancelAnimationFrame(scOpenRaf);
      scOpenRaf = 0;
      window.clearTimeout(scAliveTimer);
      scAlive.value = true;
    } else {
      return;
    }
  }
  if (e.cancelable) e.preventDefault();
  scPullDy.value = Math.max(0, Math.min(dy, SC_PULL_MAX * 1.2));
}

function onPullUp(e: PointerEvent): void {
  if (e.pointerId !== scPullId) return;
  scPullId = -1;
  if (!scPulling.value) return;
  const open = scPullDy.value >= SC_PULL_OPEN;
  scPulling.value = false;
  scPullDy.value = 0;
  window.clearTimeout(scAliveTimer);
  if (open) {
    // 去掉 inline style、加上 is-open：CSS transition 从当前拖动位置顺势过渡到展开态
    scOpen.value = true;
  } else {
    scAliveTimer = window.setTimeout(() => {
      if (!scOpen.value && !scPulling.value) scAlive.value = false;
    }, SC_ANIM_MS);
  }
}

function onPullHintClick(): void {
  // 上拉没到位就松手时，浏览器仍会补一个 click —— 这里不重复触发
  if (scPullDragged) {
    scPullDragged = false;
    return;
  }
  openShortcuts();
}

// 拖动中：面板/遮罩直接跟手（内联样式 + transition:none）；松手后内联样式移除，交给 CSS 过渡
const scMaskStyle = computed<Record<string, string> | undefined>(() => {
  if (!scPulling.value || scOpen.value) return undefined;
  return { opacity: String(scPullP.value), transition: "none" };
});
const scPanelStyle = computed<Record<string, string> | undefined>(() => {
  if (!scPulling.value || scOpen.value) return undefined;
  const p = scPullP.value;
  return {
    opacity: String(p),
    transform: `translateY(${Math.round((1 - p) * 46)}px) scale(${0.96 + 0.04 * p})`,
    transition: "none",
  };
});

// （2026-12-26 18:50）小黑板（希沃白板风格）/ 全局批注（透明画布覆盖整个看板）。
// 入口：捷径面板的两个按钮，或快捷键 B / N；两者互斥，Esc 关闭。
const bbOpen = ref(false);
const anOpen = ref(false);
//（2026-12-26 19:30）计时对话框（倒计时 / 计时器）
const timerOpen = ref(false);
function openBlackboard(): void {
  anOpen.value = false;
  bbOpen.value = true;
}
function openAnnotation(): void {
  bbOpen.value = false;
  anOpen.value = true;
}

// （2026-12-25 22:50）捷径 = 居中的快捷启动器（类希沃桌面 / Launchpad）：启动应用、打开文件 / 文件夹 / 链接
const scItems = ref<BoardShortcut[]>(defaultShortcuts());
const scEdit = ref(false);
const lpKindOptions = computed(() => [
  { value: "app", label: bt("lpKindApp") },
  { value: "file", label: bt("lpKindFile") },
  { value: "folder", label: bt("lpKindFolder") },
  { value: "url", label: bt("lpKindUrl") },
]);

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// （2026-12-26 22:15）编辑态重构：不再一进来就摊开 16 行表单，改为「列表 → 点行展开编辑」。
// 展开行按目标路径折叠（同路径视为同一快捷方式），新增行保持展开；新增/删除后列表实时刷新。
const scExpanded = ref<string>("");
const scEditing = computed<BoardShortcut[]>(() =>
  scItems.value.filter((s) => pickKey(s) === scExpanded.value),
);

// （2026-12-26 20:30）快捷应用：从「开始菜单 / 桌面」选择 + 图标（系统图标 / 网页 favicon，失败回退首字母磁贴）
const pickOpen = ref(false);
const pickLoading = ref(false);
const pickLoaded = ref(false);
const pickApps = ref<ShortcutApp[]>([]);
const pickSel = ref<string[]>([]);
const pickQuery = ref("");
const pickSource = ref<"all" | "startmenu" | "desktop">("all");
const pickBusy = ref(false);
const iconTried = new Set<string>();
const pickSourceOptions = computed<{ value: "all" | "startmenu" | "desktop"; label: string }[]>(() => [
  { value: "all", label: bt("lpPickSrcAll") },
  { value: "startmenu", label: bt("lpPickSrcStart") },
  { value: "desktop", label: bt("lpPickSrcDesktop") },
]);

function pickKey(a: { kind: string; target: string }): string {
  return (a.kind + "|" + a.target).toLowerCase();
}
function pickSourceLabel(src: string): string {
  if (src.startsWith("desktop")) return bt("lpPickSrcDesktop");
  return bt("lpPickSrcStart");
}
const pickFiltered = computed(() => {
  const q = pickQuery.value.trim().toLowerCase();
  const src = pickSource.value;
  return pickApps.value.filter((a) => {
    if (src === "startmenu" && !a.source.startsWith("startmenu")) return false;
    if (src === "desktop" && !a.source.startsWith("desktop")) return false;
    if (q && !(a.name.toLowerCase().includes(q) || a.target.toLowerCase().includes(q))) return false;
    return true;
  });
});
const pickAllOn = computed(
  () => pickFiltered.value.length > 0 && pickFiltered.value.every((a) => pickSel.value.includes(pickKey(a))),
);

// （2026-12-26 20:50）列表先出（Rust 只枚举路径），图标由 `shortcut_icon` 分小批并发补齐
let pickIconRun = 0;
async function fillPickerIcons(): Promise<void> {
  const run = ++pickIconRun;
  const take = async (idx: number): Promise<void> => {
    const a = pickApps.value[idx];
    if (!a || a.icon) return;
    try {
      const d = await cmd<string>("shortcut_icon", { kind: a.kind, target: a.target });
      const ic = sanitizeIcon(d);
      if (ic && run === pickIconRun) pickApps.value[idx] = { ...a, icon: ic };
    } catch {
      /* 没图标就保留首字母磁贴 */
    }
  };
  // 第一轮：开始菜单/桌面的 .lnk 用 Shell 图标（每个约 5–20ms；串行——并发调 SHGetFileInfoW 有个别条目卡死）
  const apps: number[] = [];
  pickApps.value.forEach((a, i) => {
    if (!a.icon && a.kind === "app") apps.push(i);
  });
  for (let i = 0; i < apps.length && run === pickIconRun; i++) await take(apps[i]);
  if (run !== pickIconRun) return;
  // 第二轮：.url 网页快捷方式走 favicon 抓取（有网络超时，先补前 24 个；其余添加后再补）
  const urls: number[] = [];
  pickApps.value.forEach((a, i) => {
    if (!a.icon && a.kind === "url") urls.push(i);
  });
  let ui = 0;
  const urlWorker = async (): Promise<void> => {
    while (ui < Math.min(urls.length, 24) && run === pickIconRun) await take(urls[ui++]);
  };
  await Promise.all(Array.from({ length: 4 }, () => urlWorker()));
}

async function openAppPicker(): Promise<void> {
  pickOpen.value = true;
  pickQuery.value = "";
  pickSource.value = "all";
  pickSel.value = [];
  if (pickLoaded.value) {
    void fillPickerIcons();
    return;
  }
  pickLoading.value = true;
  try {
    const r = await cmd<ShortcutApp[]>("list_shortcut_apps");
    pickApps.value = Array.isArray(r) ? r : [];
    pickLoaded.value = true;
    void fillPickerIcons();
  } catch (e) {
    pickApps.value = [];
    message.error(bt("lpPickLoadFail", { msg: toBridgeError(e).message }));
  } finally {
    pickLoading.value = false;
  }
}

function closeAppPicker(): void {
  pickOpen.value = false;
  pickSel.value = [];
}

function togglePick(a: ShortcutApp): void {
  const k = pickKey(a);
  const i = pickSel.value.indexOf(k);
  if (i >= 0) pickSel.value.splice(i, 1);
  else pickSel.value.push(k);
}

function pickSelectAll(): void {
  const keys = pickFiltered.value.map(pickKey);
  if (pickAllOn.value) {
    pickSel.value = pickSel.value.filter((k) => !keys.includes(k));
  } else {
    const set = new Set(pickSel.value);
    for (const k of keys) set.add(k);
    pickSel.value = Array.from(set);
  }
}

async function doPickApps(): Promise<void> {
  if (pickBusy.value) return;
  const chosen = pickApps.value.filter((a) => pickSel.value.includes(pickKey(a)));
  if (!chosen.length) return;
  pickBusy.value = true;
  const existing = new Set(scItems.value.map((s) => pickKey(s)));
  let added = 0;
  for (const a of chosen) {
    const k = pickKey(a);
    if (existing.has(k)) continue;
    existing.add(k);
    scItems.value.push({
      id: newShortcutId(),
      name: a.name.slice(0, 60),
      kind: a.kind,
      target: a.target,
      args: "",
      icon: sanitizeIcon(a.icon),
    });
    added++;
  }
  pickBusy.value = false;
  closeAppPicker();
  if (added) {
    saveShortcuts();
    message.success(bt("lpPickAdded", { n: added }));
    void ensureShortcutIcons();
  } else {
    message.info(bt("lpPickDup"));
  }
}

/** 缺图标的逐条补齐（网页 favicon / 系统 Shell 图标）；失败就保留首字母磁贴，不反复重试 */
async function ensureShortcutIcons(): Promise<void> {
  let changed = false;
  for (const s of scItems.value) {
    if (s.icon || !String(s.target || "").trim()) continue;
    const key = s.kind + "|" + s.target;
    if (iconTried.has(key)) continue;
    iconTried.add(key);
    try {
      const icon = sanitizeIcon(await cmd<string>("shortcut_icon", { kind: s.kind, target: s.target }));
      if (icon) {
        s.icon = icon;
        changed = true;
      }
    } catch {
      /* 取不到 → 保留默认字母磁贴 */
    }
  }
  if (changed) saveShortcuts();
}

async function fetchShortcutIcon(s: BoardShortcut): Promise<void> {
  const tgt = String(s.target || "").trim();
  if (!tgt) return;
  iconTried.add(s.kind + "|" + tgt);
  try {
    const icon = sanitizeIcon(await cmd<string>("shortcut_icon", { kind: s.kind, target: tgt }));
    if (icon && s.target.trim() === tgt) {
      s.icon = icon;
      saveShortcuts();
    }
  } catch {
    /* 取不到图标不影响使用 */
  }
}

function onShortcutTargetBlur(s: BoardShortcut): void {
  if (!String(s.target || "").trim()) return;
  if (s.icon) return;
  void fetchShortcutIcon(s);
}

function onShortcutKindChange(s: BoardShortcut): void {
  s.icon = "";
  saveShortcuts();
  if (String(s.target || "").trim()) void fetchShortcutIcon(s);
}

function saveShortcuts(): void {
  const snapshot = scItems.value.map((s) => ({ ...s }));
  const next: LocalSettings = { ...localSettings.value, shortcuts: { items: snapshot } };
  localSettings.value = next;
  void cmd("local_settings_set", { settings: next })
    .then(() => emitSettingsChanged(next))
    .catch((e) => message.error(bt("saveFailed", { msg: toBridgeError(e).message })));
}

function addShortcut(): void {
  const s = { id: newShortcutId(), name: "", kind: "app" as const, target: "", args: "" };
  scItems.value.push(s);
  // （2026-12-26 22:18）新增行直接展开编辑
  scExpanded.value = pickKey(s);
}

// （2026-12-25 22:55）编辑态切换：退出编辑时统一落盘；点「添加快捷方式」磁贴直接进入编辑并新增一行
function toggleScEdit(): void {
  if (scEdit.value) saveShortcuts();
  scEdit.value = !scEdit.value;
}
function startAddShortcut(): void {
  scEdit.value = true;
  addShortcut();
}

function removeShortcut(id: string): void {
  const target = scItems.value.find((s) => s.id === id);
  if (!target) return;
  // （2026-12-26 22:31）删除捷径加二次确认：自动保存 + 破坏性操作，误删成本高
  Modal.confirm({
    title: bt("lpDeleteConfirmTitle"),
    content: bt("lpDeleteConfirmMsg"),
    okText: bt("lpDelete"),
    okButtonProps: { danger: true },
    cancelText: bt("lpCancel"),
    onOk: () => {
      scItems.value = scItems.value.filter((s) => s.id !== id);
      if (scExpanded.value === pickKey(target)) scExpanded.value = "";
      saveShortcuts();
    },
  });
}

async function launchShortcut(s: BoardShortcut): Promise<void> {
  const target = String(s.target || "").trim();
  if (!target) {
    message.warning(bt("lpNoTarget"));
    return;
  }
  const args = String(s.args || "")
    .split(/\s+/)
    .filter(Boolean);
  try {
    await cmd("launch_shortcut", { kind: s.kind as ShortcutKind, target, args });
    // （2026-12-25 22:50）启动成功后收起启动器，直接回到看板
    // （2026-12-27 17:45）走 closeShortcuts()：播完退场动画再卸载
    closeShortcuts();
    scEdit.value = false;
  } catch (e) {
    message.error(bt("lpLaunchFailed", { msg: toBridgeError(e).message }));
  }
}

function scRun(fn: () => void): void {
  // （2026-12-27 17:45）关面板走退场动画
  closeShortcuts();
  fn();
}

// （2026-12-26 20:50）按住 Tab 的「游戏轮盘」快捷栏：和「?」捷径面板共用同一份 scItems，互不冲突。
const wheelOpen = ref(false);
const wheelHover = ref(-1);
let wheelBlurTimer = 0;
function closeWheel(): void {
  window.clearTimeout(wheelBlurTimer);
  wheelBlurTimer = 0;
  wheelOpen.value = false;
  wheelHover.value = -1;
}
function canOpenWheel(): boolean {
  return (
    phase.value === "board" &&
    !timerOpen.value &&
    !bbOpen.value &&
    !anOpen.value &&
    !layoutEditing.value &&
    !activeNotify.value &&
    !scOpen.value &&
    !czOpen.value &&
    !feedbackOpen.value &&
    !pairOpen.value &&
    !ntOpen.value &&
    !pickOpen.value
  );
}
function pickWheelItem(s: BoardShortcut): void {
  closeWheel();
  void launchShortcut(s);
}
function onKeyup(e: KeyboardEvent): void {
  if (e.key !== "Tab" || !wheelOpen.value) return;
  e.preventDefault();
  const it = scItems.value[wheelHover.value];
  closeWheel();
  if (it) void launchShortcut(it);
}
function onWindowBlur(): void {
  // （2026-12-26 21:50）失焦后延迟 260ms 再收起轮盘：部分输入路径会在「松开 Tab」的同一瞬间先触发一次
  // blur（窗口被重新激活 / 自动化注入），立刻 closeWheel 会让紧跟其后的 keyup 读到 wheelOpen=false 而吞掉启动；
  // 正常 Alt+Tab 切走时 260ms 后仍会收起，不会留一个卡在屏幕上的轮盘。
  if (!wheelOpen.value) return;
  window.clearTimeout(wheelBlurTimer);
  wheelBlurTimer = window.setTimeout(() => {
    wheelBlurTimer = 0;
    if (wheelOpen.value) closeWheel();
  }, 260);
}

async function openSettings(): Promise<void> {
  try {
    await cmd("open_settings");
  } catch {}
}

async function toggleFullscreen(): Promise<void> {
  isFullscreen.value = !isFullscreen.value;
  try {
    await cmd("set_fullscreen", { on: isFullscreen.value });
  } catch {}
}

function onWheel(e: WheelEvent): void {
  if (e.deltaY >= -30) return;
  if (layoutEditing.value) return;
  const el = e.target as HTMLElement | null;
  if (el && el.closest && el.closest(".island-list, .ant-drawer, .ant-modal-root, .ant-modal-wrap")) return;
  if (czOpen.value || ntOpen.value || scOpen.value || pairOpen.value || activeNotify.value || bbOpen.value || anOpen.value || timerOpen.value || wheelOpen.value || scPulling.value) return;
  // （2026-12-27 17:45）走 openShortcuts()：播放入场动画
  openShortcuts();
}

// （2026-12-25 22:12）捷径面板改为可点击的编号菜单：1–7 数字键直达，? 打开面板，Esc 关闭当前浮层。
function scAction(n: number): void {
  const run = (fn: () => void): void => {
    closeShortcuts();
    fn();
  };
  switch (n) {
    case 1: run(() => openCustomize()); break;
    case 2: run(openNotify); break;
    case 3: run(() => void refreshAux()); break;
    case 4: if (isBound.value) run(restartSync); else run(openPair); break;
    case 5: run(() => void toggleFullscreen()); break;
    case 6: run(() => void openSettings()); break;
    case 7: run(openFeedback); break;
    case 8: run(openBlackboard); break;
    case 9: run(openAnnotation); break;
    case 10: run(() => { timerOpen.value = true; }); break;
  }
}

// ───────────── 提交反馈（2026-12-25 22:12） ─────────────
const feedbackOpen = ref(false);
const fbText = ref("");
const fbMsg = ref("");
const fbBusy = ref(false);

function feedbackEnv(): string {
  return [
    `看板版本: v${appVersion.value} (${buildCommit} | ${buildDate})`,
    `DeviceID: ${installationId.value}`,
    `平台: windows · 语言 ${lang.value}`,
    `已绑定集控: ${isBound.value ? "是" : "否"}`,
  ].join("\n");
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function openFeedback(): void {
  fbMsg.value = "";
  feedbackOpen.value = true;
}

async function submitFeedback(): Promise<void> {
  const text = fbText.value.trim();
  if (!text) {
    fbMsg.value = bt("fbEmpty");
    return;
  }
  if (fbBusy.value) return;
  fbBusy.value = true;
  const title = "[看板反馈] " + text.split("\n")[0].slice(0, 60);
  const body = `${text}\n\n---\n${feedbackEnv()}`;
  const url = `https://github.com/HeyCrab3/MornheIsland/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  const copied = await copyToClipboard(`标题：${title}\n\n${body}`);
  let opened = false;
  try {
    await cmd("open_url", { url });
    opened = true;
  } catch {}
  fbBusy.value = false;
  if (opened) fbMsg.value = copied ? bt("fbOpened") : bt("fbOpenedNoCopy");
  else fbMsg.value = copied ? bt("fbCopied") : bt("fbCopyFailed");
}

async function copyFeedbackEnv(): Promise<void> {
  const ok = await copyToClipboard(feedbackEnv());
  fbMsg.value = ok ? bt("fbEnvCopied") : bt("fbCopyFailed");
}

function onKeydown(e: KeyboardEvent): void {
  const el = e.target as HTMLElement | null;
  const typing =
    !!el &&
    (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable === true);
  if (e.key === "Tab") {
    //（2026-12-26 20:50）按住 Tab 呼出轮盘（松开在 onKeyup 里选中启动）
    if (wheelOpen.value) {
      e.preventDefault();
      return;
    }
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    if (canOpenWheel() && scItems.value.length) {
      e.preventDefault();
      wheelHover.value = -1;
      wheelOpen.value = true;
    }
    return;
  }
  if (e.key === "F11") {
    e.preventDefault();
    void toggleFullscreen();
  } else if (e.key === "Escape") {
    if (wheelOpen.value) closeWheel();
    else if (timerOpen.value) timerOpen.value = false;
    else if (bbOpen.value) bbOpen.value = false;
    else if (anOpen.value) anOpen.value = false;
    else if (layoutEditing.value) finishLayoutEdit(false);
    else if (activeNotify.value) closeNotify();
    else if (scOpen.value) closeShortcuts();
    else if (czOpen.value) czOpen.value = false;
    else if (feedbackOpen.value) feedbackOpen.value = false;
    else if (pairOpen.value) pairOpen.value = false;
    else if (ntOpen.value) ntOpen.value = false;
  } else if (wheelOpen.value) {
    // 轮盘打开时：数字 1–8 直接启动对应扇区
    if (/^[1-8]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const witem = scItems.value[Number(e.key) - 1];
      if (witem) {
        e.preventDefault();
        pickWheelItem(witem);
      }
    }
  } else if (!typing && scOpen.value && !scEdit.value && /^[1-9]$/.test(e.key)) {
    const item = scItems.value[Number(e.key) - 1];
    if (item) {
      e.preventDefault();
      void launchShortcut(item);
    }
  } else if (!typing && (e.key === "?" || (e.shiftKey && e.code === "Slash"))) {
    if (!czOpen.value && !ntOpen.value && !pairOpen.value && !feedbackOpen.value && !layoutEditing.value && !bbOpen.value && !anOpen.value && !timerOpen.value && !wheelOpen.value) {
      e.preventDefault();
      // （2026-12-27 17:45）走 openShortcuts()：播放入场动画
      openShortcuts();
    }
  } else if (
    !typing &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !czOpen.value &&
    !ntOpen.value &&
    !pairOpen.value &&
    !feedbackOpen.value &&
    !layoutEditing.value &&
    !scOpen.value &&
    !wheelOpen.value
  ) {
    // （2026-12-26 18:50）B = 小黑板（开关），N = 全局批注（开关）
    const k = e.key.toLowerCase();
    if (k === "b") {
      e.preventDefault();
      if (bbOpen.value) bbOpen.value = false;
      else if (!anOpen.value) openBlackboard();
    } else if (k === "n") {
      e.preventDefault();
      if (anOpen.value) anOpen.value = false;
      else if (!bbOpen.value) openAnnotation();
    } else if (k === "t") {
      //（2026-12-26 19:30）T = 计时（倒计时 / 计时器）
      e.preventDefault();
      timerOpen.value = !timerOpen.value;
    }
  }
}

// ───────────── 本地设置同步（设置窗口 / 自身保存） ─────────────
function applyLocalSettings(s: LocalSettings): void {
  const incoming: LocalSettings = s || {};
  const prevApiBase = String(localSettings.value.apiBaseUrl || "");
  localSettings.value = incoming;
  // （2026-12-25 22:50）快捷启动器：设置窗口回来的本地设置里带着 shortcuts，这里同步
  scItems.value = normalizeShortcuts((incoming as any).shortcuts);
  consoleUrlDraft.value = String(incoming.consoleBaseUrl || "");
  const nl = getLocalBoard(incoming);
  if (JSON.stringify(nl) !== lbJson()) {
    lastSavedLbJson = JSON.stringify(nl);
    lb.value = nl;
  }
  const nlng = normalizeLang(incoming.language);
  if (nlng && nlng !== lang.value) lang.value = nlng;
  if (String(incoming.apiBaseUrl || "") !== prevApiBase && isBound.value) restartSync();
}

// ───────────── 启动 ─────────────
let clockTimer: number | undefined;
let weatherTimer: number | undefined;
let quoteTimer: number | undefined;
let unSettings: (() => void) | null = null;
let unReload: (() => void) | null = null;

// （2026-12-25 22:20）时钟校准：每次打开看板 / 窗口重新获得焦点 / 系统休眠唤醒后立即与系统时间对齐；
// 250ms 轮询但只在「秒」变化时更新，秒跳变不再累积误差。
let lastTickAt = 0;
function syncClockNow(): void {
  const real = Date.now();
  lastTickAt = real;
  now.value = new Date(real);
}

function onVisibilityResync(): void {
  if (typeof document !== "undefined" && !document.hidden) syncClockNow();
}

function onClockTick(): void {
  const real = Date.now();
  const stalled = lastTickAt > 0 && real - lastTickAt > 2500;
  const secChanged = Math.floor(real / 1000) !== Math.floor(now.value.getTime() / 1000);
  lastTickAt = real;
  if (stalled || secChanged) now.value = new Date(real);
  else return;
  const day = ymd(now.value);
  if (day !== lastDay) {
    const first = !lastDay;
    lastDay = day;
    if (!first && bgKind.value === "bing") {
      void loadBing(true).then(() => ensureWallpaper());
    }
  }
  if (activeNotify.value) tickNotify();
}

async function bootApp(): Promise<void> {
  try {
    const info = await cmd<BootstrapInfo>("bootstrap");
    boot.value = info;
    appVersion.value = String((info as any).appVersion || "0.1.0");
    const ls: LocalSettings = info.localSettings || {};
    localSettings.value = ls;
    scItems.value = normalizeShortcuts((ls as any).shortcuts);
    consoleUrlDraft.value = String(ls.consoleBaseUrl || "");
    lang.value = normalizeLang(ls.language) || detectLang();
    const nl = getLocalBoard(ls);
    if (!nl.notifyKey) nl.notifyKey = genNotifyKey();
    lb.value = nl;
    lastSavedLbJson = JSON.stringify(nl);
    if (!getLocalBoard(ls).notifyKey) await saveLocalBoard();

    const st: any = info.state && typeof info.state === "object" ? info.state : {};
    installationId.value = typeof st.installationId === "string" && st.installationId ? st.installationId : newInstallationId();
    if (st.device) deviceInfo.value = st.device as DeviceInfo;
    if (st.known && typeof st.known === "object") {
      known.classId = String(st.known.classId || "");
      known.scheduleVersion = String(st.known.scheduleVersion || "");
      known.examsVersion = String(st.known.examsVersion || "");
    }
    if (typeof st.appliedConfigRevision === "number") appliedConfigRevision.value = st.appliedConfigRevision;
    if (st.weather && typeof st.weather === "object") {
      weatherFetchedLoc = String(st.weather.location || "");
      weatherFetchedAt.value = st.weather.fetchedAt || null;
    }
    const caches: any = info.caches || {};
    const ce = parseEnvelope<Record<string, any>>("config", caches.config?.content || "");
    if (ce.ok) {
      cfgRaw.value = ce.envelope.payload;
      if (typeof ce.envelope.revision === "number") appliedConfigRevision.value = ce.envelope.revision;
      appliedConfigHash = String(ce.envelope.hash || "");
    }
    const se = parseEnvelope<any>("schedule", caches.schedule?.content || "");
    if (se.ok) {
      schedData.value = se.envelope.payload;
      if (!known.scheduleVersion && typeof se.envelope.revision === "string") known.scheduleVersion = se.envelope.revision;
    }
    const ee = parseEnvelope<any>("exams", caches.exams?.content || "");
    if (ee.ok) {
      exams.value = Array.isArray(ee.envelope.payload?.entries) ? ee.envelope.payload.entries : [];
      if (!known.examsVersion && typeof ee.envelope.revision === "string") known.examsVersion = ee.envelope.revision;
    }
    const we = parseEnvelope<any>("weather", caches.weather?.content || "");
    if (we.ok) {
      weather.value = we.envelope.payload;
      weatherFetchedAt.value = we.envelope.fetchedAt;
    }

    hasToken.value = !!info.hasToken;
    phase.value = isBound.value ? "board" : "board";
    booted.value = true;
    lastDay = ymd(now.value);

    // 启动后台加载
    void refreshQuote();
    void ensureWallpaper();
    if (bgKind.value === "bing") void loadBing().then(() => ensureWallpaper());
    void loadWeather(true);
    startNotifyLoop();
    if (isBound.value) {
      startSync();
    }
    logEvent("info", `看板启动 v${appVersion.value} bound=${isBound.value ? "1" : "0"}`);
  } catch (e) {
    logEvent("error", `启动失败：${toBridgeError(e).message}`);
    phase.value = "board";
    booted.value = true;
  }
}

function newInstallationId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {}
  return `inst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// 状态变化 watchers
watch(effTheme, (tval) => {
  if (typeof document !== "undefined") document.documentElement.classList.toggle("mi-dark", tval === "dark");
});
watch(bgKind, (k) => {
  if (!booted.value) return;
  if (k === "bing") {
    void loadBing().then(() => ensureWallpaper());
  } else {
    void ensureWallpaper();
  }
});
watch(bgUrlRaw, () => {
  if (booted.value) void ensureWallpaper();
});
watch(wxLoc, () => {
  if (booted.value) void loadWeather(true);
});
watch(
  () => disp.value.weather,
  (on) => {
    if (on && booted.value) void loadWeather(false);
  },
);
watch(
  () => disp.value.quote,
  (on) => {
    if (on && booted.value && !quote.value) void refreshQuote();
  },
);
watch(
  () => lb.value.notifyKey,
  (k) => onNotifyKeyChanged(k),
);

onMounted(async () => {
  syncClockNow();
  logEvent("info", `时钟校准 ${new Date().toISOString()}`);
  clockTimer = window.setInterval(onClockTick, 250);
  weatherTimer = window.setInterval(() => {
    if (phase.value === "board") void loadWeather(false);
  }, 5 * 60 * 1000);
  quoteTimer = window.setInterval(() => {
    if (phase.value === "board") void refreshQuote();
  }, 30 * 60 * 1000);
  document.documentElement.classList.toggle("mi-dark", effTheme.value === "dark");
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("keyup", onKeyup);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("wheel", onWheel, { passive: true });
  // （2026-12-25 22:20）切回看板 / 窗口重新聚焦 / 从休眠恢复时立即校准时钟
  window.addEventListener("focus", syncClockNow);
  document.addEventListener("visibilitychange", onVisibilityResync);
  unSettings = await onSettingsChanged((s) => applyLocalSettings(s || {}));
  if (isTauri) {
    try {
      const { listen } = await import("@tauri-apps/api/event");
      unReload = await listen("mi-board:reload", () => location.reload());
    } catch {}
  }
  await bootApp();
  // （2026-12-26 20:35）启动后补齐捷径图标（缺失的网页 favicon / 系统图标）
  void ensureShortcutIcons();
});

onBeforeUnmount(() => {
  stopSync();
  stopNotifyLoop();
  if (clockTimer !== undefined) clearInterval(clockTimer);
  if (weatherTimer !== undefined) clearInterval(weatherTimer);
  if (quoteTimer !== undefined) clearInterval(quoteTimer);
  if (statePersistTimer !== undefined) clearTimeout(statePersistTimer);
  if (saveTimer !== undefined) clearTimeout(saveTimer);
  // （2026-12-27 17:45）捷径面板动画 / 上拉手势的定时器
  window.clearTimeout(scAliveTimer);
  cancelAnimationFrame(scOpenRaf);
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("keyup", onKeyup);
  window.removeEventListener("blur", onWindowBlur);
  window.removeEventListener("wheel", onWheel);
  window.removeEventListener("focus", syncClockNow);
  document.removeEventListener("visibilitychange", onVisibilityResync);
  if (unSettings) unSettings();
  if (unReload) unReload();
  if (typeof document !== "undefined") document.documentElement.classList.remove("mi-dark");
});
</script>

<template>
  <a-config-provider :theme="antdTheme">
    <div
      ref="boardEl"
      class="mi-board"
      :class="[`theme-${effTheme}`, { 'on-image': onImage, 'is-layout-editing': layoutEditing }]"
      :style="rootStyle"
    >
      <div class="bg-layer" :style="bgStyle" />
      <div v-if="onImage" class="bg-veil" />

      <!-- （2026-12-25 22:25）自定义标题栏（系统标题栏已禁用）：拖动窗口 / 双击最大化 / 最小化 / 最大化 / 隐藏到托盘 -->
      <header v-if="!isFullscreen" class="mi-tb" @mousedown="tbDragStart" @dblclick="tbToggleMax">
        <div class="mi-tb-brand">
          <img :src="logoUrl" class="mi-tb-logo" alt="" draggable="false" />
          <span class="mi-tb-name">莫宁岛看板</span>
        </div>
        <div class="mi-tb-ctl" @mousedown.stop @dblclick.stop>
          <button class="mi-tb-btn" type="button" :title="bt('wMin')" :aria-label="bt('wMin')" @click="tbMinimize">
            <MinusOutlined />
          </button>
          <button class="mi-tb-btn" type="button" :title="bt('wMax')" :aria-label="bt('wMax')" @click="tbToggleMax">
            <SwitcherOutlined v-if="tbMaximized" /><BorderOutlined v-else />
          </button>
          <button class="mi-tb-btn mi-tb-btn--close" type="button" :title="bt('wClose')" :aria-label="bt('wClose')" @click="tbHideToTray">
            <CloseOutlined />
          </button>
        </div>
      </header>

      <!-- 启动中 -->
      <div v-if="phase === 'booting'" class="boot">
        <img :src="logoUrl" class="boot-logo" alt="MornheIsland Board" />
        <div class="boot-name">莫宁岛看板</div>
        <div class="boot-sub">MORNHEISLAND BOARD</div>
        <div class="boot-spin"><LoadingOutlined spin /> <span>{{ bt("booting") }}</span></div>
      </div>

      <!-- 被集控阻止（设备被吊销 / 停用 / 班级丢失 / 需更新） -->
      <div v-else-if="phase === 'blocked'" class="blocked">
        <div class="blocked-card">
          <img :src="logoUrl" class="blocked-logo" alt="" />
          <div class="blocked-title">{{ blockedTitle }}</div>
          <div class="blocked-hint">{{ blockedHint }}</div>
          <div class="blocked-actions">
            <a-button type="primary" size="large" @click="retryBlocked">{{ bt("blockedRetry") }}</a-button>
            <a-button size="large" @click="leaveBlocked">{{ bt("blockedLeave") }}</a-button>
          </div>
        </div>
      </div>

      <!-- 看板 -->
      <template v-else>
        <header class="top">
          <div class="top-right">
            <button class="act-btn" type="button" @click="openCustomize()">
              <SkinOutlined /><span>{{ bt("customize") }}</span>
            </button>
            <button class="act-btn" type="button" @click="openNotify()">
              <ScanOutlined /><span>{{ bt("notify") }}</span>
            </button>
            <button class="act-btn" type="button" @click="openSettings()">
              <SettingOutlined /><span>{{ bt("settings") }}</span>
            </button>
          </div>
        </header>

        <!-- 控件层（2026-12-19 21:05）：位置 / 增删由「定制看板 → 控件」控制；布局编辑模式下可拖动 -->
        <div class="wg-layer">
          <template v-for="w in shownWidgets" :key="w.id">
            <!-- 版本信息 -->
            <div
              v-if="w.type === 'version'"
              class="wg wg-version"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div class="ver-line">v{{ appVersion }} <span class="ver-paren">({{ buildCommit }} | {{ buildDate }})</span></div>
              <div class="ver-sub">DeviceID: {{ deviceIdText }}</div>
            </div>

            <!-- 班级名称 | 班级代号 -->
            <div
              v-else-if="w.type === 'class'"
              class="wg wg-class"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div class="class-line">{{ classLine }}</div>
              <div class="state-line">
                <span class="state-dot" :class="stateDot" />{{ stateLine }}
              </div>
            </div>

            <!-- 时钟 -->
            <div
              v-else-if="w.type === 'clock'"
              class="wg wg-clock"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div class="clock-row">
                <span class="clock-main">{{ hm }}</span><span v-if="disp.seconds" class="clock-sec">:{{ ss }}</span>
              </div>
            </div>

            <!-- 日期 -->
            <div
              v-else-if="w.type === 'date'"
              class="wg wg-date"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div class="date-line">{{ dateLine }}</div>
            </div>

            <!-- 课时信息 -->
            <div
              v-else-if="w.type === 'lesson'"
              class="wg wg-lesson"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div class="lesson">
                <template v-if="current">
                  <div class="lesson-name" :class="{ 'is-exam': kind === 'exam' }">{{ currentText }}</div>
                  <div class="lesson-meta">
                    <span class="kind-chip" :class="`k-${kind}`">{{ kindLabel }}</span>
                    <span class="mono">{{ current.start }} – {{ current.end }}</span>
                    <span v-if="remainMin >= 0">· {{ bt("remaining", { n: remainMin }) }}</span>
                  </div>
                  <div class="lesson-bar"><i :style="{ width: progressPct + '%' }" /></div>
                  <div v-if="next" class="lesson-next">{{ bt("nextUp", { name: nextText, time: next.start }) }}</div>
                </template>
                <template v-else-if="next">
                  <div class="lesson-name lesson-name--next">{{ nextText }}</div>
                  <div class="lesson-meta">
                    <span class="kind-chip">{{ bt("nextClass") }}</span>
                    <span class="mono">{{ next.start }} – {{ next.end }}</span>
                    <span>· {{ bt("startsAt", { time: next.start }) }}</span>
                  </div>
                </template>
                <template v-else>
                  <div class="lesson-name lesson-name--idle">{{ hasSchedule ? bt("dayOff") : bt("noSchedule") }}</div>
                  <div v-if="!hasSchedule && !layoutEditing" class="lesson-meta">
                    <button class="txt-btn" type="button" @click="openCustomize('timetable')">{{ bt("goTimetable") }} →</button>
                  </div>
                </template>
              </div>
            </div>

            <!-- 天气 -->
            <div
              v-else-if="w.type === 'weather'"
              class="wg wg-weather"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <section class="wx">
                <template v-if="wxNow">
                  <div class="wx-main">
                    <span class="wx-emoji">{{ wxEmoji }}</span>
                    <span class="wx-temp">{{ wxNow.temp }}°</span>
                  </div>
                  <div class="wx-text">
                    {{ wxNow.text }}<span v-if="wxLocName" class="wx-loc"> · {{ wxLocName }}</span>
                  </div>
                  <div v-if="wxToday" class="wx-line">
                    {{ bt("wxToday", { text: wxToday.textDay, min: wxToday.tempMin, max: wxToday.tempMax }) }}
                  </div>
                  <div v-if="wxNow.feelsLike != null || wxNow.humidity != null" class="wx-line">
                    {{ bt("wxFeels", { t: wxNow.feelsLike ?? "–", h: wxNow.humidity ?? "–" }) }}
                  </div>
                  <div v-if="wxNow.windDir" class="wx-line">
                    {{ bt("wxWind", { dir: wxNow.windDir, scale: wxNow.windScale || "–" }) }}
                  </div>
                </template>
                <template v-else>
                  <div class="wx-title">{{ bt("wxTitle") }}</div>
                  <div class="wx-empty">{{ bt("wxNoCity") }}</div>
                  <button v-if="!layoutEditing" class="txt-btn" type="button" @click="openCustomize('weather')">{{ bt("wxSetCity") }} →</button>
                </template>
              </section>
            </div>

            <!-- 今日课表（浮动岛） -->
            <div
              v-else-if="w.type === 'timetable'"
              class="wg wg-timetable"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <aside class="island-wrap">
                <div class="island">
                  <div class="island-head">
                    <span class="island-title"><CalendarOutlined /><span>{{ bt("ttTitle") }}</span></span>
                    <span class="island-day">{{ weekdayLabel }}</span>
                  </div>
                  <div v-if="!ttRows.length" class="island-empty">{{ hasSchedule ? bt("ttEmpty") : bt("noSchedule") }}</div>
                  <ul v-else class="island-list mi-scroll">
                    <li
                      v-for="(r, i) in ttRows"
                      :key="i"
                      class="tt-row"
                      :class="{
                        'is-now': r.state === 'now',
                        'is-next': r.state === 'next',
                        'is-past': r.state === 'past',
                      }"
                    >
                      <span class="tt-time">{{ r.start }}</span>
                      <span class="tt-sub">{{ r.label }}</span>
                      <span v-if="r.state === 'now'" class="tt-tag">{{ bt("ttNow") }}</span>
                      <span v-else-if="r.state === 'next'" class="tt-tag tt-tag--next">{{ bt("ttNext") }}</span>
                    </li>
                  </ul>
                </div>
              </aside>
            </div>

            <!-- 公告 -->
            <div
              v-else-if="w.type === 'notice' && noticeText"
              class="wg wg-notice"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div class="notice-card mi-scroll">
                <div class="md-body" v-html="noticeHtml" />
              </div>
            </div>

            <!-- 每日一言 -->
            <div
              v-else-if="w.type === 'quote' && quoteText"
              class="wg wg-quote"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div class="quote-line">
                <span class="quote-from">—— {{ quoteFrom || bt("quoteFrom") }}</span>
                <span class="quote-text">{{ quoteText }}</span>
              </div>
            </div>

            <!-- 倒计时（2026-12-25 21:42） -->
            <div
              v-else-if="w.type === 'countdown'"
              class="wg wg-countdown"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div v-if="w.data?.title" class="cd-title">{{ w.data?.title }}</div>
              <div v-for="r in countdownRows(w)" :key="r.id" class="cd-row" :class="{ 'is-over': r.passed }">
                <span class="cd-name">{{ r.name }}</span>
                <span v-if="r.unset" class="cd-val cd-val--unset">{{ bt("cdNoTarget") }}</span>
                <span v-else class="cd-val">{{ r.text }}</span>
              </div>
            </div>

            <!-- 正计时 -->
            <div
              v-else-if="w.type === 'countup'"
              class="wg wg-countup"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div v-if="w.data?.title" class="cd-title">{{ w.data?.title }}</div>
              <div v-if="countupInfo(w).unset" class="cd-val cd-val--unset">{{ bt("cuNoSince") }}</div>
              <div v-else class="cd-val cd-val--big">{{ countupInfo(w).text }}</div>
            </div>

            <!-- 秒表 -->
            <div
              v-else-if="w.type === 'stopwatch'"
              class="wg wg-stopwatch"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div v-if="w.data?.title" class="cd-title">{{ w.data?.title }}</div>
              <div class="sw-row">
                <span class="sw-time">{{ stopwatchText(w) }}</span>
                <span v-if="!layoutEditing" class="sw-actions">
                  <button type="button" class="sw-btn" @pointerdown.stop @click.stop="toggleStopwatch(w)">
                    {{ Number(w.data?.startedAt) > 0 ? bt("swPause") : bt("swStart") }}
                  </button>
                  <button type="button" class="sw-btn" @pointerdown.stop @click.stop="resetStopwatch(w)">{{ bt("swReset") }}</button>
                </span>
              </div>
            </div>

            <!-- 计算器（2026-12-25 23:15）：直接在看板上点击操作，不进编辑模式 -->
            <div
              v-else-if="w.type === 'calc'"
              class="wg wg-calc"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <div class="calc-disp">
                <div class="calc-expr">{{ calcOf(w).done ? calcOf(w).expr + " =" : "\u00a0" }}</div>
                <div class="calc-main" :class="{ 'calc-main--err': !!calcOf(w).error }">
                  {{ calcOf(w).error ? calcErrText(calcOf(w).error) : calcOf(w).disp }}
                </div>
              </div>
              <div class="calc-pad">
                <button
                  v-for="kk in CALC_KEYS"
                  :key="kk.k"
                  type="button"
                  class="calc-key"
                  :class="kk.cls"
                  :aria-label="calcKeyLabel(kk.k)"
                  @pointerdown.stop
                  @click.stop="kk.k === '±' ? calcSign(w) : calcKeypress(w, kk.k)"
                >
                  {{ calcKeyLabel(kk.k) }}
                </button>
              </div>
            </div>

            <!-- 自定义 HTML（沙盒 iframe：仅允许脚本，无同源/网络凭据/顶部导航权限） -->
            <div
              v-else-if="w.type === 'html'"
              class="wg wg-html"
              :class="{ dragging: dragId === w.id, editable: layoutEditing }"
              :style="{ left: w.x + '%', top: w.y + '%' }"
              @pointerdown="onWidgetPointerDown($event, w)"
              @pointermove="onWidgetPointerMove($event, w)"
              @pointerup="onWidgetPointerUp($event, w)"
              @pointercancel="onWidgetPointerUp($event, w)"
            >
              <iframe
                class="wg-html-frame"
                :srcdoc="w.html || ''"
                sandbox="allow-scripts"
                referrerpolicy="no-referrer"
                :style="{ width: (w.w || 28) + 'em', height: (w.h || 14) + 'em' }"
                :title="bt('wHtml')"
              />
            </div>
          </template>
        </div>

        <!-- 底部：上拉捷径 / 版权 -->
        <footer class="foot">
          <div class="foot-bottom">
            <!-- （2026-12-27 17:45）底部提示按钮也支持按住上拉：跟手拖动，松手过阈值展开 -->
            <button
              class="pull-hint"
              type="button"
              @pointerdown="onPullDown"
              @pointermove="onPullMove"
              @pointerup="onPullUp"
              @pointercancel="onPullUp"
              @click="onPullHintClick"
            >
              <UpOutlined /><span>{{ bt("pullHint") }}</span>
            </button>
            <div v-if="creditLine" class="credit" :title="creditLine">{{ creditLine }}</div>
          </div>
        </footer>

        <!-- （2026-12-27 17:45）屏幕上拉热区：从屏幕底部按住往上拖呼出捷径面板（与底部提示 / ? 键 / 滚轮上滚等价） -->
        <div
          v-if="!layoutEditing"
          class="pull-zone"
          aria-hidden="true"
          @pointerdown="onPullDown"
          @pointermove="onPullMove"
          @pointerup="onPullUp"
          @pointercancel="onPullUp"
        />

        <!-- 布局编辑模式工具条（2026-12-19 21:08） -->
        <div v-if="layoutEditing" class="lay-bar">
          <span class="lay-hint"><DragOutlined /> {{ bt("layEditHint") }}</span>
          <div class="lay-actions">
            <a-button @click="finishLayoutEdit(false)">{{ bt("layCancel") }}</a-button>
            <a-button type="primary" @click="finishLayoutEdit(true)"><CheckOutlined /> {{ bt("layDone") }}</a-button>
          </div>
        </div>

        <!-- （2026-12-27 18:05）布局编辑态：用红色半透明渐变「死区」标出上拉捷径热区。
             正常模式下这一条会被上拉手势接管（控件放这里会被挡住点击），所以编辑位置时画出来提醒。 -->
        <div v-if="layoutEditing" class="pull-dead" aria-hidden="true">
          <span class="pull-dead-tag"><UpOutlined /> {{ bt("pullDeadHint") }}</span>
        </div>

        <!-- 捷径：居中的快捷启动器（2026-12-25 22:50）：快速启动应用 / 打开文件、文件夹或链接；支持增删改 -->
        <!-- （2026-12-27 17:45）scAlive 控制挂载（关闭动画播完才卸载），scOpen 控制 .is-open（入场/退场过渡），上拉拖动时内联样式跟手 -->
        <div
          v-if="scAlive || scPulling"
          class="lp-mask"
          :class="{ 'is-open': scOpen }"
          :style="scMaskStyle"
          @click.self="closeShortcuts()"
        >
          <div class="lp" role="dialog" aria-modal="true" :aria-label="bt('scTitle')" :style="scPanelStyle">
            <div class="lp-head">
              <div class="lp-title"><AppstoreOutlined /><span>{{ bt("scTitle") }}</span></div>
              <div class="lp-head-actions">
                <a-button type="text" size="small" class="lp-edit-btn" @click="toggleScEdit"><EditOutlined /> {{ scEdit ? bt("lpDoneEdit") : bt("lpEdit") }}</a-button>
                <button class="lp-x" type="button" :title="bt('scClose')" @click="closeShortcuts()"><CloseOutlined /></button>
              </div>
            </div>

            <div class="lp-body">
              <template v-if="!scEdit">
                <div class="lp-grid">
                  <button v-for="(s, i) in scItems" :key="s.id" class="lp-tile" type="button" :title="s.target" @click="launchShortcut(s)">
                    <span class="lp-tile-icon" :class="{ 'lp-tile-icon--img': !!s.icon }" :style="s.icon ? undefined : { background: `hsl(${tileHue(s.id)} 72% 92%)`, color: `hsl(${tileHue(s.id)} 55% 34%)` }">
                      <img v-if="s.icon" :src="s.icon" alt="" draggable="false" />
                      <template v-else>{{ tileGlyph(s) }}</template>
                    </span>
                    <span class="lp-tile-name">{{ s.name || guessName(s.target) }}</span>
                    <span v-if="i < 9" class="lp-tile-num">{{ i + 1 }}</span>
                  </button>
                  <button class="lp-tile lp-tile--add" type="button" @click="startAddShortcut">
                    <span class="lp-tile-icon lp-tile-icon--add"><PlusOutlined /></span>
                    <span class="lp-tile-name">{{ bt("lpAdd") }}</span>
                  </button>
                </div>
                <div v-if="!scItems.length" class="lp-empty">{{ bt("lpEmpty") }}</div>
              </template>

              <template v-else>
                <div class="lp-edit">
                  <div class="lp-list">
                    <div
                      v-for="s in scItems"
                      :key="s.id"
                      class="lp-item"
                      :class="{ 'lp-item--open': pickKey(s) === scExpanded }"
                    >
                      <button type="button" class="lp-item-main" @click="scExpanded = pickKey(s)">
                        <span class="lp-row-ico" :class="{ 'lp-row-ico--img': !!s.icon }" :style="s.icon ? undefined : { background: `hsl(${tileHue(s.id)} 72% 92%)`, color: `hsl(${tileHue(s.id)} 55% 34%)` }">
                          <img v-if="s.icon" :src="s.icon" alt="" draggable="false" />
                          <template v-else>{{ tileGlyph(s) }}</template>
                        </span>
                        <span class="lp-item-name">{{ s.name || guessName(s.target) }}</span>
                        <span class="lp-item-path">{{ s.target }}</span>
                        <span class="lp-item-kind">{{ bt("lpKind" + cap(s.kind as string)) }}</span>
                        <RightOutlined class="lp-item-arrow" :class="{ 'lp-item-arrow--open': pickKey(s) === scExpanded }" />
                      </button>
                      <div v-if="pickKey(s) === scExpanded" class="lp-item-form">
                        <div class="lp-form-row">
                          <div class="lp-field">
                            <span class="lp-label">{{ bt("lpNameLabel") }}</span>
                            <a-input v-model:value="s.name" size="small" :placeholder="bt('lpNamePh')" @change="saveShortcuts" />
                          </div>
                          <div class="lp-field">
                            <span class="lp-label">{{ bt("lpKindLabel") }}</span>
                            <a-select v-model:value="s.kind" size="small" :options="lpKindOptions" @change="onShortcutKindChange(s)" />
                          </div>
                        </div>
                        <div class="lp-field">
                          <span class="lp-label">{{ bt("lpTargetLabel") }}</span>
                          <a-input v-model:value="s.target" size="small" :placeholder="bt('lpTargetPh')" @change="saveShortcuts" @blur="onShortcutTargetBlur(s)" />
                        </div>
                        <div v-if="s.kind === 'app'" class="lp-field">
                          <span class="lp-label">{{ bt("lpArgsLabel") }}</span>
                          <a-input v-model:value="s.args" size="small" :placeholder="bt('lpArgsPh')" @change="saveShortcuts" />
                        </div>
                        <div class="lp-item-actions">
                          <a-button type="primary" size="small" @click="launchShortcut(s)"><CaretRightOutlined /> {{ bt("lpLaunch") }}</a-button>
                          <a-button danger size="small" @click="removeShortcut(s.id)"><DeleteOutlined /> {{ bt("lpDelete") }}</a-button>
                        </div>
                      </div>
                    </div>
                    <div v-if="!scItems.length" class="lp-empty">{{ bt("lpEmpty") }}</div>
                  </div>
                  <div class="lp-edit-actions">
                    <a-button type="text" size="small" @click="openAppPicker"><AppstoreAddOutlined /> {{ bt("lpPickBtn") }}</a-button>
                    <a-button type="primary" size="small" @click="addShortcut"><PlusOutlined /> {{ bt("lpAddManual") }}</a-button>
                    <span class="lp-edit-tip">{{ bt("lpEditTip") }}</span>
                  </div>
                </div>
              </template>
            </div>

            <div class="lp-sys">
              <button class="lp-sys-btn" type="button" @click="scAction(1)"><SkinOutlined /> {{ bt("scCustomize") }}</button>
              <button class="lp-sys-btn" type="button" @click="scAction(2)"><ScanOutlined /> {{ bt("scNotify") }}</button>
              <button class="lp-sys-btn" type="button" @click="scAction(3)"><ReloadOutlined /> {{ bt("scRefresh") }}</button>
              <button v-if="isBound" class="lp-sys-btn lp-sys-btn--primary" type="button" @click="scAction(4)"><ReloadOutlined /> {{ bt("scResync") }}</button>
              <button v-else class="lp-sys-btn lp-sys-btn--primary" type="button" @click="scAction(4)"><CheckOutlined /> {{ bt("scPair") }}</button>
              <button class="lp-sys-btn" type="button" @click="scAction(5)"><FullscreenExitOutlined v-if="isFullscreen" /><FullscreenOutlined v-else /> {{ isFullscreen ? bt("scFsOff") : bt("scFsOn") }}</button>
              <button class="lp-sys-btn" type="button" @click="scAction(6)"><SettingOutlined /> {{ bt("scSettings") }}</button>
              <button class="lp-sys-btn" type="button" @click="scAction(7)"><MessageOutlined /> {{ bt("scFeedback") }}</button>
              <button class="lp-sys-btn" type="button" @click="scAction(8)"><EditOutlined /> {{ bt("scBlackboard") }}</button>
              <button class="lp-sys-btn" type="button" @click="scAction(9)"><HighlightOutlined /> {{ bt("scAnnotate") }}</button>
              <button class="lp-sys-btn" type="button" @click="scAction(10)"><TimerIcon :size="14" /> {{ bt("scTimer") }}</button>
            </div>
            <div class="sc-tip">{{ bt("lpHint") }}</div>
          </div>
        </div>

        <!-- 定制看板 -->
        <a-drawer
          v-model:open="czOpen"
          placement="right"
          :width="460"
          :closable="false"
          :title="null"
          :body-style="{ padding: '0' }"
        >
          <div class="cz">
            <div class="cz-head">
              <div>
                <div class="cz-title">{{ bt("czTitle") }}</div>
                <div class="cz-sub">{{ bt("czAutoSaved") }}</div>
              </div>
              <a-button type="primary" @click="czOpen = false">{{ bt("czDone") }}</a-button>
            </div>
            <a-tabs v-model:active-key="czTab" class="cz-tabs" size="small">
              <!-- 控件（2026-12-19 21:10）：布局 / 增删 / 自定义 HTML 属于看板 UI，归「定制看板」 -->
              <a-tab-pane key="widgets" :tab="bt('tabWidgets')">
                <div v-if="isBound" class="pane-note pane-note--top">{{ bt("wBoundNote") }}</div>
                <div class="pane-note">{{ bt("wIntro") }}</div>
                <div class="btn-row w-tools">
                  <a-button type="primary" @click="startLayoutEdit"><DragOutlined /> {{ bt("wEditLayout") }}</a-button>
                  <a-button @click="resetWidgets"><ReloadOutlined /> {{ bt("wReset") }}</a-button>
                </div>
                <div class="grp">
                  <div class="grp-title">{{ bt("wListTitle") }}</div>
                  <div v-if="!widgetList.length" class="empty-box">{{ bt("wEmpty") }}</div>
                  <div v-for="w in widgetList" :key="w.id" class="w-item">
                    <div class="w-row">
                      <span class="w-name">{{ widgetLabel(w.type) }}</span>
                      <span class="w-pos">{{ Math.round(w.x) }}% · {{ Math.round(w.y) }}%</span>
                      <button type="button" class="tt-del" :title="bt('wDelete')" @click="removeWidget(w)">
                        <DeleteOutlined />
                      </button>
                    </div>
                    <template v-if="w.type === 'html'">
                      <a-textarea
                        v-model:value="w.html"
                        class="w-html"
                        :rows="6"
                        :placeholder="bt('wHtmlPh')"
                        :maxlength="20000"
                        spellcheck="false"
                      />
                      <div class="w-html-size">
                        <span>{{ bt("wWidth") }}</span>
                        <a-input-number v-model:value="w.w" size="small" :min="4" :max="90" :step="1" />
                        <span>{{ bt("wHeight") }}</span>
                        <a-input-number v-model:value="w.h" size="small" :min="3" :max="60" :step="1" />
                      </div>
                      <div class="pane-note">{{ bt("wHtmlHint") }}</div>
                    </template>
                    <!-- （2026-12-25 21:45）倒计时 / 正计时 / 秒表：在控件列表里直接编辑数据 -->
                    <template v-else-if="w.type === 'countdown'">
                      <a-input v-model:value="w.data!.title" size="small" class="mt2" :placeholder="bt('cdTitlePh')" :maxlength="30" />
                      <div v-for="(it, idx) in w.data!.items" :key="it.id" class="cd-edit-row">
                        <a-input v-model:value="it.name" size="small" class="cd-edit-name" :placeholder="bt('cdNamePh')" :maxlength="20" />
                        <a-date-picker
                          v-model:value="it.target"
                          size="small"
                          show-time
                          format="YYYY-MM-DD HH:mm"
                          value-format="YYYY-MM-DDTHH:mm"
                          :placeholder="bt('cdTargetPh')"
                          :allow-clear="false"
                        />
                        <button type="button" class="tt-del" :title="bt('wDelete')" @click="removeCountdownItem(w, idx)">
                          <DeleteOutlined />
                        </button>
                      </div>
                      <a-button size="small" @click="addCountdownItem(w)"><PlusOutlined /> {{ bt("cdAdd") }}</a-button>
                    </template>
                    <template v-else-if="w.type === 'countup'">
                      <a-input v-model:value="w.data!.title" size="small" class="mt2" :placeholder="bt('cdTitlePh')" :maxlength="30" />
                      <div class="cd-edit-row">
                        <a-date-picker
                          v-model:value="w.data!.since"
                          size="small"
                          show-time
                          format="YYYY-MM-DD HH:mm"
                          value-format="YYYY-MM-DDTHH:mm"
                          :placeholder="bt('cuSincePh')"
                        />
                      </div>
                      <div class="pane-note">{{ bt("cuHint") }}</div>
                    </template>
                    <template v-else-if="w.type === 'stopwatch'">
                      <a-input v-model:value="w.data!.title" size="small" class="mt2" :placeholder="bt('cdTitlePh')" :maxlength="30" />
                      <div class="pane-note">{{ bt("swHint") }}</div>
                    </template>
                    <template v-else-if="w.type === 'calc'">
                      <div class="pane-note">{{ bt("calcHint") }}</div>
                    </template>
                  </div>
                </div>
                <div class="grp">
                  <div class="grp-title">{{ bt("wAddTitle") }}</div>
                  <div class="w-add-grid">
                    <a-button v-for="t in addableTypes" :key="t" size="small" @click="addWidget(t)">
                      <PlusOutlined /> {{ widgetLabel(t) }}
                    </a-button>
                  </div>
                  <div class="pane-note">{{ bt("wAddHint") }}</div>
                </div>
              </a-tab-pane>

              <!-- 内容 -->
              <a-tab-pane key="content" :tab="bt('tabContent')">
                <div v-if="isBound" class="pane-note pane-note--top">{{ bt("lockNote") }}</div>
                <div class="grp">
                  <div class="grp-title">{{ bt("standaloneInfo") }}</div>
                  <div class="row2">
                    <div class="field">
                      <div class="field-l">{{ bt("className") }}</div>
                      <a-input v-model:value="lb.className" :placeholder="bt('classNamePh')" :maxlength="30" :disabled="isBound" />
                    </div>
                    <div class="field">
                      <div class="field-l">{{ bt("classCode") }}</div>
                      <a-input v-model:value="lb.classCode" :placeholder="bt('classCodePh')" :maxlength="20" :disabled="isBound" />
                    </div>
                  </div>
                  <div class="pane-note">{{ bt("classHint") }}</div>
                </div>
                <div class="grp">
                  <div class="grp-title">
                    {{ bt("itemNotice") }} <span class="grp-hint">Markdown</span>
                    <span v-if="isBound && isLocked('notice')" class="lock-badge">{{ bt("lockedTag") }}</span>
                  </div>
                  <a-textarea
                    v-model:value="noticeModel"
                    :rows="4"
                    :maxlength="2000"
                    :placeholder="bt('noticePh')"
                    :disabled="isBound && isLocked('notice')"
                  />
                  <div class="pane-note">
                    {{
                      isBound && isLocked("notice")
                        ? bt("lockedByConsole")
                        : isBound
                          ? lb.noticeCustom
                            ? bt("noticeLocalHint")
                            : bt("noticeFollowHint")
                          : bt("noticeStandaloneHint")
                    }}
                  </div>
                  <a-button v-if="isBound && !isLocked('notice') && lb.noticeCustom" size="small" class="mt2" @click="followConsoleNotice">
                    {{ bt("followConsole") }}
                  </a-button>
                </div>
              </a-tab-pane>

              <!-- 外观 -->
              <a-tab-pane key="look" :tab="bt('tabLook')">
                <div v-if="isBound" class="pane-note pane-note--top">{{ bt("lockNote") }}</div>
                <div class="grp">
                  <div class="grp-title">
                    {{ bt("theme") }}
                    <span v-if="isBound && isLocked('theme')" class="lock-badge">{{ bt("lockedTag") }}</span>
                  </div>
                  <a-segmented v-model:value="themeChoice" :options="themeOptions" block :disabled="isBound && isLocked('theme')" />
                  <div class="seg-hint">{{ effTheme === "dark" ? bt("themeDark") : bt("themeLight") }}</div>
                </div>
                <div class="grp">
                  <div class="grp-title">
                    {{ bt("bg") }}
                    <span v-if="isBound && isLocked('bgType')" class="lock-badge">{{ bt("lockedTag") }}</span>
                  </div>
                  <a-segmented v-model:value="bgChoice" :options="bgOptions" block :disabled="isBound && isLocked('bgType')" />
                  <template v-if="bgChoice === 'image'">
                    <a-input v-model:value="lb.appearance.bgUrl" class="mt2" :disabled="isBound && isLocked('bgType')" :placeholder="bt('bgUrlPh')" />
                    <a-input v-model:value="lb.appearance.bgCredit" class="mt2" :disabled="isBound && isLocked('bgType')" :placeholder="bt('bgCreditPh')" />
                  </template>
                  <div v-else-if="bgChoice === 'bing'" class="pane-note">{{ bt("bingCreditAuto") }}</div>
                  <div v-else-if="bgChoice === 'follow'" class="pane-note">{{ bt("bgFollowHint") }}</div>
                  <div v-if="onImage && creditLine" class="pane-note">{{ creditLine }}</div>
                </div>
                <div class="grp">
                  <div class="grp-title">
                    {{ bt("scaleTitle") }}
                    <span v-if="scaleLocked" class="lock-badge">{{ bt("lockedTag") }}</span>
                  </div>
                  <div class="scale-row">
                    <a-slider v-model:value="scaleVal" class="scale-slider" :min="60" :max="200" :step="5" :disabled="scaleLocked" />
                    <span class="scale-val">{{ scaleVal }}%</span>
                  </div>
                  <div class="pane-note">
                    {{ scaleLocked ? bt("lockedByConsole") : isBound && !lb.appearance.scale ? bt("scaleFollowConsole") : bt("scaleLocalHint") }}
                  </div>
                  <a-button v-if="isBound && !scaleLocked && lb.appearance.scale" size="small" class="mt2" @click="followConsoleScale">
                    {{ bt("followConsole") }}
                  </a-button>
                </div>
              </a-tab-pane>

              <!-- 课表 -->
              <a-tab-pane key="timetable" :tab="bt('tabTimetable')">
                <div class="pane-note pane-note--top">{{ bt("ttTabHint") }}</div>
                <div class="day-tabs">
                  <button
                    v-for="d in WEEK_ORDER"
                    :key="d.key"
                    type="button"
                    class="day-tab"
                    :class="{ on: ttDay === d.key }"
                    @click="ttDay = d.key"
                  >
                    {{ dayLabel(d) }}
                  </button>
                </div>
                <div class="tt-toolbar">
                  <a-button size="small" type="primary" ghost @click="addTtRow"><PlusOutlined /> {{ bt("ttAdd") }}</a-button>
                  <a-button size="small" :disabled="!ttRowsOfDay.length" @click="copyTtToWeekdays">{{ bt("ttCopyPrev") }}</a-button>
                  <a-button size="small" danger ghost :disabled="!ttRowsOfDay.length" @click="clearTtDay">{{ bt("ttClear") }}</a-button>
                  <a-button size="small" @click="openCses"><UploadOutlined /> {{ bt("csesImport") }}</a-button>
                </div>
                <div v-if="ttBadCount" class="warn-note">{{ bt("ttBadRow", { n: ttBadCount }) }}</div>
                <div v-if="!ttRowsOfDay.length" class="empty-box">{{ bt("ttEmptyDay") }}</div>
                <div v-for="(row, i) in ttRowsOfDay" :key="i" class="tt-edit-row">
                  <a-input v-model:value="row.subject" class="tt-e-subject" :placeholder="bt('ttSubjectPh')" :maxlength="20" />
                  <a-time-picker
                    v-model:value="row.start"
                    class="tt-e-time"
                    format="HH:mm"
                    value-format="HH:mm"
                    :minute-step="5"
                    :placeholder="bt('ttStart')"
                    :allow-clear="false"
                  />
                  <span class="tt-e-dash">–</span>
                  <a-time-picker
                    v-model:value="row.end"
                    class="tt-e-time"
                    format="HH:mm"
                    value-format="HH:mm"
                    :minute-step="5"
                    :placeholder="bt('ttEnd')"
                    :allow-clear="false"
                  />
                  <button type="button" class="tt-del" :title="bt('ttDelete')" @click="removeTtRow(i)">
                    <DeleteOutlined />
                  </button>
                </div>
              </a-tab-pane>

              <!-- 天气 -->
              <a-tab-pane key="weather" :tab="bt('tabWeather')">
                <div class="grp">
                  <div class="wx-current">
                    {{ wxLoc ? bt("wxCurrent", { name: wxLocName || wxLoc }) : bt("wxNoCity") }}
                    <span v-if="isBound && consoleWxLoc" class="wx-follow">· {{ bt("wxFollowConsole") }}</span>
                  </div>
                  <div class="wx-search-row">
                    <a-input
                      v-model:value="wxQuery"
                      :placeholder="bt('wxSearchPh')"
                      allow-clear
                      @press-enter="searchWeather"
                    />
                    <a-button type="primary" :loading="wxSearching" @click="searchWeather">
                      <SearchOutlined />
                    </a-button>
                  </div>
                  <div v-if="wxSearchErr" class="warn-note">{{ wxSearchErr }}</div>
                  <div v-if="wxResults.length" class="wx-results">
                    <button v-for="r in wxResults" :key="r.id" type="button" class="wx-result" @click="pickWeather(r)">
                      <span class="wx-r-name">{{ r.name }}</span>
                      <span class="wx-r-adm">{{ [r.adm1, r.adm2].filter((x: string, i: number, a: string[]) => x && a.indexOf(x) === i).join(" / ") }}</span>
                    </button>
                  </div>
                  <div v-if="isBound && consoleWxLoc" class="btn-row mt2">
                    <a-button size="small" @click="clearLocalWx">{{ bt("wxUseConsole") }}</a-button>
                  </div>
                </div>
              </a-tab-pane>
            </a-tabs>
          </div>
        </a-drawer>

        <!-- 本地课表：从 CSES YAML 导入（2026-12-25 23:45） -->
        <a-modal v-model:open="csesOpen" :title="bt('csesTitle')" :width="560" centered :destroy-on-close="false">
          <div class="cses-modal">
            <div class="modal-p">{{ bt("csesHint") }}</div>
            <div class="cses-file-row">
              <label class="cses-file-btn">
                <UploadOutlined /> {{ bt("csesPickFile") }}
                <input type="file" accept=".yml,.yaml,.txt" hidden @change="onCsesFile" />
              </label>
              <span class="cses-file-name">{{ csesFileName || bt("csesNoFile") }}</span>
            </div>
            <a-textarea
              v-model:value="csesText"
              :rows="10"
              :placeholder="bt('csesPh')"
              :maxlength="400000"
              spellcheck="false"
              class="cses-text"
            />
            <div class="pane-note">{{ bt("csesNote") }}</div>
          </div>
          <template #footer>
            <a-button @click="csesOpen = false">{{ bt("layCancel") }}</a-button>
            <a-button type="primary" :disabled="!csesText.trim()" @click="applyCses">{{ bt("csesDo") }}</a-button>
          </template>
        </a-modal>

        <!-- 扫码通知 -->
        <a-modal v-model:open="ntOpen" :title="bt('notifyTitle')" :width="440" centered :footer="null">
          <div class="nt-modal">
            <div class="modal-p">{{ bt("notifyIntro") }}</div>
            <div class="nt-qr">
              <a-qrcode v-if="notifyUrl" :value="notifyUrl" :size="224" :bordered="false" color="#111111" bg-color="#ffffff" />
              <div v-else class="nt-qr-empty">{{ bt("notifyNeedServer") }}</div>
            </div>
            <div v-if="notifyUrl" class="nt-url">
              <a-input :value="notifyUrl" readonly size="small" />
              <a-button size="small" @click="copyNotifyLink"><CopyOutlined /> {{ bt("copyLink") }}</a-button>
            </div>
            <div class="nt-state">
              <span class="state-dot" :class="notifyOnline ? 'on' : 'off'" />
              <span>{{ notifyOnline ? bt("notifyOnline") : bt("notifyOffline") }}</span>
              <span v-if="notifyChannelErr" class="nt-err">{{ bt("notifyChannelError", { msg: notifyChannelErr }) }}</span>
            </div>
            <div class="nt-state nt-pin-state">
              <span class="state-dot" :class="notifyPinSet ? 'on' : 'off'" />
              <span>{{ notifyPinSet ? bt("pinModalYes") : bt("pinModalNo") }}</span>
            </div>
            <a-alert type="warning" show-icon :message="bt('notifyWarn')" class="nt-warn" />
            <div class="btn-row nt-btns">
              <a-button danger ghost @click="confirmResetNotify"><ReloadOutlined /> {{ bt("notifyReset") }}</a-button>
              <a-button @click="onNotifyRefresh"><CheckOutlined /> {{ bt("notifyEnter") }}</a-button>
            </div>
            <div class="pane-note nt-login-note">{{ bt("notifyLoginFootnote") }}</div>
          </div>
        </a-modal>

        <!-- 绑定集控 -->
        <a-modal v-model:open="pairOpen" :title="bt('pairTitle')" :width="460" centered :footer="null" :destroy-on-close="true">
          <div class="pair-form">
            <div class="modal-p">{{ bt("pairSub") }}</div>
            <a-input
              :value="pairCode"
              size="large"
              class="pair-code-input"
              :placeholder="bt('pairCodePh')"
              :maxlength="9"
              @input="onPairCodeInput"
            />
            <a-input
              v-model:value="pairName"
              size="large"
              :placeholder="bt('pairNamePh')"
              :maxlength="40"
              @press-enter="submitPair"
            />
            <div v-if="pairError" class="warn-note">{{ pairError }}</div>
            <div class="btn-row">
              <a-button size="large" @click="pairOpen = false">{{ bt("pairLater") }}</a-button>
              <a-button type="primary" size="large" :loading="pairing" @click="submitPair">{{ bt("pairGo") }}</a-button>
            </div>
          </div>
        </a-modal>

        <!-- 提交反馈（2026-12-25 22:15） -->
        <a-modal v-model:open="feedbackOpen" :title="bt('fbTitle')" :width="520" centered :footer="null">
          <div class="fb">
            <div class="modal-p">{{ bt("fbHint") }}</div>
            <a-textarea v-model:value="fbText" :rows="5" :maxlength="1200" show-count :placeholder="bt('fbPh')" />
            <div class="btn-row fb-actions">
              <a-button @click="copyFeedbackEnv"><CopyOutlined /> {{ bt("fbCopyEnv") }}</a-button>
              <a-button type="primary" :loading="fbBusy" @click="submitFeedback">{{ bt("fbSubmit") }}</a-button>
            </div>
            <div v-if="fbMsg" class="fb-msg">{{ fbMsg }}</div>
            <div class="fb-env">{{ feedbackEnv() }}</div>
          </div>
        </a-modal>

        <!-- 通知全屏展示 -->
        <transition name="ntf">
          <div v-if="activeNotify" class="nt-overlay" :class="{ urgent: !!activeNotify.urgent }">
            <div class="nt-card">
              <div class="nt-top">
                <span class="nt-badge" :class="{ urgent: !!activeNotify.urgent }">
                  {{ activeNotify.urgent ? bt("ntUrgent") : bt("ntDefaultTitle") }}
                </span>
                <span v-if="activeNotify.pinned" class="nt-badge nt-badge--pin">{{ bt("ntPinned") }}</span>
                <span class="nt-from">{{ bt("ntFrom", { name: activeNotify.from || "MornheIsland" }) }}</span>
              </div>
              <div class="nt-title">{{ activeNotify.title || bt("ntDefaultTitle") }}</div>
              <div class="nt-body">{{ activeNotify.body }}</div>
              <div class="nt-foot">
                <span class="nt-count">{{ activeNotify.pinned ? bt("ntPinnedHint") : notifyRemain + "s" }}</span>
                <a-button type="primary" size="large" @click="closeNotify">{{ bt("ntClose") }}</a-button>
              </div>
              <div class="nt-progress"><i :style="{ width: notifyProgress + '%' }" /></div>
            </div>
          </div>
        </transition>

        <!-- 全局批注（透明画布覆盖整个看板）/ 小黑板（希沃白板风格）——（2026-12-26 18:50） -->
        <AnnotationLayer :open="anOpen" :t="bt" @update:open="anOpen = $event" />
        <Blackboard :open="bbOpen" :t="bt" @update:open="bbOpen = $event" @open-timer="timerOpen = true" />
        <TimerDialog :open="timerOpen" :t="bt" @update:open="timerOpen = $event" />
        <!-- （2026-12-26 20:40）按住 Tab 的游戏风轮盘快捷栏 -->
        <ShortcutWheel :open="wheelOpen" :items="scItems" :t="bt" :hover="wheelHover" @update:hover="wheelHover = $event" @pick="pickWheelItem" />

        <!-- （2026-12-26 20:35）从系统开始菜单 / 桌面挑选快捷应用 -->
        <a-modal :open="pickOpen" :title="bt('lpPickTitle')" :width="660" :footer="null" :mask-closable="true" wrap-class-name="pk-wrap" @cancel="closeAppPicker">
          <div class="pk-bar">
            <a-input v-model:value="pickQuery" size="small" class="pk-search" :placeholder="bt('lpPickSearch')" allow-clear>
              <template #prefix><SearchOutlined /></template>
            </a-input>
            <div class="pk-segs">
              <button v-for="o in pickSourceOptions" :key="o.value" type="button" class="pk-seg" :class="{ on: pickSource === o.value }" @click="pickSource = o.value">{{ o.label }}</button>
            </div>
          </div>
          <div class="pk-list">
            <div v-if="pickLoading" class="pk-empty">{{ bt("lpPickLoading") }}</div>
            <template v-else>
              <button v-for="a in pickFiltered" :key="pickKey(a)" type="button" class="pk-row" :class="{ on: pickSel.includes(pickKey(a)) }" @click="togglePick(a)">
                <span class="pk-check"><CheckOutlined v-if="pickSel.includes(pickKey(a))" /></span>
                <span class="pk-ico">
                  <img v-if="a.icon" :src="a.icon" alt="" draggable="false" />
                  <template v-else>{{ a.name.slice(0, 1).toUpperCase() }}</template>
                </span>
                <span class="pk-main">
                  <span class="pk-name">{{ a.name }}</span>
                  <span class="pk-target">{{ a.target }}</span>
                </span>
                <span class="pk-src">{{ pickSourceLabel(a.source) }}</span>
              </button>
              <div v-if="!pickFiltered.length" class="pk-empty">{{ bt("lpPickNoResult") }}</div>
            </template>
          </div>
          <div class="pk-foot">
            <a-button type="text" size="small" @click="pickSelectAll">{{ pickAllOn ? bt("lpPickClear") : bt("lpPickAll") }}</a-button>
            <span class="pk-count">{{ bt("lpPickCount", { n: pickSel.length }) }}</span>
            <span class="pk-spacer" />
            <a-button size="small" @click="closeAppPicker">{{ bt("cancel") }}</a-button>
            <a-button type="primary" size="small" :disabled="!pickSel.length || pickBusy" @click="doPickApps">{{ bt("lpPickAdd") }}</a-button>
          </div>
          <div class="pk-tip">{{ bt("lpPickIconTip") }}</div>
        </a-modal>
      </template>
    </div>
  </a-config-provider>
</template>

<style>
/* 全局主题变量（BoardApp 内用到；html.mi-dark 由脚本切换） */
:root {
  --mi-bg: #f6f3ec;
  --mi-text: #1b1a17;
  --mi-text-2: #6f6a5f;
  --mi-text-3: #a49c8c;
  --mi-line: rgba(27, 26, 23, 0.1);
  --mi-chip-bg: rgba(27, 26, 23, 0.07);
  --mi-card: rgba(255, 255, 255, 0.72);
  --mi-card-line: rgba(27, 26, 23, 0.08);
  --mi-accent: #e8590c;
  --mi-accent-soft: rgba(232, 89, 12, 0.12);
  --mi-shadow: 0 10px 30px rgba(27, 26, 23, 0.1);
}
html.mi-dark {
  --mi-bg: #141517;
  --mi-text: #f2f0ea;
  --mi-text-2: #a7a29a;
  --mi-text-3: #7b766e;
  --mi-line: rgba(255, 255, 255, 0.12);
  --mi-chip-bg: rgba(255, 255, 255, 0.08);
  --mi-card: rgba(32, 34, 38, 0.72);
  --mi-card-line: rgba(255, 255, 255, 0.1);
  --mi-accent: #ff8a3d;
  --mi-accent-soft: rgba(255, 138, 61, 0.16);
  --mi-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}

.mi-board {
  position: fixed;
  inset: 0;
  overflow: hidden;
  font-family: var(--font-ui);
  color: var(--mi-text);
  background: var(--mi-bg);
  transition: color 0.25s;
  user-select: none;
}
.mi-board .mono {
  font-family: var(--font-num);
}

.bg-layer {
  position: absolute;
  inset: 0;
  z-index: 0;
}
.bg-veil {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.3) 0%, rgba(0, 0, 0, 0.12) 40%, rgba(0, 0, 0, 0.36) 100%);
}
.mi-board.on-image {
  --mi-text: #ffffff;
  --mi-text-2: rgba(255, 255, 255, 0.86);
  --mi-text-3: rgba(255, 255, 255, 0.66);
  --mi-line: rgba(255, 255, 255, 0.22);
  --mi-chip-bg: rgba(255, 255, 255, 0.16);
  --mi-card: rgba(18, 20, 24, 0.42);
  --mi-card-line: rgba(255, 255, 255, 0.18);
  --mi-accent: #ffb066;
  --mi-accent-soft: rgba(255, 176, 102, 0.22);
  --mi-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
}
.mi-board.on-image .top,
.mi-board.on-image .center,
.mi-board.on-image .wx,
.mi-board.on-image .foot {
  text-shadow: 0 2px 18px rgba(0, 0, 0, 0.45);
}

/* ── 启动 / 阻塞 ── */
.boot {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5em;
}
.boot-logo {
  width: 9em;
  height: 9em;
  border-radius: 2em;
  box-shadow: var(--mi-shadow);
}
.boot-name {
  font-size: 2.4em;
  font-weight: 700;
  margin-top: 0.7em;
}
.boot-sub {
  font-size: 0.86em;
  letter-spacing: 0.24em;
  color: var(--mi-text-2);
}
.boot-spin {
  margin-top: 1.6em;
  display: inline-flex;
  gap: 0.5em;
  align-items: center;
  font-size: 1em;
  color: var(--mi-text-2);
}
.blocked {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.blocked-card {
  max-width: 42em;
  padding: 3em 3.4em;
  text-align: center;
  border-radius: 2em;
  background: var(--mi-card);
  border: 1px solid var(--mi-card-line);
  box-shadow: var(--mi-shadow);
  backdrop-filter: blur(16px);
}
.blocked-logo {
  width: 5em;
  height: 5em;
  border-radius: 1.2em;
  display: block;
  margin: 0 auto 1.1em;
}
.blocked-title {
  font-size: 2.2em;
  font-weight: 700;
  margin-bottom: 0.5em;
}
.blocked-hint {
  font-size: 1.05em;
  line-height: 1.7;
  color: var(--mi-text-2);
  margin-bottom: 1.6em;
}
.blocked-actions {
  display: flex;
  gap: 0.8em;
  justify-content: center;
}

/* ── 顶栏 ── */
.top {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  z-index: 5;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 2em;
  padding: 1.5em 2.3em 0;
}
.top-left {
  flex: 1 1 0;
  min-width: 0;
  font-size: 1em;
  line-height: 1.55;
  color: var(--mi-text-2);
}
.ver-line {
  color: var(--mi-text);
  font-weight: 600;
  letter-spacing: 0.01em;
}
.ver-paren {
  font-weight: 500;
  color: var(--mi-text-2);
}
.ver-sub {
  font-family: var(--font-num);
  letter-spacing: 0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.top-center {
  flex: 0 0 auto;
  text-align: center;
}
.class-line {
  font-size: 1.5em;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.state-line {
  margin-top: 0.4em;
  font-size: 0.95em;
  color: var(--mi-text-2);
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
}
.state-dot {
  display: inline-block;
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: #2ba36b;
  box-shadow: 0 0 0 0.2em rgba(43, 163, 107, 0.18);
  flex: none;
}
.state-dot.off {
  background: #b3a98f;
  box-shadow: 0 0 0 0.2em rgba(150, 140, 120, 0.16);
}
.state-dot.warn {
  background: #e0a22e;
  box-shadow: 0 0 0 0.2em rgba(224, 162, 46, 0.2);
}
.top-right {
  flex: 1 1 0;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 0.35em;
  flex-wrap: nowrap;
}
.act-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  border: 1px solid transparent;
  background: transparent;
  color: var(--mi-text);
  font-family: inherit;
  font-size: 1em;
  padding: 0.55em 0.85em;
  border-radius: 0.8em;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  white-space: nowrap;
}
.act-btn:hover {
  background: var(--mi-card);
  border-color: var(--mi-card-line);
}
.act-btn .anticon {
  font-size: 1.08em;
  opacity: 0.85;
}

/* ── 天气 ── */
.wx {
  position: absolute;
  left: 2.2em;
  top: 19.5em;
  z-index: 2;
  width: 26em;
}
.wx-main {
  display: flex;
  align-items: center;
  gap: 0.6em;
}
.wx-emoji {
  font-size: 2.9em;
  line-height: 1;
}
.wx-temp {
  font-family: var(--font-num);
  font-size: 3.5em;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1;
}
.wx-text {
  font-size: 1.45em;
  font-weight: 600;
  margin-top: 0.3em;
}
.wx-loc {
  font-weight: 500;
  color: var(--mi-text-2);
  font-size: 0.78em;
}
.wx-line {
  font-size: 1em;
  color: var(--mi-text-2);
  line-height: 1.75;
}
.wx-title {
  font-size: 1.2em;
  font-weight: 700;
}
.wx-empty {
  font-size: 1em;
  color: var(--mi-text-2);
  margin: 0.35em 0 0.2em;
}
.txt-btn {
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  font-size: 0.95em;
  color: var(--mi-accent);
  cursor: pointer;
}
.txt-btn:hover {
  text-decoration: underline;
}

/* ── 中央 ── */
.center {
  position: absolute;
  left: 50%;
  top: 17.5em;
  transform: translateX(-50%);
  z-index: 2;
  width: min(66em, 92vw);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  pointer-events: none;
}
.center .txt-btn,
.center button {
  pointer-events: auto;
}
.clock-row {
  display: flex;
  align-items: baseline;
  justify-content: center;
  font-family: var(--font-num);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
}
.clock-main {
  font-size: 9em;
  font-variant-numeric: tabular-nums;
}
.clock-sec {
  font-size: 3.3em;
  font-weight: 600;
  color: var(--mi-text-2);
  margin-left: 0.1em;
  font-variant-numeric: tabular-nums;
}
.date-line {
  margin-top: 1.1em;
  font-size: 2.3em;
  font-weight: 500;
  letter-spacing: 0.06em;
}
.lesson {
  margin-top: 4.2em;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9em;
  max-width: 56em;
}
.lesson-name {
  font-size: 4.7em;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.02em;
}
.lesson-name.is-exam {
  color: var(--mi-accent);
}
.lesson-name--next {
  font-size: 3.8em;
}
.lesson-name--idle {
  font-size: 3em;
  font-weight: 600;
  color: var(--mi-text-2);
}
.lesson-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.35em 0.8em;
  font-size: 1.22em;
  color: var(--mi-text-2);
}
.kind-chip {
  display: inline-block;
  padding: 0.16em 0.7em;
  border-radius: 999px;
  background: var(--mi-accent-soft);
  color: var(--mi-accent);
  font-size: 0.84em;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.kind-chip.k-break,
.kind-chip.k-activity,
.kind-chip.k-rest {
  background: var(--mi-chip-bg);
  color: var(--mi-text-2);
}
.lesson-bar {
  width: 20em;
  height: 0.32em;
  border-radius: 999px;
  background: var(--mi-line);
  overflow: hidden;
}
.lesson-bar > i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--mi-accent);
  transition: width 0.6s linear;
}
.lesson-next {
  font-size: 1.1em;
  color: var(--mi-text-2);
}

/* ── 右侧课表岛 ── */
.island-wrap {
  position: absolute;
  right: 2.2em;
  top: 17em;
  z-index: 2;
  max-height: 42em;
  display: flex;
  justify-content: flex-end;
}
.island {
  width: 23em;
  max-height: 42em;
  display: flex;
  flex-direction: column;
  background: var(--mi-card);
  border: 1px solid var(--mi-card-line);
  border-radius: 1.7em;
  box-shadow: var(--mi-shadow);
  backdrop-filter: blur(16px) saturate(1.25);
  padding: 1.1em 1em 0.7em;
}
.island-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.1em 0.45em 0.7em;
  border-bottom: 1px solid var(--mi-line);
  flex: none;
}
.island-title {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  font-size: 1.1em;
  font-weight: 700;
}
.island-day {
  font-size: 0.95em;
  color: var(--mi-text-2);
}
.island-empty {
  padding: 2.2em 0 2.4em;
  text-align: center;
  font-size: 1em;
  color: var(--mi-text-2);
}
.island-list {
  list-style: none;
  margin: 0;
  padding: 0.45em 0 0.3em;
  overflow-y: auto;
  min-height: 0;
}
.tt-row {
  display: flex;
  align-items: center;
  gap: 0.65em;
  padding: 0.52em 0.55em;
  border-radius: 0.85em;
  line-height: 1.3;
}
.tt-time {
  flex: none;
  width: 3.1em;
  font-family: var(--font-num);
  font-size: 0.95em;
  color: var(--mi-text-2);
}
.tt-sub {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 1.05em;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tt-row.is-past {
  opacity: 0.42;
}
.tt-row.is-now {
  background: var(--mi-accent-soft);
}
.tt-row.is-now .tt-time {
  color: var(--mi-accent);
  font-weight: 700;
}
.tt-row.is-next {
  background: var(--mi-chip-bg);
}
.tt-tag {
  flex: none;
  font-size: 0.78em;
  font-weight: 600;
  padding: 0.1em 0.55em;
  border-radius: 999px;
  background: var(--mi-accent);
  color: #fff;
}
.tt-tag--next {
  background: transparent;
  color: var(--mi-text-2);
  border: 1px solid var(--mi-line);
}

/* ── 公告 ── */
.notice-card {
  position: absolute;
  left: 2.2em;
  bottom: 6.5em;
  z-index: 2;
  width: 34em;
  max-width: 40vw;
  max-height: 20em;
  overflow-y: auto;
  padding: 1.05em 1.45em;
  border-radius: 1.3em;
  background: var(--mi-card);
  border: 1px solid var(--mi-card-line);
  box-shadow: var(--mi-shadow);
  backdrop-filter: blur(14px);
  font-size: 1em;
  line-height: 1.65;
}
.md-body :deep(h1),
.md-body h1 {
  font-size: 1.35em;
  font-weight: 700;
  margin: 0.2em 0 0.45em;
}
.md-body h2 {
  font-size: 1.2em;
  font-weight: 700;
  margin: 0.2em 0 0.4em;
}
.md-body h3,
.md-body h4 {
  font-size: 1.05em;
  font-weight: 700;
  margin: 0.2em 0 0.3em;
}
.md-body p {
  margin: 0.35em 0;
}
.md-body ul,
.md-body ol {
  margin: 0.3em 0;
  padding-left: 1.3em;
}
.md-body li {
  margin: 0.12em 0;
}
.md-body a {
  color: var(--mi-accent);
  text-decoration: underline;
}
.md-body code {
  font-family: Consolas, monospace;
  font-size: 0.92em;
  background: var(--mi-chip-bg);
  padding: 0.05em 0.35em;
  border-radius: 0.35em;
}
.md-body blockquote {
  margin: 0.4em 0;
  padding-left: 0.8em;
  border-left: 3px solid var(--mi-line);
  color: var(--mi-text-2);
}

/* ── 底部 ── */
.foot {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  padding: 0 2.6em 1.35em;
  pointer-events: none;
}
.foot button {
  pointer-events: auto;
}
.quote-line {
  text-align: center;
  font-size: 1.1em;
  margin-bottom: 0.9em;
  color: var(--mi-text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 0 12em;
}
.quote-from {
  font-weight: 600;
  margin-right: 0.35em;
}
.quote-text {
  color: var(--mi-text);
}
.foot-bottom {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 2.1em;
}
.pull-hint {
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
  background: none;
  border: none;
  color: var(--mi-text-3);
  font: inherit;
  font-size: 0.9em;
  padding: 0.3em 0.8em;
  border-radius: 0.8em;
  cursor: pointer;
  transition: color 0.15s, background 0.15s;
}
.pull-hint:hover {
  color: var(--mi-text-2);
  background: var(--mi-chip-bg);
}
/* （2026-12-27 17:45）屏幕上拉热区：贴在屏幕底部的透明条，按住往上拖呼出捷径面板。
   z-index 2 低于 .foot（z-index 3）：底部提示按钮仍可正常点击 / 从上拉。 */
.pull-zone {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: clamp(40px, 6.5vh, 64px);
  z-index: 2;
  touch-action: none;
  cursor: grab;
  -webkit-tap-highlight-color: transparent;
}
.pull-zone:active { cursor: grabbing; }
/* 底部一条很淡的渐隐线，提示这一带可以往上拉 */
.pull-zone::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--mi-line), transparent);
  opacity: 0.55;
  transition: opacity 0.2s;
}
.pull-zone:hover::after { opacity: 1; }
/* （2026-12-27 18:05）布局编辑态「死区」提示：与 .pull-zone 同位置同高度的红色半透明渐变块。
   只是可视化（pointer-events: none），编辑时仍可把控件拖进这一带，但会看到它落在红区里。 */
.pull-dead {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: clamp(40px, 6.5vh, 64px);
  z-index: 55;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.1) 0 8px, transparent 8px 16px),
    linear-gradient(to top, rgba(220, 38, 38, 0.5) 0%, rgba(220, 38, 38, 0.26) 55%, rgba(220, 38, 38, 0.06) 100%);
  border-top: 1px dashed rgba(220, 38, 38, 0.8);
  box-shadow: 0 -2px 18px rgba(220, 38, 38, 0.18);
  animation: pullDeadIn 200ms ease both;
}
.pull-dead-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.22em 0.85em;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.93);
  color: #b91c1c;
  font-family: var(--font-ui, system-ui, sans-serif);
  font-size: max(11px, 0.78em);
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(127, 29, 29, 0.28);
}
@keyframes pullDeadIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: none; }
}
.credit {
  position: absolute;
  right: 0;
  bottom: 0.15em;
  max-width: 44%;
  text-align: right;
  font-size: 0.78em;
  color: var(--mi-text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── 捷径抽屉 ── */
.sc {
  padding: 0.9em 1.8em 1.4em;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9em;
}
.sc-grip {
  width: 3.2em;
  height: 0.32em;
  border-radius: 999px;
  background: var(--mi-line);
}
.sc-title {
  font-size: 1.05em;
  font-weight: 700;
}
.sc-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.7em;
  max-width: 46em;
}
.sc-item {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.45em;
  width: 7.2em;
  padding: 0.9em 0.4em;
  border-radius: 1em;
  border: 1px solid var(--mi-line);
  background: transparent;
  font-family: inherit;
  font-size: 0.92em;
  color: inherit;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.sc-item:hover {
  background: var(--mi-chip-bg);
}
.sc-item .anticon {
  font-size: 1.35em;
  color: var(--mi-accent);
}
.sc-close {
  background: none;
  border: none;
  font: inherit;
  font-size: 0.88em;
  color: var(--mi-text-2);
  cursor: pointer;
  padding: 0.3em 1em;
}

/* ── 定制抽屉 ── */
.cz {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.cz-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1em;
  padding: 1.1em 1.3em 0.7em;
}
.cz-title {
  font-size: 1.12em;
  font-weight: 700;
}
.cz-sub {
  margin-top: 0.25em;
  font-size: 0.82em;
  color: var(--mi-text-2);
}
.cz-tabs {
  flex: 1 1 auto;
  padding: 0 1.3em 1.2em;
  overflow-y: auto;
}
.pane {
  padding: 0.3em 0 0.6em;
  display: flex;
  flex-direction: column;
  gap: 0.2em;
}
.pane-note {
  font-size: 0.82em;
  line-height: 1.6;
  color: var(--mi-text-2);
}
.pane-note--top {
  padding: 0.5em 0.7em;
  border-radius: 0.6em;
  background: var(--mi-chip-bg);
  margin-bottom: 0.7em;
}
.grp {
  padding: 0.75em 0 0.6em;
  border-bottom: 1px solid var(--mi-line);
}
.grp:last-child {
  border-bottom: none;
}
.grp-title {
  font-size: 0.92em;
  font-weight: 700;
  margin-bottom: 0.55em;
}
.grp-hint {
  font-weight: 400;
  font-size: 0.85em;
  color: var(--mi-text-2);
  margin-left: 0.35em;
}
.sw-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.25em 1.2em;
}
.sw-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.32em 0;
  font-size: 0.92em;
  cursor: pointer;
}
.row2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.7em;
}
.field-l {
  font-size: 0.82em;
  color: var(--mi-text-2);
  margin-bottom: 0.25em;
}
.mt2 {
  margin-top: 0.55em;
}
.seg-hint {
  margin-top: 0.35em;
  font-size: 0.78em;
  color: var(--mi-text-2);
  text-align: right;
}
.warn-note {
  margin: 0.5em 0;
  padding: 0.45em 0.7em;
  border-radius: 0.6em;
  font-size: 0.82em;
  line-height: 1.5;
  background: rgba(224, 162, 46, 0.14);
  color: #b0741a;
}
html.mi-dark .warn-note {
  color: #e8b963;
}
.empty-box {
  padding: 1.6em 0;
  text-align: center;
  font-size: 0.88em;
  color: var(--mi-text-2);
  border: 1px dashed var(--mi-line);
  border-radius: 0.8em;
  margin: 0.5em 0;
}
.btn-row {
  display: flex;
  gap: 0.6em;
  align-items: center;
  flex-wrap: wrap;
  margin: 0.6em 0 0.3em;
}
.day-tabs {
  display: flex;
  gap: 0.35em;
  flex-wrap: wrap;
  margin: 0.2em 0 0.7em;
}
.day-tab {
  border: 1px solid var(--mi-line);
  background: transparent;
  font-family: inherit;
  font-size: 0.86em;
  padding: 0.32em 0.72em;
  border-radius: 999px;
  cursor: pointer;
  color: inherit;
}
.day-tab.on {
  background: var(--mi-accent);
  border-color: var(--mi-accent);
  color: #fff;
  font-weight: 600;
}
.tt-toolbar {
  display: flex;
  gap: 0.45em;
  flex-wrap: wrap;
  margin-bottom: 0.5em;
}
.tt-edit-row {
  display: flex;
  align-items: center;
  gap: 0.4em;
  margin-bottom: 0.45em;
}
.tt-e-subject {
  flex: 1 1 auto;
  min-width: 0;
}
.tt-e-time {
  width: 6.4em;
  flex: none;
}
.tt-e-dash {
  color: var(--mi-text-3);
  flex: none;
}
.tt-del {
  flex: none;
  border: none;
  background: transparent;
  color: var(--mi-text-3);
  cursor: pointer;
  padding: 0.35em 0.3em;
  border-radius: 0.5em;
}
.tt-del:hover {
  color: #d4380d;
  background: rgba(212, 56, 13, 0.1);
}
.wx-current {
  font-size: 0.88em;
  margin-bottom: 0.6em;
}
.wx-follow {
  color: var(--mi-text-2);
  margin-left: 0.3em;
}
.wx-search-row {
  display: flex;
  gap: 0.45em;
}
.wx-results {
  margin-top: 0.55em;
  display: flex;
  flex-direction: column;
  gap: 0.3em;
  max-height: 16em;
  overflow-y: auto;
}
.wx-result {
  display: flex;
  align-items: baseline;
  gap: 0.6em;
  text-align: left;
  padding: 0.5em 0.7em;
  border-radius: 0.65em;
  border: 1px solid var(--mi-line);
  background: transparent;
  font-family: inherit;
  font-size: 0.9em;
  color: inherit;
  cursor: pointer;
}
.wx-result:hover {
  background: var(--mi-chip-bg);
}
.wx-r-name {
  font-weight: 600;
}
.wx-r-adm {
  font-size: 0.85em;
  color: var(--mi-text-2);
}
.bind-state {
  display: flex;
  align-items: center;
  gap: 0.5em;
  font-size: 0.92em;
  margin-bottom: 0.3em;
}

/* ── 弹窗：扫码通知 / 绑定 ── */
.nt-modal,
.pair-form {
  display: flex;
  flex-direction: column;
  gap: 0.8em;
}
.modal-p {
  font-size: 0.9em;
  line-height: 1.65;
  color: var(--mi-text-2);
  margin: 0;
}
.nt-qr {
  display: flex;
  justify-content: center;
  padding: 0.7em 0;
}
.nt-qr .ant-qrcode {
  padding: 8px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.08);
}
.nt-qr-empty {
  font-size: 0.9em;
  color: var(--mi-text-2);
  padding: 2em 0;
}
.nt-url {
  display: flex;
  gap: 0.45em;
  align-items: center;
}
.nt-state {
  display: flex;
  align-items: center;
  gap: 0.45em;
  font-size: 0.86em;
  color: var(--mi-text-2);
  flex-wrap: wrap;
}
.nt-err {
  color: #d4380d;
}
.nt-warn {
  border-radius: 12px !important;
}
.nt-btns {
  justify-content: space-between;
}
.nt-login-note {
  margin-top: 0.2em;
}
/* （2026-12-19 20:30）管理二级密码表单 */
.pin-input {
  margin-top: 0.55em;
}
.nt-pin-state {
  margin-top: -0.15em;
}
.pair-code-input {
  text-align: center;
  font-family: var(--font-num);
  font-size: 1.35em !important;
  letter-spacing: 0.22em;
}

/* ── 通知全屏展示 ── */
.nt-overlay {
  position: fixed;
  inset: 0;
  z-index: 1400;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4vmin;
  background: rgba(10, 12, 16, 0.62);
  backdrop-filter: blur(10px);
}
.nt-card {
  width: min(64em, 92vw);
  max-height: 88vh;
  overflow: hidden;
  border-radius: 1.8em;
  padding: 2em 2.4em 1.6em;
  display: flex;
  flex-direction: column;
  gap: 0.9em;
  background: rgba(255, 255, 255, 0.97);
  color: #1b1a17;
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.4);
}
.nt-card .ant-btn-primary {
  background: #e8590c;
}
.nt-overlay.urgent .nt-card {
  background: #fff7f3;
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45), inset 0 0 0 3px #e8590c;
}
.nt-top {
  display: flex;
  align-items: center;
  gap: 0.5em;
  flex-wrap: wrap;
}
.nt-badge {
  display: inline-block;
  padding: 0.18em 0.75em;
  font-size: 0.86em;
  font-weight: 700;
  border-radius: 999px;
  background: #f0ebe0;
  color: #6f6a5f;
}
.nt-badge.urgent {
  background: #e8590c;
  color: #fff;
}
.nt-badge--pin {
  background: #ffe7ba;
  color: #ad6800;
}
.nt-from {
  margin-left: auto;
  font-size: 0.86em;
  color: #6f6a5f;
}
.nt-title {
  font-size: 2.1em;
  font-weight: 700;
  line-height: 1.25;
  word-break: break-word;
}
.nt-body {
  font-size: 1.35em;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-y: auto;
  max-height: 40vh;
}
.nt-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.nt-count {
  font-family: var(--font-num);
  font-size: 1em;
  color: #6f6a5f;
}
.nt-progress {
  height: 0.3em;
  border-radius: 999px;
  background: rgba(27, 26, 23, 0.1);
  overflow: hidden;
}
.nt-progress > i {
  display: block;
  height: 100%;
  background: #e8590c;
  transition: width 0.9s linear;
}
.ntf-enter-active,
.ntf-leave-active {
  transition: opacity 0.25s;
}
.ntf-enter-from,
.ntf-leave-to {
  opacity: 0;
}

/* ───────────── 控件层（2026-12-19 21:14）：绝对定位改由内联 left/top（百分比）决定 ───────────── */
.wg-layer {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}
.wg {
  position: absolute;
  transform: translate(-50%, -50%);
  text-align: center;
  pointer-events: auto;
  max-width: 94vw;
}
.wg.wg-version,
.wg.wg-weather,
.wg.wg-notice {
  text-align: left;
}
.wg .wx {
  position: static;
  left: auto;
  top: auto;
  width: auto;
  z-index: auto;
}
.wg .island-wrap {
  position: static;
  right: auto;
  top: auto;
  z-index: auto;
}
.wg .notice-card {
  position: static;
  left: auto;
  bottom: auto;
  z-index: auto;
  margin: 0;
}
.wg .date-line {
  margin-top: 0;
}
.wg .lesson {
  margin-top: 0;
}
.wg .quote-line {
  margin: 0;
  padding: 0;
}
.wg-html-frame {
  display: block;
  border: 0;
  background: transparent;
  color-scheme: normal;
}
.wg-quote .quote-line {
  white-space: normal;
}
/* 布局编辑模式：控件虚线框 + 可拖拽 */
.mi-board.is-layout-editing .wg {
  cursor: grab;
  outline: 1.5px dashed var(--mi-accent);
  outline-offset: 0.7em;
  border-radius: 0.4em;
  z-index: 10;
  touch-action: none;
}
.mi-board.is-layout-editing .wg > * {
  pointer-events: none !important;
}
.mi-board.is-layout-editing .wg.dragging {
  cursor: grabbing;
  outline-style: solid;
  background: var(--mi-accent-soft);
  z-index: 20;
}
.mi-board.is-layout-editing .foot {
  opacity: 0;
  pointer-events: none;
}
.lay-bar {
  position: fixed;
  left: 50%;
  /* （2026-12-27 18:05）抬到底部「死区」红色渐变块上方，别把热区提示盖住 */
  bottom: calc(clamp(40px, 6.5vh, 64px) + 0.9em);
  transform: translateX(-50%);
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 1.1em;
  padding: 0.65em 0.75em 0.65em 1.2em;
  border-radius: 1em;
  background: #fffdf8;
  border: 1px solid rgba(27, 26, 23, 0.12);
  box-shadow: 0 14px 44px rgba(27, 26, 23, 0.22);
  font-family: var(--font-ui, system-ui, sans-serif);
  font-size: max(13px, 1.1vmin);
  color: #1b1a17;
  white-space: nowrap;
}
.lay-hint {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  font-size: 0.95em;
}
.lay-hint .anticon {
  color: var(--mi-accent);
}
.lay-actions {
  display: inline-flex;
  gap: 0.5em;
}

/* 定制看板 → 控件 tab */
.w-tools {
  margin-top: 0.9em;
}
.w-item {
  border: 1px solid var(--mi-line);
  border-radius: 0.9em;
  padding: 0.7em 0.85em;
  margin-top: 0.6em;
  background: rgba(255, 255, 255, 0.45);
}
.w-row {
  display: flex;
  align-items: center;
  gap: 0.6em;
}
.w-name {
  font-weight: 600;
}
.w-pos {
  margin-left: auto;
  font-family: var(--font-num);
  font-size: 0.86em;
  color: var(--mi-text-2);
}
.w-html {
  margin-top: 0.6em;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.86em;
}
.w-html-size {
  display: flex;
  align-items: center;
  gap: 0.5em;
  margin-top: 0.5em;
  font-size: 0.88em;
  color: var(--mi-text-2);
}
.w-add-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5em;
  margin-top: 0.5em;
}

/* （2026-12-25 22:00）倒计时 / 正计时 / 秒表 + 键值锁定 UI */
.lock-badge {
  display: inline-block;
  margin-left: 0.5em;
  padding: 0.08em 0.55em;
  border-radius: 0.6em;
  background: rgba(232, 89, 12, 0.12);
  color: var(--mi-accent, #e8590c);
  font-size: 0.78em;
  font-weight: 600;
  vertical-align: middle;
}
.scale-row {
  display: flex;
  align-items: center;
  gap: 0.8em;
}
.scale-slider {
  flex: 1;
  min-width: 0;
}
.scale-val {
  width: 4.2em;
  text-align: right;
  font-family: var(--font-num, ui-monospace, monospace);
  font-size: 0.92em;
  color: var(--mi-text-2);
}
.cd-title {
  font-size: 1.05em;
  font-weight: 700;
  letter-spacing: 0.06em;
  opacity: 0.68;
  margin-bottom: 0.4em;
}
.cd-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.12em;
}
.cd-row + .cd-row {
  margin-top: 0.55em;
}
.cd-name {
  font-size: 1.25em;
  font-weight: 600;
  opacity: 0.86;
}
.cd-val {
  font-family: var(--font-num, ui-monospace, monospace);
  font-size: 2.5em;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}
.cd-row.is-over .cd-val {
  color: var(--mi-accent, #e8590c);
  font-size: 1.5em;
}
.cd-val--big {
  font-size: 3.1em;
}
.cd-val--unset {
  font-family: inherit;
  font-size: 1.1em;
  font-weight: 500;
  opacity: 0.55;
}
.sw-row {
  display: flex;
  align-items: center;
  gap: 0.9em;
}
.sw-time {
  font-family: var(--font-num, ui-monospace, monospace);
  font-size: 3.2em;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}
.sw-actions {
  display: inline-flex;
  gap: 0.4em;
}
.sw-btn {
  border: 1px solid var(--mi-line, rgba(27, 26, 23, 0.14));
  background: var(--mi-card, rgba(255, 255, 255, 0.6));
  color: inherit;
  border-radius: 0.7em;
  padding: 0.45em 0.85em;
  font-size: 0.95em;
  font-family: var(--font-ui, system-ui, sans-serif);
  cursor: pointer;
}
.sw-btn:hover {
  border-color: var(--mi-accent, #e8590c);
  color: var(--mi-accent, #e8590c);
}
.cd-edit-row {
  display: flex;
  align-items: center;
  gap: 0.4em;
  margin-top: 0.5em;
}
.cd-edit-name {
  flex: 1;
  min-width: 0;
}

/* 计算器小组件（2026-12-25 23:15） */
.wg-calc {
  width: 21em;
  padding: 0.95em 1em 1em;
  border-radius: 1.4em;
  background: var(--mi-card, rgba(255, 255, 255, 0.72));
  border: 1px solid var(--mi-card-line, rgba(27, 26, 23, 0.08));
  box-shadow: var(--mi-shadow, 0 10px 30px rgba(27, 26, 23, 0.1));
  backdrop-filter: blur(16px);
  color: var(--mi-text, #1b1a17);
  font-family: var(--font-ui, system-ui, sans-serif);
  transition: opacity 0.2s ease;
}
/* 非编辑模式下计算器胶囊化拖动手柄：留出顶部细条便于用鼠标拖动 */
.wg-calc::before {
  content: "";
  display: block;
  width: 2.6em;
  height: 0.28em;
  margin: 0 auto 0.45em;
  border-radius: 999px;
  background: var(--mi-line, rgba(27, 26, 23, 0.14));
  opacity: 0.9;
}
.wg-calc.editable::before {
  background: var(--mi-accent, #e8590c);
}
.calc-disp {
  padding: 0 0.25em 0.5em;
  text-align: right;
  overflow: hidden;
}
.calc-expr {
  min-height: 1.25em;
  font-size: 0.85em;
  line-height: 1.25;
  color: var(--mi-text-3, #a49c8c);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.calc-main {
  font-size: 2.25em;
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.calc-main--err {
  font-size: 1.35em;
  color: #c0392b;
}
.calc-pad {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.42em;
}
.calc-key {
  height: 2.55em;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: 0.8em;
  background: var(--mi-chip-bg, rgba(27, 26, 23, 0.07));
  color: var(--mi-text, #1b1a17);
  font-size: 1.08em;
  font-weight: 600;
  font-family: inherit;
  line-height: 1;
  cursor: pointer;
  user-select: none;
  transition:
    background 0.12s ease,
    color 0.12s ease,
    transform 0.06s ease;
}
.calc-key:hover {
  background: var(--mi-accent-soft, rgba(232, 89, 12, 0.12));
}
.calc-key:active {
  transform: scale(0.96);
}
.calc-key--fn {
  color: var(--mi-text-2, #6f6a5f);
  font-size: 0.95em;
  font-weight: 500;
}
.calc-key--op {
  color: var(--mi-accent, #e8590c);
  font-size: 1.22em;
  font-weight: 700;
}
.calc-key--eq {
  grid-column: span 3;
  background: var(--mi-accent, #e8590c);
  color: #fff;
  font-weight: 700;
}
.calc-key--eq:hover {
  background: var(--mi-accent, #e8590c);
  filter: brightness(1.06);
}

/* 捷径面板编号 + 提交反馈（2026-12-25 22:15） */
.sc-item {
  position: relative;
}
.sc-num {
  position: absolute;
  top: 0.45em;
  left: 0.5em;
  width: 1.55em;
  height: 1.55em;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-num, ui-monospace, monospace);
  font-size: 0.8em;
  font-weight: 700;
  line-height: 1;
  color: var(--mi-text-2);
  background: var(--mi-chip-bg);
}
.sc-tip {
  font-size: 0.8em;
  color: var(--mi-text-2);
  text-align: center;
}
.fb {
  display: flex;
  flex-direction: column;
  gap: 0.7em;
}
.fb-actions {
  justify-content: flex-end;
}
.fb-msg {
  font-size: 0.9em;
  color: var(--mi-accent);
}
.fb-env {
  white-space: pre-wrap;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 0.78em;
  line-height: 1.6;
  color: var(--mi-text-2);
  background: var(--mi-chip-bg);
  border-radius: 0.6em;
  padding: 0.6em 0.8em;
}

/* （2026-12-25 22:25）自定义标题栏（系统标题栏已禁用）：品牌区可拖动（整个条拖动），右侧三颗窗口按钮 */
.mi-tb {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 30px;
  z-index: 950;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 0 10px;
  color: var(--mi-text-2);
  user-select: none;
  -webkit-user-select: none;
}
.mi-board.on-image .mi-tb {
  text-shadow: 0 1px 12px rgba(0, 0, 0, 0.55);
}
.mi-tb-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  pointer-events: none;
}
.mi-tb-logo {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  display: block;
}
.mi-tb-name {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.mi-tb-ctl {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.mi-tb-btn {
  width: 36px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.mi-tb-btn:hover {
  background: var(--mi-chip-bg);
  color: var(--mi-text);
}
.mi-tb-btn--close:hover {
  background: #e5484d;
  color: #fff;
}
.mi-tb-btn:focus-visible {
  outline: 2px solid var(--mi-accent);
  outline-offset: 1px;
}

/* （2026-12-25 22:50）捷径 → 居中快捷启动器（类希沃桌面 / Launchpad） */
.lp-mask {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(16px, 3vh, 40px);
  background: rgba(20, 18, 14, 0.42);
  backdrop-filter: blur(8px);
  /* （2026-12-27 17:45）进出场动画：JS 先挂载收起态，下一帧加 .is-open 才展开；拖动时内联样式接管 */
  opacity: 0;
  transition: opacity 220ms ease;
}
.lp-mask.is-open { opacity: 1; }
.lp {
  width: min(900px, 94vw);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  border-radius: 24px;
  padding: 18px 20px 14px;
  background: var(--mi-card);
  border: 1px solid var(--mi-card-line);
  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.35);
  color: var(--mi-text);
  backdrop-filter: blur(22px);
  /* （2026-12-27 17:45）面板从下方浮起 + 轻微放大；退场反向 */
  opacity: 0;
  transform: translateY(46px) scale(0.96);
  transition: transform 320ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease;
}
.lp-mask.is-open .lp { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) {
  .lp-mask,
  .lp-mask .lp { transition-duration: 1ms; }
}
/* 面板自身滚动：标题栏与底部操作条固定，列表区滚动（2026-12-26 22:15） */
.lp-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }
.lp::-webkit-scrollbar { width: 10px; }
.lp::-webkit-scrollbar-thumb { background: var(--mi-line); border-radius: 6px; border: 2px solid transparent; background-clip: padding-box; }
.lp::-webkit-scrollbar-thumb:hover { background: var(--mi-text-3); background-clip: padding-box; }
.lp::-webkit-scrollbar-track { background: transparent; }
.lp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.lp-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.02em;
}
.lp-title .anticon {
  color: var(--mi-accent);
  font-size: 16px;
}
.lp-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.lp-x {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--mi-text-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.lp-x:hover {
  background: var(--mi-chip-bg);
  color: var(--mi-text);
}
.lp-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px 6px;
  padding: 6px 2px 8px;
}
@media (max-width: 720px) {
  .lp-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.lp-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px 6px 12px;
  border: 1px solid transparent;
  border-radius: 16px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: background 0.15s ease, transform 0.15s ease;
}
.lp-tile:hover {
  background: var(--mi-chip-bg);
  transform: translateY(-1px);
}
.lp-tile:focus-visible {
  outline: 2px solid #f07b2c;
  outline-offset: 1px;
}
.lp-tile-icon {
  width: 52px;
  height: 52px;
  border-radius: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 23px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.6) inset, 0 6px 14px rgba(0, 0, 0, 0.08);
}
.lp-tile-icon--add {
  background: var(--mi-chip-bg);
  color: var(--mi-text-2);
  border: 1px dashed var(--mi-card-line);
  box-shadow: none;
  font-size: 20px;
}
.lp-tile-name {
  max-width: 100%;
  font-size: 12.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--mi-text);
}
.lp-tile-num {
  position: absolute;
  top: 8px;
  left: 12px;
  font-size: 10px;
  font-weight: 700;
  color: var(--mi-text-2);
  opacity: 0.55;
}
.lp-empty {
  padding: 18px 0;
  text-align: center;
  color: var(--mi-text-2);
  font-size: 13px;
}
.lp-edit {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.lp-list { display: flex; flex-direction: column; gap: 8px; }
.lp-form-row { display: grid; grid-template-columns: 1.6fr 0.9fr; gap: 8px; }
.lp-field { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.lp-label { font-size: 10.5px; font-weight: 600; letter-spacing: 0.04em; color: var(--mi-text-3); }
.lp-item-form { display: flex; flex-direction: column; gap: 8px; padding: 4px 12px 12px; }
.lp-item-actions { display: flex; justify-content: space-between; align-items: center; }
.lp-item { border: 1px solid var(--mi-card-line); border-radius: 12px; background: var(--mi-chip-bg); overflow: hidden; transition: border-color 0.15s ease, background 0.15s ease; }
.lp-item:hover { border-color: var(--mi-line); }
.lp-item--open { border-color: var(--mi-accent); background: var(--mi-accent-soft); }
.lp-item-main { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border: 0; background: transparent; color: var(--mi-text); cursor: pointer; text-align: left; }
.lp-item-name { flex: 0 1 auto; min-width: 0; font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lp-item-path { flex: 1 1 auto; min-width: 0; font-size: 11.5px; color: var(--mi-text-3); font-family: ui-monospace, Consolas, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lp-item-kind { flex: 0 0 auto; font-size: 11px; color: var(--mi-text-3); background: var(--mi-card); border: 1px solid var(--mi-card-line); border-radius: 999px; padding: 1px 8px; }
.lp-item-arrow { flex: 0 0 auto; color: var(--mi-text-3); transition: transform 0.15s ease; }
.lp-item-arrow--open { transform: rotate(90deg); color: var(--mi-accent); }
.lp-item-form { display: grid; grid-template-columns: 1.4fr 0.8fr 2.6fr 1.4fr; gap: 8px; align-items: center; padding: 2px 10px 10px; }
@media (max-width: 860px) { .lp-item-form { grid-template-columns: 1fr 1fr; } }
.lp-i { width: 100%; }
.lp-item-actions { grid-column: 1 / -1; display: flex; gap: 8px; }
.lp-edit-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 4px;
}
.lp-edit-tip {
  font-size: 12px;
  color: var(--mi-text-2);
  line-height: 1.5;
}
.lp-sys {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--mi-card-line);
}
.lp-sys-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border: 1px solid var(--mi-card-line);
  border-radius: 999px;
  background: transparent;
  color: var(--mi-text-2);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.lp-sys-btn:hover {
  background: var(--mi-chip-bg);
  color: var(--mi-text);
}
.lp-sys-btn--primary { color: var(--mi-accent); border-color: var(--mi-accent-soft); }
.lp .sc-tip {
  margin-top: 10px;
  text-align: center;
  font-size: 11.5px;
  color: var(--mi-text-2);
  opacity: 0.8;
}

/* （2026-12-26 20:40）快捷应用图标：有真实图标（系统图标 / favicon）时去掉色块底 */
.lp-tile-icon--img {
  background: transparent;
  box-shadow: none;
  overflow: hidden;
}
.lp-tile-icon--img img {
  width: 40px;
  height: 40px;
  object-fit: contain;
  border-radius: 9px;
  display: block;
}
.lp-row-ico {
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  overflow: hidden;
}
.lp-row-ico--img {
  background: transparent;
}
.lp-row-ico img {
  width: 22px;
  height: 22px;
  object-fit: contain;
  display: block;
}
.lp-edit-btn {
  color: var(--mi-text-2) !important;
}
.lp-edit-btn:hover {
  color: var(--mi-text) !important;
  background: var(--mi-chip-bg) !important;
}

/* （2026-12-26 20:40）从开始菜单 / 桌面挑选快捷应用（a-modal Teleport 到 body，用 antd 主题变量） */
.pk-wrap .ant-modal-content {
  padding: 0 !important;
  overflow: hidden;
  border-radius: 16px;
}
.pk-wrap .ant-modal-header {
  margin: 0;
  padding: 16px 20px 10px;
  border-bottom: 0;
}
.pk-wrap .ant-modal-title {
  font-size: 16px;
  font-weight: 700;
}
.pk-wrap .ant-modal-close {
  top: 12px;
  inset-inline-end: 12px;
}
.pk-wrap .ant-modal-body {
  padding: 0;
}
.pk-bar {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 0 20px 10px;
  flex-wrap: wrap;
}
.pk-search {
  flex: 1 1 220px;
  min-width: 180px;
}
.pk-segs {
  display: inline-flex;
  border: 1px solid var(--ant-color-border, rgba(128, 128, 128, 0.28));
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
}
.pk-seg {
  border: 0;
  background: transparent;
  color: var(--ant-color-text-secondary, #888);
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 6px;
  cursor: pointer;
}
.pk-seg:hover {
  color: var(--ant-color-text, #222);
}
.pk-seg.on {
  background: var(--ant-color-primary, #e8590c);
  color: #fff;
  font-weight: 600;
}
.pk-list {
  max-height: 380px;
  overflow-y: auto;
  border-top: 1px solid var(--ant-color-border-secondary, rgba(128, 128, 128, 0.18));
  border-bottom: 1px solid var(--ant-color-border-secondary, rgba(128, 128, 128, 0.18));
  padding: 6px 10px;
}
.pk-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: var(--ant-color-text, #222);
}
.pk-row:hover {
  background: var(--ant-color-fill-tertiary, rgba(128, 128, 128, 0.1));
}
.pk-row.on {
  background: color-mix(in srgb, var(--ant-color-primary, #e8590c) 12%, transparent);
}
.pk-check {
  flex: 0 0 18px;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 1.5px solid var(--ant-color-border, rgba(128, 128, 128, 0.45));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: #fff;
}
.pk-row.on .pk-check {
  background: var(--ant-color-primary, #e8590c);
  border-color: var(--ant-color-primary, #e8590c);
}
.pk-ico {
  flex: 0 0 30px;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--ant-color-fill-secondary, rgba(128, 128, 128, 0.14));
  font-weight: 700;
  font-size: 13px;
  overflow: hidden;
}
.pk-ico img {
  width: 30px;
  height: 30px;
  object-fit: contain;
  display: block;
}
.pk-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.pk-name {
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pk-target {
  font-size: 11.5px;
  color: var(--ant-color-text-tertiary, #999);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pk-src {
  flex: 0 0 auto;
  font-size: 11px;
  color: var(--ant-color-text-tertiary, #999);
  border: 1px solid var(--ant-color-border-secondary, rgba(128, 128, 128, 0.2));
  padding: 1px 7px;
  border-radius: 999px;
}
.pk-empty {
  padding: 30px 0;
  text-align: center;
  font-size: 13px;
  color: var(--ant-color-text-tertiary, #999);
}
.pk-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px 6px;
}
.pk-count {
  font-size: 12px;
  color: var(--ant-color-text-secondary, #888);
}
.pk-spacer {
  flex: 1 1 auto;
}
.pk-tip {
  padding: 0 20px 14px;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ant-color-text-tertiary, #999);
}

/* CSES 导入弹窗（2026-12-25 23:45）：弹窗 Teleport 到 body，用中性色 / antd 主题变量，深浅色都能看清 */
.cses-file-row {
  display: flex;
  align-items: center;
  gap: 0.6em;
  margin: 0.55em 0 0.65em;
}
.cses-file-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
  padding: 0.35em 0.85em;
  border-radius: 0.6em;
  border: 1px dashed rgba(128, 128, 128, 0.55);
  cursor: pointer;
  font-size: 0.95em;
  color: inherit;
  white-space: nowrap;
}
.cses-file-btn:hover {
  border-color: var(--ant-color-primary, #e8590c);
  color: var(--ant-color-primary, #e8590c);
}
.cses-file-name {
  font-size: 0.88em;
  opacity: 0.68;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cses-text textarea {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
}
</style>
