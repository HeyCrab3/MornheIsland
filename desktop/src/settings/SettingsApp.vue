<!-- （2026-12-19 06:00）独立设置窗口：显示/设备/关于 三个分页；本地设置即改即存并通知看板窗口。 -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
// （2026-12-19 07:52）设置窗口头部使用「莫宁岛看板」官方 Logo
import logoUrl from "../assets/logo.png";
import { parseEnvelope } from "@mornheisland/board-core";
import {
  cmd,
  emitSettingsChanged,
  toBridgeError,
  type BootstrapInfo,
  type DeviceInfo,
  type LocalSettings,
} from "../bridge";
import { createT, detectLang, LANGS, normalizeLang, type Lang } from "../i18n";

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

const lang = ref<Lang>(detectLang());
const t = computed(() => createT(lang.value));
const boot = ref<BootstrapInfo | null>(null);
const form = reactive<{ language: Lang; hideStatusDot: boolean; apiBase: string; monitorIndex: number | null }>({
  language: lang.value,
  hideStatusDot: false,
  apiBase: "",
  monitorIndex: null,
});
const tab = ref<"display" | "device" | "about">("display");
const savedFlash = ref(false);
const saveError = ref("");
let flashTimer: number | undefined;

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
const confirmUnpair = ref(false);
const unpairing = ref(false);
const unpairError = ref("");
const toastError = ref("");
let toastTimer: number | undefined;

const nowTick = ref(Date.now());
let ticker: number | undefined;

const builtinApiBase = "https://mornheisland.heycrab.xyz/api";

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
    language: form.language,
    hideStatusDot: form.hideStatusDot,
    apiBaseUrl: form.apiBase.trim(),
  };
  if (form.monitorIndex != null) s.monitorIndex = form.monitorIndex;
  return s;
}

async function applyLocal(): Promise<void> {
  saveError.value = "";
  try {
    const s = collectSettings();
    await cmd("local_settings_set", { settings: s });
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

async function reloadBoard() {
  try {
    await cmd("reload_main");
  } catch (e) {
    showToast(toBridgeError(e).message);
  }
}

function askUnpair() {
  unpairError.value = "";
  confirmUnpair.value = true;
}

async function doUnpair() {
  if (unpairing.value) return;
  unpairing.value = true;
  unpairError.value = "";
  try {
    await cmd("unpair");
    confirmUnpair.value = false;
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

watch(tab, (v) => {
  if (v === "device") void refreshInfo();
  if (v === "about") void loadLogs();
});

function onWindowFocus() {
  void refreshInfo();
}

onMounted(async () => {
  await refreshInfo();
  ticker = window.setInterval(() => {
    nowTick.value = Date.now();
  }, 5000);
  window.addEventListener("focus", onWindowFocus);
});

onBeforeUnmount(() => {
  if (ticker !== undefined) clearInterval(ticker);
  if (flashTimer !== undefined) clearTimeout(flashTimer);
  if (toastTimer !== undefined) clearTimeout(toastTimer);
  window.removeEventListener("focus", onWindowFocus);
});
</script>

<template>
  <div class="st-root">
    <div class="st-glow st-glow-a"></div>
    <div class="st-glow st-glow-b"></div>

    <div class="st-wrap">
      <header class="st-head">
        <div class="st-brand">
          <img class="st-logo" :src="logoUrl" alt="MornheIsland" draggable="false" />
          <div>
            <div class="st-title">{{ t("desktop.settings.title") }}</div>
            <div class="st-sub">MornheIsland Board</div>
          </div>
        </div>
        <div class="st-ver" v-if="boot">v{{ boot.appVersion }}</div>
      </header>

      <nav class="st-tabs">
        <button type="button" class="st-tab" :class="{ active: tab === 'display' }" @click="tab = 'display'">
          <span class="ti">◐</span>{{ t("desktop.settings.display") }}
        </button>
        <button type="button" class="st-tab" :class="{ active: tab === 'device' }" @click="tab = 'device'">
          <span class="ti">▣</span>{{ t("desktop.settings.device") }}
        </button>
        <button type="button" class="st-tab" :class="{ active: tab === 'about' }" @click="tab = 'about'">
          <span class="ti">ⓘ</span>{{ t("desktop.settings.about") }}
        </button>
      </nav>

      <main class="st-body">
        <!-- 显示 -->
        <section v-if="tab === 'display'" class="st-pane">
          <div class="card">
            <div class="row">
              <div class="row-main">
                <div class="row-title">{{ t("desktop.settings.fullscreen") }}</div>
                <div class="row-hint">{{ t("desktop.settings.fullscreenHint") }}</div>
              </div>
              <div class="row-ctrl">
                <label class="switch">
                  <input type="checkbox" :checked="fullscreen" :disabled="fsBusy" @change="toggleFullscreen" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <div class="row">
              <div class="row-main">
                <div class="row-title">{{ t("desktop.settings.monitor") }}</div>
                <div class="row-hint">{{ t("desktop.settings.monitorHint") }}</div>
              </div>
              <div class="row-ctrl monitor-ctrl">
                <select class="st-select" v-model.number="form.monitorIndex" @change="onMonitorChange">
                  <option v-for="m in monitors" :key="m.index" :value="m.index">{{ monitorOptions[m.index] || m.name }}</option>
                  <option v-if="!monitors.length" :value="null">—</option>
                </select>
                <button type="button" class="btn btn-ghost btn-sm" @click="refreshMonitors">{{ t("desktop.settings.monitorRefresh") }}</button>
              </div>
            </div>

            <div class="row">
              <div class="row-main">
                <div class="row-title">{{ t("desktop.settings.autostart") }}</div>
                <div class="row-hint">{{ t("desktop.settings.autostartHint") }}</div>
              </div>
              <div class="row-ctrl">
                <label class="switch">
                  <input type="checkbox" v-model="autostart" @change="onAutostartChange" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <div class="row">
              <div class="row-main">
                <div class="row-title">{{ t("desktop.settings.hideStatusDot") }}</div>
                <div class="row-hint">{{ t("desktop.settings.hideStatusDotHint") }}</div>
              </div>
              <div class="row-ctrl">
                <label class="switch">
                  <input type="checkbox" v-model="form.hideStatusDot" @change="applyLocal" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <div class="row">
              <div class="row-main">
                <div class="row-title">{{ t("desktop.settings.language") }}</div>
              </div>
              <div class="row-ctrl">
                <div class="seg">
                  <button
                    v-for="l in LANGS"
                    :key="l.value"
                    type="button"
                    class="seg-btn"
                    :class="{ active: form.language === l.value }"
                    @click="pickLanguage(l.value)"
                  >
                    {{ l.label }}
                  </button>
                </div>
              </div>
            </div>

            <div class="row row-col">
              <div class="row-main">
                <div class="row-title">{{ t("desktop.settings.apiBase") }}</div>
                <div class="row-hint">{{ t("desktop.settings.apiBaseHint", { url: builtinApiBase }) }}</div>
              </div>
              <div class="row-wide">
                <input
                  class="st-input"
                  type="url"
                  v-model="form.apiBase"
                  :placeholder="builtinApiBase"
                  spellcheck="false"
                  autocomplete="off"
                  @change="applyLocal"
                />
              </div>
            </div>
          </div>

          <div class="save-line">
            <span v-if="savedFlash" class="saved-ok">✓ {{ t("desktop.settings.saved") }}</span>
            <span v-if="saveError" class="saved-err">{{ saveError }}</span>
            <button type="button" class="btn btn-primary" @click="applyLocal">{{ t("desktop.settings.saveAndApply") }}</button>
          </div>
          <p class="edit-hint">{{ t("desktop.settings.editHint") }}</p>
        </section>

        <!-- 设备 -->
        <section v-else-if="tab === 'device'" class="st-pane">
          <div v-if="!hasToken" class="empty-card">
            <div class="empty-icon">○</div>
            <p class="empty-text">{{ t("desktop.settings.unbound") }}</p>
            <button type="button" class="btn btn-primary" @click="openBoard">{{ t("desktop.settings.openBoard") }}</button>
          </div>
          <template v-else>
            <div class="card">
              <div class="card-title">{{ t("desktop.settings.deviceInfo") }}</div>
              <dl class="info-grid">
                <div class="info-item">
                  <dt>{{ t("desktop.settings.deviceName") }}</dt>
                  <dd>{{ device?.name || "—" }}</dd>
                </div>
                <div class="info-item">
                  <dt>{{ t("desktop.settings.className") }}</dt>
                  <dd>
                    {{ device?.className || "—" }}
                    <span v-if="device?.orgName" class="muted">· {{ device.orgName }}</span>
                  </dd>
                </div>
                <div class="info-item">
                  <dt>{{ t("desktop.settings.boardDeviceId") }}</dt>
                  <dd class="mono">{{ device?.boardDeviceId || "—" }}</dd>
                </div>
                <div class="info-item">
                  <dt>{{ t("desktop.settings.configRevision") }}</dt>
                  <dd class="mono">{{ configRevision ?? "—" }}</dd>
                </div>
                <div class="info-item">
                  <dt>{{ t("desktop.settings.syncState") }}</dt>
                  <dd>
                    <span class="state-pill" :class="{ ok: syncOk }">{{ syncLabel }}</span>
                  </dd>
                </div>
                <div class="info-item">
                  <dt>{{ t("desktop.settings.lastSync") }}</dt>
                  <dd class="mono">{{ formatTime(lastSyncAt) }}</dd>
                </div>
              </dl>
            </div>

            <div class="device-actions">
              <button type="button" class="btn btn-ghost" @click="openBoard">{{ t("desktop.settings.openBoard") }}</button>
              <button type="button" class="btn btn-ghost" @click="reloadBoard">{{ t("desktop.settings.reloadBoard") }}</button>
              <button type="button" class="btn btn-danger" @click="askUnpair">{{ t("desktop.settings.unpair") }}</button>
            </div>
          </template>
        </section>

        <!-- 关于 -->
        <section v-else class="st-pane">
          <div class="card">
            <div class="card-title">{{ t("desktop.settings.about") }}</div>
            <dl class="info-grid">
              <div class="info-item">
                <dt>{{ t("desktop.settings.version") }}</dt>
                <dd class="mono">{{ boot?.appVersion || "—" }}</dd>
              </div>
              <div class="info-item">
                <dt>{{ t("desktop.settings.server") }}</dt>
                <dd class="mono">{{ boot?.apiBase || "—" }}</dd>
              </div>
              <div class="info-item">
                <dt>{{ t("desktop.settings.protocol") }}</dt>
                <dd>{{ t("desktop.settings.protocolValue") }}</dd>
              </div>
              <div class="info-item">
                <dt>{{ t("desktop.settings.dataDir") }}</dt>
                <dd class="mono small">{{ boot?.dataDir || "—" }}</dd>
              </div>
            </dl>
            <p class="about-line">{{ t("desktop.settings.aboutText") }}</p>
          </div>

          <div class="card">
            <div class="card-head">
              <div class="card-title">{{ t("desktop.settings.logs") }}</div>
              <button type="button" class="btn btn-ghost btn-sm" :disabled="logsLoading" @click="loadLogs">
                {{ logsLoading ? "…" : t("desktop.settings.refresh") }}
              </button>
            </div>
            <div v-if="!logs.length" class="logs-empty">{{ t("desktop.settings.logsEmpty") }}</div>
            <pre v-else class="logs-box">{{ logs.join("\n") }}</pre>
          </div>
        </section>
      </main>
    </div>

    <!-- 解绑确认 -->
    <div v-if="confirmUnpair" class="modal-mask" @click.self="confirmUnpair = false">
      <div class="modal-card" role="dialog" aria-modal="true">
        <h3>{{ t("desktop.settings.unpair") }}</h3>
        <p>{{ t("desktop.settings.unpairConfirm") }}</p>
        <p v-if="unpairError" class="modal-err">{{ unpairError }}</p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" :disabled="unpairing" @click="confirmUnpair = false">
            {{ t("desktop.common.cancel") }}
          </button>
          <button type="button" class="btn btn-danger" :disabled="unpairing" @click="doUnpair">
            {{ t("desktop.settings.unpairConfirmOk") }}
          </button>
        </div>
      </div>
    </div>

    <!-- 轻提示 -->
    <div v-if="toastError" class="st-toast">{{ toastError }}</div>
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
  background: #0a1018;
  color: #eef4fb;
  user-select: none;
}
button,
input,
select {
  font-family: inherit;
}

.st-root {
  position: relative;
  height: 100vh;
  overflow: auto;
  background: #0a1018;
  color: #eef4fb;
}
.st-glow {
  position: fixed;
  pointer-events: none;
  border-radius: 50%;
  filter: blur(90px);
  opacity: 0.45;
}
.st-glow-a {
  width: 520px;
  height: 520px;
  left: -140px;
  top: -180px;
  background: #1f5fbf;
}
.st-glow-b {
  width: 460px;
  height: 460px;
  right: -120px;
  bottom: -160px;
  background: #0f766e;
}
.st-wrap {
  position: relative;
  width: min(760px, calc(100% - 48px));
  margin: 0 auto;
  padding: 28px 0 36px;
}
.st-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}
.st-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}
.st-logo {
  width: 40px;
  height: 40px;
  display: block;
  border-radius: 12px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.4);
}
.st-title {
  font-size: 19px;
  font-weight: 650;
  letter-spacing: 0.01em;
  line-height: 1.25;
}
.st-sub {
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(238, 244, 251, 0.42);
  margin-top: 2px;
}
.st-ver {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: rgba(238, 244, 251, 0.6);
  font-variant-numeric: tabular-nums;
}

.st-tabs {
  display: flex;
  gap: 6px;
  padding: 5px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  margin-bottom: 18px;
}
.st-tab {
  flex: 1;
  height: 38px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: rgba(238, 244, 251, 0.62);
  font-size: 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  transition: all 0.15s;
}
.st-tab .ti {
  font-size: 13px;
  opacity: 0.8;
}
.st-tab:hover {
  color: #eef4fb;
  background: rgba(255, 255, 255, 0.05);
}
.st-tab.active {
  background: rgba(74, 155, 255, 0.2);
  color: #fff;
  box-shadow: inset 0 0 0 1px rgba(74, 155, 255, 0.38);
}

.card {
  background: rgba(17, 26, 39, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 16px;
  padding: 8px 22px;
  margin-bottom: 14px;
  backdrop-filter: blur(14px);
}
.card-title {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: rgba(238, 244, 251, 0.6);
  margin: 14px 0 4px;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-right: -6px;
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 15px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.row:last-child {
  border-bottom: 0;
}
.row-col {
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
}
.row-main {
  min-width: 0;
}
.row-title {
  font-size: 14px;
  font-weight: 550;
  color: #eef4fb;
  line-height: 1.4;
}
.row-hint {
  font-size: 12px;
  line-height: 1.55;
  color: rgba(238, 244, 251, 0.46);
  margin-top: 3px;
}
.row-ctrl {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.monitor-ctrl {
  max-width: 380px;
}
.row-wide {
  width: 100%;
}

.st-select,
.st-input {
  height: 38px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #eef4fb;
  font-size: 13px;
  padding: 0 12px;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.st-select {
  max-width: 300px;
  cursor: pointer;
}
.st-select option {
  background: #131c2a;
  color: #eef4fb;
}
.st-input {
  width: 100%;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
}
.st-input:focus,
.st-select:focus {
  border-color: #5aa8ff;
  box-shadow: 0 0 0 3px rgba(90, 168, 255, 0.16);
}
.st-input::placeholder {
  color: rgba(238, 244, 251, 0.28);
}

.seg {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.seg-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: rgba(238, 244, 251, 0.62);
  font-size: 12.5px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s;
}
.seg-btn:hover {
  color: #fff;
}
.seg-btn.active {
  background: rgba(74, 155, 255, 0.28);
  color: #fff;
}

/* 开关 */
.switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 26px;
  flex-shrink: 0;
  cursor: pointer;
}
.switch input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.slider {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  transition: background 0.18s;
}
.slider::after {
  content: "";
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
  transition: transform 0.18s;
}
.switch input:checked + .slider {
  background: #3b8ef3;
}
.switch input:checked + .slider::after {
  transform: translateX(18px);
}
.switch input:disabled + .slider {
  opacity: 0.55;
}

.btn {
  height: 38px;
  padding: 0 16px;
  border-radius: 10px;
  border: 1px solid transparent;
  font-size: 13.5px;
  font-weight: 550;
  cursor: pointer;
  transition: filter 0.15s, background 0.15s, border-color 0.15s;
}
.btn:disabled {
  opacity: 0.55;
  cursor: default;
}
.btn-sm {
  height: 30px;
  padding: 0 10px;
  font-size: 12px;
}
.btn-primary {
  background: linear-gradient(180deg, #4a9bff, #2b7ef0);
  color: #fff;
}
.btn-primary:hover:not(:disabled) {
  filter: brightness(1.08);
}
.btn-ghost {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.16);
  color: #eef4fb;
}
.btn-ghost:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.13);
}
.btn-danger {
  background: rgba(224, 72, 62, 0.16);
  border-color: rgba(224, 72, 62, 0.55);
  color: #ffb3ae;
}
.btn-danger:hover:not(:disabled) {
  background: rgba(224, 72, 62, 0.3);
  color: #fff;
}

.save-line {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  min-height: 38px;
  margin-top: 4px;
}
.saved-ok {
  color: #7fe0a8;
  font-size: 13px;
}
.saved-err {
  color: #ffb3ae;
  font-size: 13px;
}
.edit-hint {
  font-size: 12px;
  line-height: 1.65;
  color: rgba(238, 244, 251, 0.42);
  margin: 10px 2px 0;
}

.device-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 4px;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 28px;
  margin: 4px 0 12px;
}
.info-item {
  padding: 12px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.055);
  min-width: 0;
}
.info-item dt {
  font-size: 12px;
  color: rgba(238, 244, 251, 0.46);
  margin-bottom: 4px;
}
.info-item dd {
  margin: 0;
  font-size: 14px;
  color: #eef4fb;
  word-break: break-word;
  line-height: 1.45;
}
.info-item dd.mono {
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-size: 12.5px;
}
.info-item dd.small {
  font-size: 11.5px;
  color: rgba(238, 244, 251, 0.75);
}
.muted {
  color: rgba(238, 244, 251, 0.45);
}
.state-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.35);
  color: #fbd38d;
}
.state-pill.ok {
  background: rgba(52, 211, 153, 0.12);
  border-color: rgba(52, 211, 153, 0.38);
  color: #9af0c8;
}
.about-line {
  font-size: 12px;
  color: rgba(238, 244, 251, 0.42);
  margin: 4px 0 14px;
  line-height: 1.6;
}

.logs-box {
  margin: 6px 0 14px;
  max-height: 260px;
  overflow: auto;
  background: rgba(0, 0, 0, 0.32);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 10px;
  padding: 12px 14px;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.6;
  color: rgba(230, 238, 248, 0.82);
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}
.logs-empty {
  font-size: 12.5px;
  color: rgba(238, 244, 251, 0.4);
  padding: 8px 0 16px;
}

.empty-card {
  text-align: center;
  padding: 56px 20px;
  background: rgba(17, 26, 39, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 16px;
}
.empty-icon {
  width: 54px;
  height: 54px;
  margin: 0 auto 14px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 28px;
  color: rgba(238, 244, 251, 0.4);
  border: 1px dashed rgba(255, 255, 255, 0.22);
}
.empty-text {
  color: rgba(238, 244, 251, 0.62);
  font-size: 14px;
  margin: 0 0 20px;
}

.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(4, 8, 14, 0.62);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  z-index: 30;
}
.modal-card {
  width: min(420px, 100%);
  background: #131c2a;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  padding: 24px 24px 20px;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55);
}
.modal-card h3 {
  margin: 0 0 10px;
  font-size: 17px;
  font-weight: 620;
}
.modal-card p {
  margin: 0 0 14px;
  font-size: 13.5px;
  line-height: 1.65;
  color: rgba(238, 244, 251, 0.72);
}
.modal-err {
  color: #ffb3ae !important;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.st-toast {
  position: fixed;
  left: 50%;
  bottom: 22px;
  transform: translateX(-50%);
  background: rgba(20, 28, 42, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #eef4fb;
  font-size: 13px;
  padding: 10px 16px;
  border-radius: 10px;
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.45);
  z-index: 40;
  max-width: 90vw;
}
</style>
