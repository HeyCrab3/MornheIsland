<script setup lang="ts">
// （2026-12-26 20:45）按住 Tab 呼出的「游戏轮盘」式快捷栏：
//   · 8 个扇区对应捷径列表前 8 项（和「?」面板里的捷径是同一份数据，互不冲突）
//   · 指针落入扇区高亮（品牌橙渐变）；中心圆显示选中项名称
//   · 松开 Tab → 启动当前选中项；中心 / 环外 / 空格 → 只关闭不启动
//   · 方向键也可循环选择；数字 1–8 由 BoardApp 处理（直接启动）
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { MousePointer2 } from "lucide-vue-next";
import type { BoardShortcut } from "../lib/shortcuts";
import { guessName, tileGlyph, tileHue } from "../lib/shortcuts";

const props = defineProps<{
  open: boolean;
  items: BoardShortcut[];
  t: (key: string, params?: Record<string, unknown>) => string;
  hover: number;
}>();
const emit = defineEmits<{
  (e: "update:hover", v: number): void;
  (e: "pick", s: BoardShortcut): void;
}>();

const N = 8;
const C = 200;
const R_OUT = 190;
const R_IN = 86;
const R_ITEM = 140;

const stageRef = ref<HTMLDivElement | null>(null);
const shown = computed(() => props.items.slice(0, N));

function polar(r: number, a: number): [number, number] {
  const rad = (a * Math.PI) / 180;
  return [C + r * Math.cos(rad), C + r * Math.sin(rad)];
}
const centerAngle = (i: number) => -90 + i * 45;

// 每个扇区：外弧 → 内弧 → 闭合；两侧各留 1.6° 缝
const sectors = computed(() =>
  Array.from({ length: N }, (_, i) => {
    const a0 = centerAngle(i) - 22.5 + 1.6;
    const a1 = centerAngle(i) + 22.5 - 1.6;
    const [x0, y0] = polar(R_OUT, a0);
    const [x1, y1] = polar(R_OUT, a1);
    const [x2, y2] = polar(R_IN, a1);
    const [x3, y3] = polar(R_IN, a0);
    const d = `M${x0.toFixed(2)} ${y0.toFixed(2)} A${R_OUT} ${R_OUT} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} L${x2.toFixed(2)} ${y2.toFixed(2)} A${R_IN} ${R_IN} 0 0 0 ${x3.toFixed(2)} ${y3.toFixed(2)} Z`;
    return { i, d };
  }),
);

// 扇区边界上向外的小刻度（装饰）
const ticks = computed(() =>
  Array.from({ length: N }, (_, i) => {
    const a = centerAngle(i) - 22.5;
    const [x0, y0] = polar(R_OUT - 4, a);
    const [x1, y1] = polar(R_OUT + 6, a);
    return { x0, y0, x1, y1 };
  }),
);

const itemStyle = (i: number) => {
  const [x, y] = polar(R_ITEM, centerAngle(i));
  return { left: `${(x / 400) * 100}%`, top: `${(y / 400) * 100}%` };
};

const hovered = computed<BoardShortcut | null>(() => {
  const i = props.hover;
  return i >= 0 && i < shown.value.length ? shown.value[i] : null;
});

function setHover(i: number): void {
  const v = i >= 0 && i < shown.value.length ? i : -1;
  if (props.hover !== v) emit("update:hover", v);
}

function onMove(e: MouseEvent): void {
  const st = stageRef.value;
  if (!st) return;
  const r = st.getBoundingClientRect();
  if (!r.width) return;
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const dx = e.clientX - cx;
  const dy = e.clientY - cy;
  const dist = Math.hypot(dx, dy);
  const k = r.width / 400;
  // 中心圆内 / 环外 → 不选中（松开只关闭）
  if (dist < R_IN * k * 0.94 || dist > R_OUT * k * 1.14) {
    setHover(-1);
    return;
  }
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 = 正上，顺时针为正
  let idx = Math.round(deg / 45);
  idx = ((idx % N) + N) % N;
  setHover(idx);
}

function onClick(): void {
  if (hovered.value) emit("pick", hovered.value);
}

function onWinKey(e: KeyboardEvent): void {
  if (!props.open) return;
  const k = e.key;
  if (k !== "ArrowLeft" && k !== "ArrowRight" && k !== "ArrowUp" && k !== "ArrowDown") return;
  const n = shown.value.length;
  if (!n) return;
  e.preventDefault();
  const back = k === "ArrowLeft" || k === "ArrowUp";
  const cur = props.hover;
  const next = cur < 0 ? (back ? n - 1 : 0) : (cur + (back ? n - 1 : 1)) % n;
  setHover(next);
}

onMounted(() => window.addEventListener("keydown", onWinKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onWinKey));
</script>

<template>
  <Teleport to="body">
    <Transition name="wh">
      <div v-if="open" class="wh-root" @mousemove="onMove" @click="onClick" @contextmenu.prevent>
        <div ref="stageRef" class="wh-stage">
          <svg class="wh-svg" viewBox="0 0 400 400" aria-hidden="true">
            <defs>
              <radialGradient id="whSel" cx="50%" cy="50%" r="52%">
                <stop offset="0%" stop-color="#ffc28c" stop-opacity="0.97" />
                <stop offset="55%" stop-color="#f5762c" stop-opacity="0.96" />
                <stop offset="100%" stop-color="#d9510a" stop-opacity="0.94" />
              </radialGradient>
              <radialGradient id="whCore" cx="50%" cy="42%" r="70%">
                <stop offset="0%" stop-color="rgba(44,38,32,0.94)" />
                <stop offset="100%" stop-color="rgba(14,13,12,0.96)" />
              </radialGradient>
            </defs>
            <circle :cx="C" :cy="C" :r="R_OUT + 6" class="wh-ring" />
            <path
              v-for="s in sectors"
              :key="s.i"
              :d="s.d"
              class="wh-sec"
              :class="{ on: hover === s.i, dim: s.i >= shown.length }"
            />
            <line
              v-for="(t2, i) in ticks"
              :key="'t' + i"
              :x1="t2.x0"
              :y1="t2.y0"
              :x2="t2.x1"
              :y2="t2.y1"
              class="wh-tick"
            />
            <circle :cx="C" :cy="C" :r="R_IN" class="wh-ring wh-ring--in" />
            <circle :cx="C" :cy="C" :r="R_IN * 0.62" class="wh-ring wh-ring--core" />
          </svg>

          <div
            v-for="(s, i) in shown"
            :key="s.id"
            class="wh-item"
            :class="{ on: hover === i }"
            :style="itemStyle(i)"
          >
            <img v-if="s.icon" class="wh-ico" :src="s.icon" alt="" draggable="false" />
            <span
              v-else
              class="wh-glyph"
              :style="{
                background: `hsl(${tileHue(s.id)} 85% 90%)`,
                color: `hsl(${tileHue(s.id)} 55% 34%)`,
              }"
              >{{ tileGlyph(s) }}</span
            >
            <span class="wh-num">{{ i + 1 }}</span>
          </div>

          <div class="wh-center" :class="{ has: !!hovered }">
            <template v-if="hovered">
              <img v-if="hovered.icon" class="wh-center-ico" :src="hovered.icon" alt="" draggable="false" />
              <span class="wh-center-name">{{ hovered.name || guessName(hovered.target) }}</span>
              <span class="wh-center-sub">{{ t("wheelRelease") }}</span>
            </template>
            <template v-else>
              <span class="wh-center-idle"><MousePointer2 :size="22" /></span>
              <span class="wh-center-name">{{ t("wheelIdle") }}</span>
              <span class="wh-center-sub">{{ t("wheelIdleSub") }}</span>
            </template>
          </div>
        </div>

        <div class="wh-foot">
          <span class="wh-k">Tab</span><span>{{ t("wheelFootRelease") }}</span>
          <i />
          <span class="wh-k">1–8</span><span>{{ t("wheelFootNum") }}</span>
          <i />
          <span class="wh-k">Esc</span><span>{{ t("wheelFootCancel") }}</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.wh-root {
  position: fixed;
  inset: 0;
  z-index: 3300;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  background: radial-gradient(circle at 50% 46%, rgba(16, 13, 10, 0.46), rgba(5, 5, 5, 0.74));
  backdrop-filter: blur(7px) saturate(1.12);
  -webkit-backdrop-filter: blur(7px) saturate(1.12);
  user-select: none;
  cursor: default;
  font-family: var(--font-ui);
}
.wh-stage {
  position: relative;
  width: min(64vmin, 520px);
  aspect-ratio: 1;
  filter: drop-shadow(0 26px 48px rgba(0, 0, 0, 0.55));
}
.wh-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.wh-ring {
  fill: none;
  stroke: rgba(255, 202, 150, 0.34);
  stroke-width: 1.6;
}
.wh-ring--in {
  stroke: rgba(255, 202, 150, 0.22);
  stroke-width: 1.2;
}
.wh-ring--core {
  stroke: rgba(255, 202, 150, 0.14);
  stroke-width: 1;
  stroke-dasharray: 2 5;
}
.wh-sec {
  fill: rgba(24, 21, 18, 0.78);
  stroke: rgba(255, 222, 188, 0.13);
  stroke-width: 1;
  transition: fill 0.1s ease, stroke 0.1s ease;
}
.wh-sec.dim {
  fill: rgba(24, 21, 18, 0.42);
  stroke: rgba(255, 222, 188, 0.07);
}
.wh-sec.on {
  fill: url(#whSel);
  stroke: #ffe2c4;
  stroke-width: 1.6;
  stroke-opacity: 0.85;
  filter: drop-shadow(0 0 14px rgba(255, 130, 50, 0.5));
}
.wh-tick {
  stroke: rgba(255, 208, 160, 0.55);
  stroke-width: 1.6;
  stroke-linecap: round;
}
.wh-item {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 14.5%;
  aspect-ratio: 1;
  border-radius: 30%;
  transition: transform 0.12s ease, background 0.12s ease, box-shadow 0.12s ease;
}
.wh-item.on {
  background: rgba(20, 14, 8, 0.38);
  box-shadow: 0 0 0 1.5px rgba(255, 228, 200, 0.6), 0 6px 18px rgba(0, 0, 0, 0.35);
  transform: translate(-50%, -50%) scale(1.1);
}
.wh-ico {
  width: 64%;
  height: 64%;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.45));
}
.wh-glyph {
  width: 64%;
  height: 64%;
  border-radius: 26%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: clamp(16px, 2.4vmin, 24px);
  font-weight: 800;
  line-height: 1;
  pointer-events: none;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
}
.wh-num {
  position: absolute;
  right: 4%;
  top: 4%;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  border-radius: 8px;
  background: rgba(10, 9, 8, 0.78);
  color: rgba(255, 232, 210, 0.82);
  font-size: 9.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.wh-center {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 41%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(circle at 50% 40%, rgba(46, 39, 32, 0.95), rgba(13, 12, 11, 0.97));
  box-shadow:
    0 0 0 1.5px rgba(255, 196, 140, 0.34),
    0 10px 26px rgba(0, 0, 0, 0.45),
    inset 0 0 34px rgba(255, 140, 60, 0.12);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12%;
  text-align: center;
  pointer-events: none;
  transition: box-shadow 0.15s ease;
}
.wh-center.has {
  box-shadow:
    0 0 0 1.5px rgba(255, 170, 96, 0.7),
    0 10px 26px rgba(0, 0, 0, 0.45),
    inset 0 0 44px rgba(255, 130, 50, 0.24);
}
.wh-center-ico {
  width: 34%;
  max-width: 56px;
  aspect-ratio: 1;
  object-fit: contain;
  margin-bottom: 2px;
}
.wh-center-idle {
  color: rgba(255, 214, 176, 0.72);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 2px;
}
.wh-center-name {
  font-size: clamp(13px, 2vmin, 19px);
  font-weight: 700;
  color: #fff4e8;
  line-height: 1.25;
  max-width: 100%;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  word-break: break-all;
}
.wh-center-sub {
  font-size: clamp(10px, 1.35vmin, 12px);
  color: rgba(255, 224, 196, 0.56);
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.wh-foot {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 16px;
  border-radius: 999px;
  background: rgba(16, 14, 12, 0.66);
  border: 1px solid rgba(255, 208, 160, 0.14);
  color: rgba(255, 233, 214, 0.62);
  font-size: 12px;
  letter-spacing: 0.02em;
}
.wh-foot i {
  width: 1px;
  height: 11px;
  background: rgba(255, 220, 190, 0.18);
  margin: 0 2px;
}
.wh-k {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  border-radius: 6px;
  background: rgba(255, 226, 196, 0.1);
  border: 1px solid rgba(255, 208, 160, 0.22);
  color: rgba(255, 236, 216, 0.92);
  font-size: 10.5px;
  font-weight: 700;
  font-family: "Bahnschrift", "Segoe UI", monospace;
}

.wh-enter-active,
.wh-leave-active {
  transition: opacity 0.13s ease;
}
.wh-enter-from,
.wh-leave-to {
  opacity: 0;
}
.wh-enter-active .wh-stage {
  animation: wh-pop 0.17s cubic-bezier(0.2, 0.9, 0.3, 1.25);
}
@keyframes wh-pop {
  from {
    transform: scale(0.9);
    opacity: 0.4;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}
</style>
