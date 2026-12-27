<script setup lang="ts">
// （2026-12-26 19:30）希沃风「计时」对话框：倒计时 / 计时器（秒表）。
// 倒计时：时/分/秒各两位，每位上 + 下 − 可调；到点响铃并提示「时间到」。计时器：从 0 往上走。
// 底部：全屏 / 播放-暂停（大圆钮）/ 重置。全屏优先用 Fullscreen API，失败则退回 CSS 铺满。
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Maximize2, Minimize2, Minus, Pause, Play, Plus, RotateCcw, X } from "lucide-vue-next";

const props = defineProps<{ open: boolean; t: (k: string, p?: Record<string, unknown>) => string }>();
const emit = defineEmits<{ (e: "update:open", v: boolean): void }>();

type Tab = "countdown" | "stopwatch";
type Unit = "h" | "m" | "s";

const tab = ref<Tab>("countdown");
const cfg = ref<{ h: number; m: number; s: number }>({ h: 0, m: 5, s: 0 }); // 倒计时设定值（未开始时显示、可调）
const cdLeft = ref(0); // 倒计时剩余 ms
const cdStarted = ref(false); // 已开始过（暂停时保留剩余）
const swMs = ref(0); // 秒表已走 ms
const running = ref(false);
const finished = ref(false);
// （2026-12-26 20:10）倒计时进入最后 10 秒「飘红」，最后 3 秒每秒「滴」一声
const URGENT_MS = 10000;
const LAST3_MS = 3000;
const urgent = computed(() => tab.value === "countdown" && running.value && !finished.value && cdLeft.value > 0 && cdLeft.value <= URGENT_MS);
const last3 = computed(() => urgent.value && cdLeft.value <= LAST3_MS);
const fullscreen = ref(false);
const usedApiFs = ref(false);
const cardRef = ref<HTMLElement | null>(null);

let tickId: number | null = null;
let lastTs = 0;
let alarmId: number | null = null;
let audio: AudioContext | null = null;
let lastBeepSec = 0; // 最后 3 秒里已经「滴」过的秒数（3/2/1），避免 120ms tick 重复响

const cfgTotal = computed(() => (cfg.value.h * 3600 + cfg.value.m * 60 + cfg.value.s) * 1000);
const cdMs = computed(() => (cdStarted.value ? cdLeft.value : cfgTotal.value));
const shownMs = computed(() => (tab.value === "countdown" ? cdMs.value : swMs.value));
const parts = computed(() => {
  const sec = Math.max(0, Math.floor(shownMs.value / 1000));
  return {
    h: String(Math.floor(sec / 3600)).padStart(2, "0"),
    m: String(Math.floor((sec % 3600) / 60)).padStart(2, "0"),
    s: String(sec % 60).padStart(2, "0"),
  };
});
const units = computed<{ unit: Unit; label: string; digits: string[] }[]>(() => [
  { unit: "h", label: props.t("timerHour"), digits: parts.value.h.split("") },
  { unit: "m", label: props.t("timerMin"), digits: parts.value.m.split("") },
  { unit: "s", label: props.t("timerSec"), digits: parts.value.s.split("") },
]);
// 倒计时未开始且未暂停时才能用 +/− 调设定值
const canAdjust = computed(() => tab.value === "countdown" && !running.value && !cdStarted.value);

// ── 走表 ────────────────────────────────────────────────
function stopTicker(): void {
  if (tickId !== null) {
    window.clearInterval(tickId);
    tickId = null;
  }
}
function tick(): void {
  const now = performance.now();
  const dt = Math.min(2000, now - lastTs);
  lastTs = now;
  if (tab.value === "countdown") {
    const left = cdLeft.value - dt;
    if (left <= 0) {
      cdLeft.value = 0;
      running.value = false;
      finished.value = true;
      stopTicker();
      startAlarm();
      return;
    }
    cdLeft.value = left;
    // 最后 3 秒：每到新的一秒「滴」一声（3 声：滴、滴、滴）
    const sec = Math.ceil(left / 1000);
    if (sec >= 1 && sec <= 3 && sec !== lastBeepSec) {
      lastBeepSec = sec;
      tickBeep();
    }
  } else {
    swMs.value += dt;
  }
}
function startTicker(): void {
  stopTicker();
  lastTs = performance.now();
  tickId = window.setInterval(tick, 120);
}

// ── 提示音（Web Audio，倒计时到点） ───────────────────────
function ensureAudio(): void {
  try {
    if (!audio) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) audio = new Ctor();
    }
    if (audio && audio.state === "suspended") void audio.resume();
  } catch {
    /* 没声音也不影响计时 */
  }
}
function beep(at: number, freq: number): void {
  if (!audio) return;
  try {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
    o.connect(g);
    g.connect(audio.destination);
    o.start(at);
    o.stop(at + 0.2);
  } catch {
    /* ignore */
  }
}
function burst(at: number): void {
  beep(at, 880);
  beep(at + 0.22, 1100);
  beep(at + 0.44, 880);
}
// （2026-12-26 20:10）最后 3 秒的短促「滴」声（三角波 1320Hz，约 110ms，比到点响铃更轻快）
function tickBeep(): void {
  if (!audio) return;
  try {
    const at = audio.currentTime;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = "triangle";
    o.frequency.value = 1320;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.32, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
    o.connect(g);
    g.connect(audio.destination);
    o.start(at);
    o.stop(at + 0.13);
  } catch {
    /* ignore */
  }
}
function startAlarm(): void {
  stopAlarm();
  ensureAudio();
  if (audio) burst(audio.currentTime);
  alarmId = window.setInterval(() => {
    if (audio) burst(audio.currentTime);
  }, 1500);
}
function stopAlarm(): void {
  if (alarmId !== null) {
    window.clearInterval(alarmId);
    alarmId = null;
  }
}

// ── 操作 ────────────────────────────────────────────────
function start(): void {
  ensureAudio();
  stopAlarm();
  if (tab.value === "countdown") {
    if (finished.value) resetAll();
    lastBeepSec = 0;
    if (!cdStarted.value) {
      if (cfgTotal.value <= 0) return; // 00:00:00 不启动
      cdLeft.value = cfgTotal.value;
      cdStarted.value = true;
    }
    if (cdLeft.value <= 0) return;
    running.value = true;
    finished.value = false;
    startTicker();
  } else {
    running.value = true;
    startTicker();
  }
}
function pause(): void {
  running.value = false;
  stopTicker();
}
function toggleRun(): void {
  if (running.value) pause();
  else start();
}
function resetAll(): void {
  running.value = false;
  stopTicker();
  stopAlarm();
  finished.value = false;
  lastBeepSec = 0;
  if (tab.value === "countdown") {
    cdStarted.value = false;
    cdLeft.value = 0;
  } else {
    swMs.value = 0;
  }
}
function switchTab(next: Tab): void {
  if (tab.value === next) return;
  running.value = false;
  stopTicker();
  stopAlarm();
  finished.value = false;
  tab.value = next;
}
function bump(unit: Unit, digit: 0 | 1, dir: 1 | -1): void {
  if (!canAdjust.value) return;
  const max = unit === "h" ? 23 : 59;
  const cur = cfg.value[unit];
  let next: number;
  if (digit === 0) {
    // 十位：按 10 进位/退位循环（时：0→10→20→…；分秒：0→10→…→50→0）
    next = cur + dir * 10;
    if (next > max) next -= max + 1;
    if (next < 0) next += max + 1;
  } else {
    // 个位：±1，到头回绕
    next = cur + dir;
    if (next > max) next = 0;
    if (next < 0) next = max;
  }
  cfg.value[unit] = next;
}
function close(): void {
  emit("update:open", false);
}

// ── 全屏 ────────────────────────────────────────────────
function onFsChange(): void {
  if (document.fullscreenElement) {
    fullscreen.value = document.fullscreenElement === cardRef.value;
  } else if (usedApiFs.value) {
    fullscreen.value = false;
    usedApiFs.value = false;
  }
}
async function toggleFs(): Promise<void> {
  if (fullscreen.value) {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        /* ignore */
      }
    }
    fullscreen.value = false;
    usedApiFs.value = false;
    return;
  }
  const el = cardRef.value;
  if (el && el.requestFullscreen) {
    try {
      await el.requestFullscreen();
      usedApiFs.value = true;
      fullscreen.value = true;
      return;
    } catch {
      /* 落到 CSS 全屏 */
    }
  }
  fullscreen.value = true;
}

watch(
  () => props.open,
  (v) => {
    if (!v) {
      running.value = false;
      stopTicker();
      stopAlarm();
    } else {
      ensureAudio();
    }
  },
);

function onKey(e: KeyboardEvent): void {
  if (!props.open) return;
  // 空格 = 播放/暂停（输入态不拦）
  const el = e.target as HTMLElement | null;
  if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
  if (e.key === " " || e.code === "Space") {
    e.preventDefault();
    toggleRun();
  }
}

onMounted(() => {
  document.addEventListener("fullscreenchange", onFsChange);
  window.addEventListener("keydown", onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener("fullscreenchange", onFsChange);
  window.removeEventListener("keydown", onKey);
  stopTicker();
  stopAlarm();
});
</script>

<template>
  <Teleport to="body">
    <Transition name="tmr">
      <div v-if="open" class="tmr-mask" :class="{ 'is-fs': fullscreen }" @pointerdown.self="close">
        <section ref="cardRef" class="tmr-card" :class="{ 'is-fs': fullscreen }" role="dialog" :aria-label="t('timerTitle')">
          <header class="tmr-head">
            <b>{{ t("timerTitle") }}</b>
            <button type="button" class="tmr-x" :aria-label="t('cancel')" @click="close">
              <X :size="22" />
            </button>
          </header>

          <div class="tmr-tabs" role="tablist">
            <button type="button" role="tab" :aria-selected="tab === 'countdown'" :class="{ on: tab === 'countdown' }" @click="switchTab('countdown')">
              {{ t("timerCountdown") }}
            </button>
            <button type="button" role="tab" :aria-selected="tab === 'stopwatch'" :class="{ on: tab === 'stopwatch' }" @click="switchTab('stopwatch')">
              {{ t("timerStopwatch") }}
            </button>
          </div>

          <div class="tmr-clock" :class="{ done: finished, run: running, warn: urgent, last3: last3 }">
            <template v-for="(u, ui) in units" :key="u.unit">
              <span v-if="ui > 0" class="tmr-colon">:</span>
              <div class="tmr-unit">
                <div v-if="tab === 'countdown' && !fullscreen" class="tmr-steps">
                  <button type="button" class="tmr-step" :disabled="!canAdjust" :title="'+'" @click="bump(u.unit, 0, 1)">
                    <Plus :size="18" />
                  </button>
                  <button type="button" class="tmr-step" :disabled="!canAdjust" :title="'+'" @click="bump(u.unit, 1, 1)">
                    <Plus :size="18" />
                  </button>
                </div>
                <div class="tmr-digits">
                  <span class="tmr-digit">{{ u.digits[0] }}</span>
                  <span class="tmr-digit">{{ u.digits[1] }}</span>
                  <span class="tmr-unit-txt">{{ u.label }}</span>
                </div>
                <div v-if="tab === 'countdown' && !fullscreen" class="tmr-steps">
                  <button type="button" class="tmr-step" :disabled="!canAdjust" :title="'−'" @click="bump(u.unit, 0, -1)">
                    <Minus :size="18" />
                  </button>
                  <button type="button" class="tmr-step" :disabled="!canAdjust" :title="'−'" @click="bump(u.unit, 1, -1)">
                    <Minus :size="18" />
                  </button>
                </div>
              </div>
            </template>
          </div>

          <div class="tmr-msg">
            <span v-if="finished" class="tmr-done">{{ t("timerDone") }}</span>
          </div>

          <footer class="tmr-foot">
            <button type="button" class="tmr-fs" @click="void toggleFs()">
              <Minimize2 v-if="fullscreen" :size="18" />
              <Maximize2 v-else :size="18" />
              <span>{{ fullscreen ? t("timerExitFull") : t("timerFull") }}</span>
            </button>
            <button
              type="button"
              class="tmr-play"
              :class="{ on: running }"
              :aria-label="running ? t('timerPause') : t('timerStart')"
              :title="running ? t('timerPause') : t('timerStart')"
              @click="toggleRun"
            >
              <Pause v-if="running" :size="36" fill="currentColor" />
              <Play v-else :size="36" fill="currentColor" />
            </button>
            <button type="button" class="tmr-reset" @click="resetAll">
              <RotateCcw :size="18" />
              <span>{{ t("timerReset") }}</span>
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.tmr-mask {
  position: fixed;
  inset: 0;
  z-index: 3200;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(14, 18, 22, 0.45);
  font-family: "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif;
  color: #2b2f33;
  user-select: none;
}
.tmr-card {
  width: 760px;
  max-width: calc(100vw - 40px);
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.28);
  padding: 16px 26px 22px;
  box-sizing: border-box;
}
.tmr-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.tmr-head b {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.5px;
}
.tmr-x {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  background: none;
  padding: 6px;
  border-radius: 8px;
  color: #8a9099;
  cursor: pointer;
}
.tmr-x:hover {
  background: #f2f4f6;
  color: #2b2f33;
}
.tmr-tabs {
  display: flex;
  justify-content: center;
  margin: 4px 0 6px;
}
.tmr-tabs button {
  min-width: 98px;
  height: 38px;
  padding: 0 18px;
  font-size: 15px;
  border: 1px solid #dcdfe4;
  background: #fff;
  color: #3a3f45;
  cursor: pointer;
  transition: background 0.15s;
}
.tmr-tabs button:first-child {
  border-radius: 6px 0 0 6px;
}
.tmr-tabs button:last-child {
  border-radius: 0 6px 6px 0;
  margin-left: -1px;
}
.tmr-tabs button:not(.on):hover {
  background: #f5f7f8;
}
.tmr-tabs button.on {
  position: relative;
  z-index: 1;
  background: #e8590c;
  border-color: #e8590c;
  color: #fff;
}
.tmr-clock {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 212px;
  margin-top: 6px;
}
.tmr-unit {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.tmr-steps {
  display: flex;
  gap: 16px;
  height: 34px;
  align-items: center;
}
.tmr-step {
  width: 46px;
  height: 32px;
  border-radius: 16px;
  border: 0;
  background: #f1f3f5;
  color: #5d646c;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.tmr-step:hover:not(:disabled) {
  background: #fff1e6;
  color: #c24a08;
}
.tmr-step:disabled {
  opacity: 0.32;
  cursor: default;
}
.tmr-digits {
  display: flex;
  align-items: baseline;
  height: 96px;
  line-height: 96px;
}
.tmr-digit {
  font-family: "Bahnschrift", "DIN Alternate", "Segoe UI", "Microsoft YaHei", sans-serif;
  font-size: 86px;
  font-weight: 600;
  line-height: 96px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 2px;
  color: #2b2f33;
  transition: color 0.2s;
}
.tmr-unit-txt {
  font-size: 19px;
  font-weight: 500;
  color: #6b727b;
  margin-left: 4px;
}
.tmr-colon {
  font-family: "Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif;
  font-size: 76px;
  font-weight: 600;
  line-height: 1;
  color: #2b2f33;
  padding: 0 4px 0 2px;
  transform: translateY(-2px);
}
.tmr-clock.done .tmr-digit,
.tmr-clock.done .tmr-colon {
  color: #e8452c;
}
/* （2026-12-26 20:10）最后 10 秒飘红；最后 3 秒更快地明暗脉动 */
.tmr-clock.warn .tmr-digit,
.tmr-clock.warn .tmr-colon,
.tmr-clock.warn .tmr-unit-txt {
  color: #e8452c;
}
.tmr-clock.last3 .tmr-digit,
.tmr-clock.last3 .tmr-colon {
  animation: tmr-pulse 0.5s ease-in-out infinite alternate;
}
@keyframes tmr-pulse {
  from {
    opacity: 1;
  }
  to {
    opacity: 0.45;
  }
}
.tmr-msg {
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.tmr-done {
  font-size: 19px;
  font-weight: 700;
  color: #e8452c;
  letter-spacing: 3px;
  animation: tmr-blink 0.9s steps(2, start) infinite;
}
@keyframes tmr-blink {
  to {
    opacity: 0.35;
  }
}
.tmr-foot {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  margin-top: 2px;
}
.tmr-fs {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 0;
  background: none;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 15px;
  color: #9aa1a9;
  cursor: pointer;
}
.tmr-fs:hover {
  background: #f2f4f6;
  color: #3a3f45;
}
.tmr-play {
  width: 92px;
  height: 92px;
  border-radius: 50%;
  border: 1px solid #e3e7ea;
  background: #fff;
  color: #e8590c;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(232, 89, 12, 0.18);
  transition: transform 0.15s, background 0.15s, color 0.15s;
}
.tmr-play:hover {
  transform: scale(1.04);
}
.tmr-play:active {
  transform: scale(0.97);
}
.tmr-play.on {
  background: #e8590c;
  border-color: #e8590c;
  color: #fff;
  box-shadow: 0 8px 22px rgba(232, 89, 12, 0.34);
}
.tmr-reset {
  justify-self: end;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 0;
  background: none;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 16px;
  color: #2b2f33;
  cursor: pointer;
}
.tmr-reset:hover {
  background: #f2f4f6;
}

/* 全屏（API 成功或 CSS 兜底） */
.tmr-card.is-fs {
  position: fixed;
  inset: 0;
  z-index: 3300;
  width: 100vw;
  max-width: none;
  height: 100vh;
  border-radius: 0;
  padding: 28px 40px;
  display: flex;
  flex-direction: column;
  box-shadow: none;
}
.tmr-card.is-fs .tmr-head {
  display: none;
}
.tmr-card.is-fs .tmr-tabs {
  display: none;
}
.tmr-card.is-fs .tmr-clock {
  flex: 1;
  min-height: 0;
  margin: 0;
}
.tmr-card.is-fs .tmr-digit {
  font-size: clamp(90px, 19vw, 300px);
  line-height: 1.05;
}
.tmr-card.is-fs .tmr-digits {
  height: auto;
  line-height: 1.05;
}
.tmr-card.is-fs .tmr-colon {
  font-size: clamp(80px, 17vw, 260px);
}
.tmr-card.is-fs .tmr-unit-txt {
  font-size: clamp(24px, 3.2vw, 52px);
}
.tmr-card.is-fs .tmr-msg {
  height: 48px;
}
.tmr-card.is-fs .tmr-done {
  font-size: 26px;
}

.tmr-enter-active,
.tmr-leave-active {
  transition: opacity 0.18s ease;
}
.tmr-enter-active .tmr-card,
.tmr-leave-active .tmr-card {
  transition: transform 0.18s ease;
}
.tmr-enter-from,
.tmr-leave-to {
  opacity: 0;
}
.tmr-enter-from .tmr-card,
.tmr-leave-to .tmr-card {
  transform: scale(0.96);
}
</style>
