<!-- （2026-12-19 20:10）看板新版界面：antdv + Tailwind；未绑定集控也能独立使用（本地课表/公告/天气），
     扫码通知（需登录莫宁岛后发送）、定制看板抽屉、上拉捷径、通知全屏展示；保留集控绑定 / 同步 / 缓存 / 离线。 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Modal, message, theme as antdThemeApi } from "ant-design-vue";
import {
  CalendarOutlined,
  CheckOutlined,
  CopyOutlined,
  DeleteOutlined,
  DragOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  LoadingOutlined,
  PlusOutlined,
  ReloadOutlined,
  ScanOutlined,
  SearchOutlined,
  SettingOutlined,
  SkinOutlined,
  UpOutlined,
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
  toMin as lToMin,
  weekdayName,
  type BoardWidget,
  type BoardWidgetType,
  type LocalBoardConfig,
  type LocalTimetableItem,
} from "./lib/localBoard";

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

// ───────────── 集控数据（仅绑定后） ─────────────
const cfgRaw = ref<Record<string, any> | null>(null);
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
  return list.filter((w) => consoleAllows.value[w.type] !== false);
});
const shownTypes = computed(() => new Set(shownWidgets.value.map((w) => w.type)));
// 显示开关：时钟秒数沿用原来的约定；其余 q 值主要用于少量文案判断
const disp = computed(() => {
  const b = isBound.value;
  const cv = c.value;
  const lv = lb.value.display;
  return {
    clock: shownTypes.value.has("clock"),
    seconds: b ? cv.showClock !== false && cv.showSeconds !== false : lv.seconds,
    date: shownTypes.value.has("date"),
    subject: shownTypes.value.has("lesson"),
    weather: shownTypes.value.has("weather"),
    timetable: shownTypes.value.has("timetable"),
    quote: shownTypes.value.has("quote"),
    version: shownTypes.value.has("version"),
    notice: shownTypes.value.has("notice"),
  };
});

// 主题：绑定 → 集控 light/dark；独立 → auto(按时间) / light / dark
const effTheme = computed<"light" | "dark">(() => {
  const cur = isBound.value ? String(c.value.theme || "light") : String(lb.value.appearance.theme || "auto");
  if (cur === "light" || cur === "dark") return cur;
  const h = now.value.getHours();
  return h >= 18 || h < 6 ? "dark" : "light";
});
const antdTheme = computed(() => ({
  algorithm: effTheme.value === "dark" ? antdThemeApi.darkAlgorithm : antdThemeApi.defaultAlgorithm,
  token: { colorPrimary: "#e8590c", borderRadius: 12, fontFamily: "var(--font-ui)" },
}));

// 背景：绑定 → bgType(gradient/image/bing)+bgValue；独立 → plain/bing/image
const bgKind = computed<"plain" | "bing" | "image">(() => {
  if (isBound.value) {
    const b = String(c.value.bgType || "");
    if (b === "bing") return "bing";
    if (b === "image") return "image";
    return "plain";
  }
  const a = lb.value.appearance;
  if (a.bg === "bing") return "bing";
  if (a.bg === "image") return a.bgUrl.trim() ? "image" : "plain";
  return "plain";
});
const bgUrlRaw = computed(() => {
  if (isBound.value) {
    const v = String(c.value.bgValue || "").trim();
    if (!v) return "";
    return /^https?:\/\//i.test(v) ? v : `${origin.value}${v.startsWith("/") ? "" : "/"}${v}`;
  }
  return lb.value.appearance.bgUrl.trim();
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
  const scale = isBound.value ? Math.min(2, Math.max(0.6, (Number(c.value.scale) || 100) / 100)) : 1;
  // （2026-12-19 18:55）1em 从 1vmin 提到 1.5vmin：原来小字在 1080p 上只有 ~10px，比为设计稿偏小一半；
  // 字号翻大后时钟/日期等「已经够大」的元素在下面单独调小，保持整体比例。
  return { fontSize: `${(1.5 * scale).toFixed(3)}vmin` };
});

const creditLine = computed(() => {
  if (bgKind.value === "bing") return bing.value?.copyright || "";
  if (bgKind.value === "image") {
    return isBound.value ? String(c.value.bgCredit || "").trim() : lb.value.appearance.bgCredit.trim();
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
  if (isBound.value && schedData.value) return todayEntries(schedData.value, now.value.getDay(), week.value);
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

const noticeText = computed(() => (isBound.value ? String(c.value.notice || "") : String(lb.value.notice || "")));
const noticeHtml = computed(() => renderMarkdownLite(noticeText.value));
const quoteText = computed(() => quote.value?.text || "");
const quoteFrom = computed(() => quote.value?.from || "");

// ───────────── 天气 ─────────────
const wxNow = computed<any>(() => weather.value?.now || null);
const wxToday = computed<any>(() => weather.value?.today || null);
const wxEmoji = computed(() => (wxNow.value?.icon != null ? weatherEmoji(wxNow.value.icon) : "🌡"));
const consoleWxLoc = computed(() => String(c.value.weatherLocation || "").trim());
const wxLoc = computed(() => {
  const local = lb.value.weather.location.trim();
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
  if (isBound.value && consoleWxLoc.value) {
    return tidyPlace(
      consoleWxLoc.value === wxLoc.value ? lb.value.weather.locationName || consoleWxLoc.value : consoleWxLoc.value,
    );
  }
  return tidyPlace(lb.value.weather.locationName || wxLoc.value || "");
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
};
const BOARD_WIDGET_TYPES_UI: BoardWidgetType[] = ["clock", "date", "lesson", "weather", "timetable", "notice", "quote", "version", "class", "html"];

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

const themeOptions = computed(() => [
  { label: bt("themeAuto"), value: "auto" },
  { label: bt("themeLight"), value: "light" },
  { label: bt("themeDark"), value: "dark" },
]);
const bgOptions = computed(() => [
  { label: bt("bgPlain"), value: "plain" },
  { label: bt("bgBing"), value: "bing" },
  { label: bt("bgImage"), value: "image" },
]);
const themeChoice = computed({
  get: (): string => lb.value.appearance.theme || "auto",
  set: (v: any) => {
    lb.value.appearance.theme = v === "light" || v === "dark" ? v : "";
  },
});
const bgChoice = computed({
  get: (): string => {
    const b = lb.value.appearance.bg;
    return b === "bing" || b === "image" ? b : "plain";
  },
  set: (v: any) => {
    lb.value.appearance.bg = v === "bing" || v === "image" ? v : "";
  },
});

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

function scRun(fn: () => void): void {
  scOpen.value = false;
  fn();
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
  if (czOpen.value || ntOpen.value || scOpen.value || pairOpen.value || activeNotify.value) return;
  scOpen.value = true;
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === "F11") {
    e.preventDefault();
    void toggleFullscreen();
  } else if (e.key === "Escape") {
    if (layoutEditing.value) finishLayoutEdit(false);
    else if (activeNotify.value) closeNotify();
  }
}

// ───────────── 本地设置同步（设置窗口 / 自身保存） ─────────────
function applyLocalSettings(s: LocalSettings): void {
  const incoming: LocalSettings = s || {};
  const prevApiBase = String(localSettings.value.apiBaseUrl || "");
  localSettings.value = incoming;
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

function onClockTick(): void {
  now.value = new Date();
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
  now.value = new Date();
  clockTimer = window.setInterval(onClockTick, 1000);
  weatherTimer = window.setInterval(() => {
    if (phase.value === "board") void loadWeather(false);
  }, 5 * 60 * 1000);
  quoteTimer = window.setInterval(() => {
    if (phase.value === "board") void refreshQuote();
  }, 30 * 60 * 1000);
  document.documentElement.classList.toggle("mi-dark", effTheme.value === "dark");
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("wheel", onWheel, { passive: true });
  unSettings = await onSettingsChanged((s) => applyLocalSettings(s || {}));
  if (isTauri) {
    try {
      const { listen } = await import("@tauri-apps/api/event");
      unReload = await listen("mi-board:reload", () => location.reload());
    } catch {}
  }
  await bootApp();
});

onBeforeUnmount(() => {
  stopSync();
  stopNotifyLoop();
  if (clockTimer !== undefined) clearInterval(clockTimer);
  if (weatherTimer !== undefined) clearInterval(weatherTimer);
  if (quoteTimer !== undefined) clearInterval(quoteTimer);
  if (statePersistTimer !== undefined) clearTimeout(statePersistTimer);
  if (saveTimer !== undefined) clearTimeout(saveTimer);
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("wheel", onWheel);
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
            <button class="pull-hint" type="button" @click="scOpen = true">
              <UpOutlined /><span>{{ bt("pullHint") }}</span>
            </button>
            <div v-if="creditLine" class="credit" :title="creditLine">{{ creditLine }}</div>
          </div>
        </footer>

        <!-- 布局编辑模式工具条（2026-12-19 21:08） -->
        <div v-if="layoutEditing" class="lay-bar">
          <span class="lay-hint"><DragOutlined /> {{ bt("layEditHint") }}</span>
          <div class="lay-actions">
            <a-button @click="finishLayoutEdit(false)">{{ bt("layCancel") }}</a-button>
            <a-button type="primary" @click="finishLayoutEdit(true)"><CheckOutlined /> {{ bt("layDone") }}</a-button>
          </div>
        </div>

        <!-- 上拉捷径 -->
        <a-drawer
          v-model:open="scOpen"
          placement="bottom"
          height="auto"
          :closable="false"
          :title="null"
          :body-style="{ padding: '0' }"
          :root-style="{ fontSize: 'max(15px, 1.15vmin)' }"
        >
          <div class="sc">
            <div class="sc-grip" />
            <div class="sc-title">{{ bt("scTitle") }}</div>
            <div class="sc-grid">
              <button class="sc-item" type="button" @click="scRun(() => openCustomize())">
                <SkinOutlined /><span>{{ bt("scCustomize") }}</span>
              </button>
              <button class="sc-item" type="button" @click="scRun(openNotify)">
                <ScanOutlined /><span>{{ bt("scNotify") }}</span>
              </button>
              <button class="sc-item" type="button" @click="scRun(() => void refreshAux())">
                <ReloadOutlined /><span>{{ bt("scRefresh") }}</span>
              </button>
              <button v-if="isBound" class="sc-item" type="button" @click="scRun(restartSync)">
                <ReloadOutlined /><span>{{ bt("scResync") }}</span>
              </button>
              <button class="sc-item" type="button" @click="scRun(() => void toggleFullscreen())">
                <FullscreenExitOutlined v-if="isFullscreen" /><FullscreenOutlined v-else />
                <span>{{ isFullscreen ? bt("scFsOff") : bt("scFsOn") }}</span>
              </button>
              <button class="sc-item" type="button" @click="scRun(() => void openSettings())">
                <SettingOutlined /><span>{{ bt("scSettings") }}</span>
              </button>
              <button v-if="!isBound" class="sc-item" type="button" @click="scRun(openPair)">
                <CheckOutlined /><span>{{ bt("scPair") }}</span>
              </button>
            </div>
            <button class="sc-close" type="button" @click="scOpen = false">{{ bt("scClose") }}</button>
          </div>
        </a-drawer>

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
                <div v-if="isBound" class="pane-note pane-note--top">{{ bt("boundFollowNote") }}</div>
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
                  <div class="grp-title">{{ bt("itemNotice") }} <span class="grp-hint">Markdown</span></div>
                  <a-textarea
                    v-model:value="lb.notice"
                    :rows="4"
                    :maxlength="2000"
                    :placeholder="bt('noticePh')"
                    :disabled="isBound"
                  />
                  <div class="pane-note">{{ isBound ? bt("noticeBoundHint") : bt("noticeStandaloneHint") }}</div>
                </div>
              </a-tab-pane>

              <!-- 外观 -->
              <a-tab-pane key="look" :tab="bt('tabLook')">
                <div v-if="isBound" class="pane-note pane-note--top">{{ bt("boundLookNote") }}</div>
                <div class="grp">
                  <div class="grp-title">{{ bt("theme") }}</div>
                  <a-segmented v-model:value="themeChoice" :options="themeOptions" block :disabled="isBound" />
                  <div class="seg-hint">{{ effTheme === "dark" ? bt("themeDark") : bt("themeLight") }}</div>
                </div>
                <div class="grp">
                  <div class="grp-title">{{ bt("bg") }}</div>
                  <a-segmented v-model:value="bgChoice" :options="bgOptions" block :disabled="isBound" />
                  <template v-if="bgChoice === 'image'">
                    <a-input v-model:value="lb.appearance.bgUrl" class="mt2" :disabled="isBound" :placeholder="bt('bgUrlPh')" />
                    <a-input v-model:value="lb.appearance.bgCredit" class="mt2" :disabled="isBound" :placeholder="bt('bgCreditPh')" />
                  </template>
                  <div v-else-if="bgChoice === 'bing'" class="pane-note">{{ bt("bingCreditAuto") }}</div>
                  <div v-if="onImage && creditLine" class="pane-note">{{ creditLine }}</div>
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
  bottom: 1.4em;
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
  color: #e8590c;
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
</style>
