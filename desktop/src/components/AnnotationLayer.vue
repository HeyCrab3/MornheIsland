<!-- //（2026-12-26 18:45）全局批注：覆盖整个看板的透明画布 + 底部悬浮工具条；不改动看板本身内容 -->
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { CheckOutlined, ClearOutlined, DeleteOutlined, HighlightOutlined, UndoOutlined } from "@ant-design/icons-vue";

const props = defineProps<{ open: boolean; t: (key: string, params?: Record<string, unknown>) => string }>();
const emit = defineEmits<{ (e: "update:open", v: boolean): void }>();

const AN_COLORS = ["#ff5b5b", "#ffd24a", "#5fd17b", "#62a8ff", "#ffffff"];
const AN_WIDTHS = [2.5, 4.5, 8];

const cv = ref<HTMLCanvasElement | null>(null);
const color = ref(AN_COLORS[1]);
const width = ref(AN_WIDTHS[1]);
const tool = ref<"pen" | "eraser">("pen");
const canUndo = ref(false);

type Pt = { x: number; y: number };
type Stroke = { color: string; width: number; erase: boolean; pts: Pt[] };
let strokes: Stroke[] = [];
let cur: Stroke | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let dpr = 1;
let cssW = 0;
let cssH = 0;
let activePointer: number | null = null;

function sizeCanvas(): void {
  const c = cv.value;
  if (!c) return;
  const r = c.getBoundingClientRect();
  cssW = Math.max(1, r.width);
  cssH = Math.max(1, r.height);
  dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  c.width = Math.round(cssW * dpr);
  c.height = Math.round(cssH * dpr);
  ctx = c.getContext("2d");
}

function resetCtx(): void {
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

function drawOne(s: Stroke, from: number): void {
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = s.erase ? "destination-out" : "source-over";
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = s.erase ? 26 : s.width;
  ctx.globalAlpha = 1;
  const px = (p: Pt) => ({ x: p.x * cssW, y: p.y * cssH });
  if (s.pts.length === 1) {
    const a = px(s.pts[0]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = Math.max(1, from); i < s.pts.length; i++) {
    const a = px(s.pts[i - 1]);
    const b = px(s.pts[i]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function redraw(): void {
  if (!ctx) return;
  resetCtx();
  ctx.clearRect(0, 0, cssW, cssH);
  for (const s of strokes) drawOne(s, 0);
}

function localPt(e: PointerEvent): Pt {
  const c = cv.value as HTMLCanvasElement;
  const r = c.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
}

function onDown(e: PointerEvent): void {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  e.preventDefault();
  const c = cv.value;
  if (!c || !ctx) return;
  try {
    c.setPointerCapture(e.pointerId);
  } catch {}
  activePointer = e.pointerId;
  const s: Stroke = { color: color.value, width: width.value, erase: tool.value === "eraser", pts: [localPt(e)] };
  strokes.push(s);
  cur = s;
  canUndo.value = true;
  drawOne(s, 0);
}

function onMove(e: PointerEvent): void {
  if (!cur || e.pointerId !== activePointer) return;
  const p = localPt(e);
  const last = cur.pts[cur.pts.length - 1];
  if (Math.hypot(p.x - last.x, p.y - last.y) < 0.001) return;
  cur.pts.push(p);
  drawOne(cur, cur.pts.length - 1);
}

function onUp(e: PointerEvent): void {
  if (activePointer !== null && e.pointerId !== activePointer) return;
  activePointer = null;
  cur = null;
}

function pickColor(c: string): void {
  color.value = c;
  tool.value = "pen";
}
function pickWidth(w: number): void {
  width.value = w;
  tool.value = "pen";
}

function undo(): void {
  if (!strokes.length) return;
  strokes.pop();
  cur = null;
  canUndo.value = strokes.length > 0;
  redraw();
}
function clearAll(): void {
  strokes = [];
  cur = null;
  canUndo.value = false;
  redraw();
}
function done(): void {
  emit("update:open", false);
}

function onResize(): void {
  if (!props.open) return;
  sizeCanvas();
  redraw();
}

watch(
  () => props.open,
  async (v) => {
    if (v) {
      strokes = [];
      cur = null;
      activePointer = null;
      canUndo.value = false;
      tool.value = "pen";
      await nextTick();
      sizeCanvas();
      redraw();
    } else {
      strokes = [];
      cur = null;
      activePointer = null;
    }
  },
);

onMounted(() => window.addEventListener("resize", onResize));
onBeforeUnmount(() => window.removeEventListener("resize", onResize));
</script>

<template>
  <div v-show="open" class="an-root">
    <canvas
      ref="cv"
      class="an-canvas"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="onUp"
    ></canvas>
    <div class="an-bar">
      <div class="an-info">
        <HighlightOutlined />
        <span class="an-name">{{ t("anTitle") }}</span>
        <span class="an-hint">{{ t("anHint") }}</span>
      </div>
      <i class="an-sep" />
      <div class="an-colors">
        <button
          v-for="c in AN_COLORS"
          :key="c"
          class="an-swatch"
          :class="{ on: tool === 'pen' && color === c }"
          :style="{ background: c }"
          type="button"
          @click="pickColor(c)"
        ></button>
      </div>
      <div class="an-widths">
        <button
          v-for="(w, i) in AN_WIDTHS"
          :key="w"
          class="an-wbtn"
          :class="{ on: tool === 'pen' && width === w }"
          type="button"
          @click="pickWidth(w)"
        >
          <i :style="{ width: 6 + i * 5 + 'px', height: 6 + i * 5 + 'px' }" />
        </button>
      </div>
      <a-tooltip :title="t('anEraser')">
        <button class="an-tool" :class="{ on: tool === 'eraser' }" type="button" @click="tool = 'eraser'">
          <ClearOutlined />
        </button>
      </a-tooltip>
      <a-tooltip :title="t('anUndo')">
        <button class="an-tool" type="button" :disabled="!canUndo" @click="undo"><UndoOutlined /></button>
      </a-tooltip>
      <a-popconfirm :title="t('anClearConfirm')" @confirm="clearAll">
        <button class="an-tool" type="button" :disabled="!canUndo"><DeleteOutlined /></button>
      </a-popconfirm>
      <button class="an-done" type="button" @click="done"><CheckOutlined /> {{ t("anDone") }}</button>
    </div>
  </div>
</template>

<style scoped>
.an-root {
  position: fixed;
  inset: 0;
  z-index: 2600;
}
.an-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}
.an-bar {
  position: absolute;
  left: 50%;
  bottom: 26px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 16px;
  background: rgba(22, 22, 24, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(14px);
  color: #f4f1ea;
  white-space: nowrap;
}
.an-info {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.an-name {
  font-weight: 600;
  letter-spacing: 0.02em;
}
.an-hint {
  font-size: 12px;
  color: rgba(244, 241, 234, 0.55);
}
.an-sep {
  width: 1px;
  height: 22px;
  background: rgba(255, 255, 255, 0.14);
  margin: 0 2px;
}
.an-colors {
  display: flex;
  align-items: center;
  gap: 6px;
}
.an-swatch {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  border: 2px solid rgba(255, 255, 255, 0.22);
  cursor: pointer;
  padding: 0;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.an-swatch:hover {
  transform: scale(1.1);
}
.an-swatch.on {
  box-shadow: 0 0 0 2px #161618, 0 0 0 4px rgba(255, 255, 255, 0.85);
  transform: scale(1.08);
}
.an-widths {
  display: flex;
  align-items: center;
  gap: 2px;
}
.an-wbtn {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: none;
  background: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: #f4f1ea;
}
.an-wbtn i {
  display: block;
  border-radius: 999px;
  background: currentColor;
}
.an-wbtn:hover {
  background: rgba(255, 255, 255, 0.09);
}
.an-wbtn.on {
  background: rgba(255, 255, 255, 0.18);
}
.an-tool {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: none;
  background: transparent;
  color: #f4f1ea;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
}
.an-tool:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.1);
}
.an-tool.on {
  background: rgba(255, 255, 255, 0.2);
}
.an-tool:disabled {
  opacity: 0.3;
  cursor: default;
}
.an-done {
  height: 32px;
  padding: 0 14px;
  margin-left: 4px;
  border: none;
  border-radius: 10px;
  background: #e8a33d;
  color: #1d1a14;
  font-weight: 600;
  font-size: 13.5px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.an-done:hover {
  background: #f2b451;
}
</style>
