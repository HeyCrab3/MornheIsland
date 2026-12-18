<!-- （2026-12-19 05:40）看板主窗口：启动 → 配对 → 看板 / 阻塞态；sync 循环（指数退避）、本地缓存信封、天气与壁纸缓存、看板渲染。 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
// （2026-12-19 07:52）品牌图：启动页与配对页使用「莫宁岛看板」官方 Logo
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
  parseEnvelope,
  remainingMinutes,
  todayEntries,
  validateConfigPayload,
  validateExamsPayload,
  validateSchedulePayload,
  validateWeatherPayload,
  warningItems,
  warningLoop,
  warningScrollSeconds,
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
import { createT, detectLang, LANGS, normalizeLang, type Lang } from "./i18n";
// （2026-12-19 09:00）公告按网页看板同一套 Markdown 排版渲染（之前是纯文本，`##`/`**` 原样露出来）。
import { renderMarkdownLite } from "./lib/markdownLite";

interface BoardConfigValues {
  termStart?: string;
  showClock?: boolean;
  showSubject?: boolean;
  showWeather?: boolean;
  showNotice?: boolean;
  showSeconds?: boolean;
  showHints?: boolean;
  warningSpeed?: number;
  theme?: "light" | "dark";
  textShadow?: "auto" | "dark" | "light" | "none";
  scale?: number;
  bgType?: "gradient" | "image";
  bgValue?: string;
  weatherLocation?: string;
  weatherLocationName?: string;
  notice?: string;
  layout?: Record<string, { x: number; y: number }>;
  presentation?: { sound?: boolean; volume?: number; speak?: boolean };
}

const DEFAULT_CONFIG: BoardConfigValues = {
  termStart: "",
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
  bgValue: "",
  weatherLocation: "",
  weatherLocationName: "",
  notice: "",
  layout: { clock: { x: 50, y: 26 }, subject: { x: 50, y: 58 }, weather: { x: 20, y: 30 }, notice: { x: 80, y: 32 } },
  presentation: { sound: false, volume: 0.7, speak: false },
};

const pad2 = (n: number) => String(n).padStart(2, "0");

// ───────────── 基础状态 ─────────────
const phase = ref<"booting" | "pair" | "board" | "blocked">("booting");
const boot = ref<BootstrapInfo | null>(null);
const lang = ref<Lang>(detectLang());
const t = computed(() => createT(lang.value));
const localSettings = ref<LocalSettings>({});
const hideDot = computed(() => !!localSettings.value.hideStatusDot);

// ───────────── 时间 ─────────────
const now = ref(new Date());
let clockTimer: number | undefined;
const hhmm = computed(() => `${pad2(now.value.getHours())}:${pad2(now.value.getMinutes())}`);
const seconds = computed(() => now.value.getSeconds());
const dateLine = computed(() => {
  const loc = lang.value === "en" ? "en-US" : lang.value === "zh-TW" ? "zh-TW" : "zh-CN";
  try {
    return new Intl.DateTimeFormat(loc, { month: "long", day: "numeric", weekday: "long" }).format(now.value);
  } catch {
    return "";
  }
});

// ───────────── 配对 ─────────────
const pairCode = ref("");
const pairName = ref("");
const pairing = ref(false);
const pairError = ref("");
// （2026-12-19 08:05）配对页可展开「服务器地址」：本地联调 / 自建部署时改；留空 = 内置线上地址
const showServer = ref(false);
const serverDraft = ref("");
const serverNote = ref("");
let installationId = "";

function newInstallationId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {}
  return `inst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function formatCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return s.length > 4 ? `${s.slice(0, 4)}-${s.slice(4)}` : s;
}

function onCodeInput(e: Event) {
  const el = e.target as HTMLInputElement;
  pairCode.value = formatCode(el.value);
  el.value = pairCode.value;
}

function pairErrorText(e: BridgeError): string {
  const code = e.code || "";
  if (e.status === 429 || code === "too_many_attempts") return t.value("desktop.pair.errRate");
  if (e.status === 409 || code === "installation_already_paired") return t.value("desktop.pair.errConflict");
  if (code === "protocol_unsupported" || e.status === 426) return t.value("desktop.pair.errProtocol");
  if (code === "class_missing") return t.value("desktop.pair.errClass");
  // （2026-12-19 08:05）旧服务端没有看板接口：express-jwt 返回 401（旧版还是 HTTP 200 包在 {code:401} 里）
  if (e.status === 401 || e.status === 403 || e.status === 404) return t.value("desktop.pair.errServerOld");
  if (e.message) return e.message;
  if (code === "pairing_invalid" || code === "invalid_device_name") return t.value("desktop.pair.errInvalid");
  if (e.status === 0) return t.value("desktop.pair.errNet");
  return t.value("desktop.pair.errUnknown");
}

// ───────────── 看板数据 ─────────────
const deviceInfo = ref<DeviceInfo | null>(null);
const cfg = ref<BoardConfigValues | null>(null);
const schedData = ref<any | null>(null);
const schedError = ref<string | null>(null);
const exams = ref<any[]>([]);
const weather = ref<any | null>(null);
const weatherFetchedAt = ref<string | null>(null);
const known = reactive({ classId: "", scheduleVersion: "", examsVersion: "" });
const appliedConfigRevision = ref<number | null>(null);
let appliedConfigHash = "";
const wallpaperUrl = ref("");
let wallpaperRemote = "";
let weatherLoc = "";

// ───────────── 同步状态 ─────────────
const syncState = ref<"idle" | "ok" | "offline" | "blocked">("idle");
const blockedReason = ref<"" | "revoked" | "disabled" | "class_missing" | "update">("");
const lastSyncAt = ref<string | null>(null);
const lastError = ref("");
const isFullscreen = ref(false);
let failures = 0;
let pollSeconds = 10;
let stopped = true;
let syncing = false;
let syncTimer: number | undefined;
let weatherTimer: number | undefined;
let unSettings: (() => void) | null = null;
let unReload: (() => void) | null = null;

const apiBase = computed(() => boot.value?.apiBase || "https://mornheisland.heycrab.xyz/api");
const origin = computed(() => apiBase.value.replace(/\/api\/?$/, ""));

const c = computed<BoardConfigValues>(() => ({ ...DEFAULT_CONFIG, ...(cfg.value || {}) }));
const noticeHtml = computed(() => renderMarkdownLite(c.value.notice || ""));
const layout = computed(() => ({ ...(DEFAULT_CONFIG.layout || {}), ...(c.value.layout || {}) }));
function pos(key: "clock" | "subject" | "weather" | "notice") {
  const p = (layout.value as any)[key] || { x: 50, y: 50 };
  return { left: `${Number(p.x) || 0}%`, top: `${Number(p.y) || 0}%` };
}

const week = computed(() => currentWeek(c.value.termStart, now.value));
const weekLine = computed(() => (week.value != null ? t.value("desktop.board.week", { n: week.value }) : ""));
const stdEntries = computed(() => (schedData.value ? todayEntries(schedData.value, now.value.getDay(), week.value) : []));
const examEntries = computed(() => examsForDay(exams.value, ymd(now.value), t.value("desktop.board.exam")));
const entries = computed(() => effectiveEntries(stdEntries.value, examEntries.value));
const current = computed(() => currentEntry(entries.value, hhmm.value));
const next = computed(() => nextEntry(entries.value, hhmm.value));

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
const remainMin = computed(() => remainingMinutes(current.value, hhmm.value, seconds.value));
const kind = computed(() => entryKind(current.value));
const kindLabel = computed(() => {
  const k = kind.value;
  if (k === "exam") return t.value("desktop.board.exam");
  if (k === "class") return t.value("desktop.board.classPeriod");
  if (k === "break") return t.value("desktop.board.break");
  if (k === "activity") return t.value("desktop.board.activity");
  return t.value("desktop.board.rest");
});
const hasSchedule = computed(() => !!schedData.value);
const hasExamsToday = computed(() => examEntries.value.length > 0);

// ───────────── 天气 / 主题 / 背景 ─────────────
const wxNow = computed<any>(() => weather.value?.now || null);
const wxToday = computed<any>(() => weather.value?.today || null);
const wxEmoji = computed(() => (wxNow.value?.icon != null ? weatherEmoji(wxNow.value.icon) : "🌡"));
const warnings = computed<any[]>(() => warningItems(weather.value));
const warnLoop = computed<any[]>(() => warningLoop(warnings.value));
const scrollSeconds = computed(() => warningScrollSeconds(warnings.value, c.value.warningSpeed));

const theme = computed<"light" | "dark">(() => (c.value.theme === "light" ? "light" : "dark"));
const shadowMode = computed(() => {
  const s = c.value.textShadow || "auto";
  return s === "auto" ? (theme.value === "dark" ? "dark" : "light") : s;
});
const rootClass = computed(() => [`theme-${theme.value}`, `ts-${shadowMode.value}`]);
const stageStyle = computed(() => ({ fontSize: `${(16 * (Number(c.value.scale) || 100)) / 100}px` }));
const DEFAULT_GRADIENT_DARK = "linear-gradient(135deg, #0f2027 0%, #203a43 45%, #2c5364 100%)";
const DEFAULT_GRADIENT_LIGHT = "linear-gradient(135deg, #f6f9fc 0%, #e9f1f8 55%, #dbe8f5 100%)";
const bgStyle = computed(() => {
  if (c.value.bgType === "image") {
    if (wallpaperUrl.value) {
      return {
        backgroundImage: `url("${wallpaperUrl.value}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        backgroundColor: theme.value === "dark" ? "#0b1220" : "#e8eef5",
      };
    }
    return { background: theme.value === "dark" ? DEFAULT_GRADIENT_DARK : DEFAULT_GRADIENT_LIGHT };
  }
  return { background: c.value.bgValue || (theme.value === "dark" ? DEFAULT_GRADIENT_DARK : DEFAULT_GRADIENT_LIGHT) };
});

// ───────────── 日志 ─────────────
function logEvent(level: "info" | "warn" | "error", message: string): void {
  void cmd("log_event", { level, message }).catch(() => {});
}

// ───────────── 缓存信封持久化 ─────────────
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

async function persistState(): Promise<void> {
  const st: Record<string, unknown> = {
    installationId,
    device: deviceInfo.value,
    known: { classId: known.classId, scheduleVersion: known.scheduleVersion, examsVersion: known.examsVersion },
    appliedConfigRevision: appliedConfigRevision.value,
    lastSyncAt: lastSyncAt.value || null,
    weather: weatherLoc ? { location: weatherLoc, fetchedAt: weatherFetchedAt.value } : null,
    wallpaper: wallpaperRemote || null,
  };
  try {
    await cmd("save_state", { state: st });
  } catch {}
}

// ───────────── 壁纸 / 天气 ─────────────
async function ensureWallpaper(): Promise<void> {
  if (c.value.bgType !== "image") {
    wallpaperRemote = "";
    wallpaperUrl.value = "";
    return;
  }
  const v = String(c.value.bgValue || "");
  if (!v) return;
  const remote = /^https?:\/\//i.test(v) ? v : `${origin.value}${v.startsWith("/") ? "" : "/"}${v}`;
  if (remote === wallpaperRemote && wallpaperUrl.value) return;
  try {
    const a = await cmd<{ path: string; hash?: string }>("cache_asset", { url: remote });
    if (a && a.path) {
      wallpaperUrl.value = await assetUrl(a.path);
      wallpaperRemote = remote;
    }
  } catch (e) {
    logEvent("warn", `壁纸缓存失败：${toBridgeError(e).message}`);
  }
}

async function loadWeather(force = false): Promise<void> {
  const loc = String(cfg.value?.weatherLocation || "").trim();
  if (!loc || !c.value.showWeather) return;
  if (loc !== weatherLoc) force = true;
  const last = weatherFetchedAt.value ? Date.parse(weatherFetchedAt.value) : 0;
  if (!force && weather.value && Date.now() - last < 10 * 60 * 1000) return;
  try {
    const w = await cmd<any>("fetch_weather", { location: loc });
    if (validateWeatherPayload(w) !== null) throw new Error("invalid weather payload");
    weather.value = w;
    weatherLoc = loc;
    weatherFetchedAt.value = new Date().toISOString();
    await writeEnvelope("weather", w, {});
    await persistState();
  } catch (e) {
    logEvent("warn", `天气获取失败：${toBridgeError(e).message}`);
  }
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
    appVersion: boot.value?.appVersion || "0.1.0",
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
    };
    if (d.classId) known.classId = String(d.classId);
  }
  if (typeof p.pollIntervalSeconds === "number" && p.pollIntervalSeconds > 0) {
    pollSeconds = Math.min(120, Math.max(4, Math.round(p.pollIntervalSeconds)));
  }

  // —— 配置：总是整包返回，按 hash 去重写盘 ——
  let cfgApplied = false;
  if (p.config && p.config.values) {
    const err = validateConfigPayload(p.config.values);
    if (err) {
      logEvent("warn", `配置包校验失败，已忽略：${err}`);
    } else {
      const hash = String(p.config.hash || "");
      if (!cfg.value || hash !== appliedConfigHash) {
        cfg.value = p.config.values as BoardConfigValues;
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

  // —— 课表 ——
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

  // —— 考试 ——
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

  // P1 暂不消费通知与命令（服务端目前也不下发）；出现时只记日志，不伪造回执。
  if ((Array.isArray(p.notifications) && p.notifications.length) || (Array.isArray(p.commands) && p.commands.length)) {
    logEvent("info", `收到未启用的通知/命令（notifications=${p.notifications?.length || 0}, commands=${p.commands?.length || 0}）`);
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
    lastSyncAt.value = new Date().toISOString();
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

// ───────────── 配对提交 ─────────────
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
    const r = await cmd<any>("pair_device", { code, name, installation: installationId });
    if (!r || !r.deviceToken) throw { status: 0, error: "bad_response", msg: "" };
    await cmd("save_device_token", { token: r.deviceToken });
    // 配对成功：清掉旧的内存态，用首包直接渲染
    cfg.value = null;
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
    lastSyncAt.value = new Date().toISOString();
    await persistState();
    stopped = false;
    failures = 0;
    scheduleNext(pollSeconds * 1000);
    logEvent("info", `配对成功：class=${r?.class?.name || ""} device=${r?.boardDeviceId || ""}`);
  } catch (e) {
    const be = toBridgeError(e);
    if (be.code === "bad_response") pairError.value = t.value("desktop.pair.errUnknown");
    else pairError.value = pairErrorText(be);
  } finally {
    pairing.value = false;
  }
}

// ───────────── 阻塞态 / 解绑重绑 ─────────────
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
  cfg.value = null;
  schedData.value = null;
  schedError.value = null;
  exams.value = [];
  weather.value = null;
  weatherFetchedAt.value = null;
  weatherLoc = "";
  known.classId = "";
  known.scheduleVersion = "";
  known.examsVersion = "";
  appliedConfigRevision.value = null;
  appliedConfigHash = "";
  wallpaperUrl.value = "";
  wallpaperRemote = "";
  lastSyncAt.value = null;
  lastError.value = "";
}

async function rebind(): Promise<void> {
  try {
    await cmd("clear_device_token");
  } catch {}
  resetLocalSession();
  pairCode.value = "";
  pairError.value = "";
  syncState.value = "idle";
  blockedReason.value = "";
  phase.value = "pair";
}

function retryBlocked(): void {
  syncState.value = "idle";
  lastError.value = "";
  phase.value = "board";
  restartSync();
}

// ───────────── 设置窗口 / 语言 / 全屏 ─────────────
async function openSettings(): Promise<void> {
  try {
    await cmd("open_settings");
  } catch {}
}

async function setLang(l: Lang): Promise<void> {
  lang.value = l;
  localSettings.value = { ...localSettings.value, language: l };
  try {
    await cmd("local_settings_set", { settings: localSettings.value });
    await emitSettingsChanged(localSettings.value);
  } catch {}
}

function applyLocalSettings(s: LocalSettings): void {
  const prevBase = String(localSettings.value.apiBaseUrl || "");
  localSettings.value = { ...(s || {}) };
  const nl = normalizeLang(s?.language) || detectLang();
  if (nl !== lang.value) lang.value = nl;
  if (String(localSettings.value.apiBaseUrl || "") !== prevBase && phase.value === "board") restartSync();
}

// ───────────── 配对页：服务器地址（本地联调 / 自建部署） ─────────────
async function toggleServer(): Promise<void> {
  showServer.value = !showServer.value;
  serverNote.value = "";
  if (showServer.value) serverDraft.value = String(localSettings.value.apiBaseUrl || "");
}

async function applyServer(): Promise<void> {
  const v = serverDraft.value.trim().replace(/\/+$/, "");
  if (v && !/^https?:\/\//i.test(v)) {
    serverNote.value = t.value("desktop.pair.serverInvalid");
    return;
  }
  localSettings.value = { ...localSettings.value, apiBaseUrl: v };
  try {
    await cmd("local_settings_set", { settings: localSettings.value });
    await emitSettingsChanged(localSettings.value);
    try {
      const info = await cmd<BootstrapInfo>("bootstrap");
      if (info && info.apiBase) boot.value = { ...(boot.value as BootstrapInfo), apiBase: info.apiBase };
    } catch {}
    serverNote.value = t.value("desktop.pair.serverSaved");
    pairError.value = "";
  } catch (e) {
    serverNote.value = toBridgeError(e).message;
  }
}

async function toggleFullscreen(): Promise<void> {
  isFullscreen.value = !isFullscreen.value;
  try {
    await cmd("set_fullscreen", { on: isFullscreen.value });
  } catch {}
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === "F11") {
    e.preventDefault();
    void toggleFullscreen();
  }
}

// ───────────── 启动 ─────────────
async function bootApp(): Promise<void> {
  try {
    const info = await cmd<BootstrapInfo>("bootstrap");
    boot.value = info;
    localSettings.value = info.localSettings || {};
    lang.value = normalizeLang(localSettings.value.language) || detectLang();
    const st: any = info.state && typeof info.state === "object" ? info.state : {};
    installationId = typeof st.installationId === "string" && st.installationId ? st.installationId : newInstallationId();
    if (st.device) deviceInfo.value = st.device as DeviceInfo;
    if (st.known && typeof st.known === "object") {
      known.classId = String(st.known.classId || "");
      known.scheduleVersion = String(st.known.scheduleVersion || "");
      known.examsVersion = String(st.known.examsVersion || "");
    }
    if (typeof st.appliedConfigRevision === "number") appliedConfigRevision.value = st.appliedConfigRevision;
    if (st.weather && typeof st.weather === "object") {
      weatherLoc = String(st.weather.location || "");
      weatherFetchedAt.value = st.weather.fetchedAt || null;
    }
    const caches: any = info.caches || {};
    const ce = parseEnvelope<BoardConfigValues>("config", caches.config?.content || "");
    if (ce.ok) {
      cfg.value = ce.envelope.payload;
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
    if (info.hasToken) {
      phase.value = "board";
      startSync();
    } else {
      phase.value = "pair";
    }
  } catch (e) {
    logEvent("error", `启动失败：${toBridgeError(e).message}`);
    phase.value = "pair";
  }
}

onMounted(async () => {
  clockTimer = window.setInterval(() => {
    now.value = new Date();
  }, 1000);
  weatherTimer = window.setInterval(() => {
    if (phase.value === "board") void loadWeather();
  }, 5 * 60 * 1000);
  window.addEventListener("keydown", onKeydown);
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
  if (clockTimer !== undefined) clearInterval(clockTimer);
  if (weatherTimer !== undefined) clearInterval(weatherTimer);
  window.removeEventListener("keydown", onKeydown);
  if (unSettings) unSettings();
  if (unReload) unReload();
});

// 设置窗口改了壁纸/主题相关字段（配置来自 sync）时不需要 watch；这里只监听本地设置语言变化已由 applyLocalSettings 处理。
watch(
  () => c.value.bgType,
  () => {
    if (phase.value === "board") void ensureWallpaper();
  },
);
</script>

<template>
  <div class="board-root" :class="rootClass">
    <!-- 启动中 -->
    <div v-if="phase === 'booting'" class="center-screen">
      <div class="boot-mark">
        <img class="boot-logo" :src="logoUrl" alt="MornheIsland" draggable="false" />
        <div class="boot-name">MornheIsland</div>
      </div>
    </div>

    <!-- 配对 -->
    <div v-else-if="phase === 'pair'" class="pair-screen">
      <form class="pair-card" @submit.prevent="submitPair">
        <img class="pair-logo" :src="logoUrl" alt="莫宁岛看板" draggable="false" />
        <div class="pair-brand">MornheIsland · 莫宁岛看板</div>
        <h1>{{ t("desktop.pair.title") }}</h1>
        <p class="pair-sub">{{ t("desktop.pair.subtitle") }}</p>
        <label class="field">
          <span>{{ t("desktop.pair.codeLabel") }}</span>
          <input
            class="code-input"
            :value="pairCode"
            :placeholder="t('desktop.pair.codePlaceholder')"
            maxlength="9"
            inputmode="text"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            autofocus
            @input="onCodeInput"
          />
        </label>
        <label class="field">
          <span>{{ t("desktop.pair.nameLabel") }}</span>
          <input v-model="pairName" :placeholder="t('desktop.pair.namePlaceholder')" maxlength="40" autocomplete="off" />
        </label>
        <p v-if="pairError" class="err" role="alert">{{ pairError }}</p>
        <button class="primary" type="submit" :disabled="pairing">
          {{ pairing ? t("desktop.pair.submitting") : t("desktop.pair.submit") }}
        </button>
        <p class="pair-hint">{{ t("desktop.pair.hint") }}</p>
        <!-- （2026-12-19 08:05）服务器地址：默认隐藏，本地联调 / 自建部署时展开；留空恢复内置线上地址 -->
        <button type="button" class="pair-server-toggle" @click="toggleServer">
          <template v-if="!showServer">{{ t("desktop.pair.serverToggle") }}</template>
          <template v-else>{{ t("desktop.pair.serverHide") }}</template>
        </button>
        <div v-if="showServer" class="pair-server">
          <input
            v-model="serverDraft"
            class="pair-server-input"
            type="url"
            :placeholder="apiBase"
            autocomplete="off"
            spellcheck="false"
            @keydown.enter.prevent="applyServer"
          />
          <button type="button" class="pair-server-save" @click="applyServer">{{ t("desktop.pair.serverSave") }}</button>
          <p class="pair-server-note">{{ serverNote || t("desktop.pair.serverHint") }}</p>
        </div>
        <div class="pair-foot">
          <button
            v-for="l in LANGS"
            :key="l.value"
            type="button"
            class="lang-btn"
            :class="{ active: lang === l.value }"
            @click="setLang(l.value)"
          >
            {{ l.label }}
          </button>
        </div>
      </form>
    </div>

    <!-- 阻塞态 -->
    <div v-else-if="phase === 'blocked'" class="center-screen">
      <div class="blocked-card">
        <div class="blocked-icon">!</div>
        <h2>{{ blockedTitle }}</h2>
        <p class="blocked-hint">{{ blockedHint }}</p>
        <p v-if="lastError" class="blocked-reason">{{ lastError }}</p>
        <div class="blocked-actions">
          <button v-if="blockedReason === 'revoked' || blockedReason === 'class_missing'" class="primary slim" @click="rebind">
            {{ t("desktop.blocked.rebind") }}
          </button>
          <button v-if="blockedReason === 'disabled'" class="primary slim" @click="retryBlocked">
            {{ t("desktop.blocked.retry") }}
          </button>
          <button v-if="blockedReason === 'revoked' || blockedReason === 'class_missing'" class="ghost" @click="retryBlocked">
            {{ t("desktop.blocked.retry") }}
          </button>
        </div>
        <button class="link-btn" @click="openSettings">{{ t("desktop.settings.title") }}</button>
      </div>
    </div>

    <!-- 看板 -->
    <div v-else class="board-stage" :style="stageStyle">
      <div class="bg-layer" :style="bgStyle"></div>
      <div class="bg-shade" :class="`shade-${theme}`"></div>

      <!-- 时钟 -->
      <div v-if="c.showClock !== false" class="blk blk-clock" :style="pos('clock')">
        <div class="clock-time">
          {{ pad2(now.getHours()) }}:{{ pad2(now.getMinutes()) }}<span v-if="c.showSeconds" class="clock-sec">{{ pad2(seconds) }}</span>
        </div>
        <div class="clock-date">{{ dateLine }}</div>
        <div v-if="weekLine" class="clock-week">{{ weekLine }}</div>
      </div>

      <!-- 天气 -->
      <div v-if="c.showWeather !== false && wxNow" class="blk blk-weather" :style="pos('weather')">
        <div class="wx-main">
          <span class="wx-emoji">{{ wxEmoji }}</span>
          <span class="wx-temp">{{ wxNow.temp }}°</span>
        </div>
        <div v-if="wxNow.text" class="wx-text">{{ wxNow.text }}</div>
        <div v-if="wxToday" class="wx-sub">{{ wxToday.textDay }} {{ wxToday.tempMin }}° ~ {{ wxToday.tempMax }}°</div>
        <div v-if="c.weatherLocationName" class="wx-loc">{{ c.weatherLocationName }}</div>
      </div>

      <!-- 公告 -->
      <div v-if="c.showNotice !== false && c.notice" class="blk blk-notice" :style="pos('notice')">
        <!-- （2026-12-19 09:02）网页看板公告块没有单独的小标题（默认内容自带 `## 公告`），这里去掉 .notice-head 避免重复。
             renderMarkdownLite 已整体转义 HTML，v-html 安全；排版对齐网页看板。 -->
        <div class="notice-text md-body" v-html="noticeHtml"></div>
      </div>

      <!-- 课程 -->
      <div v-if="c.showSubject !== false" class="blk blk-subject" :style="pos('subject')">
        <template v-if="current">
          <div class="sub-label">
            <span class="pill" :class="`pill-${kind}`">{{ kindLabel }}</span>
            <span v-if="hasExamsToday && current.isExam" class="pill exam">{{ t("desktop.board.examTag") }}</span>
            <span class="sub-time">{{ current.start }} – {{ current.end }}</span>
          </div>
          <div class="sub-main">{{ currentText }}</div>
          <div class="sub-progress"><div class="sub-progress-fill" :style="{ width: progressPct + '%' }"></div></div>
          <div class="sub-meta">
            {{ t("desktop.board.remaining", { n: remainMin }) }}
            <template v-if="next"> · {{ t("desktop.board.nextUp", { name: nextText }) }} {{ next.start }}</template>
          </div>
        </template>
        <template v-else-if="next">
          <div class="sub-label">
            <span class="pill">{{ t("desktop.board.nextClass") }}</span>
            <span class="sub-time">{{ next.start }} – {{ next.end }}</span>
          </div>
          <div class="sub-main">{{ nextText }}</div>
          <div class="sub-meta">{{ t("desktop.board.startAt", { time: next.start }) }}</div>
        </template>
        <template v-else>
          <div class="sub-main sub-main--muted">{{ hasSchedule ? t("desktop.board.dayOff") : t("desktop.board.noSchedule") }}</div>
        </template>
      </div>

      <!-- 预警滚动 -->
      <div v-if="warnings.length" class="wx-alert">
        <div class="wx-alert-track" :style="{ animationDuration: scrollSeconds + 's' }">
          <span v-for="(w, i) in warnLoop" :key="i" class="wx-alert-item">
            <b>{{ w.title }}</b>
            <span>{{ w.text }}</span>
          </span>
        </div>
      </div>

      <!-- 首次同步等待 -->
      <div v-if="!cfg && syncState !== 'ok'" class="waiting-hint">{{ t("desktop.board.waiting") }}</div>
    </div>

    <!-- 离线状态提示 -->
    <div v-if="phase === 'board' && syncState === 'offline' && !hideDot" class="offline-dot">
      <i></i>
      <span>{{ t("desktop.board.offline") }}</span>
    </div>

    <!-- 设置入口（低存在感，悬停可见） -->
    <button v-if="phase === 'board'" class="gear-btn" :title="t('desktop.settings.title')" @click="openSettings">⚙</button>
  </div>
</template>

<style>
:root {
  color-scheme: dark;
}
html,
body,
#app {
  height: 100%;
  margin: 0;
}
* {
  box-sizing: border-box;
}
body {
  font-family: "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", system-ui, -apple-system, sans-serif;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  background: #0a1018;
}
button {
  font-family: inherit;
}

.board-root {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #0a1018;
  --fg: #fff;
  --fg-dim: rgba(255, 255, 255, 0.74);
  --fg-faint: rgba(255, 255, 255, 0.5);
  --glass: rgba(10, 18, 30, 0.42);
  --glass-line: rgba(255, 255, 255, 0.14);
  --accent: #6db3ff;
}
.board-root.theme-light {
  --fg: #16212e;
  --fg-dim: rgba(22, 33, 46, 0.74);
  --fg-faint: rgba(22, 33, 46, 0.52);
  --glass: rgba(255, 255, 255, 0.55);
  --glass-line: rgba(22, 33, 46, 0.1);
  --accent: #1f6feb;
}

/* ───── 启动 & 阻塞态 ───── */
.center-screen {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px;
  background:
    radial-gradient(1100px 640px at 12% 0%, #22405f 0%, transparent 60%),
    radial-gradient(900px 640px at 108% 100%, #0d5c57 0%, transparent 55%),
    #080e15;
  color: #eef4fb;
  overflow: auto;
}
.boot-mark {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  opacity: 0.9;
}
.boot-logo {
  width: 112px;
  height: 112px;
  display: block;
  border-radius: 24px;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.5);
}
.boot-name {
  letter-spacing: 0.22em;
  font-size: 13px;
  color: rgba(238, 244, 251, 0.55);
  text-transform: uppercase;
}
.blocked-card {
  width: min(470px, 100%);
  text-align: center;
  background: rgba(15, 23, 35, 0.74);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 22px;
  padding: 40px 36px 28px;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(18px);
}
.blocked-icon {
  width: 54px;
  height: 54px;
  margin: 0 auto 18px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 30px;
  font-weight: 800;
  color: #ffd9a8;
  background: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(245, 158, 11, 0.4);
}
.blocked-card h2 {
  margin: 0 0 10px;
  font-size: 24px;
  font-weight: 650;
}
.blocked-hint {
  margin: 0 0 8px;
  color: rgba(238, 244, 251, 0.68);
  line-height: 1.65;
  font-size: 14px;
}
.blocked-reason {
  margin: 8px 0 0;
  font-size: 12px;
  color: rgba(238, 244, 251, 0.45);
  word-break: break-word;
}
.blocked-actions {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
  margin-top: 22px;
}
.primary.slim {
  width: auto;
  margin-top: 0;
  padding: 0 22px;
}
.ghost {
  height: 46px;
  padding: 0 20px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.06);
  color: #eef4fb;
  font-size: 14px;
  cursor: pointer;
}
.ghost:hover {
  background: rgba(255, 255, 255, 0.12);
}
.link-btn {
  margin-top: 22px;
  background: transparent;
  border: 0;
  color: rgba(238, 244, 251, 0.5);
  font-size: 13px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.link-btn:hover {
  color: #eef4fb;
}

/* ───── 配对 ───── */
.pair-screen {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px;
  background:
    radial-gradient(1200px 700px at 15% 0%, #2b4a6f 0%, transparent 60%),
    radial-gradient(1000px 700px at 110% 100%, #0f766e 0%, transparent 55%),
    #0a1018;
  color: #eef4fb;
  overflow: auto;
}
.pair-card {
  width: min(470px, 100%);
  background: rgba(15, 23, 35, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 22px;
  padding: 34px 38px 26px;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(18px);
}
.pair-logo {
  display: block;
  width: 104px;
  height: 104px;
  border-radius: 22px;
  margin-bottom: 16px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.42);
}
.pair-brand {
  font-size: 12px;
  letter-spacing: 0.12em;
  color: rgba(255, 255, 255, 0.5);
  margin-bottom: 16px;
}
.pair-card h1 {
  font-size: 28px;
  margin: 0 0 10px;
  font-weight: 650;
  letter-spacing: 0.01em;
}
.pair-sub {
  margin: 0 0 24px;
  color: rgba(238, 244, 251, 0.64);
  line-height: 1.6;
  font-size: 14px;
}
.field {
  display: block;
  margin-bottom: 16px;
}
.field span {
  display: block;
  font-size: 13px;
  color: rgba(238, 244, 251, 0.7);
  margin-bottom: 8px;
}
.field input {
  width: 100%;
  height: 46px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 12px;
  color: #fff;
  font-size: 15px;
  padding: 0 14px;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
}
.field input::placeholder {
  color: rgba(255, 255, 255, 0.32);
}
.field input:focus {
  border-color: #5aa8ff;
  background: rgba(90, 168, 255, 0.1);
  box-shadow: 0 0 0 3px rgba(90, 168, 255, 0.18);
}
.field .code-input {
  font-size: 24px;
  letter-spacing: 0.16em;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  text-align: center;
  height: 58px;
  font-weight: 600;
}
.primary {
  width: 100%;
  height: 46px;
  border-radius: 12px;
  border: 0;
  background: linear-gradient(180deg, #4a9bff, #2b7ef0);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  margin-top: 6px;
  transition: filter 0.15s;
}
.primary:hover:not(:disabled) {
  filter: brightness(1.08);
}
.primary:disabled {
  opacity: 0.6;
  cursor: default;
}
.err {
  color: #ffb3b3;
  background: rgba(255, 90, 90, 0.1);
  border: 1px solid rgba(255, 90, 90, 0.28);
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 13px;
  margin: 4px 0 10px;
  line-height: 1.5;
}
.pair-hint {
  font-size: 12px;
  line-height: 1.65;
  color: rgba(238, 244, 251, 0.46);
  margin: 18px 0 0;
}
.pair-server-toggle {
  display: inline-block;
  margin-top: 10px;
  padding: 0;
  background: none;
  border: 0;
  color: rgba(128, 186, 255, 0.9);
  font-size: 12px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.pair-server-toggle:hover {
  color: #9cc7ff;
}
.pair-server {
  margin-top: 10px;
}
.pair-server-input {
  width: 100%;
  height: 38px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #f2f6fc;
  font-size: 13px;
  padding: 0 12px;
  outline: none;
}
.pair-server-input:focus {
  border-color: #5aa8ff;
  background: rgba(90, 168, 255, 0.1);
}
.pair-server-save {
  margin-top: 8px;
  height: 34px;
  padding: 0 14px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #eef4fb;
  font-size: 13px;
  cursor: pointer;
}
.pair-server-save:hover {
  background: rgba(255, 255, 255, 0.14);
}
.pair-server-note {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(238, 244, 251, 0.55);
  word-break: break-all;
}
.pair-foot {
  display: flex;
  gap: 8px;
  margin-top: 20px;
  justify-content: center;
}
.lang-btn {
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: rgba(238, 244, 251, 0.68);
  border-radius: 999px;
  padding: 5px 12px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s;
}
.lang-btn.active,
.lang-btn:hover {
  color: #fff;
  border-color: rgba(255, 255, 255, 0.45);
  background: rgba(255, 255, 255, 0.08);
}

/* ───── 看板 ───── */
.board-stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  color: var(--fg);
}
.board-stage .bg-layer {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  transition: background 0.4s;
}
.bg-shade {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.bg-shade.shade-dark {
  background: linear-gradient(180deg, rgba(4, 9, 15, 0.16), rgba(4, 9, 15, 0.3));
}
.bg-shade.shade-light {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.16));
}
.board-root.ts-dark .board-stage {
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.6);
}
.board-root.ts-light .board-stage {
  text-shadow: 0 1px 12px rgba(255, 255, 255, 0.7);
}
.board-root.ts-none .board-stage {
  text-shadow: none;
}

.blk {
  position: absolute;
  transform: translate(-50%, -50%);
  text-align: center;
  max-width: 46em;
}
.blk-clock {
  min-width: 16em;
}
.clock-time {
  font-size: 5.6em;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}
.clock-sec {
  font-size: 0.38em;
  font-weight: 500;
  margin-left: 0.22em;
  opacity: 0.75;
  vertical-align: 0.45em;
}
.clock-date {
  font-size: 1.15em;
  margin-top: 0.55em;
  color: var(--fg-dim);
  letter-spacing: 0.04em;
}
.clock-week {
  font-size: 0.95em;
  margin-top: 0.3em;
  color: var(--fg-faint);
}

.blk-weather {
  text-align: left;
}
.wx-main {
  display: flex;
  align-items: center;
  gap: 0.4em;
  font-size: 2.6em;
  font-weight: 650;
  line-height: 1.05;
}
.wx-emoji {
  font-size: 1.05em;
}
.wx-temp {
  font-variant-numeric: tabular-nums;
}
.wx-text {
  font-size: 1.1em;
  color: var(--fg-dim);
  margin-top: 0.35em;
}
.wx-sub {
  font-size: 0.9em;
  color: var(--fg-faint);
  margin-top: 0.2em;
}
.wx-loc {
  font-size: 0.8em;
  color: var(--fg-faint);
  margin-top: 0.15em;
  opacity: 0.8;
}

.blk-notice {
  width: min(24em, 38vw);
  background: var(--glass);
  border: 1px solid var(--glass-line);
  border-radius: 1em;
  padding: 1em 1.15em;
  text-align: left;
  backdrop-filter: blur(14px);
  text-shadow: none;
}
.notice-text {
  font-size: 1.02em;
  line-height: 1.65;
  word-break: break-word;
  color: var(--fg);
}
/* （2026-12-19 09:00）Markdown 排版（与网页看板 .md-body 对齐；本 SFC 的 style 不带 scoped，直接写标签选择器即可） */
.md-body h1,
.md-body h2,
.md-body h3 {
  font-weight: 700;
  line-height: 1.25;
  margin: 0.5em 0 0.3em;
}
.md-body h1 {
  font-size: 1.7em;
}
.md-body h2 {
  font-size: 1.4em;
}
.md-body h3 {
  font-size: 1.15em;
}
.md-body p {
  margin: 0.35em 0;
}
.md-body ul,
.md-body ol {
  padding-left: 1.3em;
  margin: 0.35em 0;
}
.md-body li {
  margin: 0.15em 0;
}
.md-body blockquote {
  border-left: 0.2em solid currentColor;
  opacity: 0.8;
  padding-left: 0.7em;
  margin: 0.4em 0;
}
.md-body code {
  background: rgba(0, 0, 0, 0.08);
  padding: 0.1em 0.32em;
  border-radius: 0.28em;
  font-size: 0.92em;
}
.md-body .md-pre {
  background: rgba(0, 0, 0, 0.35);
  color: #fff;
  padding: 0.6em 0.75em;
  border-radius: 0.4em;
  overflow: auto;
  font-size: 0.88em;
}
.md-body a {
  color: var(--accent);
  text-decoration: underline;
}
.md-body hr {
  border: 0;
  border-top: 0.08em solid currentColor;
  opacity: 0.25;
  margin: 0.7em 0;
}

.blk-subject {
  min-width: min(30em, 62vw);
}
.sub-label {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  justify-content: center;
  margin-bottom: 0.55em;
}
.pill {
  display: inline-block;
  font-size: 0.8em;
  font-weight: 600;
  letter-spacing: 0.06em;
  padding: 0.22em 0.8em;
  border-radius: 999px;
  background: var(--glass);
  border: 1px solid var(--glass-line);
  color: var(--fg-dim);
  text-shadow: none;
}
.pill.pill-exam,
.pill.exam {
  background: #e0483e;
  border-color: #e0483e;
  color: #fff;
}
.pill.pill-class {
  background: rgba(109, 179, 255, 0.2);
  border-color: rgba(109, 179, 255, 0.45);
  color: var(--fg);
}
.sub-time {
  font-size: 0.86em;
  color: var(--fg-faint);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
}
.sub-main {
  font-size: 4em;
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: 0.02em;
  word-break: break-word;
}
.sub-main--muted {
  font-size: 2.1em;
  font-weight: 500;
  color: var(--fg-dim);
}
.sub-progress {
  height: 0.34em;
  width: 16em;
  margin: 0.9em auto 0.55em;
  border-radius: 999px;
  background: var(--glass);
  overflow: hidden;
}
.sub-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--accent), #9fd0ff);
  border-radius: 999px;
  transition: width 0.8s linear;
}
.sub-meta {
  font-size: 0.95em;
  color: var(--fg-dim);
  letter-spacing: 0.03em;
}

/* 预警滚动：轨道两份内容，位移 -50% 无缝循环 */
.wx-alert {
  position: absolute;
  left: 50%;
  bottom: 2.2em;
  transform: translateX(-50%);
  max-width: min(92vw, 1200px);
  overflow: hidden;
  display: flex;
  padding: 0.45em 0 0.45em 1.1em;
  border-radius: 999px;
  background: rgba(168, 58, 40, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.2);
  backdrop-filter: blur(12px);
  z-index: 5;
  text-shadow: none;
  color: #fff;
}
.wx-alert-track {
  display: flex;
  align-items: center;
  white-space: nowrap;
  width: max-content;
  animation-name: marquee;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
  will-change: transform;
}
.wx-alert-item {
  display: inline-block;
  margin-right: 3.2em;
  font-size: 0.92em;
}
.wx-alert-item b {
  font-weight: 700;
  margin-right: 0.5em;
}
@keyframes marquee {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(-50%);
  }
}

.waiting-hint {
  position: absolute;
  left: 50%;
  bottom: 46%;
  transform: translateX(-50%);
  font-size: 15px;
  color: rgba(255, 255, 255, 0.6);
  letter-spacing: 0.04em;
}

/* 离线状态点 */
.offline-dot {
  position: absolute;
  left: 16px;
  bottom: 14px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(8, 14, 22, 0.62);
  color: rgba(255, 255, 255, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.12);
  z-index: 6;
  backdrop-filter: blur(8px);
}
.offline-dot i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f59e0b;
  box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.18);
}

/* 设置入口 */
.gear-btn {
  position: absolute;
  top: 10px;
  right: 12px;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(8, 14, 22, 0.35);
  color: #fff;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.16;
  transition: opacity 0.15s;
  z-index: 7;
}
.gear-btn:hover {
  opacity: 0.95;
}
</style>
