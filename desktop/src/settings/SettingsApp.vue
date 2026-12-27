<!-- （2026-12-19 21:30）独立设置窗口（应用层设置）：
     左侧导航：通用 / 显示 / 集控与通知 / 服务器 / 关于。
     「定制看板」（看板窗口内的抽屉）只管看板 UI（控件布局、外观、内容、课表、天气）；
     这里管应用层：语言、自启、全屏/显示器、集控绑定、扫码通知管理二级密码、控制台地址、服务器地址、关于与日志。 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { Modal } from "ant-design-vue";
import {
  ApiOutlined,
  BorderOutlined,
  CheckOutlined,
  CloseOutlined,
  CloudDownloadOutlined,
  CloudServerOutlined,
  DesktopOutlined,
  InfoCircleOutlined,
  MinusOutlined,
  ReloadOutlined,
  SettingOutlined,
  SwitcherOutlined,
} from "@ant-design/icons-vue";
import logoUrl from "../assets/logo.png";
import { parseEnvelope } from "@mornheisland/board-core";
import {
  cmd,
  emitSettingsChanged,
  onSettingsChanged,
  toBridgeError,
  type BootstrapInfo,
  type DeviceInfo,
  type LocalSettings,
} from "../bridge";
import { createT, detectLang, normalizeLang, type Lang } from "../i18n";

interface MonitorInfo {
  index: number;
  name: string;
  width: number;
  height: number;
  scale_factor: number;
  is_primary: boolean;
  x: number;
  y: number;
}

type Section = "general" | "display" | "console" | "server" | "about";

const lang = ref<Lang>(detectLang());
const t = computed(() => createT(lang.value));
const boot = ref<BootstrapInfo | null>(null);
const section = ref<Section>("general");

const form = reactive<{
  language: Lang;
  hideStatusDot: boolean;
  apiBase: string;
  monitorIndex: number | null;
  // （2026-12-25 20:32）应用层：通知提示音
  notifySound: boolean;
  notifyVolume: number;
}>({
  language: lang.value,
  hideStatusDot: false,
  apiBase: "",
  monitorIndex: null,
  notifySound: true,
  notifyVolume: 80,
});
const savedFlash = ref(false);
const saveError = ref("");
let flashTimer: number | undefined;

// 本地设置的「底稿」：localBoard / notifyKey / consoleBaseUrl 等由看板窗口维护的字段不能丢
const baseSettings = ref<LocalSettings>({});
let unSettings: (() => void) | null = null;

const autostart = ref(false);
const monitors = ref<MonitorInfo[]>([]);
const fullscreen = ref(false);
const fsBusy = ref(false);

const hasToken = ref(false);
const device = ref<DeviceInfo | null>(null);
const configRevision = ref<number | null>(null);
const lastSyncAt = ref<string | null>(null);

const logs = ref<string[]>([]);
const logsLoading = ref(false);
const unpairing = ref(false);
const unpairError = ref("");
const toastError = ref("");
let toastTimer: number | undefined;

const nowTick = ref(Date.now());
let ticker: number | undefined;

const builtinApiBase = "https://mornheisland.heycrab.xyz/api";

const navItems = computed(() => [
  { key: "general" as Section, label: t.value("desktop.settings.navGeneral"), icon: SettingOutlined },
  { key: "display" as Section, label: t.value("desktop.settings.navDisplay"), icon: DesktopOutlined },
  { key: "console" as Section, label: t.value("desktop.settings.navConsole"), icon: CloudServerOutlined },
  { key: "server" as Section, label: t.value("desktop.settings.navServer"), icon: ApiOutlined },
  { key: "about" as Section, label: t.value("desktop.settings.navAbout"), icon: InfoCircleOutlined },
]);
const currentNav = computed(() => navItems.value.find((n) => n.key === section.value) || navItems.value[0]);

const langOptions = computed(() => [
  { label: "简体中文", value: "zh-CN" },
  { label: "繁體中文", value: "zh-TW" },
  { label: "English", value: "en" },
]);

const syncLabel = computed(() => {
  if (!hasToken.value) return t.value("desktop.settings.unbound");
  if (!lastSyncAt.value) return t.value("desktop.settings.syncNever");
  const ts = Date.parse(lastSyncAt.value);
  if (!Number.isFinite(ts)) return t.value("desktop.settings.syncNever");
  return nowTick.value - ts < 70000 ? t.value("desktop.settings.syncOk") : t.value("desktop.settings.syncOffline");
});
const syncOk = computed(() => syncLabel.value === t.value("desktop.settings.syncOk"));

const monitorOptions = computed(() =>
  monitors.value.map((m) => {
    const tag = m.is_primary ? `（${t.value("desktop.settings.monitorPrimary")}）` : "";
    return `${m.name}${tag} · ${m.width}×${m.height}${m.scale_factor && m.scale_factor !== 1 ? ` @${Math.round(m.scale_factor * 100)}%` : ""}`;
  }),
);

function showToast(msg: string) {
  toastError.value = msg;
  if (toastTimer !== undefined) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastError.value = ""), 4000);
}

function flashSaved() {
  savedFlash.value = true;
  saveError.value = "";
  if (flashTimer !== undefined) clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => (savedFlash.value = false), 1600);
}

function collectSettings(): LocalSettings {
  const s: LocalSettings = {
    ...baseSettings.value,
    language: form.language,
    hideStatusDot: form.hideStatusDot,
    apiBaseUrl: form.apiBase.trim(),
    // （2026-12-25 20:32）通知提示音开关与音量
    notifySound: form.notifySound,
    notifyVolume: Math.min(100, Math.max(0, Number(form.notifyVolume) || 0)),
  };
  if (form.monitorIndex != null) s.monitorIndex = form.monitorIndex;
  return s;
}

async function applyLocal(): Promise<void> {
  saveError.value = "";
  try {
    const s = collectSettings();
    await cmd("local_settings_set", { settings: s });
    baseSettings.value = { ...s };
    await emitSettingsChanged(s);
    flashSaved();
  } catch (e) {
    saveError.value = t.value("desktop.settings.saveFailed", { msg: toBridgeError(e).message });
  }
}

function pickLanguage(l: Lang) {
  if (form.language === l) return;
  form.language = l;
  lang.value = l;
  void applyLocal();
}

async function onMonitorChange() {
  if (form.monitorIndex == null) return;
  try {
    await cmd("move_to_monitor", { index: form.monitorIndex });
    await applyLocal();
  } catch (e) {
    showToast(toBridgeError(e).message);
  }
}

async function refreshMonitors() {
  try {
    const list = await cmd<MonitorInfo[]>("list_monitors");
    monitors.value = Array.isArray(list) ? list : [];
    if (form.monitorIndex == null) {
      const savedIdx = (boot.value?.localSettings as any)?.monitorIndex;
      if (typeof savedIdx === "number" && monitors.value.some((m) => m.index === savedIdx)) form.monitorIndex = savedIdx;
      else {
        const p = monitors.value.find((m) => m.is_primary);
        form.monitorIndex = p ? p.index : monitors.value.length ? monitors.value[0].index : null;
      }
    }
  } catch {
    monitors.value = [];
  }
}

async function onAutostartChange() {
  const desired = autostart.value;
  try {
    await cmd("autostart_set", { on: desired });
  } catch (e) {
    autostart.value = !desired;
    showToast(toBridgeError(e).message);
  }
}

async function toggleFullscreen() {
  if (fsBusy.value) return;
  fsBusy.value = true;
  const next = !fullscreen.value;
  try {
    await cmd("set_fullscreen", { on: next });
    fullscreen.value = next;
  } catch (e) {
    showToast(toBridgeError(e).message);
  } finally {
    fsBusy.value = false;
  }
}

async function refreshInfo() {
  try {
    const info = await cmd<BootstrapInfo>("bootstrap");
    boot.value = info;
    const ls: any = info.localSettings || {};
    baseSettings.value = { ...ls };
    const active = typeof document !== "undefined" ? document.activeElement : null;
    const typing = !!active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA");
    if (!typing) {
      const nl = normalizeLang(ls.language);
      if (nl) {
        form.language = nl;
        if (nl !== lang.value) lang.value = nl;
      }
      form.hideStatusDot = !!ls.hideStatusDot;
      form.apiBase = String(ls.apiBaseUrl || "");
      consoleDraft.value = String(ls.consoleBaseUrl || "");
      // （2026-12-25 20:32）通知提示音：默认开、默认音量 80
      form.notifySound = ls.notifySound !== false;
      form.notifyVolume = Number.isFinite(Number(ls.notifyVolume)) ? Math.min(100, Math.max(0, Number(ls.notifyVolume))) : 80;
    }
    hasToken.value = !!info.hasToken;
    const st: any = info.state && typeof info.state === "object" ? info.state : {};
    device.value = st.device && typeof st.device === "object" ? (st.device as DeviceInfo) : null;
    configRevision.value = typeof st.appliedConfigRevision === "number" ? st.appliedConfigRevision : null;
    lastSyncAt.value = typeof st.lastSyncAt === "string" ? st.lastSyncAt : null;
    if (configRevision.value == null) {
      const raw = info.caches?.config?.content || "";
      const env = parseEnvelope("config", raw);
      if (env.ok && typeof env.envelope.revision === "number") configRevision.value = env.envelope.revision;
    }
  } catch {}
  try {
    autostart.value = await cmd<boolean>("autostart_get");
  } catch {}
  await refreshMonitors();
  void refreshPin();
}

async function loadLogs() {
  logsLoading.value = true;
  try {
    const list = await cmd<string[]>("read_logs", { limit: 300 });
    logs.value = Array.isArray(list) ? list : [];
  } catch {
    logs.value = [];
  } finally {
    logsLoading.value = false;
  }
}

async function openBoard() {
  try {
    await cmd("show_main");
  } catch (e) {
    showToast(toBridgeError(e).message);
  }
}

// （2026-12-25 22:30）自定义标题栏：拖动 / 最小化 / 最大化 / 关闭
const tbMaximized = ref(false);
function tbDragStart(e: MouseEvent) {
  if (e.button !== 0) return;
  void cmd("window_start_drag").catch(() => {});
}
async function tbMinimize() {
  try {
    await cmd("window_minimize");
  } catch {
    /* 窗口操作失败不影响设置页 */
  }
}
async function tbToggleMax() {
  try {
    tbMaximized.value = await cmd<boolean>("window_toggle_maximize");
  } catch {
    /* ignore */
  }
}
async function tbClose() {
  try {
    await cmd("window_close");
  } catch {
    /* ignore */
  }
}

async function reloadBoard() {
  try {
    await cmd("reload_main");
  } catch (e) {
    showToast(toBridgeError(e).message);
  }
}

// ───────────── 检查更新（2026-12-25 22:28）：手动查询 GitHub 上最新的看板 Release ─────────────
const updBusy = ref(false);
const updState = ref<"idle" | "checking" | "latest" | "new" | "error">("idle");
const updInfo = ref<any>(null);
const updMsg = ref("");
const buildCommit = typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "dev";
const buildDate = typeof __APP_COMMIT_DATE__ === "string" ? __APP_COMMIT_DATE__ : "";

function cmpVer(a: string, b: string): number {
  const pa = String(a || "").replace(/^v/, "").split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "").replace(/^v/, "").split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

async function checkUpdate(): Promise<void> {
  if (updBusy.value) return;
  updBusy.value = true;
  updState.value = "checking";
  updMsg.value = "";
  try {
    const r = await cmd<any>("check_update");
    updInfo.value = r;
    const cur = String(boot.value?.appVersion || "0.0.0");
    const latest = String(r?.version || "");
    updState.value = latest && cmpVer(latest, cur) > 0 ? "new" : "latest";
  } catch (e) {
    updState.value = "error";
    updMsg.value = toBridgeError(e).message;
  } finally {
    updBusy.value = false;
  }
}

async function openRelease(): Promise<void> {
  const url = String(updInfo.value?.htmlUrl || "");
  if (!url) return;
  try {
    await cmd("open_url", { url });
  } catch (e) {
    showToast(toBridgeError(e).message);
  }
}

// ───────────── 集控绑定 / 解绑（2026-12-19 21:32） ─────────────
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
function newInstallationId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {}
  return `inst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
function pairErrorText(e: { status: number; code: string; message?: string }): string {
  const code = e.code || "";
  if (e.status === 429 || code === "too_many_attempts") return t.value("desktop.pair.errRate");
  if (e.status === 409 || code === "installation_already_paired") return t.value("desktop.pair.errConflict");
  if (code === "protocol_unsupported" || e.status === 426) return t.value("desktop.pair.errProtocol");
  if (code === "class_missing") return t.value("desktop.pair.errClass");
  if (e.status === 401 || e.status === 403 || e.status === 404) return t.value("desktop.pair.errServerOld");
  if (e.message) return e.message;
  if (e.status === 0) return t.value("desktop.pair.errNet");
  return t.value("desktop.pair.errUnknown");
}
async function openPair(): Promise<void> {
  pairError.value = "";
  pairCode.value = "";
  pairOpen.value = true;
  await refreshInfo();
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
  pairing.value = true;
  try {
    // 安装标识沿用看板 state 里的（没有就生成并先写回 state），保证与看板窗口一致
    const st: any = boot.value?.state && typeof boot.value.state === "object" ? { ...(boot.value.state as any) } : {};
    let installation = typeof st.installationId === "string" ? st.installationId : "";
    if (!installation) {
      installation = newInstallationId();
      try {
        await cmd("save_state", { state: { ...st, installationId: installation } });
      } catch {}
    }
    const r = await cmd<any>("pair_device", { code, name, installation });
    if (!r || !r.deviceToken) throw { status: 0, error: "bad_response", message: "" };
    await cmd("save_device_token", { token: r.deviceToken });
    pairOpen.value = false;
    try {
      await cmd("reload_main");
    } catch {}
    await refreshInfo();
  } catch (e) {
    const be = toBridgeError(e);
    pairError.value = be.code === "bad_response" ? t.value("desktop.pair.errUnknown") : pairErrorText(be);
  } finally {
    pairing.value = false;
  }
}

async function doUnpair() {
  if (unpairing.value) return;
  unpairing.value = true;
  unpairError.value = "";
  try {
    await cmd("unpair");
    try {
      await cmd("reload_main");
    } catch {}
    await refreshInfo();
  } catch (e) {
    unpairError.value = t.value("desktop.settings.unpairFailed", { msg: toBridgeError(e).message });
  } finally {
    unpairing.value = false;
  }
}

function askUnpair() {
  unpairError.value = "";
  Modal.confirm({
    title: t.value("desktop.settings.unpair"),
    content: t.value("desktop.settings.unpairConfirm"),
    okText: t.value("desktop.settings.unpairConfirmOk"),
    cancelText: t.value("desktop.settings.cancel"),
    okType: "danger",
    centered: true,
    onOk: () => doUnpair(),
  });
}

// ───────────── 扫码通知：管理二级密码 + 控制台地址（2026-12-19 21:34） ─────────────
const pinSet = ref(false);
const pinErr = ref("");
const pinEditing = ref(false);
const pinCurrent = ref("");
const pinNew = ref("");
const pinMsg = ref("");
const pinSaving = ref(false);
const consoleDraft = ref("");

const notifyKey = computed(() => {
  const lb: any = baseSettings.value.localBoard;
  return lb && typeof lb.notifyKey === "string" ? lb.notifyKey : "";
});

async function refreshPin(): Promise<void> {
  const key = notifyKey.value;
  if (!key) {
    pinSet.value = false;
    return;
  }
  try {
    const r = await cmd<any>("board_notify_channel", {
      body: {
        key,
        name: device.value?.name || "莫宁岛看板",
        className: device.value?.className || "",
        classCode: device.value?.classCode || "",
        bound: hasToken.value,
        classId: hasToken.value ? String(device.value?.classId || "") : "",
      },
    });
    pinSet.value = !!(r && r.data && r.data.pinSet);
    pinErr.value = "";
  } catch (e) {
    pinErr.value = toBridgeError(e).message || "network";
  }
}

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

async function savePin(clear = false): Promise<void> {
  if (pinSaving.value) return;
  pinMsg.value = "";
  const key = notifyKey.value;
  if (!key) return;
  const newPin = clear ? "" : pinNew.value.trim();
  if (!clear && !/^[A-Za-z0-9]{4,12}$/.test(newPin)) {
    pinMsg.value = t.value("desktop.settings.pinRule");
    return;
  }
  pinSaving.value = true;
  try {
    const body: Record<string, unknown> = { key, newPin };
    if (pinSet.value) body.currentPin = pinCurrent.value.trim();
    const r = await cmd<any>("board_notify_pin", { body });
    pinSet.value = !!(r && r.data && r.data.pinSet);
    pinEditing.value = false;
    pinCurrent.value = "";
    pinNew.value = "";
    showToast(pinSet.value ? t.value("desktop.settings.pinSaved") : t.value("desktop.settings.pinCleared"));
  } catch (e) {
    pinMsg.value = toBridgeError(e).message || t.value("desktop.settings.pinSaveFail");
  } finally {
    pinSaving.value = false;
  }
}

async function saveConsoleUrl(): Promise<void> {
  const v = consoleDraft.value.trim().replace(/\/+$/, "");
  if (v && !/^https?:\/\//i.test(v)) {
    showToast(t.value("desktop.settings.consoleUrlInvalid"));
    return;
  }
  const next: LocalSettings = { ...baseSettings.value, consoleBaseUrl: v };
  try {
    await cmd("local_settings_set", { settings: next });
    baseSettings.value = { ...next };
    await emitSettingsChanged(next);
    flashSaved();
  } catch (e) {
    showToast(t.value("desktop.settings.saveFailed", { msg: toBridgeError(e).message }));
  }
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  const loc = lang.value === "en" ? "en-US" : lang.value === "zh-TW" ? "zh-TW" : "zh-CN";
  try {
    return new Intl.DateTimeFormat(loc, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

watch(section, (v) => {
  if (v === "about") void loadLogs();
  if (v === "console") void refreshInfo();
});

function onWindowFocus() {
  void refreshInfo();
}

onMounted(async () => {
  await refreshInfo();
  unSettings = await onSettingsChanged((s) => {
    // 看板窗口改了本地配置：只更新底稿，不覆盖本窗口表单里正在编辑的字段
    if (s && typeof s === "object") {
      baseSettings.value = { ...s };
      void refreshPin();
    }
  });
  ticker = window.setInterval(() => {
    nowTick.value = Date.now();
  }, 5000);
  window.addEventListener("focus", onWindowFocus);
});

onBeforeUnmount(() => {
  if (unSettings) unSettings();
  if (ticker !== undefined) clearInterval(ticker);
  if (flashTimer !== undefined) clearTimeout(flashTimer);
  if (toastTimer !== undefined) clearTimeout(toastTimer);
  window.removeEventListener("focus", onWindowFocus);
});
</script>

<template>
  <div class="st">
    <!-- （2026-12-25 22:30）自定义标题栏（系统标题栏已禁用）：左侧品牌 + 右侧窗口按钮 -->
    <header class="st-tb" @mousedown="tbDragStart" @dblclick="tbToggleMax">
      <div class="st-tb-brand">
        <img :src="logoUrl" class="st-tb-logo" alt="" draggable="false" />
        <span class="st-tb-name">莫宁岛看板</span>
        <span class="st-tb-sep">/</span>
        <span class="st-tb-sub">{{ t("desktop.settings.winSub") }}</span>
      </div>
      <div class="st-tb-ctl" @mousedown.stop @dblclick.stop>
        <button class="st-tb-btn" type="button" :title="t('desktop.settings.winMin')" :aria-label="t('desktop.settings.winMin')" @click="tbMinimize"><MinusOutlined /></button>
        <button class="st-tb-btn" type="button" :title="t('desktop.settings.winMax')" :aria-label="t('desktop.settings.winMax')" @click="tbToggleMax"><SwitcherOutlined v-if="tbMaximized" /><BorderOutlined v-else /></button>
        <button class="st-tb-btn st-tb-btn--close" type="button" :title="t('desktop.settings.winClose')" :aria-label="t('desktop.settings.winClose')" @click="tbClose"><CloseOutlined /></button>
      </div>
    </header>
    <aside class="st-side">
      <nav class="st-nav">
        <button
          v-for="n in navItems"
          :key="n.key"
          type="button"
          class="st-nav-item"
          :class="{ on: section === n.key }"
          @click="section = n.key"
        >
          <component :is="n.icon" />
          <span>{{ n.label }}</span>
        </button>
      </nav>
      <div class="st-side-foot">v{{ boot?.appVersion || "0.1.0" }} · MornheIsland Board</div>
    </aside>

    <main class="st-main">
      <header class="st-head">
        <div class="st-head-title">{{ currentNav.label }}</div>
        <div class="st-head-right">
          <transition name="stf">
            <span v-if="savedFlash" class="st-flash"><CheckOutlined /> {{ t("desktop.settings.saved") }}</span>
          </transition>
          <span v-if="toastError" class="st-toast">{{ toastError }}</span>
          <span v-if="saveError" class="st-toast">{{ saveError }}</span>
          <a-button size="small" @click="openBoard">{{ t("desktop.settings.openBoard") }}</a-button>
        </div>
      </header>

      <div class="st-body">
        <!-- 通用 -->
        <template v-if="section === 'general'">
          <div class="st-card">
            <div class="st-row">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.language") }}</div>
                <div class="st-h">{{ t("desktop.settings.languageHint") }}</div>
              </div>
              <a-segmented :value="form.language" :options="langOptions" @change="(v: any) => pickLanguage(v)" />
            </div>
            <div class="st-sep" />
            <div class="st-row">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.autostart") }}</div>
                <div class="st-h">{{ t("desktop.settings.autostartHint") }}</div>
              </div>
              <a-switch v-model:checked="autostart" @change="onAutostartChange" />
            </div>
            <div class="st-sep" />
            <div class="st-row">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.hideStatusDot") }}</div>
                <div class="st-h">{{ t("desktop.settings.hideStatusDotHint") }}</div>
              </div>
              <a-switch v-model:checked="form.hideStatusDot" @change="applyLocal" />
            </div>
            <!-- （2026-12-25 20:33）通知提示音：紧急 / 普通两段音效 -->
            <div class="st-sep" />
            <div class="st-row">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.notifySound") }}</div>
                <div class="st-h">{{ t("desktop.settings.notifySoundHint") }}</div>
              </div>
              <a-switch v-model:checked="form.notifySound" @change="applyLocal" />
            </div>
            <div v-if="form.notifySound" class="st-row st-row--vol">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.notifyVolume") }} · {{ form.notifyVolume }}%</div>
              </div>
              <a-slider v-model:value="form.notifyVolume" class="st-vol" :min="0" :max="100" :step="5" @after-change="applyLocal" />
            </div>
          </div>
          <div class="st-tip">{{ t("desktop.settings.editHint") }}</div>
        </template>

        <!-- 显示 -->
        <template v-else-if="section === 'display'">
          <div class="st-card">
            <div class="st-row">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.fullscreen") }}</div>
                <div class="st-h">{{ t("desktop.settings.fullscreenHint") }}</div>
              </div>
              <a-switch :checked="fullscreen" :loading="fsBusy" @change="toggleFullscreen" />
            </div>
            <div class="st-sep" />
            <div class="st-row">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.monitor") }}</div>
                <div class="st-h">{{ t("desktop.settings.monitorHint") }}</div>
              </div>
              <div class="st-mon">
                <a-select
                  v-model:value="form.monitorIndex"
                  class="st-mon-select"
                  :options="monitors.map((m, i) => ({ label: monitorOptions[i], value: m.index }))"
                  @change="onMonitorChange"
                />
                <a-button size="small" @click="refreshMonitors"><ReloadOutlined /></a-button>
              </div>
            </div>
          </div>
        </template>

        <!-- 集控与通知 -->
        <template v-else-if="section === 'console'">
          <div class="st-card">
            <div class="st-card-title">{{ t("desktop.settings.bindTitle") }}</div>
            <div class="st-row">
              <div class="st-row-txt">
                <div class="st-l">
                  <span class="st-dot" :class="hasToken ? 'on' : 'off'" />
                  {{ hasToken ? t("desktop.settings.bindBound") : t("desktop.settings.unbound") }}
                </div>
                <div class="st-h">
                  <template v-if="hasToken">
                    {{ device?.name || "—" }}<template v-if="device?.className"> · {{ device.className }}</template>
                    <template v-if="device?.classCode"> · {{ device.classCode }}</template>
                  </template>
                  <template v-else>{{ t("desktop.settings.bindHint") }}</template>
                </div>
              </div>
              <div class="st-actions">
                <a-button v-if="!hasToken" type="primary" @click="openPair">{{ t("desktop.settings.bindNow") }}</a-button>
                <a-button v-else danger :loading="unpairing" @click="askUnpair">{{ t("desktop.settings.unpair") }}</a-button>
              </div>
            </div>
            <div v-if="unpairError" class="st-warn">{{ unpairError }}</div>
            <div v-if="!hasToken && pairOpen" class="st-pair">
              <div class="st-h">{{ t("desktop.settings.pairSub") }}</div>
              <div class="st-pair-row">
                <a-input
                  :value="pairCode"
                  size="large"
                  class="st-pair-code"
                  :placeholder="t('desktop.settings.pairCodePh')"
                  :maxlength="9"
                  @input="onPairCodeInput"
                />
                <a-input
                  v-model:value="pairName"
                  size="large"
                  :placeholder="t('desktop.settings.pairNamePh')"
                  :maxlength="40"
                  @press-enter="submitPair"
                />
              </div>
              <div v-if="pairError" class="st-warn">{{ pairError }}</div>
              <div class="st-actions">
                <a-button @click="pairOpen = false">{{ t("desktop.settings.cancel") }}</a-button>
                <a-button type="primary" :loading="pairing" @click="submitPair">{{ t("desktop.settings.pairGo") }}</a-button>
              </div>
            </div>
          </div>

          <div class="st-card">
            <div class="st-card-title">{{ t("desktop.settings.notifyTitle") }}</div>
            <div class="st-h">{{ t("desktop.settings.notifyDesc") }}</div>
            <div class="st-row st-row--top">
              <div class="st-row-txt">
                <div class="st-l">
                  <span class="st-dot" :class="pinSet ? 'on' : 'off'" />
                  {{ t("desktop.settings.pinTitle") }}
                  <span class="st-pill">{{ pinSet ? t("desktop.settings.pinSetYes") : t("desktop.settings.pinSetNo") }}</span>
                </div>
                <div class="st-h">{{ t("desktop.settings.pinHint") }}</div>
                <div v-if="pinErr" class="st-warn">{{ pinErr }}</div>
                <div v-if="pinEditing" class="st-pin-form">
                  <a-input-password
                    v-if="pinSet"
                    v-model:value="pinCurrent"
                    :placeholder="t('desktop.settings.pinCurrentPh')"
                    :maxlength="12"
                    autocomplete="off"
                  />
                  <a-input-password
                    v-model:value="pinNew"
                    :placeholder="pinSet ? t('desktop.settings.pinNewPh') : t('desktop.settings.pinSetPh')"
                    :maxlength="12"
                    autocomplete="off"
                    @press-enter="savePin(false)"
                  />
                  <div v-if="pinMsg" class="st-warn">{{ pinMsg }}</div>
                  <div class="st-actions">
                    <a-button @click="cancelPinEdit">{{ t("desktop.settings.cancel") }}</a-button>
                    <a-button v-if="pinSet" danger :loading="pinSaving" @click="savePin(true)">{{ t("desktop.settings.pinClear") }}</a-button>
                    <a-button type="primary" :loading="pinSaving" @click="savePin(false)">{{ t("desktop.settings.save") }}</a-button>
                  </div>
                  <div class="st-h">{{ pinSet ? t("desktop.settings.pinEditHint") : t("desktop.settings.pinRule") }}</div>
                </div>
              </div>
              <div v-if="!pinEditing" class="st-actions">
                <a-button @click="openPinEdit">{{ pinSet ? t("desktop.settings.pinChange") : t("desktop.settings.pinSetBtn") }}</a-button>
              </div>
            </div>
            <div class="st-sep" />
            <div class="st-row">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.consoleUrl") }}</div>
                <div class="st-h">{{ t("desktop.settings.consoleUrlHint") }}</div>
              </div>
              <a-input
                v-model:value="consoleDraft"
                class="st-url-input"
                :placeholder="'http://localhost:6003'"
                @blur="saveConsoleUrl"
                @press-enter="saveConsoleUrl"
              />
            </div>
          </div>
        </template>

        <!-- 服务器 -->
        <template v-else-if="section === 'server'">
          <div class="st-card">
            <div class="st-row st-row--top">
              <div class="st-row-txt">
                <div class="st-l">{{ t("desktop.settings.apiBase") }}</div>
                <div class="st-h">{{ t("desktop.settings.apiBaseHint", { url: builtinApiBase }) }}</div>
              </div>
              <a-input v-model:value="form.apiBase" class="st-url-input" :placeholder="builtinApiBase" @press-enter="applyLocal" />
            </div>
            <div class="st-actions st-actions--end">
              <a-button type="primary" @click="applyLocal">{{ t("desktop.settings.saveAndApply") }}</a-button>
            </div>
          </div>
          <div class="st-tip">{{ t("desktop.settings.serverHint") }}</div>
        </template>

        <!-- 关于 -->
        <template v-else-if="section === 'about'">
          <div class="st-card">
            <div class="st-about-head">
              <img :src="logoUrl" class="st-about-logo" alt="" draggable="false" />
              <div>
                <div class="st-about-name">{{ t("desktop.settings.appName") }}</div>
              </div>
              <div class="st-about-ver">v{{ boot?.appVersion || "—" }}</div>
            </div>
            <div class="st-sep" />
            <div class="st-kv">
              <div class="st-k">{{ t("desktop.settings.version") }}</div>
              <div class="st-v">{{ boot?.appVersion || "—" }} · {{ boot?.platform || "—" }}</div>
            </div>
            <div class="st-kv">
              <div class="st-k">{{ t("desktop.settings.syncState") }}</div>
              <div class="st-v">
                <span class="st-dot" :class="syncOk ? 'on' : 'off'" /> {{ syncLabel }}
                <template v-if="hasToken"> · {{ t("desktop.settings.lastSync") }} {{ formatTime(lastSyncAt) }}</template>
              </div>
            </div>
            <div class="st-kv">
              <div class="st-k">{{ t("desktop.settings.configRevision") }}</div>
              <div class="st-v">{{ configRevision == null ? "—" : configRevision }}</div>
            </div>
            <div class="st-kv" v-if="hasToken">
              <div class="st-k">{{ t("desktop.settings.deviceName") }}</div>
              <div class="st-v">{{ device?.name || "—" }}</div>
            </div>
            <div class="st-kv" v-if="hasToken">
              <div class="st-k">{{ t("desktop.settings.className") }}</div>
              <div class="st-v">{{ device?.className || "—" }}<template v-if="device?.classCode"> · {{ device.classCode }}</template></div>
            </div>
            <div class="st-kv">
              <div class="st-k">{{ t("desktop.settings.boardDeviceId") }}</div>
              <div class="st-v st-mono">{{ device?.boardDeviceId || "—" }}</div>
            </div>
            <div class="st-kv">
              <div class="st-k">{{ t("desktop.settings.dataDir") }}</div>
              <div class="st-v st-mono">{{ boot?.dataDir || "—" }}</div>
            </div>
            <!-- （2026-12-25 22:35）关于页补全：构建信息 / 运行环境 / 许可 -->
            <div class="st-kv">
              <div class="st-k">{{ t("desktop.settings.buildInfo") }}</div>
              <div class="st-v st-mono">{{ buildCommit }}<template v-if="buildDate"> · {{ buildDate }}</template></div>
            </div>
            <div class="st-kv">
              <div class="st-k">{{ t("desktop.settings.runtimeEnv") }}</div>
              <div class="st-v st-v--text">{{ t("desktop.settings.runtimeEnvVal") }}</div>
            </div>
            <div class="st-kv">
              <div class="st-k">{{ t("desktop.settings.license") }}</div>
              <div class="st-v st-v--text">{{ t("desktop.settings.licenseVal") }}</div>
            </div>
            <div class="st-actions">
              <a-button @click="openBoard">{{ t("desktop.settings.openBoard") }}</a-button>
              <a-button @click="reloadBoard"><ReloadOutlined /> {{ t("desktop.settings.reloadBoard") }}</a-button>
              <a-button @click="loadLogs" :loading="logsLoading"><ReloadOutlined /> {{ t("desktop.settings.refresh") }}</a-button>
              <a-button @click="checkUpdate" :loading="updBusy"><CloudDownloadOutlined /> {{ t("desktop.settings.checkUpdate") }}</a-button>
            </div>
            <div v-if="updState !== 'idle'" class="st-upd" :class="`st-upd--${updState}`">
              <template v-if="updState === 'checking'">{{ t("desktop.settings.checkingUpdate") }}…</template>
              <template v-else-if="updState === 'latest'">✓ {{ t("desktop.settings.upToDate", { v: boot?.appVersion || "" }) }}</template>
              <template v-else-if="updState === 'new'">
                <div class="st-upd-title">{{ t("desktop.settings.updateAvailable", { v: "v" + (updInfo?.version || "") }) }}</div>
                <div v-if="updInfo?.publishedAt" class="st-upd-sub">{{ String(updInfo.publishedAt).slice(0, 10) }}</div>
                <div class="st-upd-notes">{{ updInfo?.notes || "" }}</div>
                <a-button size="small" type="primary" @click="openRelease">{{ t("desktop.settings.openReleasePage") }}</a-button>
              </template>
              <template v-else>{{ t("desktop.settings.updateFailed", { msg: updMsg }) }}</template>
            </div>
          </div>
          <div class="st-tip">{{ t("desktop.settings.disclaimer") }}</div>
          <div class="st-card">
            <div class="st-card-title">{{ t("desktop.settings.logs") }}</div>
            <div v-if="logsLoading" class="st-h">…</div>
            <div v-else-if="!logs.length" class="st-h">{{ t("desktop.settings.logsEmpty") }}</div>
            <pre v-else class="st-logs">{{ logs.join("\n") }}</pre>
          </div>
        </template>
      </div>
    </main>
  </div>
</template>

<style>
/* （2026-12-19 21:30）设置窗口样式：浅色 + 左侧导航（antdv 控件 + 手写布局） */
:root {
  --st-bg: #f6f3ec;
  --st-side: #f0ece1;
  --st-card: #fffdf8;
  --st-line: rgba(27, 26, 23, 0.09);
  --st-text: #1b1a17;
  --st-text-2: #6f6a5f;
  --st-text-3: #a49c8c;
  --st-accent: #e8590c;
}
html,
body,
#app {
  height: 100%;
  margin: 0;
}
body {
  background: var(--st-bg);
  color: var(--st-text);
  font-family: "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 14px;
  -webkit-font-smoothing: antialiased;
}
.st {
  display: grid;
  grid-template-columns: 190px 1fr;
  grid-template-rows: 32px 1fr;
  height: 100vh;
  overflow: hidden;
  background: var(--st-bg);
}
/* （2026-12-25 22:30）自定义标题栏 */
.st-tb {
  grid-column: 1 / -1;
  grid-row: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 0 12px;
  color: var(--st-text-2);
  user-select: none;
  -webkit-user-select: none;
}
.st-tb-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  pointer-events: none;
  min-width: 0;
}
.st-tb-logo {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  display: block;
}
.st-tb-name {
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.st-tb-sep {
  font-size: 11px;
  color: var(--st-text-3);
}
.st-tb-sub {
  font-size: 12px;
  color: var(--st-text-2);
  white-space: nowrap;
}
.st-tb-ctl {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.st-tb-btn {
  width: 36px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--st-text-2);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.st-tb-btn:hover {
  background: rgba(120, 110, 95, 0.14);
  color: var(--st-text);
}
.st-tb-btn--close:hover {
  background: #e5484d;
  color: #fff;
}
.st-tb-btn:focus-visible {
  outline: 2px solid #f07b2c;
  outline-offset: 1px;
}
.st-side {
  grid-row: 2;
  width: 190px;
  flex: none;
  display: flex;
  flex-direction: column;
  padding: 12px 12px 12px;
  background: var(--st-side);
  border-right: 1px solid var(--st-line);
}
.st-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 6px 16px;
}
.st-logo {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: block;
}
.st-brand-name {
  font-weight: 700;
  font-size: 15px;
  line-height: 1.25;
  white-space: nowrap;
}
.st-brand-sub {
  font-size: 9.5px;
  letter-spacing: 0.08em;
  color: var(--st-text-3);
  margin-top: 2px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}
.st-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 4px;
}
.st-nav-item {
  display: flex;
  align-items: center;
  gap: 9px;
  border: 0;
  background: transparent;
  color: var(--st-text);
  font-family: inherit;
  font-size: 13.5px;
  text-align: left;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.12s;
}
.st-nav-item .anticon {
  font-size: 15px;
  opacity: 0.75;
}
.st-nav-item:hover {
  background: rgba(27, 26, 23, 0.055);
}
.st-nav-item.on {
  background: var(--st-card);
  color: var(--st-accent);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(27, 26, 23, 0.06);
}
.st-nav-item.on .anticon {
  opacity: 1;
}
.st-side-foot {
  margin-top: auto;
  padding: 8px 8px 2px;
  font-size: 11px;
  color: var(--st-text-3);
  line-height: 1.5;
}
.st-main {
  grid-row: 2;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.st-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 26px 10px;
}
.st-head-title {
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.01em;
}
.st-head-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}
.st-flash {
  color: #2ba36b;
  font-size: 12.5px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.st-toast {
  color: #c25e00;
  font-size: 12px;
  max-width: 260px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.st-body {
  flex: 1;
  overflow-y: auto;
  padding: 6px 26px 30px;
}
.st-card {
  background: var(--st-card);
  border: 1px solid var(--st-line);
  border-radius: 14px;
  padding: 4px 18px 16px;
  margin-bottom: 14px;
  box-shadow: 0 1px 2px rgba(27, 26, 23, 0.03);
}
.st-card-title {
  font-size: 14px;
  font-weight: 700;
  padding: 14px 0 4px;
}
.st-row {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 13px 0;
}
.st-row--top {
  align-items: flex-start;
}
.st-row-txt {
  flex: 1;
  min-width: 0;
}
.st-l {
  font-size: 13.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 7px;
}
.st-h {
  font-size: 12px;
  color: var(--st-text-2);
  line-height: 1.55;
  margin-top: 3px;
}
.st-sep {
  height: 1px;
  background: var(--st-line);
}
.st-tip {
  font-size: 12px;
  color: var(--st-text-2);
  line-height: 1.6;
  padding: 2px 4px 0;
}
/* （2026-12-25 22:36）关于页：检查更新结果 */
.st-upd {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--st-line);
  background: #fbf8f0;
  font-size: 13px;
  line-height: 1.55;
  color: var(--st-text);
}
.st-upd--latest {
  color: #2f6b46;
  background: #f0f7f1;
  border-color: rgba(47, 107, 70, 0.25);
}
.st-upd--error {
  color: #a33a2a;
  background: #fdf1ee;
  border-color: rgba(163, 58, 42, 0.25);
}
.st-upd-title {
  font-weight: 600;
  margin-bottom: 2px;
}
.st-upd-sub {
  color: var(--st-text-2);
  font-size: 12px;
  margin-bottom: 6px;
}
.st-upd-notes {
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 160px;
  overflow-y: auto;
  color: var(--st-text-2);
  background: #fffdf8;
  border: 1px solid var(--st-line);
  border-radius: 8px;
  padding: 6px 8px;
  margin-bottom: 8px;
  font-size: 12px;
}
.st-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.st-actions--end {
  justify-content: flex-end;
  padding-top: 4px;
}
.st-warn {
  font-size: 12px;
  color: #b34a00;
  background: #fff4e6;
  border: 1px solid #ffd9b3;
  border-radius: 8px;
  padding: 5px 9px;
  margin-top: 7px;
  line-height: 1.5;
}
.st-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
  background: #2ba36b;
  box-shadow: 0 0 0 2px rgba(43, 163, 107, 0.18);
}
.st-dot.off {
  background: #b3a98f;
  box-shadow: 0 0 0 2px rgba(150, 140, 120, 0.16);
}
.st-pill {
  font-size: 11px;
  font-weight: 500;
  color: var(--st-text-2);
  background: rgba(27, 26, 23, 0.06);
  border-radius: 999px;
  padding: 1px 8px;
  margin-left: 2px;
}
.st-mon {
  display: flex;
  align-items: center;
  gap: 6px;
}
.st-mon-select {
  min-width: 300px;
}
.st-url-input,
.st-pair-row input {
  width: 320px;
}
.st-pair {
  margin-top: 10px;
  padding: 12px;
  border-radius: 10px;
  background: #faf7ef;
  border: 1px solid var(--st-line);
}
.st-pair-row {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.st-pair-code {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  letter-spacing: 0.08em;
}
.st-pin-form {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 340px;
}
.st-about-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 0 6px;
}
.st-about-logo {
  width: 54px;
  height: 54px;
  border-radius: 13px;
  display: block;
}
.st-about-name {
  font-size: 16px;
  font-weight: 700;
}
.st-about-sub {
  font-size: 12px;
  color: var(--st-text-2);
  margin-top: 3px;
}
.st-about-ver {
  margin-left: auto;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  color: var(--st-text-2);
  background: rgba(27, 26, 23, 0.06);
  border-radius: 999px;
  padding: 3px 10px;
}
.st-kv {
  display: flex;
  gap: 16px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--st-line);
  font-size: 12.5px;
}
.st-kv:last-of-type {
  border-bottom: 0;
}
.st-k {
  flex: none;
  width: 110px;
  color: var(--st-text-2);
}
.st-v {
  min-width: 0;
  word-break: break-all;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
/* （2026-12-25 22:48）长句按空格换行，避免把英文单词/域名从中间掰开 */
.st-v--text {
  word-break: break-word;
  overflow-wrap: anywhere;
}
.st-mono {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11.5px;
}
.st-logs {
  max-height: 220px;
  overflow-y: auto;
  margin: 6px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: #1d1e22;
  color: #e7e1d4;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
.stf-enter-active,
.stf-leave-active {
  transition: opacity 0.2s;
}
.stf-enter-from,
.stf-leave-to {
  opacity: 0;
}
/* （2026-12-25 22:00）音量滑杆：flex 行里必须给 a-slider 明确宽度，否则轨道被压成 0、只剩一个手柄圆点 */
.st-row--vol {
  gap: 14px;
  padding: 4px 0 16px;
}
.st-row--vol .st-row-txt {
  flex: 0 1 auto;
  min-width: 150px;
}
.st-vol.ant-slider {
  flex: 1 1 auto;
  width: auto;
  min-width: 180px;
  max-width: 320px;
  margin: 6px 6px 0 0;
}
</style>
